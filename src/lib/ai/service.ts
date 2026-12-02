import { CircuitBreaker, withTimeout } from "@/lib/resilience/circuit-breaker";
import type { HelpContext, HelpProvider, WordHelp } from "./types";

/** Where generated help is kept, so each word costs at most one AI call. */
export interface HelpCache {
  get(word: string): Promise<WordHelp | null>;
  set(word: string, help: WordHelp, ttlSeconds: number): Promise<void>;
}

/** AI answers are kept for 90 days; dictionary stand-ins for 6 hours, so AI can try again. */
export const AI_TTL_SECONDS = 60 * 60 * 24 * 90;
export const FALLBACK_TTL_SECONDS = 60 * 60 * 6;
const CACHE_VERSION = "v1";

export interface WordHelpService {
  /** Help for a word, or null if every source failed. Never throws. */
  getHelp(ctx: HelpContext): Promise<WordHelp | null>;
  readonly providers: readonly string[];
}

export interface WordHelpConfig {
  /** AI providers in order of preference (e.g. Gemini, then Groq). */
  ai: HelpProvider[];
  /** Used when no AI is configured, the budget is spent, or every AI fails. */
  fallback?: HelpProvider;
  cache: HelpCache;
  /**
   * Called before each uncached AI request; false means the shared daily budget is spent.
   * Protects the free-tier quota from a burst of new words.
   */
  allowAiCall?: () => Promise<boolean>;
  timeoutMs?: number;
  onFallback?: (event: { provider: string; error: unknown }) => void;
}

export function createWordHelpService(config: WordHelpConfig): WordHelpService {
  const timeoutMs = config.timeoutMs ?? 8_000;
  const chain = config.ai.map((provider) => ({
    provider,
    breaker: new CircuitBreaker(provider.id, { failureThreshold: 2, cooldownMs: 120_000 }),
  }));
  // Concurrent requests for the same word share one generation (e.g. the daily word at
  // midnight), so a burst never turns into a burst of AI calls.
  const inFlight = new Map<string, Promise<WordHelp | null>>();

  async function generate(ctx: HelpContext, key: string): Promise<WordHelp | null> {
    const cached = await config.cache.get(key).catch(() => null);
    if (cached) return cached;

    const budgetOk =
      chain.length > 0 && ((await config.allowAiCall?.().catch(() => false)) ?? true);
    if (budgetOk) {
      for (const { provider, breaker } of chain) {
        try {
          const help = await breaker.run(() =>
            withTimeout((signal) => provider.generate(ctx, { signal }), timeoutMs),
          );
          await config.cache.set(key, help, AI_TTL_SECONDS).catch(() => {});
          return help;
        } catch (error) {
          config.onFallback?.({ provider: provider.id, error });
        }
      }
    }

    if (!config.fallback) return null;
    try {
      const help = await config.fallback.generate(ctx);
      await config.cache.set(key, help, FALLBACK_TTL_SECONDS).catch(() => {});
      return help;
    } catch (error) {
      config.onFallback?.({ provider: config.fallback.id, error });
      return null;
    }
  }

  return {
    providers: [
      ...chain.map((c) => c.provider.id),
      ...(config.fallback ? [config.fallback.id] : []),
    ],
    getHelp(ctx) {
      const key = `${CACHE_VERSION}:${ctx.word.toLowerCase()}`;
      let pending = inFlight.get(key);
      if (!pending) {
        pending = generate(ctx, key).finally(() => inFlight.delete(key));
        inFlight.set(key, pending);
      }
      return pending;
    },
  };
}

// ------------------------------------------------------------------ caches

export class MemoryHelpCache implements HelpCache {
  private readonly items = new Map<string, { help: WordHelp; expiresAt: number }>();

  constructor(
    private readonly maxItems = 5_000,
    private readonly now: () => number = Date.now,
  ) {}

  async get(word: string) {
    const hit = this.items.get(word);
    if (!hit || hit.expiresAt <= this.now()) return null;
    return hit.help;
  }

  async set(word: string, help: WordHelp, ttlSeconds: number) {
    this.items.set(word, { help, expiresAt: this.now() + ttlSeconds * 1000 });
    while (this.items.size > this.maxItems) this.items.delete(this.items.keys().next().value!);
  }
}

interface RedisKV {
  get<T = unknown>(key: string): Promise<T | null>;
  set(key: string, value: string, opts: { ex: number }): Promise<unknown>;
}

/** Shared across serverless instances, so a word is generated once for everyone. */
export class RedisHelpCache implements HelpCache {
  constructor(
    private readonly redis: RedisKV,
    private readonly prefix = "hm:ai",
  ) {}

  async get(word: string) {
    const raw = await this.redis.get<string | WordHelp>(`${this.prefix}:${word}`);
    if (raw === null) return null;
    return typeof raw === "string" ? (JSON.parse(raw) as WordHelp) : raw;
  }

  async set(word: string, help: WordHelp, ttlSeconds: number) {
    await this.redis.set(`${this.prefix}:${word}`, JSON.stringify(help), { ex: ttlSeconds });
  }
}
