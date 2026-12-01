export const DIFFICULTIES = ["easy", "medium", "hard", "expert"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export interface DifficultyConfig {
  label: string;
  description: string;
  /** Wrong guesses allowed before the game is lost. */
  lives: number;
  /** Points awarded for a win before multipliers. */
  basePoints: number;
  /** Free hints per round; extra hints cost points. */
  freeHints: number;
  /** Fraction of basePoints deducted per paid hint. */
  hintCost: number;
}

export const DIFFICULTY_CONFIG: Record<Difficulty, DifficultyConfig> = {
  easy: {
    label: "Easy",
    description: "Everyday words, extra lives, free hints",
    lives: 8,
    basePoints: 100,
    freeHints: 2,
    hintCost: 0.1,
  },
  medium: {
    label: "Medium",
    description: "Common words with a twist",
    lives: 6,
    basePoints: 200,
    freeHints: 1,
    hintCost: 0.2,
  },
  hard: {
    label: "Hard",
    description: "Less common words, hints cost points",
    lives: 6,
    basePoints: 350,
    freeHints: 0,
    hintCost: 0.25,
  },
  expert: {
    label: "Expert",
    description: "Rare words, fewer lives, no free help",
    lives: 5,
    basePoints: 500,
    freeHints: 0,
    hintCost: 0.3,
  },
};

export function isDifficulty(value: unknown): value is Difficulty {
  return typeof value === "string" && (DIFFICULTIES as readonly string[]).includes(value);
}
