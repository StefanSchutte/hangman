import type { GameState } from "@/lib/engine";
import type { WordEntry } from "@/lib/words/types";
import type { GameSettings, ShownHint } from "./types";

/** Server-side game record. Holds the secret word: never send it to a client as-is. */
export interface StoredGame {
  id: string;
  playerId: string;
  /** Incremented on every write; used for compare-and-set. */
  version: number;
  settings: GameSettings;
  entry: WordEntry;
  state: GameState;
  revealedCategory: boolean;
  /** Clue/example/category hints revealed so far. */
  hintsShown?: ShownHint[];
  /** Mode-specific data. */
  meta?: GameMeta;
}

export interface GameMeta {
  /** Survival: the run this game belongs to, as it stood before this game. */
  run?: { id: string; streak: number; total: number };
  daily?: { date: string };
  duel?: { clue?: string; from?: string };
}

export interface GameStore {
  readonly kind: "memory" | "redis";
  create(game: StoredGame): Promise<void>;
  get(id: string): Promise<StoredGame | null>;
  /**
   * Writes `next` only if the stored version still equals `expectedVersion`.
   * Returns false on a version mismatch (someone else wrote first).
   */
  compareAndSet(id: string, expectedVersion: number, next: StoredGame): Promise<boolean>;
  recentWords(playerId: string): Promise<string[]>;
  pushRecent(playerId: string, word: string): Promise<void>;
  /** Reads a pointer set by claimRef (e.g. "this player's daily game"). */
  getRef(key: string): Promise<string | null>;
  /**
   * Atomically sets a pointer if it is not set yet. Returns whichever value won: `value`
   * if this call claimed it, otherwise the value an earlier call stored. The pointer lives for
   * `ttlSeconds` (default: the game TTL).
   */
  claimRef(key: string, value: string, ttlSeconds?: number): Promise<string>;
}

export const GAME_TTL_SECONDS = 60 * 60 * 24;
export const RECENT_WORDS = 50;

export class ConflictError extends Error {
  constructor(id: string) {
    super(`Game ${id} kept changing; giving up after retries`);
    this.name = "ConflictError";
  }
}

/**
 * Optimistic read-modify-write. `fn` returns the next record (or null for "no change").
 * Retries when another request updated the game in between.
 */
export async function mutateGame(
  store: GameStore,
  id: string,
  fn: (current: StoredGame) => StoredGame | null,
  retries = 3,
): Promise<{ before: StoredGame; after: StoredGame } | null> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const before = await store.get(id);
    if (!before) return null;
    const changed = fn(before);
    if (!changed) return { before, after: before };
    const after = { ...changed, version: before.version + 1 };
    if (await store.compareAndSet(id, before.version, after)) return { before, after };
  }
  throw new ConflictError(id);
}

// ------------------------------------------------------------------ memory

interface MemoryOptions {
  ttlSeconds?: number;
  maxGames?: number;
  now?: () => number;
}

/**
 * Single-process store for local development and tests. Not shared between serverless
 * instances, so production uses Redis (see getGameStore()).
 */
export class MemoryGameStore implements GameStore {
  readonly kind = "memory";
  private readonly games = new Map<string, { value: string; expiresAt: number }>();
  private readonly recent = new Map<string, string[]>();
  private readonly refs = new Map<string, { value: string; expiresAt: number }>();
  private readonly ttlMs: number;
  private readonly maxGames: number;
  private readonly now: () => number;

  constructor(options: MemoryOptions = {}) {
    this.ttlMs = (options.ttlSeconds ?? GAME_TTL_SECONDS) * 1000;
    this.maxGames = options.maxGames ?? 10_000;
    this.now = options.now ?? Date.now;
  }

  async create(game: StoredGame) {
    this.write(game);
    // Map keeps insertion order, so the first key is the oldest game.
    while (this.games.size > this.maxGames) this.games.delete(this.games.keys().next().value!);
  }

  async get(id: string) {
    return this.read(id);
  }

  async compareAndSet(id: string, expectedVersion: number, next: StoredGame) {
    // Check and write with no await in between, so no other request can interleave.
    const current = this.read(id);
    if (!current || current.version !== expectedVersion) return false;
    this.write(next);
    return true;
  }

  private read(id: string): StoredGame | null {
    const hit = this.games.get(id);
    if (!hit) return null;
    if (hit.expiresAt <= this.now()) {
      this.games.delete(id);
      return null;
    }
    // Stored as JSON so callers can never mutate the stored copy.
    return JSON.parse(hit.value) as StoredGame;
  }

  async recentWords(playerId: string) {
    return [...(this.recent.get(playerId) ?? [])];
  }

  async pushRecent(playerId: string, word: string) {
    const list = [word, ...(this.recent.get(playerId) ?? []).filter((w) => w !== word)];
    this.recent.set(playerId, list.slice(0, RECENT_WORDS));
  }

  async getRef(key: string) {
    return this.readRef(key);
  }

  async claimRef(key: string, value: string, ttlSeconds?: number) {
    // Synchronous check-then-set (no await), like compareAndSet.
    const existing = this.readRef(key);
    if (existing !== null) return existing;
    const ttlMs = ttlSeconds === undefined ? this.ttlMs : ttlSeconds * 1000;
    this.refs.set(key, { value, expiresAt: this.now() + ttlMs });
    while (this.refs.size > this.maxGames) this.refs.delete(this.refs.keys().next().value!);
    return value;
  }

  private readRef(key: string): string | null {
    const hit = this.refs.get(key);
    if (!hit || hit.expiresAt <= this.now()) return null;
    return hit.value;
  }

  private write(game: StoredGame) {
    this.games.set(game.id, { value: JSON.stringify(game), expiresAt: this.now() + this.ttlMs });
  }
}

// ------------------------------------------------------------------ redis

/** The subset of the Upstash Redis client this store uses (easy to fake in tests). */
export interface RedisLike {
  get<T = unknown>(key: string): Promise<T | null>;
  set(
    key: string,
    value: string,
    opts: { ex: number } | { ex: number; nx: true },
  ): Promise<unknown>;
  eval<TArgs extends unknown[], TData = unknown>(
    script: string,
    keys: string[],
    args: TArgs,
  ): Promise<TData>;
  lrange<T = unknown>(key: string, start: number, end: number): Promise<T[]>;
  lrem(key: string, count: number, value: string): Promise<unknown>;
  lpush(key: string, ...values: string[]): Promise<unknown>;
  ltrim(key: string, start: number, end: number): Promise<unknown>;
  expire(key: string, seconds: number): Promise<unknown>;
}

/**
 * Atomic compare-and-set on the stored JSON's "version" field.
 * Returns 1 on write, 0 on version mismatch, -1 when the key is gone.
 */
export const CAS_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if not current then return -1 end
if cjson.decode(current)['version'] ~= tonumber(ARGV[1]) then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'EX', tonumber(ARGV[3]))
return 1
`;

export class RedisGameStore implements GameStore {
  readonly kind = "redis";

  constructor(
    private readonly redis: RedisLike,
    private readonly ttlSeconds = GAME_TTL_SECONDS,
    private readonly prefix = "hm",
  ) {}

  private gameKey(id: string) {
    return `${this.prefix}:game:${id}`;
  }

  private recentKey(playerId: string) {
    return `${this.prefix}:recent:${playerId}`;
  }

  private refKey(key: string) {
    return `${this.prefix}:ref:${key}`;
  }

  async create(game: StoredGame) {
    await this.redis.set(this.gameKey(game.id), JSON.stringify(game), { ex: this.ttlSeconds });
  }

  async get(id: string) {
    const raw = await this.redis.get<string>(this.gameKey(id));
    if (raw === null) return null;
    return (typeof raw === "string" ? JSON.parse(raw) : raw) as StoredGame;
  }

  async compareAndSet(id: string, expectedVersion: number, next: StoredGame) {
    const result = await this.redis.eval<[number, string, number], number>(
      CAS_SCRIPT,
      [this.gameKey(id)],
      [expectedVersion, JSON.stringify(next), this.ttlSeconds],
    );
    return Number(result) === 1;
  }

  async recentWords(playerId: string) {
    return this.redis.lrange<string>(this.recentKey(playerId), 0, RECENT_WORDS - 1);
  }

  async pushRecent(playerId: string, word: string) {
    const key = this.recentKey(playerId);
    await this.redis.lrem(key, 0, word);
    await this.redis.lpush(key, word);
    await this.redis.ltrim(key, 0, RECENT_WORDS - 1);
    await this.redis.expire(key, 60 * 60 * 24 * 30);
  }

  async getRef(key: string) {
    const value = await this.redis.get<string>(this.refKey(key));
    return value === null ? null : String(value);
  }

  async claimRef(key: string, value: string, ttlSeconds = this.ttlSeconds) {
    // SET NX is atomic: exactly one concurrent caller wins.
    const ok = await this.redis.set(this.refKey(key), value, { ex: ttlSeconds, nx: true });
    if (ok === "OK") return value;
    return (await this.getRef(key)) ?? value;
  }
}
