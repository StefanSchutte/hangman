import { describe, expect, it, vi } from "vitest";
import { MemoryGameStore } from "@/lib/games/store";
import { GameService, finishedSummary } from "@/lib/games/service";
import { appHosts } from "@/lib/auth/options";
import {
  applyResult,
  levelFor,
  mergeDaily,
  mergeProfiles,
  newProfile,
  xpFor,
  type FinishedGame,
} from "@/lib/players/progress";
import { Nickname, PlayerService, guestProfileId } from "@/lib/players/service";
import {
  CREATE_SCRIPT,
  MemoryProfileStore,
  RedisProfileStore,
  type ProfileRedis,
} from "@/lib/players/store";
import { CAS_SCRIPT } from "@/lib/games/store";

const T = Date.UTC(2026, 11, 3, 12);

function game(overrides: Partial<FinishedGame> = {}): FinishedGame {
  return {
    mode: "classic",
    difficulty: "medium",
    won: true,
    score: 300,
    word: "APPLE",
    wrongLetters: ["Z"],
    misses: 1,
    hintsUsed: 0,
    durationMs: 45_000,
    timeLeftMs: null,
    survivalStreak: null,
    dailyDate: null,
    ...overrides,
  };
}

describe("progress rules", () => {
  it("counts a win: stats, streak, distribution, missed letters, XP, recent words", () => {
    const { profile, xpGained, unlocked } = applyResult(newProfile("g:1", T), game(), T);
    expect(profile.stats).toMatchObject({ played: 1, won: 1, currentStreak: 1, bestStreak: 1 });
    expect(profile.stats.byDifficulty.medium).toEqual({ played: 1, won: 1 });
    expect(profile.stats.missDistribution[1]).toBe(1);
    expect(profile.stats.missedLetters).toEqual({ Z: 1 });
    expect(xpGained).toBe(300);
    expect(profile.recentWords[0]).toMatchObject({ word: "APPLE", won: true });
    expect(unlocked).toEqual(["first_win"]);
  });

  it("losses reset the streak and earn a little XP; duels earn none", () => {
    let p = applyResult(newProfile("g:1", T), game(), T).profile;
    const lost = applyResult(p, game({ won: false, score: 0 }), T);
    expect(lost.profile.stats.currentStreak).toBe(0);
    expect(lost.profile.stats.bestStreak).toBe(1);
    expect(lost.xpGained).toBe(10);
    expect(xpFor(game({ mode: "duel" }))).toBe(0);
    p = lost.profile;
    expect(p.stats.missDistribution.reduce((a, b) => a + b)).toBe(1); // only wins counted
  });

  it("unlocks achievements once, from the game and the running totals", () => {
    let p = newProfile("g:1", T);
    const first = applyResult(
      p,
      game({ difficulty: "expert", misses: 0, wrongLetters: [], durationMs: 15_000 }),
      T,
    );
    expect(first.unlocked.sort()).toEqual(
      ["first_win", "flawless", "lexicographer", "speedster", "unaided"].sort(),
    );
    p = first.profile;
    for (let i = 0; i < 4; i++) p = applyResult(p, game(), T).profile;
    expect(p.achievements.on_a_roll).toBe(T);
    expect(applyResult(p, game(), T).unlocked).toEqual([]);

    const timed = applyResult(newProfile("g:2", T), game({ mode: "timed", timeLeftMs: 5_000 }), T);
    expect(timed.unlocked).toContain("photo_finish");
    const duel = applyResult(newProfile("g:3", T), game({ mode: "duel", durationMs: 1 }), T);
    expect(duel.unlocked).toEqual(["first_win", "duelist"]);
    const run = applyResult(
      newProfile("g:4", T),
      game({ mode: "survival", survivalStreak: 10 }),
      T,
    );
    expect(run.unlocked).toEqual(expect.arrayContaining(["survivor", "unhangable"]));
    expect(run.profile.stats.bestSurvival).toBe(10);
  });

  it("counts only the first daily per day, and tracks the daily streak", () => {
    let p = newProfile("g:1", T);
    const d1 = applyResult(p, game({ dailyDate: "2026-12-01" }), T);
    expect(d1.dailyScore).toBe(300);
    const again = applyResult(d1.profile, game({ dailyDate: "2026-12-01", score: 999 }), T);
    expect(again.dailyScore).toBeNull();
    expect(again.xpGained).toBe(0);
    p = applyResult(
      again.profile,
      game({ dailyDate: "2026-12-02", won: false, score: 0 }),
      T,
    ).profile;
    const d3 = applyResult(p, game({ dailyDate: "2026-12-03" }), T);
    expect(d3.profile.daily).toMatchObject({ streak: 3, lastDate: "2026-12-03", lastScore: 300 });
    expect(d3.unlocked).toContain("regular");
    const gap = applyResult(d3.profile, game({ dailyDate: "2026-12-05" }), T);
    expect(gap.profile.daily.streak).toBe(1);
  });

  it("levels follow 100 × triangular numbers", () => {
    expect([0, 99, 100, 299, 300, 1000].map((xp) => levelFor(xp).level)).toEqual([
      1, 1, 2, 2, 3, 5,
    ]);
    expect(levelFor(150)).toEqual({ level: 2, current: 100, next: 300 });
  });

  it("merges a guest into an account: sums, maxima, earliest achievements", () => {
    let guest = newProfile("g:1", T);
    guest = applyResult(guest, game({ survivalStreak: 4, mode: "survival" }), T + 10).profile;
    guest.nickname = "Guesty";
    let account = applyResult(newProfile("u:1", T), game({ won: false, score: 0 }), T).profile;
    account = { ...account, achievements: { first_win: T + 99 } };
    const merged = mergeProfiles(account, guest, T + 20);
    expect(merged.stats.played).toBe(2);
    expect(merged.stats.won).toBe(1);
    expect(merged.stats.bestSurvival).toBe(4);
    expect(merged.xp).toBe(account.xp + guest.xp);
    expect(merged.achievements.first_win).toBe(T + 10);
    expect(merged.nickname).toBe("Guesty");
    expect(merged.stats.currentStreak).toBe(1); // the guest played more recently

    // A brand-new account (created at sign-up, after the guest last played) keeps the streak.
    const fresh = mergeProfiles(newProfile("u:2", T + 1000), guest, T + 1000);
    expect(fresh.stats.currentStreak).toBe(1);
  });
});

describe("nicknames", () => {
  it("accepts friendly names and rejects the rest", () => {
    expect(Nickname.parse("  Word   Wizard ")).toBe("Word Wizard");
    expect(Nickname.parse("anna_k.99")).toBe("anna_k.99");
    for (const bad of ["ab", "x".repeat(21), "<script>", "_lead", "a bitch"]) {
      expect(Nickname.safeParse(bad).success, bad).toBe(false);
    }
  });
});

describe("PlayerService", () => {
  function setup() {
    const store = new MemoryProfileStore();
    return {
      store,
      players: new PlayerService({ store, now: () => T, today: () => "2026-12-03" }),
    };
  }

  it("records results and puts only nicknamed players on the boards", async () => {
    const { players } = setup();
    const summary = await players.record("g:anon", game({ score: 150 }));
    expect(summary).toMatchObject({ xpGained: 150, xp: 150, leveledUp: true });
    expect(summary.level.level).toBe(2);
    expect(summary.unlocked.map((a) => a.id)).toEqual(["first_win"]);
    let board = await players.leaderboard("xp", "g:anon");
    expect(board.entries).toEqual([]);
    expect(board.needsNickname).toBe(true);

    await players.setNickname("g:anon", "Anon Ann");
    board = await players.leaderboard("xp", "g:anon");
    expect(board.entries).toEqual([
      { rank: 1, nickname: "Anon Ann", score: 150, level: 2, isMe: true },
    ]);
    expect(board.me).toEqual({ rank: 1, score: 150 });
  });

  it("ranks daily, XP and survival boards", async () => {
    const { players } = setup();
    for (const [id, name, score, streak] of [
      ["g:a", "Alice", 500, 3],
      ["g:b", "Bob", 900, 7],
    ] as const) {
      await players.setNickname(id, name);
      await players.record(id, game({ score, dailyDate: "2026-12-03" }));
      await players.record(id, game({ mode: "survival", survivalStreak: streak }));
    }
    const daily = await players.leaderboard("daily", "g:a");
    expect(daily.entries.map((e) => [e.nickname, e.score])).toEqual([
      ["Bob", 900],
      ["Alice", 500],
    ]);
    expect(daily).toMatchObject({ date: "2026-12-03", me: { rank: 2, score: 500 } });
    expect((await players.leaderboard("survival", "g:a")).entries[0]).toMatchObject({
      nickname: "Bob",
      score: 7,
    });
    expect((await players.leaderboard("xp", "g:nobody")).me).toBeNull();
  });

  it("merges a guest into an account and retires the guest", async () => {
    const { players, store } = setup();
    await players.setNickname("g:1", "Guest One");
    await players.record("g:1", game({ score: 200 }));
    const view = await players.merge("g:1", "u:1");
    expect(view).toMatchObject({ kind: "account", nickname: "Guest One", xp: 200 });
    expect(await store.get("g:1")).toBeNull();
    const board = await players.leaderboard("xp", "u:1");
    expect(board.entries.map((e) => e.isMe)).toEqual([true]);
    // Merging again (or with nothing to merge) is harmless.
    expect((await players.merge("g:1", "u:1")).xp).toBe(200);
  });
});

describe("profile stores", () => {
  it("memory store creates on first update and keeps versions", async () => {
    const store = new MemoryProfileStore();
    expect(await store.get("g:1")).toBeNull();
    const a = await store.update("g:1", (p) => ({ ...p, xp: 5 }), T);
    const b = await store.update("g:1", (p) => ({ ...p, xp: p.xp + 5 }), T);
    expect([a.version, b.version, b.xp]).toEqual([2, 3, 10]);
    await store.setScore("survival", "g:1", 5, "max");
    await store.setScore("survival", "g:1", 3, "max");
    expect(await store.rank("survival", "g:1")).toEqual({ rank: 0, score: 5 });
  });

  it("Redis store: create-if-absent, compare-and-set, sorted-set boards", async () => {
    const data = new Map<string, string>();
    const zsets = new Map<string, Map<string, number>>();
    const calls: string[] = [];
    const redis: ProfileRedis = {
      get: async <T>(k: string) => (data.get(k) ?? null) as T | null,
      set: async (k, v) => data.set(k, v),
      del: async (...ks) => ks.forEach((k) => data.delete(k)),
      getdel: async <T>(k: string) => {
        const v = data.get(k) ?? null;
        data.delete(k);
        return v as T | null;
      },
      eval: async <A extends unknown[], R>(script: string, keys: string[], args: A) => {
        const [k] = keys as [string];
        if (script === CREATE_SCRIPT) {
          if (data.has(k)) return 0 as R;
          data.set(k, String(args[0]));
          return 1 as R;
        }
        expect(script).toBe(CAS_SCRIPT);
        const [expected, next] = args as unknown as [number, string];
        if (JSON.parse(data.get(k)!).version !== expected) return 0 as R;
        data.set(k, next);
        return 1 as R;
      },
      zadd: async (key, ...args) => {
        const z = zsets.get(key) ?? new Map<string, number>();
        zsets.set(key, z);
        const gt = args.length === 2;
        const { score, member } = args[args.length - 1] as { score: number; member: string };
        if (!gt || score > (z.get(member) ?? -Infinity)) z.set(member, score);
        calls.push(`zadd${gt ? ":gt" : ""}:${key}`);
      },
      zrem: async (key, ...m) => m.forEach((x) => zsets.get(key)?.delete(x)),
      zrange: async (key) =>
        [...(zsets.get(key) ?? new Map()).entries()]
          .sort((a, b) => b[1] - a[1])
          .flatMap(([m, s]) => [m, s]),
      zrevrank: async (key, m) => {
        const order = [...(zsets.get(key) ?? new Map()).entries()].sort((a, b) => b[1] - a[1]);
        const i = order.findIndex(([x]) => x === m);
        return i < 0 ? null : i;
      },
      zscore: async (key, m) => zsets.get(key)?.get(m) ?? null,
      expire: async (key) => calls.push(`expire:${key}`),
    };
    const store = new RedisProfileStore(redis, "t");
    await store.update("g:1", (p) => ({ ...p, xp: 1 }), T);
    const second = await store.update("g:1", (p) => ({ ...p, xp: p.xp + 1 }), T);
    expect(second).toMatchObject({ xp: 2, version: 3 });
    // An object (Upstash auto-parses JSON) reads back too.
    expect((await store.get("g:1"))?.xp).toBe(2);

    await store.setScore("survival", "g:1", 4, "max");
    await store.setScore("daily:2026-12-03", "g:1", 300, "set");
    expect(calls).toEqual([
      "zadd:gt:t:lb:survival",
      "zadd:t:lb:daily:2026-12-03",
      "expire:t:lb:daily:2026-12-03",
    ]);
    await store.setScore("xp", "g:2", 50, "set");
    await store.setScore("xp", "g:1", 80, "set");
    expect(await store.top("xp", 5)).toEqual([
      { id: "g:1", score: 80 },
      { id: "g:2", score: 50 },
    ]);
    expect(await store.rank("xp", "g:2")).toEqual({ rank: 1, score: 50 });
    await store.removeScore("xp", "g:2");
    expect(await store.rank("xp", "g:2")).toBeNull();
  });
});

describe("GameService → progress", () => {
  it("records each finished game exactly once, for the given profile", async () => {
    const onFinish = vi.fn(async () => null);
    const service = new GameService({
      store: new MemoryGameStore(),
      words: { getWord: async (r) => ({ word: "ox", difficulty: r.difficulty, category: "food" }) },
      dailyWord: () => ({ word: "ox", difficulty: "medium", category: "food" }),
      openDuel: () => null,
      onFinish,
    });
    const { id } = await service.start("p1", { mode: "classic", difficulty: "easy" });
    await service.guess("p1", id, "o", "u:42");
    expect(onFinish).not.toHaveBeenCalled();
    await Promise.all([
      service.guess("p1", id, "x", "u:42"),
      service.solve("p1", id, "ox", "u:42"),
    ]);
    expect(onFinish).toHaveBeenCalledTimes(1);
    const [stored, profileId] = onFinish.mock.calls[0] as unknown as [never, string];
    expect(profileId).toBe("u:42");
    expect(finishedSummary(stored)).toMatchObject({ won: true, word: "OX", misses: 0 });

    const other = await service.start("p1", { mode: "classic", difficulty: "easy" });
    for (const l of "abcdefgh") await service.guess("p1", other.id, l);
    expect(onFinish).toHaveBeenLastCalledWith(expect.anything(), guestProfileId("p1"));
  });

  it("returns the progress summary with the finishing move", async () => {
    const store = new MemoryProfileStore();
    const players = new PlayerService({ store, now: () => T, today: () => "2026-12-03" });
    const service = new GameService({
      store: new MemoryGameStore(),
      words: { getWord: async (r) => ({ word: "ox", difficulty: r.difficulty, category: "food" }) },
      dailyWord: () => ({ word: "ox", difficulty: "medium", category: "food" }),
      openDuel: () => null,
      onFinish: (g, pid) => players.record(pid, finishedSummary(g)),
    });
    const { id } = await service.start("p1", { mode: "classic", difficulty: "easy" });
    const res = await service.solve("p1", id, "ox");
    expect(res.progress?.unlocked.map((a) => a.id)).toContain("first_win");
    expect(res.progress?.xpGained).toBeGreaterThan(0);
    expect((await store.get("g:p1"))?.stats.won).toBe(1);
  });
});

describe("review fixes", () => {
  function setup() {
    const store = new MemoryProfileStore();
    return {
      store,
      players: new PlayerService({ store, now: () => T, today: () => "2026-12-03" }),
    };
  }

  it("parallel merges add a guest's XP exactly once", async () => {
    const { players, store } = setup();
    await players.record("g:1", game({ score: 100 }));
    const views = await Promise.all(Array.from({ length: 5 }, () => players.merge("g:1", "u:1")));
    expect(views.map((v) => v.xp)).toContain(100);
    expect((await store.get("u:1"))?.xp).toBe(100);
    expect(await store.get("g:1")).toBeNull();
  });

  it("can't farm the same day's daily XP through several guest profiles", async () => {
    const { players, store } = setup();
    for (const guest of ["g:a", "g:b", "g:c"]) {
      await players.record(guest, game({ score: 300, dailyDate: "2026-12-03" }));
      await players.merge(guest, "u:1");
    }
    const account = await store.get("u:1");
    expect(account?.xp).toBe(300);
    expect(account?.stats.played).toBe(3); // the games still count as played
  });

  it("merging continues a daily streak instead of resetting it", () => {
    const account = { lastDate: "2026-12-02", streak: 2, lastScore: 100, lastXp: 100 };
    const guest = { lastDate: "2026-12-03", streak: 1, lastScore: 200, lastXp: 200 };
    expect(mergeDaily(account, guest)).toMatchObject({
      lastDate: "2026-12-03",
      streak: 3,
      lastScore: 200,
    });
    // Same day: the account's counted daily stands; overlapping runs join.
    expect(mergeDaily({ ...guest, streak: 4 }, guest)).toMatchObject({ streak: 4, lastScore: 200 });
    // A gap breaks the streak.
    expect(mergeDaily({ ...account, lastDate: "2026-11-28" }, guest).streak).toBe(1);
    expect(mergeDaily({ lastDate: null, streak: 0, lastScore: null }, guest)).toEqual(guest);
  });

  it("duels don't feed streaks or skill achievements", () => {
    let p = newProfile("g:1", T);
    p = applyResult(p, game(), T).profile;
    const duel = applyResult(
      p,
      game({ mode: "duel", misses: 0, wrongLetters: [], difficulty: "expert", hintsUsed: 0 }),
      T,
    );
    expect(duel.profile.stats.currentStreak).toBe(1);
    expect(duel.profile.stats.duelsWon).toBe(1);
    expect(duel.unlocked).toEqual(["duelist"]);
    const lostDuel = applyResult(duel.profile, game({ mode: "duel", won: false, score: 0 }), T);
    expect(lostDuel.profile.stats.currentStreak).toBe(1);
  });

  it("the XP board only moves up, even if a stale write arrives late", async () => {
    const { store } = setup();
    await store.setScore("xp", "g:1", 500, "max");
    await store.setScore("xp", "g:1", 300, "max");
    expect(await store.rank("xp", "g:1")).toEqual({ rank: 0, score: 500 });
  });

  it("trusts only this app's hosts, never all of *.vercel.app", () => {
    const hosts = appHosts({
      NODE_ENV: "production",
      VERCEL_PROJECT_PRODUCTION_URL: "hangman-brown-mu.vercel.app",
      VERCEL_URL: "hangman-abc123-team.vercel.app",
      VERCEL_BRANCH_URL: "hangman-git-main-team.vercel.app",
    });
    expect(hosts).toEqual([
      "hangman-brown-mu.vercel.app",
      "hangman-git-main-team.vercel.app",
      "hangman-abc123-team.vercel.app",
    ]);
    expect(hosts.some((h) => h.includes("*"))).toBe(false);
    expect(appHosts({ NODE_ENV: "development" })).toContain("localhost:3000");
  });
});
