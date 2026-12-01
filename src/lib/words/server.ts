import "server-only";
import { cacheLife } from "next/cache";
import { getWordBank } from "./bank";
import { lookupDefinition, type Definition } from "./definitions";
import { createWordService, type WordService } from "./service";

let service: WordService | null = null;

/** Process-wide word service (breaker state is shared across requests on a warm instance). */
export function getWordService(): WordService {
  service ??= createWordService({
    bank: getWordBank(),
    wordnikApiKey: process.env.WORDNIK_API_KEY || undefined,
    onFallback: ({ provider, error }) =>
      console.warn(`[words] ${provider} failed, falling back:`, (error as Error)?.message ?? error),
  });
  return service;
}

/** Definitions rarely change, so cache each lookup for weeks across requests. */
export async function getDefinition(word: string): Promise<Definition | null> {
  "use cache";
  cacheLife("weeks");
  return lookupDefinition(word, { signal: AbortSignal.timeout(4000) });
}
