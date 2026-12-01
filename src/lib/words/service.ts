import { CircuitBreaker } from "@/lib/resilience/circuit-breaker";
import type { BuiltBank } from "./bank-builder";
import { DatamuseProvider } from "./datamuse-provider";
import { FallbackWordProvider, type FallbackEvent } from "./fallback-provider";
import { StaticWordProvider } from "./static-provider";
import type { ProviderOptions, WordEntry, WordProvider, WordRequest, WordSource } from "./types";
import { WordnikProvider } from "./wordnik-provider";

export interface WordServiceConfig {
  bank: BuiltBank;
  wordnikApiKey?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  onFallback?: (e: FallbackEvent) => void;
}

export interface WordService {
  getWord(request: WordRequest, source: WordSource, options?: ProviderOptions): Promise<WordEntry>;
  readonly providers: readonly string[];
}

/**
 * Wires providers into chains:
 *   curated -> [curated bank]
 *   live    -> [Datamuse, Wordnik (if key), curated bank]   (bank is the safety net)
 *   mixed   -> live or curated, 50/50 per round
 */
export function createWordService(config: WordServiceConfig): WordService {
  const curated = new StaticWordProvider(config.bank.entries, "curated");
  const live: WordProvider[] = [
    new DatamuseProvider({ fetch: config.fetch, bands: config.bank.bands }),
  ];
  if (config.wordnikApiKey) {
    live.push(
      new WordnikProvider(config.wordnikApiKey, { fetch: config.fetch, bands: config.bank.bands }),
    );
  }

  const link = (provider: WordProvider) => ({
    provider,
    breaker: new CircuitBreaker(provider.id, { failureThreshold: 3, cooldownMs: 60_000 }),
  });
  const liveChain = new FallbackWordProvider([...live.map(link), link(curated)], {
    timeoutMs: config.timeoutMs,
    onFallback: config.onFallback,
  });

  return {
    providers: [...live.map((p) => p.id), curated.id],
    async getWord(request, source, options = {}) {
      const random = options.random ?? Math.random;
      const useLive = source === "live" || (source === "mixed" && random() < 0.5);
      return useLive ? liveChain.getWord(request, options) : curated.getWord(request, options);
    },
  };
}
