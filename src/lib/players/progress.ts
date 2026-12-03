import { DIFFICULTIES, type Difficulty } from "@/lib/engine/config";
import type { GameMode } from "@/lib/games/modes";

/**
 * Player progress: stats, XP and achievements. Pure functions over plain data, so the rules
 * are easy to test and the storage (Redis or memory) stays dumb.
 *
 * A profile belongs to a guest ("g:<browser id>") or an account ("u:<user id>"). Accounts are
 * optional: guests get everything, an account only carries it across devices.
 */

export const ACHIEVEMENTS = {
  first_win: { title: "First words", description: "Win your first game." },
  flawless: { title: "Flawless", description: "Win without a single miss." },
  speedster: { title: "Speedster", description: "Win in under 20 seconds." },
  unaided: { title: "Unaided", description: "Win on Hard or Expert without hints." },
  lexicographer: { title: "Lexicographer", description: "Win on Expert." },
  on_a_roll: { title: "On a roll", description: "Win 5 games in a row." },
  survivor: { title: "Survivor", description: "Reach a streak of 5 in Survival." },
  unhangable: { title: "Unhangable", description: "Reach a streak of 10 in Survival." },
  regular: { title: "Regular", description: "Play the daily word 3 days in a row." },
  duelist: { title: "Duelist", description: "Win a duel from a friend." },
  photo_finish: {
    title: "Photo finish",
    description: "Win a timed game with under 10 seconds left.",
  },
  collector: { title: "Word collector", description: "Win 50 games." },
} as const;
export type AchievementId = keyof typeof ACHIEVEMENTS;

/** Biggest number of misses tracked separately in the distribution; more go in the last bucket. */
export const MAX_MISS_BUCKET = 6;
export const RECENT_WORDS_KEPT = 30;

export interface Stats {
  played: number;
  won: number;
  currentStreak: number;
  bestStreak: number;
  bestSurvival: number;
  hintsUsed: number;
  totalScore: number;
  byDifficulty: Record<Difficulty, { played: number; won: number }>;
  /** Won games by number of misses: index 0..MAX_MISS_BUCKET (last = that many or more). */
  missDistribution: number[];
  /** Wrong letters guessed, all time. */
  missedLetters: Record<string, number>;
  /** Duel wins, kept apart: the duel's creator knows the word, so they don't feed streaks. */
  duelsWon?: number;
}

export interface Profile {
  id: string;
  /** Incremented on every write; used for compare-and-set in Redis. */
  version: number;
  nickname: string | null;
  xp: number;
  stats: Stats;
  achievements: Partial<Record<AchievementId, number>>;
  daily: {
    lastDate: string | null;
    streak: number;
    lastScore: number | null;
    /** XP the counted daily on lastDate earned (so a merge can't count that day twice). */
    lastXp?: number;
  };
  recentWords: { word: string; won: boolean; at: number }[];
  createdAt: number;
  updatedAt: number;
}

/** What the progress system needs to know about a finished game. */
export interface FinishedGame {
  mode: GameMode;
  difficulty: Difficulty;
  won: boolean;
  score: number;
  word: string;
  wrongLetters: readonly string[];
  /** Misses including wrong whole-word attempts. */
  misses: number;
  hintsUsed: number;
  durationMs: number;
  /** Timed mode: ms left on the clock when the game was won. */
  timeLeftMs: number | null;
  /** Survival: the run's streak after this game. */
  survivalStreak: number | null;
  /** Daily: the challenge date. */
  dailyDate: string | null;
}

export interface ProgressUpdate {
  profile: Profile;
  xpGained: number;
  unlocked: AchievementId[];
  /** Set when this game counts for the daily leaderboard. */
  dailyScore: number | null;
}

export function emptyStats(): Stats {
  return {
    played: 0,
    won: 0,
    currentStreak: 0,
    bestStreak: 0,
    bestSurvival: 0,
    hintsUsed: 0,
    totalScore: 0,
    byDifficulty: Object.fromEntries(
      DIFFICULTIES.map((d) => [d, { played: 0, won: 0 }]),
    ) as Stats["byDifficulty"],
    missDistribution: Array.from({ length: MAX_MISS_BUCKET + 1 }, () => 0),
    missedLetters: {},
    duelsWon: 0,
  };
}

export function newProfile(id: string, now: number): Profile {
  return {
    id,
    version: 1,
    nickname: null,
    xp: 0,
    stats: emptyStats(),
    achievements: {},
    daily: { lastDate: null, streak: 0, lastScore: null },
    recentWords: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** XP needed to reach a level: 0, 100, 300, 600, 1000, ... (100 × triangular numbers). */
export function xpForLevel(level: number): number {
  return 50 * level * (level - 1);
}

export function levelFor(xp: number): { level: number; current: number; next: number } {
  let level = 1;
  while (xp >= xpForLevel(level + 1)) level++;
  return { level, current: xpForLevel(level), next: xpForLevel(level + 1) };
}

/**
 * XP for a game. Wins earn their score; a loss still earns a little for showing up. Duels
 * earn nothing, because the creator picks the word and could farm points against themselves.
 */
export function xpFor(game: FinishedGame): number {
  if (game.mode === "duel") return 0;
  return game.won ? game.score : 10;
}

const previousDay = (date: string) =>
  new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** Applies one finished game to a profile. Never mutates its input. */
export function applyResult(current: Profile, game: FinishedGame, now: number): ProgressUpdate {
  const p: Profile = structuredClone(current);
  const s = p.stats;

  s.played++;
  s.byDifficulty[game.difficulty].played++;
  s.hintsUsed += game.hintsUsed;
  for (const l of game.wrongLetters) s.missedLetters[l] = (s.missedLetters[l] ?? 0) + 1;
  const isDuel = game.mode === "duel";
  if (game.won) {
    s.won++;
    s.byDifficulty[game.difficulty].won++;
    s.totalScore += game.score;
    s.missDistribution[Math.min(game.misses, MAX_MISS_BUCKET)]!++;
    if (isDuel) {
      s.duelsWon = (s.duelsWon ?? 0) + 1;
    } else {
      s.currentStreak++;
      s.bestStreak = Math.max(s.bestStreak, s.currentStreak);
    }
  } else if (!isDuel) {
    s.currentStreak = 0;
  }
  if (game.survivalStreak !== null) s.bestSurvival = Math.max(s.bestSurvival, game.survivalStreak);

  // The first finished daily per day counts (a second device can't improve it).
  let dailyScore: number | null = null;
  if (game.dailyDate && p.daily.lastDate !== game.dailyDate) {
    p.daily.streak = p.daily.lastDate === previousDay(game.dailyDate) ? p.daily.streak + 1 : 1;
    p.daily.lastDate = game.dailyDate;
    p.daily.lastScore = game.won ? game.score : 0;
    p.daily.lastXp = xpFor(game);
    dailyScore = p.daily.lastScore;
  }
  const countsForXp = !(game.dailyDate && dailyScore === null);
  const xpGained = countsForXp ? xpFor(game) : 0;
  p.xp += xpGained;

  p.recentWords = [{ word: game.word, won: game.won, at: now }, ...p.recentWords].slice(
    0,
    RECENT_WORDS_KEPT,
  );

  const earned: AchievementId[] = [];
  const check = (id: AchievementId, condition: boolean) => {
    if (condition && !p.achievements[id]) {
      p.achievements[id] = now;
      earned.push(id);
    }
  };
  check("first_win", game.won);
  // Skill achievements ignore duels: a player could duel themselves with a word they know.
  check("flawless", game.won && !isDuel && game.misses === 0);
  check("speedster", game.won && game.mode !== "duel" && game.durationMs < 20_000);
  check(
    "unaided",
    game.won &&
      !isDuel &&
      game.hintsUsed === 0 &&
      (game.difficulty === "hard" || game.difficulty === "expert"),
  );
  check("lexicographer", game.won && game.difficulty === "expert" && game.mode !== "duel");
  check("on_a_roll", s.currentStreak >= 5);
  check("survivor", (game.survivalStreak ?? 0) >= 5);
  check("unhangable", (game.survivalStreak ?? 0) >= 10);
  check("regular", p.daily.streak >= 3);
  check("duelist", game.won && game.mode === "duel");
  check("photo_finish", game.won && game.timeLeftMs !== null && game.timeLeftMs < 10_000);
  check("collector", s.won - (s.duelsWon ?? 0) >= 50);

  p.updatedAt = now;
  return { profile: p, xpGained, unlocked: earned, dailyScore };
}

/**
 * Folds a guest's progress into an account (when a guest signs in). Counters add up, bests
 * take the maximum, achievements keep the earliest unlock time.
 */
export function mergeProfiles(into: Profile, from: Profile, now: number): Profile {
  const p: Profile = structuredClone(into);
  const a = p.stats;
  const b = from.stats;
  a.played += b.played;
  a.won += b.won;
  a.hintsUsed += b.hintsUsed;
  a.totalScore += b.totalScore;
  a.bestStreak = Math.max(a.bestStreak, b.bestStreak);
  a.bestSurvival = Math.max(a.bestSurvival, b.bestSurvival);
  // The current streak belongs to whichever profile played most recently. (Not updatedAt: a
  // brand-new account is "updated" at merge time without having played anything.)
  const lastPlayed = (x: Profile) => x.recentWords[0]?.at ?? 0;
  a.currentStreak = lastPlayed(from) > lastPlayed(into) ? b.currentStreak : a.currentStreak;
  for (const d of DIFFICULTIES) {
    a.byDifficulty[d].played += b.byDifficulty[d].played;
    a.byDifficulty[d].won += b.byDifficulty[d].won;
  }
  a.missDistribution = a.missDistribution.map((n, i) => n + (b.missDistribution[i] ?? 0));
  for (const [l, n] of Object.entries(b.missedLetters))
    a.missedLetters[l] = (a.missedLetters[l] ?? 0) + n;

  a.duelsWon = (a.duelsWon ?? 0) + (b.duelsWon ?? 0);

  // Each day's daily earns XP once per player: if both profiles counted the same day, the
  // guest's daily XP is dropped (otherwise private windows could farm it).
  const sameDailyDay = from.daily.lastDate !== null && from.daily.lastDate === into.daily.lastDate;
  p.xp += from.xp - (sameDailyDay ? (from.daily.lastXp ?? 0) : 0);
  for (const [id, at] of Object.entries(from.achievements) as [AchievementId, number][]) {
    p.achievements[id] = Math.min(p.achievements[id] ?? at, at);
  }
  p.daily = mergeDaily(into.daily, from.daily);
  p.nickname ??= from.nickname;
  p.recentWords = [...into.recentWords, ...from.recentWords]
    .sort((x, y) => y.at - x.at)
    .slice(0, RECENT_WORDS_KEPT);
  p.updatedAt = now;
  return p;
}

const DAY_MS = 86_400_000;
const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;

/**
 * Combines two daily streaks. Each is a run of consecutive days ending on lastDate; if the
 * runs touch or overlap, they join into one longer streak. On the same day the account's
 * counted daily (score, XP) stands.
 */
export function mergeDaily(into: Profile["daily"], from: Profile["daily"]): Profile["daily"] {
  if (!from.lastDate) return { ...into };
  if (!into.lastDate) return { ...from };
  const run = (d: Profile["daily"]) => {
    const end = dayNumber(d.lastDate!);
    return { start: end - Math.max(1, d.streak) + 1, end };
  };
  const a = run(into);
  const b = run(from);
  const newer = b.end > a.end ? from : into;
  const [first, second] = a.start <= b.start ? [a, b] : [b, a];
  const joined = second.start <= first.end + 1;
  const end = Math.max(a.end, b.end);
  const streak = joined ? end - Math.min(a.start, b.start) + 1 : newer.streak;
  return { ...newer, streak };
}
