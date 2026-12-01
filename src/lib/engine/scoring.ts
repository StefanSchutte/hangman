import { DIFFICULTY_CONFIG } from "./config";
import { getStatus, livesLeft, type GameState } from "./game";

export interface ScoreBreakdown {
  base: number;
  livesBonus: number;
  speedBonus: number;
  hintPenalty: number;
  total: number;
}

/** Rounds faster than this get the full speed bonus. */
const FAST_MS = 30_000;
/** Rounds slower than this get no speed bonus. */
const SLOW_MS = 180_000;

/**
 * Score for a finished round. Lost or unfinished rounds score zero.
 * total = base + livesBonus (up to +100%) + speedBonus (up to +50%) - paid hints.
 */
export function scoreGame(state: GameState): ScoreBreakdown {
  const zero = { base: 0, livesBonus: 0, speedBonus: 0, hintPenalty: 0, total: 0 };
  if (getStatus(state) !== "won" || state.finishedAt === null) return zero;

  const cfg = DIFFICULTY_CONFIG[state.difficulty];
  const base = cfg.basePoints;
  const livesBonus = Math.round(base * (livesLeft(state) / state.maxLives));

  const elapsed = Math.max(0, state.finishedAt - state.startedAt);
  const speedRatio = 1 - Math.min(1, Math.max(0, (elapsed - FAST_MS) / (SLOW_MS - FAST_MS)));
  const speedBonus = Math.round(base * 0.5 * speedRatio);

  const paidHints = Math.max(0, state.hintsUsed - cfg.freeHints);
  const hintPenalty = Math.round(base * cfg.hintCost * paidHints);

  const total = Math.max(0, base + livesBonus + speedBonus - hintPenalty);
  return { base, livesBonus, speedBonus, hintPenalty, total };
}
