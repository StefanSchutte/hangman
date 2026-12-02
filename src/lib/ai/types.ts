import type { Difficulty } from "@/lib/engine/config";
import type { CefrLevel } from "@/lib/words/difficulty";
import type { Category } from "@/lib/words/types";

/** What the game needs to help with a word. */
export interface HelpContext {
  /** Lowercase target word or phrase. */
  word: string;
  difficulty: Difficulty;
  category?: Category;
  cefr?: CefrLevel;
}

/**
 * Teaching content for one word. `clue` and `example` are shown mid-game, so they never
 * contain the word (see maskTarget); `explanation` is only shown once the round is over.
 */
export interface WordHelp {
  clue: string;
  /** A sentence with the word replaced by BLANK. */
  example?: string;
  explanation: string;
  /** Who wrote it: "gemini", "groq" or "dictionary". */
  source: string;
}

/** A source of WordHelp. Throws on failure; the help service decides what to try next. */
export interface HelpProvider {
  readonly id: string;
  generate(ctx: HelpContext, options?: { signal?: AbortSignal }): Promise<WordHelp>;
}

export const BLANK = "_____";
