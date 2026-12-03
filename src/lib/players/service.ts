import { z } from "zod";
import { isCleanText } from "@/lib/words/safety";
import {
  ACHIEVEMENTS,
  applyResult,
  levelFor,
  mergeProfiles,
  newProfile,
  type AchievementId,
  type FinishedGame,
  type Profile,
} from "./progress";
import type { Board, ProfileStore } from "./store";
import type {
  AchievementView,
  BoardName,
  LeaderboardView,
  ProfileView,
  ProgressSummary,
} from "./types";

/** Guests are keyed by their browser's anonymous id, accounts by their user id. */
export const guestProfileId = (playerId: string) => `g:${playerId}`;
export const userProfileId = (userId: string) => `u:${userId}`;

export const Nickname = z
  .string()
  .trim()
  .transform((s) => s.replace(/\s+/g, " "))
  .pipe(
    z
      .string()
      .min(3, "At least 3 characters")
      .max(20, "At most 20 characters")
      .regex(/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u, "Letters, numbers, spaces, dots, - and _ only")
      .refine((s) => isCleanText(s.replace(/[._-]/g, " ")), "Please pick a friendlier name"),
  );

const BOARD_TITLES: Record<BoardName, string> = {
  daily: "Today's daily",
  xp: "All-time XP",
  survival: "Best survival run",
};

function achievementView(id: AchievementId, unlockedAt: number | null): AchievementView {
  return { id, ...ACHIEVEMENTS[id], unlockedAt };
}

export function toProfileView(p: Profile, kind: ProfileView["kind"]): ProfileView {
  return {
    kind,
    nickname: p.nickname,
    xp: p.xp,
    level: levelFor(p.xp),
    stats: p.stats,
    daily: p.daily,
    recentWords: p.recentWords,
    achievements: (Object.keys(ACHIEVEMENTS) as AchievementId[]).map((id) =>
      achievementView(id, p.achievements[id] ?? null),
    ),
  };
}

export interface PlayerServiceDeps {
  store: ProfileStore;
  now?: () => number;
  /** Today's daily date (UTC), for the daily board. */
  today: () => string;
}

/**
 * Stats, XP, achievements and leaderboards for guests and accounts alike. Only players who
 * chose a nickname appear on leaderboards, so nobody is listed without opting in.
 */
export class PlayerService {
  private readonly store: ProfileStore;
  private readonly now: () => number;
  private readonly today: () => string;

  constructor(deps: PlayerServiceDeps) {
    this.store = deps.store;
    this.now = deps.now ?? Date.now;
    this.today = deps.today;
  }

  async record(profileId: string, game: FinishedGame): Promise<ProgressSummary> {
    let update: ReturnType<typeof applyResult> | null = null;
    let before = 1;
    const profile = await this.store.update(
      profileId,
      (p) => {
        // Inside the compare-and-set loop, so "before" matches the version actually updated.
        before = levelFor(p.xp).level;
        update = applyResult(p, game, this.now());
        return update.profile;
      },
      this.now(),
    );
    const u = update as unknown as ReturnType<typeof applyResult>;
    await this.syncBoards(profile, game.dailyDate && u.dailyScore !== null ? game.dailyDate : null);
    const level = levelFor(profile.xp);
    return {
      xpGained: u.xpGained,
      xp: profile.xp,
      level,
      leveledUp: level.level > before,
      unlocked: u.unlocked.map((id) => achievementView(id, profile.achievements[id] ?? null)),
    };
  }

  async view(profileId: string, kind: ProfileView["kind"]): Promise<ProfileView> {
    const p = (await this.store.get(profileId)) ?? newProfile(profileId, this.now());
    return toProfileView(p, kind);
  }

  async setNickname(profileId: string, raw: string): Promise<ProfileView> {
    const nickname = Nickname.parse(raw);
    const p = await this.store.update(profileId, (x) => ({ ...x, nickname }), this.now());
    await this.syncBoards(p, p.daily.lastDate);
    return toProfileView(p, profileId.startsWith("u:") ? "account" : "guest");
  }

  /** A guest signed in: fold their progress into the account and retire the guest profile. */
  async merge(fromId: string, intoId: string): Promise<ProfileView> {
    if (fromId === intoId) return this.view(intoId, "account");
    // Take the guest profile atomically: of any number of racing merge requests, exactly one
    // gets it, so guest XP can never be added twice.
    const from = await this.store.take(fromId);
    if (!from) return this.view(intoId, "account");
    let merged;
    try {
      merged = await this.store.update(
        intoId,
        (into) => mergeProfiles(into, from, this.now()),
        this.now(),
      );
    } catch (err) {
      await this.store.restore(from).catch(() => {});
      throw err;
    }
    for (const board of ["xp", "survival", `daily:${this.today()}`] as Board[]) {
      await this.store.removeScore(board, fromId);
    }
    await this.syncBoards(merged, merged.daily.lastDate);
    return toProfileView(merged, "account");
  }

  async leaderboard(name: BoardName, viewerId: string, count = 20): Promise<LeaderboardView> {
    const date = this.today();
    const board: Board = name === "daily" ? `daily:${date}` : name;
    const [top, me, viewer] = await Promise.all([
      this.store.top(board, count),
      this.store.rank(board, viewerId),
      this.store.get(viewerId),
    ]);
    const profiles = await Promise.all(top.map((e) => this.store.get(e.id)));
    return {
      board: name,
      title: BOARD_TITLES[name],
      date: name === "daily" ? date : null,
      entries: top.map((e, i) => {
        const p = profiles[i];
        return {
          rank: i + 1,
          nickname: p?.nickname ?? "Player",
          score: e.score,
          level: levelFor(p?.xp ?? 0).level,
          isMe: e.id === viewerId,
        };
      }),
      me: me ? { rank: me.rank + 1, score: me.score } : null,
      needsNickname: !viewer?.nickname,
    };
  }

  /** Puts a nicknamed profile's current numbers on the boards. */
  private async syncBoards(p: Profile, dailyDate: string | null) {
    if (!p.nickname) return;
    // XP only grows, so "max" keeps a slower concurrent write from lowering the board score.
    await this.store.setScore("xp", p.id, p.xp, "max");
    if (p.stats.bestSurvival > 0) {
      await this.store.setScore("survival", p.id, p.stats.bestSurvival, "max");
    }
    if (dailyDate && dailyDate === this.today() && p.daily.lastDate === dailyDate) {
      await this.store.setScore(`daily:${dailyDate}`, p.id, p.daily.lastScore ?? 0, "set");
    }
  }
}
