/** Shapes shared by the player API and the browser. */
import type { AchievementId, Profile, Stats } from "./progress";

export interface AchievementView {
  id: AchievementId;
  title: string;
  description: string;
  unlockedAt: number | null;
}

export interface LevelView {
  level: number;
  /** XP where this level started. */
  current: number;
  /** XP needed for the next level. */
  next: number;
}

export interface ProfileView {
  kind: "guest" | "account";
  nickname: string | null;
  xp: number;
  level: LevelView;
  stats: Stats;
  daily: Profile["daily"];
  recentWords: Profile["recentWords"];
  achievements: AchievementView[];
}

/** Sent with the move that finishes a game. */
export interface ProgressSummary {
  xpGained: number;
  xp: number;
  level: LevelView;
  leveledUp: boolean;
  unlocked: AchievementView[];
}

export const BOARD_NAMES = ["daily", "xp", "survival"] as const;
export type BoardName = (typeof BOARD_NAMES)[number];

export interface LeaderboardView {
  board: BoardName;
  title: string;
  date: string | null;
  entries: { rank: number; nickname: string; score: number; level: number; isMe: boolean }[];
  me: { rank: number; score: number } | null;
  /** The viewer has no nickname yet, so they can't appear on boards. */
  needsNickname: boolean;
}

export interface MeResponse {
  profile: ProfileView;
  account: { email: string; name: string } | null;
}
