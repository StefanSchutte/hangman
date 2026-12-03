import { Redis } from "@upstash/redis";
import type { BetterAuthOptions } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { nextCookies } from "better-auth/next-js";
import { Pool } from "pg";
import { deriveKey } from "@/lib/games/secrets";

/**
 * Optional accounts: email + password via Better Auth. Players never need one; an account
 * only carries their progress across devices.
 *
 * Storage: users and sessions live in Postgres (Neon on Vercel), with sessions and sign-in
 * rate limits cached in Upstash Redis. Locally, without DATABASE_URL, an in-memory adapter
 * keeps development and tests free of infrastructure.
 */

type Env = Record<string, string | undefined>;

function databaseUrl(env: Env) {
  return env.DATABASE_URL || env.POSTGRES_URL || undefined;
}

/** Why accounts are switched off, or null when they can run. Production fails closed. */
export function accountsUnavailableReason(env: Env = process.env): string | null {
  if (env.NODE_ENV !== "production") return null;
  if (!env.GAME_SECRET || env.GAME_SECRET.length < 32) return "GAME_SECRET is missing";
  // E2E_MEMORY_DB=1: the end-to-end tests run a production build without a database, so
  // accounts use the in-memory adapter there. Explicit opt-in; never set it on a real deploy.
  if (!databaseUrl(env) && env.E2E_MEMORY_DB !== "1") return "DATABASE_URL is missing";
  if (appHosts(env).length === 0) return "no app hosts (set APP_HOSTS outside Vercel)";
  return null;
}

/** Better Auth's session/rate-limit cache in Upstash (raw strings, no JSON auto-parsing). */
function redisStorage(env: Env): BetterAuthOptions["secondaryStorage"] {
  const url = env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN;
  if (!url || !token) return undefined;
  const redis = new Redis({ url, token, automaticDeserialization: false });
  const key = (k: string) => `hm:auth:${k}`;
  return {
    get: (k) => redis.get<string>(key(k)),
    getAndDelete: (k) => redis.getdel<string>(key(k)),
    set: (k, value, ttl) =>
      ttl ? redis.set(key(k), value, { ex: ttl }) : redis.set(key(k), value),
    delete: async (k) => {
      await redis.del(key(k));
    },
    // INCR, and set the TTL only when the counter is created (a fixed window).
    increment: async (k, ttl) =>
      Number(
        await redis.eval(
          "local v = redis.call('INCR', KEYS[1]) if v == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end return v",
          [key(k)],
          [ttl],
        ),
      ),
  };
}

/**
 * The exact hosts this app is served from. Not "*.vercel.app": that would trust every other
 * Vercel customer's site as an origin and redirect target. Vercel provides this deployment's
 * URL, its branch alias and the production domain as system environment variables.
 */
export function appHosts(env: Env = process.env): string[] {
  const vercel = [env.VERCEL_PROJECT_PRODUCTION_URL, env.VERCEL_BRANCH_URL, env.VERCEL_URL];
  const extra = (env.APP_HOSTS ?? "").split(",").map((h) => h.trim());
  const local = env.NODE_ENV === "production" ? [] : ["localhost:3000", "127.0.0.1:3000"];
  return [...new Set([...vercel, ...extra, ...local].filter((h): h is string => !!h))];
}

export function authOptions(env: Env = process.env): BetterAuthOptions {
  const url = databaseUrl(env);
  const secondaryStorage = redisStorage(env);
  const secret = env.GAME_SECRET
    ? deriveKey(env.GAME_SECRET, "auth").toString("hex")
    : "dev-only-auth-secret-not-for-production";
  const hosts = appHosts(env);
  return {
    appName: "Lexicon Gallows",
    secret,
    baseURL: {
      allowedHosts: hosts,
      fallback: env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`
        : "http://localhost:3000",
    },
    trustedOrigins: hosts.map((h) =>
      h.startsWith("localhost") || h.startsWith("127.") ? `http://${h}` : `https://${h}`,
    ),
    database: url
      ? new Pool({ connectionString: url, max: 3, idleTimeoutMillis: 10_000 })
      : memoryAdapter(memoryDb()),
    secondaryStorage,
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      autoSignIn: true,
      // No email service yet (that needs a domain), so no verification or reset emails.
      requireEmailVerification: false,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
      // Signed session cookie: most requests never touch the database.
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    rateLimit: {
      enabled: true,
      storage: secondaryStorage ? "secondary-storage" : "memory",
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60 * 60, max: 5 },
      },
    },
    telemetry: { enabled: false },
    plugins: [nextCookies()],
  };
}

const memory = globalThis as typeof globalThis & { __hmAuthMemoryDb?: Record<string, unknown[]> };

function memoryDb() {
  // Survives dev hot reloads; reset on server restart (local development only).
  memory.__hmAuthMemoryDb ??= { user: [], session: [], account: [], verification: [] };
  return memory.__hmAuthMemoryDb as Record<string, never[]>;
}
