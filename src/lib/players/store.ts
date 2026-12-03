import { CAS_SCRIPT } from "@/lib/games/store";
import { newProfile, type Profile } from "./progress";

/** Profiles are kept for a year after their last change; active players never expire. */
export const PROFILE_TTL_SECONDS = 60 * 60 * 24 * 365;
/** Daily boards are only interesting for about a week. */
export const DAILY_BOARD_TTL_SECONDS = 60 * 60 * 24 * 8;

export type Board = "xp" | "survival" | `daily:${string}`;

export interface BoardEntry {
  id: string;
  score: number;
}

export interface ProfileStore {
  get(id: string): Promise<Profile | null>;
  /**
   * Read-modify-write with optimistic concurrency (two tabs finishing games at once must not
   * lose a result). `fn` receives the profile, or a fresh one if none exists yet.
   */
  update(id: string, fn: (p: Profile) => Profile, now?: number): Promise<Profile>;
  delete(id: string): Promise<void>;
  /**
   * Atomically reads and deletes a profile (Redis GETDEL). Exactly one caller gets it, so a
   * guest profile can be merged into an account once, however many requests race.
   */
  take(id: string): Promise<Profile | null>;
  /** Puts back a profile that was taken but could not be used (best effort). */
  restore(profile: Profile): Promise<void>;
  /** Sets a member's score (mode "set") or raises it only if higher (mode "max"). */
  setScore(board: Board, id: string, score: number, mode: "set" | "max"): Promise<void>;
  removeScore(board: Board, id: string): Promise<void>;
  /** Highest scores first. */
  top(board: Board, count: number): Promise<BoardEntry[]>;
  /** 0-based rank (highest first) and score, or null if not on the board. */
  rank(board: Board, id: string): Promise<{ rank: number; score: number } | null>;
}

// ------------------------------------------------------------------ memory

export class MemoryProfileStore implements ProfileStore {
  private readonly profiles = new Map<string, string>();
  private readonly boards = new Map<string, Map<string, number>>();

  async get(id: string) {
    const raw = this.profiles.get(id);
    return raw ? (JSON.parse(raw) as Profile) : null;
  }

  async update(id: string, fn: (p: Profile) => Profile, now = Date.now()) {
    // Synchronous read-modify-write: nothing can interleave in one process.
    const raw = this.profiles.get(id);
    const current = raw ? (JSON.parse(raw) as Profile) : newProfile(id, now);
    const next = { ...fn(current), id, version: current.version + 1 };
    this.profiles.set(id, JSON.stringify(next));
    return next;
  }

  async delete(id: string) {
    this.profiles.delete(id);
  }

  async take(id: string) {
    const raw = this.profiles.get(id);
    this.profiles.delete(id);
    return raw ? (JSON.parse(raw) as Profile) : null;
  }

  async restore(profile: Profile) {
    if (!this.profiles.has(profile.id)) this.profiles.set(profile.id, JSON.stringify(profile));
  }

  async setScore(board: Board, id: string, score: number, mode: "set" | "max") {
    const b = this.boards.get(board) ?? new Map<string, number>();
    this.boards.set(board, b);
    if (mode === "set" || score > (b.get(id) ?? -Infinity)) b.set(id, score);
  }

  async removeScore(board: Board, id: string) {
    this.boards.get(board)?.delete(id);
  }

  async top(board: Board, count: number) {
    return this.sorted(board)
      .slice(0, count)
      .map(([id, score]) => ({ id, score }));
  }

  async rank(board: Board, id: string) {
    const i = this.sorted(board).findIndex(([member]) => member === id);
    return i < 0 ? null : { rank: i, score: this.boards.get(board)!.get(id)! };
  }

  private sorted(board: Board) {
    // Ties: Redis orders equal scores by member name, descending, for ZREVRANGE.
    return [...(this.boards.get(board) ?? new Map<string, number>()).entries()].sort(
      (a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1),
    );
  }
}

// ------------------------------------------------------------------ redis

/** The Redis commands this store needs (Upstash's client provides them). */
export interface ProfileRedis {
  get<T = unknown>(key: string): Promise<T | null>;
  set(key: string, value: string, opts: { ex: number }): Promise<unknown>;
  del(...keys: string[]): Promise<unknown>;
  getdel<T = unknown>(key: string): Promise<T | null>;
  eval<TArgs extends unknown[], TData = unknown>(
    script: string,
    keys: string[],
    args: TArgs,
  ): Promise<TData>;
  zadd(key: string, ...args: unknown[]): Promise<unknown>;
  zrem(key: string, ...members: string[]): Promise<unknown>;
  zrange(
    key: string,
    start: number,
    stop: number,
    opts: { rev: true; withScores: true },
  ): Promise<unknown[]>;
  zrevrank(key: string, member: string): Promise<number | null>;
  zscore(key: string, member: string): Promise<number | string | null>;
  expire(key: string, seconds: number): Promise<unknown>;
}

export class RedisProfileStore implements ProfileStore {
  constructor(
    private readonly redis: ProfileRedis,
    private readonly prefix = "hm",
  ) {}

  private key(id: string) {
    return `${this.prefix}:profile:${id}`;
  }

  private boardKey(board: Board) {
    return `${this.prefix}:lb:${board}`;
  }

  async get(id: string) {
    const raw = await this.redis.get<string | Profile>(this.key(id));
    if (raw === null) return null;
    return typeof raw === "string" ? (JSON.parse(raw) as Profile) : raw;
  }

  async update(id: string, fn: (p: Profile) => Profile, now = Date.now()) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const existing = await this.get(id);
      const current = existing ?? newProfile(id, now);
      const next = { ...fn(current), id, version: current.version + 1 };
      if (!existing) {
        // First write: SET NX semantics via the CAS script's "missing key" result.
        const created = await this.redis.eval<[string, number], number>(
          CREATE_SCRIPT,
          [this.key(id)],
          [JSON.stringify(next), PROFILE_TTL_SECONDS],
        );
        if (Number(created) === 1) return next;
        continue;
      }
      const ok = await this.redis.eval<[number, string, number], number>(
        CAS_SCRIPT,
        [this.key(id)],
        [current.version, JSON.stringify(next), PROFILE_TTL_SECONDS],
      );
      if (Number(ok) === 1) return next;
    }
    throw new Error(`Profile ${id} kept changing; giving up`);
  }

  async delete(id: string) {
    await this.redis.del(this.key(id));
  }

  async take(id: string) {
    const raw = await this.redis.getdel<string | Profile>(this.key(id));
    if (raw === null) return null;
    return typeof raw === "string" ? (JSON.parse(raw) as Profile) : raw;
  }

  async restore(profile: Profile) {
    await this.redis.eval<[string, number], number>(
      CREATE_SCRIPT,
      [this.key(profile.id)],
      [JSON.stringify(profile), PROFILE_TTL_SECONDS],
    );
  }

  async setScore(board: Board, id: string, score: number, mode: "set" | "max") {
    const key = this.boardKey(board);
    if (mode === "max") await this.redis.zadd(key, { gt: true }, { score, member: id });
    else await this.redis.zadd(key, { score, member: id });
    if (board.startsWith("daily:")) await this.redis.expire(key, DAILY_BOARD_TTL_SECONDS);
  }

  async removeScore(board: Board, id: string) {
    await this.redis.zrem(this.boardKey(board), id);
  }

  async top(board: Board, count: number) {
    const flat = await this.redis.zrange(this.boardKey(board), 0, count - 1, {
      rev: true,
      withScores: true,
    });
    const entries: BoardEntry[] = [];
    for (let i = 0; i + 1 < flat.length; i += 2) {
      entries.push({ id: String(flat[i]), score: Number(flat[i + 1]) });
    }
    return entries;
  }

  async rank(board: Board, id: string) {
    const key = this.boardKey(board);
    const [rank, score] = await Promise.all([
      this.redis.zrevrank(key, id),
      this.redis.zscore(key, id),
    ]);
    return rank === null || score === null ? null : { rank, score: Number(score) };
  }
}

/** Creates the profile only if the key does not exist yet. 1 = created, 0 = already there. */
export const CREATE_SCRIPT = `
if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
redis.call('SET', KEYS[1], ARGV[1], 'EX', tonumber(ARGV[2]))
return 1
`;
