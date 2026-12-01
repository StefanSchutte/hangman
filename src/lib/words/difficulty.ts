import { DIFFICULTIES, type Difficulty } from "@/lib/engine/config";

export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type CefrLevel = (typeof CEFR_LEVELS)[number];

export function isCefrLevel(value: unknown): value is CefrLevel {
  return typeof value === "string" && (CEFR_LEVELS as readonly string[]).includes(value);
}

/**
 * Scores how hard a word is to guess in Hangman, from 0 (trivial) to 100 (brutal).
 *
 * Weights:
 *  - familiarity (55%): how likely a player is to know the word. Blends Zipf frequency
 *    (log10 occurrences per billion words, roughly 1-7) and the CEFR learner level when known.
 *  - rare letters (15%): J, Q, X, Z (and to a lesser degree K, V, W, Y) are guessed late.
 *  - distinct letters (18%): fewer distinct letters means fewer chances to hit.
 *  - length (12%): very short words give little to work with.
 */
export interface WordScoreInput {
  word: string;
  zipf?: number;
  cefr?: CefrLevel;
}

export interface WordScore {
  score: number;
  difficulty: Difficulty;
  factors: { familiarity: number; rareLetters: number; distinctLetters: number; length: number };
}

/** Upper (exclusive) score bound for each level; expert takes everything above hard. */
export type DifficultyBands = Record<Exclude<Difficulty, "expert">, number>;

/** Defaults; the word-bank build recalibrates these from real data (see bank-builder.ts). */
export const DEFAULT_BANDS: DifficultyBands = { easy: 34, medium: 43, hard: 54 };

const RARE = new Set(["J", "Q", "X", "Z"]);
const UNCOMMON = new Set(["K", "V", "W", "Y"]);
const UNKNOWN_FAMILIARITY = 0.6;

const clamp = (n: number) => Math.min(1, Math.max(0, n));

export function difficultyForScore(
  score: number,
  bands: DifficultyBands = DEFAULT_BANDS,
): Difficulty {
  if (score < bands.easy) return "easy";
  if (score < bands.medium) return "medium";
  if (score < bands.hard) return "hard";
  return "expert";
}

/**
 * 0 = everyone knows it, 1 = obscure. CEFR level is weighted above raw frequency because
 * frequency over-rates words common in print but not in everyday speech ("financial").
 */
export function familiarity(zipf?: number, cefr?: CefrLevel): number {
  const fromZipf = zipf === undefined ? undefined : clamp((7 - zipf) / 6);
  const fromCefr = cefr === undefined ? undefined : CEFR_LEVELS.indexOf(cefr) / 5;
  if (fromZipf !== undefined && fromCefr !== undefined) return 0.4 * fromZipf + 0.6 * fromCefr;
  return fromZipf ?? fromCefr ?? UNKNOWN_FAMILIARITY;
}

export function scoreWord(
  { word, zipf, cefr }: WordScoreInput,
  bands: DifficultyBands = DEFAULT_BANDS,
): WordScore {
  const letters = [...word.toUpperCase()].filter((c) => /[A-Z]/.test(c));
  const distinct = new Set(letters).size;

  const fam = familiarity(zipf, cefr);

  const rareWeight = letters.reduce(
    (sum, c) => sum + (RARE.has(c) ? 1 : UNCOMMON.has(c) ? 0.5 : 0),
    0,
  );
  const rareLetters = clamp(rareWeight / 2);
  const distinctLetters = clamp((8 - distinct) / 6);

  const n = letters.length;
  const length = n <= 4 ? 0.8 : n === 5 ? 0.5 : n <= 8 ? 0.3 : 0.4;

  const raw = 0.55 * fam + 0.15 * rareLetters + 0.18 * distinctLetters + 0.12 * length;
  const score = Math.round(raw * 100);

  return {
    score,
    difficulty: difficultyForScore(score, bands),
    factors: { familiarity: fam, rareLetters, distinctLetters, length },
  };
}

/** Share of the word bank that each level should get when calibrating bands. */
export const LEVEL_SHARES: Record<Difficulty, number> = {
  easy: 0.3,
  medium: 0.3,
  hard: 0.25,
  expert: 0.15,
};

/** Picks band cut-offs so that each level receives roughly its LEVEL_SHARES of the scores. */
export function calibrateBands(scores: readonly number[]): DifficultyBands {
  if (scores.length === 0) return DEFAULT_BANDS;
  const sorted = [...scores].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
  let cumulative = 0;
  const cut: number[] = [];
  for (const d of DIFFICULTIES.slice(0, 3)) {
    cumulative += LEVEL_SHARES[d];
    cut.push(at(cumulative));
  }
  // Keep bands strictly increasing even when many words share a score.
  const easy = cut[0]!;
  const medium = Math.max(cut[1]!, easy + 1);
  const hard = Math.max(cut[2]!, medium + 1);
  return { easy, medium, hard };
}
