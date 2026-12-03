/**
 * Types shared by the game API and the browser. Nothing here contains the secret word
 * while a game is in progress.
 */
import type { Difficulty, GuessOutcome, PublicGameView, ScoreBreakdown } from "@/lib/engine";
import type { CefrLevel } from "@/lib/words/difficulty";
import type { Category, WordSource } from "@/lib/words/types";
import type { ProgressSummary } from "@/lib/players/types";
import type { GameMode } from "./modes";

export interface GameSettings {
  mode: GameMode;
  difficulty: Difficulty;
  category?: Category;
  source: WordSource;
}

/** Body of POST /api/games. Which fields apply depends on the mode. */
export type StartRequest =
  | {
      mode: "classic" | "timed";
      difficulty: Difficulty;
      category?: Category;
      source?: WordSource;
    }
  | {
      mode: "survival";
      source?: WordSource;
      /** Id of the won survival game this one continues; omit to start a new run. */
      continueFrom?: string;
    }
  | { mode: "daily" }
  | { mode: "duel"; token: string };

export interface SurvivalRun {
  /** Words won in this run so far (including this one, once won). */
  streak: number;
  /** Points scored in this run so far (including this one, once won). */
  total: number;
  /** True once a word is lost. */
  over: boolean;
}

/** Body of POST /api/duels. */
export interface DuelRequest {
  word: string;
  difficulty?: Difficulty;
  clue?: string;
  from?: string;
}

export interface DuelCreated {
  token: string;
  path: string;
  /** Echoed back (normalised) so the creator can check what they sent. */
  word: string;
  expiresAt: number;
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
  /** Clue and example hints revealed so far, in order. */
  hints: ShownHint[];
  result: GameResult | null;
  survival?: SurvivalRun;
  daily?: { date: string; number: number };
  duel?: { clue?: string; from?: string };
}

/**
 * Hints come in order: category (not for duels), an AI clue, an example sentence with the
 * word blanked out, then letters. Clue and example fall back to the dictionary without AI.
 */
export type Hint =
  | { kind: "category"; category: Category }
  | { kind: "clue"; text: string; source: string }
  | { kind: "example"; text: string; source: string }
  | { kind: "letter"; letter: string };

/** Hints that stay on screen (everything except letters, which show in the word). */
export type ShownHint = Exclude<Hint, { kind: "letter" }>;

/** POST /api/games/:id/explain, allowed once the round is over. */
export interface ExplainResponse {
  help: { explanation: string; example?: string; source: string } | null;
}

export interface MoveResponse {
  game: GameDTO;
  outcome: GuessOutcome;
  /** XP and achievements, on the move that finished the game. */
  progress?: ProgressSummary | null;
}

export interface HintResponse {
  game: GameDTO;
  hint: Hint | null;
  progress?: ProgressSummary | null;
}

export type ApiErrorCode =
  | "bad_request"
  | "invalid_duel"
  | "already_played"
  | "not_found"
  | "conflict"
  | "rate_limited"
  | "forbidden"
  | "unavailable";

export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string };
}
