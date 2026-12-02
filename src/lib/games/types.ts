/**
 * Types shared by the game API and the browser. Nothing here contains the secret word
 * while a game is in progress.
 */
import type { Difficulty, GuessOutcome, PublicGameView, ScoreBreakdown } from "@/lib/engine";
import type { CefrLevel } from "@/lib/words/difficulty";
import type { Category, WordSource } from "@/lib/words/types";

export interface GameSettings {
  difficulty: Difficulty;
  category?: Category;
  source: WordSource;
}

export interface GameResult {
  word: string;
  score: ScoreBreakdown;
  cefr?: CefrLevel;
  /** Which provider produced the word: "curated", "datamuse", "wordnik". */
  wordSource?: string;
}

export interface GameDTO {
  id: string;
  settings: GameSettings;
  view: PublicGameView;
  /** Revealed by the first hint, or once the game ends. */
  category: Category | null;
  freeHints: number;
  result: GameResult | null;
}

export type Hint = { kind: "category"; category: Category } | { kind: "letter"; letter: string };

export interface MoveResponse {
  game: GameDTO;
  outcome: GuessOutcome;
}

export interface HintResponse {
  game: GameDTO;
  hint: Hint | null;
}

export type ApiErrorCode =
  "bad_request" | "not_found" | "conflict" | "rate_limited" | "forbidden" | "unavailable";

export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string };
}
