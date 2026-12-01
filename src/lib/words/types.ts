import type { Difficulty } from "@/lib/engine/config";
import type { CefrLevel } from "./difficulty";

/** Player-facing categories. "general" collects everything without a clear theme. */
export const CATEGORIES = [
  "animals",
  "food",
  "nature",
  "body",
  "people",
  "home",
  "things",
  "places",
  "travel",
  "work",
  "school",
  "hobbies",
  "feelings",
  "science",
  "actions",
  "qualities",
  "general",
] as const;
export type Category = (typeof CATEGORIES)[number];

export function isCategory(value: unknown): value is Category {
  return typeof value === "string" && (CATEGORIES as readonly string[]).includes(value);
}

export const WORD_SOURCES = ["curated", "live", "mixed"] as const;
export type WordSource = (typeof WORD_SOURCES)[number];

export function isWordSource(value: unknown): value is WordSource {
  return typeof value === "string" && (WORD_SOURCES as readonly string[]).includes(value);
}

export interface WordEntry {
  word: string;
  difficulty: Difficulty;
  category: Category;
  cefr?: CefrLevel;
  zipf?: number;
  score?: number;
  /** Provider id that produced the word, e.g. "curated", "datamuse". */
  source?: string;
}

export interface WordRequest {
  difficulty: Difficulty;
  category?: Category;
  /** Words to avoid, e.g. the player's recent rounds. */
  exclude?: readonly string[];
}

export interface ProviderOptions {
  random?: () => number;
  signal?: AbortSignal;
}

/**
 * A source of game words: the curated CEFR bank, or live Datamuse/Wordnik lookups.
 * Providers throw on failure; the fallback chain decides what to try next.
 */
export interface WordProvider {
  readonly id: string;
  /** Whether this provider can serve the request at all (e.g. live sources can't do categories). */
  supports?(request: WordRequest): boolean;
  getWord(request: WordRequest, options?: ProviderOptions): Promise<WordEntry>;
}
