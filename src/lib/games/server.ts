import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { getWordService } from "@/lib/words/server";
import { MemoryRateLimiter, RATE_RULES, type RateLimiter, type RateRule } from "./rate-limit";
import { GameService } from "./service";
import { MemoryGameStore, RedisGameStore, type GameStore } from "./store";

type RuleName = keyof typeof RATE_RULES;

interface GameRuntime {
  service: GameService;
  store: GameStore;
  limits: Record<RuleName, RateLimiter>;
}

/**
 * Picks Redis when Upstash credentials are present (Vercel Marketplace sets the KV_* names,
 * the Upstash console the UPSTASH_* names); otherwise an in-memory store for local dev.
 */
function redisFromEnv(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  return url && token ? new Redis({ url, token }) : null;
}

function upstashLimiter(redis: Redis, name: string, rule: RateRule): RateLimiter {
  const rl = new Ratelimit({
    redis,
    prefix: `hm:rl:${name}`,
    limiter: Ratelimit.slidingWindow(rule.max, `${rule.windowSeconds} s`),
    analytics: false,
  });
  return {
    async limit(key) {
      const r = await rl.limit(key);
      return {
        ok: r.success,
        retryAfter: r.success ? 0 : Math.max(1, Math.ceil((r.reset - Date.now()) / 1000)),
      };
    },
  };
}

function createRuntime(): GameRuntime {
  const redis = redisFromEnv();
  if (!redis && process.env.NODE_ENV === "production") {
    console.warn(
      "[games] No Upstash Redis configured: using an in-memory store. Games will not survive " +
        "across serverless instances. Set UPSTASH_REDIS_REST_URL/TOKEN (or KV_REST_API_URL/TOKEN).",
    );
  }
  const store: GameStore = redis ? new RedisGameStore(redis) : new MemoryGameStore();
  const limits = Object.fromEntries(
    Object.entries(RATE_RULES).map(([name, rule]) => [
      name,
      redis ? upstashLimiter(redis, name, rule) : new MemoryRateLimiter(rule),
    ]),
  ) as Record<RuleName, RateLimiter>;
  return { store, limits, service: new GameService({ store, words: getWordService() }) };
}

// Kept on globalThis so dev hot-reloads don't wipe in-memory games.
const globalForGames = globalThis as typeof globalThis & { __hmGames?: GameRuntime };

export function getGameRuntime(): GameRuntime {
  globalForGames.__hmGames ??= createRuntime();
  return globalForGames.__hmGames;
}
