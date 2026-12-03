import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { aiDailyBudget, aiProvidersFromEnv } from "@/lib/ai/config";
import { DictionaryHelpProvider } from "@/lib/ai/providers";
import {
  MemoryHelpCache,
  RedisHelpCache,
  createWordHelpService,
  type WordHelpService,
} from "@/lib/ai/service";
import { PlayerService } from "@/lib/players/service";
import {
  MemoryProfileStore,
  RedisProfileStore,
  type ProfileRedis,
  type ProfileStore,
} from "@/lib/players/store";
import { getWordBank } from "@/lib/words/bank";
import { getDefinition, getWordService } from "@/lib/words/server";
import { MemoryRateLimiter, RATE_RULES, type RateLimiter, type RateRule } from "./rate-limit";
import { openDuel, pickDailyWord } from "./secrets";
import { dailyDate } from "./modes";
import { GameError, GameService, finishedSummary } from "./service";
import { MemoryGameStore, RedisGameStore, type GameStore } from "./store";

type RuleName = keyof typeof RATE_RULES;

interface GameRuntime {
  service: GameService;
  store: GameStore;
  limits: Record<RuleName, RateLimiter>;
  help: WordHelpService;
  /** Stats, XP, achievements and leaderboards. */
  players: PlayerService;
  /** Keys the daily word and seals duel links; null when unsafe to run them (see below). */
  secret: string | null;
}

const DEV_SECRET = "dev-only-secret-do-not-use-in-production";

/**
 * GAME_SECRET keeps the daily word unpredictable and duel words unreadable. The dev fallback
 * is in the public repo, so production fails closed: without a proper secret, Daily and Duel
 * are switched off (classic, timed and survival keep working).
 */
export function secretFromEnv(env: Record<string, string | undefined> = process.env) {
  const secret = env.GAME_SECRET;
  if (secret && secret.length >= 32) return secret;
  if (env.NODE_ENV === "production") {
    console.error(
      "[games] GAME_SECRET is missing or shorter than 32 characters, so Daily and Duel are " +
        "disabled. Generate one with `openssl rand -base64 48`.",
    );
    return null;
  }
  return secret || DEV_SECRET;
}

function unavailable(): never {
  throw new GameError("unavailable", "This mode isn't configured on this server yet");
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
  const secret = secretFromEnv();
  const ai = aiProvidersFromEnv();
  const budgetRule = { max: aiDailyBudget(), windowSeconds: 60 * 60 * 24 };
  const budget = redis
    ? upstashLimiter(redis, "aiDaily", budgetRule)
    : new MemoryRateLimiter(budgetRule);
  const help = createWordHelpService({
    ai,
    fallback: new DictionaryHelpProvider(getDefinition),
    cache: redis ? new RedisHelpCache(redis) : new MemoryHelpCache(),
    allowAiCall: async () => (await budget.limit("global")).ok,
    onFallback: ({ provider, error }) =>
      console.warn(`[ai] ${provider} failed:`, (error as Error)?.message ?? error),
  });
  if (ai.length === 0) {
    console.info("[ai] No GEMINI_API_KEY or GROQ_API_KEY: hints use the dictionary.");
  }
  const profiles: ProfileStore = redis
    ? new RedisProfileStore(redis as unknown as ProfileRedis)
    : new MemoryProfileStore();
  const players = new PlayerService({ store: profiles, today: () => dailyDate(Date.now()) });
  const service = new GameService({
    store,
    words: getWordService(),
    dailyWord: (date) =>
      secret ? pickDailyWord(getWordBank().entries, date, secret) : unavailable(),
    openDuel: (token) => (secret ? openDuel(token, secret) : unavailable()),
    help: (ctx) => help.getHelp(ctx),
    onFinish: (game, profileId) => players.record(profileId, finishedSummary(game)),
  });
  return { store, limits, secret, service, help, players };
}

// Kept on globalThis so dev hot-reloads don't wipe in-memory games.
const globalForGames = globalThis as typeof globalThis & { __hmGames?: GameRuntime };

export function getGameRuntime(): GameRuntime {
  globalForGames.__hmGames ??= createRuntime();
  return globalForGames.__hmGames;
}
