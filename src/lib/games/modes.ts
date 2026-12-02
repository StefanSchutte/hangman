import type { Difficulty } from "@/lib/engine/config";

/**
 * Game modes:
 * - classic:  pick a level, category and word source; play as long as you like.
 * - timed:    classic with a server-enforced clock per word.
 * - survival: one run of words that get harder with every win; one loss ends the run.
 * - daily:    the same word for everyone each (UTC) day; one attempt per player.
 * - duel:     a friend's own word, carried in an encrypted link.
 */
export const GAME_MODES = ["classic", "timed", "survival", "daily", "duel"] as const;
export type GameMode = (typeof GAME_MODES)[number];

export function isGameMode(value: unknown): value is GameMode {
  return typeof value === "string" && (GAME_MODES as readonly string[]).includes(value);
}

export const MODE_INFO: Record<GameMode, { label: string; description: string }> = {
  classic: { label: "Classic", description: "Your level, your categories, no clock." },
  timed: { label: "Timed", description: "Beat the clock on every word." },
  survival: { label: "Survival", description: "Words get harder with each win. One loss ends it." },
  daily: { label: "Daily", description: "One word for everyone today. One attempt." },
  duel: { label: "Duel", description: "Send a friend your own word in a secret link." },
};

/** Seconds per word in timed mode. Harder words are longer, so they get a little more. */
export const TIME_LIMIT_SECONDS: Record<Difficulty, number> = {
  easy: 75,
  medium: 90,
  hard: 105,
  expert: 120,
};

/** Survival ramps the level with the streak (wins so far in the run). */
export function survivalDifficulty(streak: number): Difficulty {
  if (streak >= 10) return "expert";
  if (streak >= 6) return "hard";
  if (streak >= 3) return "medium";
  return "easy";
}

/** The daily challenge uses medium words: fair for everyone, still a puzzle. */
export const DAILY_DIFFICULTY: Difficulty = "medium";

/** Daily challenges are numbered from launch day (#1). */
const DAILY_EPOCH = Date.UTC(2026, 11, 1);
const DAY_MS = 86_400_000;

/** The UTC calendar day, e.g. "2026-12-02". Everyone shares the same daily word per day. */
export function dailyDate(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function dailyNumber(date: string): number {
  return Math.floor((Date.parse(`${date}T00:00:00Z`) - DAILY_EPOCH) / DAY_MS) + 1;
}

/** Milliseconds until the next daily word. */
export function msUntilNextDaily(now: number): number {
  return DAY_MS - (now % DAY_MS);
}
