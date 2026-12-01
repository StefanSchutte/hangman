import { CircuitBreaker, withTimeout } from "@/lib/resilience/circuit-breaker";
import type { ProviderOptions, WordEntry, WordProvider, WordRequest } from "./types";

export interface ChainLink {
  provider: WordProvider;
  breaker: CircuitBreaker;
}

export interface FallbackEvent {
  provider: string;
  error: unknown;
}

/**
 * Tries each provider in order, each behind its own circuit breaker and timeout.
 * The last link should be a provider that cannot fail (the curated bank).
 */
export class FallbackWordProvider implements WordProvider {
  readonly id = "fallback";

  constructor(
    private readonly chain: readonly ChainLink[],
    private readonly options: { timeoutMs?: number; onFallback?: (e: FallbackEvent) => void } = {},
  ) {}

  async getWord(request: WordRequest, options: ProviderOptions = {}): Promise<WordEntry> {
    const errors: unknown[] = [];
    for (const { provider, breaker } of this.chain) {
      if (provider.supports && !provider.supports(request)) continue;
      try {
        return await breaker.run(() =>
          withTimeout(
            (signal) => provider.getWord(request, { ...options, signal }),
            this.options.timeoutMs ?? 2500,
            options.signal,
          ),
        );
      } catch (error) {
        errors.push(error);
        this.options.onFallback?.({ provider: provider.id, error });
      }
    }
    throw new AggregateError(errors, "Every word provider failed");
  }
}
