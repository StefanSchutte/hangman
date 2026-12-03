export interface RateLimitResult {
  ok: boolean;
  /** Seconds until the caller may retry (0 when ok). */
  retryAfter: number;
}

export interface RateLimiter {
  limit(key: string): Promise<RateLimitResult>;
}

export interface RateRule {
  /** Max requests per window. */
  max: number;
  windowSeconds: number;
}

/** Limits used by the game API. Keys are "<rule>:<player or ip>". */
export const RATE_RULES = {
  /** New games per player. */
  createPerPlayer: { max: 30, windowSeconds: 60 },
  /** New games per IP (covers cookie-less scripts). */
  createPerIp: { max: 60, windowSeconds: 60 },
  /** Guesses, solves and hints per player. */
  movePerPlayer: { max: 180, windowSeconds: 60 },
  /** Hints and explanations per player (they may call an AI). */
  aiPerPlayer: { max: 20, windowSeconds: 60 },
  /** Nickname changes per player. */
  profilePerPlayer: { max: 10, windowSeconds: 60 },
  /** Duel links created per IP. */
  duelPerIp: { max: 20, windowSeconds: 60 },
} satisfies Record<string, RateRule>;

/**
 * Sliding-log limiter for one process (dev/tests). Production uses Upstash's sliding
 * window, which is shared by every serverless instance.
 */
export class MemoryRateLimiter implements RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly rule: RateRule,
    private readonly now: () => number = Date.now,
  ) {}

  async limit(key: string): Promise<RateLimitResult> {
    const now = this.now();
    const windowMs = this.rule.windowSeconds * 1000;
    const recent = (this.hits.get(key) ?? []).filter((t) => t > now - windowMs);
    if (recent.length >= this.rule.max) {
      this.hits.set(key, recent);
      return {
        ok: false,
        retryAfter: Math.max(1, Math.ceil((recent[0]! + windowMs - now) / 1000)),
      };
    }
    recent.push(now);
    this.hits.set(key, recent);
    // Keep memory bounded if many distinct keys show up.
    if (this.hits.size > 50_000) this.hits.delete(this.hits.keys().next().value!);
    return { ok: true, retryAfter: 0 };
  }
}
