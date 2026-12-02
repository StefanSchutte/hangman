import { describe, expect, it } from "vitest";
import { createGame } from "@/lib/engine";
import { MemoryRateLimiter } from "@/lib/games/rate-limit";
import {
  CAS_SCRIPT,
  ConflictError,
  MemoryGameStore,
  RECENT_WORDS,
  RedisGameStore,
  mutateGame,
  type GameStore,
  type RedisLike,
  type StoredGame,
} from "@/lib/games/store";

function game(id: string, version = 1): StoredGame {
  return {
    id,
    playerId: "p1",
    version,
    settings: { mode: "classic", difficulty: "easy", source: "curated" },
    entry: { word: "apple", difficulty: "easy", category: "food" },
    state: createGame("apple", "easy", { now: 0 }),
    revealedCategory: false,
  };
}

/** Minimal in-memory stand-in for Upstash Redis that runs the CAS script's logic. */
class FakeRedis implements RedisLike {
  data = new Map<string, unknown>();
  ttl = new Map<string, number>();
  async get<T>(key: string) {
    return (this.data.get(key) ?? null) as T | null;
  }
  async set(key: string, value: string, opts: { ex: number; nx?: true }) {
    if (opts.nx && this.data.has(key)) return null;
    this.data.set(key, value);
    this.ttl.set(key, opts.ex);
    return "OK";
  }
  async eval<TArgs extends unknown[], TData>(script: string, keys: string[], args: TArgs) {
    expect(script).toBe(CAS_SCRIPT);
    const [expected, next, ex] = args as unknown as [number, string, number];
    const current = this.data.get(keys[0]!) as string | undefined;
    if (!current) return -1 as TData;
    if (JSON.parse(current).version !== expected) return 0 as TData;
    await this.set(keys[0]!, next, { ex });
    return 1 as TData;
  }
  async lrange<T>(key: string, start: number, end: number) {
    return ((this.data.get(key) as string[]) ?? []).slice(start, end + 1) as T[];
  }
  async lrem(key: string, _count: number, value: string) {
    this.data.set(
      key,
      ((this.data.get(key) as string[]) ?? []).filter((v) => v !== value),
    );
    return 1;
  }
  async lpush(key: string, ...values: string[]) {
    this.data.set(key, [...values.reverse(), ...((this.data.get(key) as string[]) ?? [])]);
    return 1;
  }
  async ltrim(key: string, start: number, end: number) {
    this.data.set(key, ((this.data.get(key) as string[]) ?? []).slice(start, end + 1));
    return "OK";
  }
  async expire(key: string, seconds: number) {
    this.ttl.set(key, seconds);
    return 1;
  }
}

const stores: [string, () => GameStore][] = [
  ["MemoryGameStore", () => new MemoryGameStore()],
  ["RedisGameStore", () => new RedisGameStore(new FakeRedis())],
];

describe.each(stores)("%s", (_name, make) => {
  it("creates and reads games, returning copies", async () => {
    const store = make();
    await store.create(game("g1"));
    const read = await store.get("g1");
    expect(read).toEqual(game("g1"));
    read!.state = createGame("pear", "easy");
    expect((await store.get("g1"))!.state.word).toBe("APPLE");
    expect(await store.get("missing")).toBeNull();
  });

  it("compare-and-set only writes when the version matches", async () => {
    const store = make();
    await store.create(game("g1"));
    expect(await store.compareAndSet("g1", 2, game("g1", 3))).toBe(false);
    expect(await store.compareAndSet("g1", 1, game("g1", 2))).toBe(true);
    expect((await store.get("g1"))!.version).toBe(2);
    expect(await store.compareAndSet("nope", 1, game("nope", 2))).toBe(false);
  });

  it("keeps a de-duplicated, capped list of recent words", async () => {
    const store = make();
    for (let i = 0; i < RECENT_WORDS + 5; i++) await store.pushRecent("p1", `w${i}`);
    await store.pushRecent("p1", "w50");
    const recent = await store.recentWords("p1");
    expect(recent).toHaveLength(RECENT_WORDS);
    expect(recent[0]).toBe("w50");
    expect(recent.filter((w) => w === "w50")).toHaveLength(1);
    expect(await store.recentWords("nobody")).toEqual([]);
  });

  it("claims a pointer once; later claims get the first value", async () => {
    const store = make();
    expect(await store.getRef("daily:p1")).toBeNull();
    const [a, b] = await Promise.all([
      store.claimRef("daily:p1", "g1"),
      store.claimRef("daily:p1", "g2"),
    ]);
    expect(a).toBe("g1");
    expect(b).toBe("g1");
    expect(await store.getRef("daily:p1")).toBe("g1");
  });

  it("lets a pointer outlive the default TTL when asked", async () => {
    let t = 0;
    const store = new MemoryGameStore({ ttlSeconds: 10, now: () => t });
    await store.claimRef("short", "a");
    await store.claimRef("long", "b", 100);
    t = 50_000;
    expect(await store.getRef("short")).toBeNull();
    expect(await store.getRef("long")).toBe("b");
    const redis = new FakeRedis();
    await new RedisGameStore(redis, 10, "t").claimRef("k", "v", 100);
    expect(redis.ttl.get("t:ref:k")).toBe(100);
  });
});

describe("MemoryGameStore limits", () => {
  it("expires games after the TTL", async () => {
    let t = 0;
    const store = new MemoryGameStore({ ttlSeconds: 10, now: () => t });
    await store.create(game("g1"));
    t = 9_999;
    expect(await store.get("g1")).not.toBeNull();
    t = 10_000;
    expect(await store.get("g1")).toBeNull();
  });

  it("evicts the oldest games beyond the cap", async () => {
    const store = new MemoryGameStore({ maxGames: 2 });
    await store.create(game("a"));
    await store.create(game("b"));
    await store.create(game("c"));
    expect(await store.get("a")).toBeNull();
    expect(await store.get("c")).not.toBeNull();
  });
});

describe("RedisGameStore", () => {
  it("sets TTLs and accepts already-deserialised values", async () => {
    const redis = new FakeRedis();
    const store = new RedisGameStore(redis, 99, "t");
    await store.create(game("g1"));
    expect(redis.ttl.get("t:game:g1")).toBe(99);
    // Upstash auto-parses JSON values; the store must cope with objects too.
    redis.data.set("t:game:g2", game("g2"));
    expect((await store.get("g2"))!.id).toBe("g2");
    await store.pushRecent("p", "w");
    expect(redis.ttl.get("t:recent:p")).toBe(60 * 60 * 24 * 30);
  });
});

describe("mutateGame", () => {
  it("applies a change and bumps the version", async () => {
    const store = new MemoryGameStore();
    await store.create(game("g1"));
    const r = await mutateGame(store, "g1", (g) => ({ ...g, revealedCategory: true }));
    expect(r!.after.version).toBe(2);
    expect((await store.get("g1"))!.revealedCategory).toBe(true);
  });

  it("returns the unchanged game when fn returns null, and null for unknown ids", async () => {
    const store = new MemoryGameStore();
    await store.create(game("g1"));
    const r = await mutateGame(store, "g1", () => null);
    expect(r!.after).toBe(r!.before);
    expect(await mutateGame(store, "missing", (g) => g)).toBeNull();
  });

  it("retries on conflicts and eventually gives up", async () => {
    const store = new MemoryGameStore();
    await store.create(game("g1"));
    let calls = 0;
    // A concurrent writer bumps the version once, between our read and write.
    const r = await mutateGame(store, "g1", (g) => {
      if (calls++ === 0)
        void store.compareAndSet("g1", g.version, { ...g, version: g.version + 1 });
      return { ...g, revealedCategory: true };
    });
    expect(calls).toBe(2);
    expect(r!.after.version).toBe(3);

    const alwaysConflicting: GameStore = { ...store, kind: "memory" } as GameStore;
    alwaysConflicting.get = (id) => store.get(id);
    alwaysConflicting.compareAndSet = async () => false;
    await expect(mutateGame(alwaysConflicting, "g1", (g) => g, 2)).rejects.toBeInstanceOf(
      ConflictError,
    );
  });
});

describe("MemoryRateLimiter", () => {
  it("allows up to max per window, then reports when to retry", async () => {
    let t = 0;
    const rl = new MemoryRateLimiter({ max: 2, windowSeconds: 10 }, () => t);
    expect((await rl.limit("k")).ok).toBe(true);
    t = 1000;
    expect((await rl.limit("k")).ok).toBe(true);
    t = 2000;
    expect(await rl.limit("k")).toEqual({ ok: false, retryAfter: 8 });
    expect((await rl.limit("other")).ok).toBe(true);
    t = 10_001;
    expect((await rl.limit("k")).ok).toBe(true);
  });
});
