import { describe, expect, it, vi } from "vitest";
import { CircuitBreaker } from "@/lib/resilience/circuit-breaker";
import { DatamuseProvider } from "@/lib/words/datamuse-provider";
import { FallbackWordProvider } from "@/lib/words/fallback-provider";
import { createWordService } from "@/lib/words/service";
import { StaticWordProvider } from "@/lib/words/static-provider";
import type { WordEntry, WordProvider } from "@/lib/words/types";
import { WordnikProvider } from "@/lib/words/wordnik-provider";

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

// house scores 30 and habit 36 (frequency-only), so both are "easy" under these bands.
const BANDS = { easy: 40, medium: 55, hard: 70 };

describe("StaticWordProvider", () => {
  const provider = new StaticWordProvider(
    [
      { word: "cat", difficulty: "easy", category: "animals" },
      { word: "dog", difficulty: "easy", category: "animals" },
      { word: "pie", difficulty: "easy", category: "food" },
      { word: "zebu", difficulty: "expert", category: "animals" },
      { word: "quiche", difficulty: "hard", category: "food" },
    ],
    "curated",
  );

  it("filters by difficulty and category and tags the source", async () => {
    const w = await provider.getWord({ difficulty: "easy", category: "food" });
    expect(w).toMatchObject({ word: "pie", source: "curated" });
  });

  it("avoids excluded words while alternatives remain", async () => {
    const w = await provider.getWord(
      { difficulty: "easy", category: "animals", exclude: ["CAT"] },
      { random: () => 0 },
    );
    expect(w.word).toBe("dog");
  });

  it("falls back to repeats when everything was excluded", async () => {
    const w = await provider.getWord({ difficulty: "expert", exclude: ["zebu"] });
    expect(w.word).toBe("zebu");
  });

  it("widens to the nearest level when a category has none at this level", async () => {
    const w = await provider.getWord(
      { difficulty: "medium", category: "food" },
      { random: () => 0 },
    );
    expect(["pie", "quiche"]).toContain(w.word);
    const hard = await provider.getWord({ difficulty: "expert", category: "food" });
    expect(hard.word).toBe("quiche");
  });

  it("throws when nothing matches at all", async () => {
    await expect(new StaticWordProvider([]).getWord({ difficulty: "hard" })).rejects.toThrow(
      /No words/,
    );
  });
});

describe("DatamuseProvider", () => {
  const sample = [
    { word: "house", tags: ["n", "f:236"] },
    { word: "Paris", tags: ["n", "prop", "f:80"] },
    { word: "hello", tags: ["f:50"] }, // no part of speech
    { word: "hxzzq", tags: ["n", "f:0.0001"] }, // too rare
    { word: "fuck", tags: ["v", "f:20"] },
    { word: "habit", tags: ["n", "f:30"] },
  ];

  it("returns a scored, safe word in the requested band", async () => {
    const fetch = vi.fn<(url: string) => Promise<Response>>(() => json(sample));
    const p = new DatamuseProvider({
      fetch: fetch as unknown as typeof globalThis.fetch,
      bands: BANDS,
    });
    const w = await p.getWord({ difficulty: "easy" }, { random: () => 0 });
    expect(["house", "habit"]).toContain(w.word);
    expect(w.source).toBe("datamuse");
    expect(w.difficulty).toBe("easy");
    expect(fetch.mock.calls[0]![0]).toMatch(/sp=a\?\?\?&md=fp/);
  });

  it("does not serve category requests", () => {
    expect(new DatamuseProvider().supports({ difficulty: "easy", category: "food" })).toBe(false);
    expect(new DatamuseProvider().supports({ difficulty: "easy" })).toBe(true);
  });

  it("retries other patterns and then gives up", async () => {
    const fetch = vi.fn(() => json([]));
    const p = new DatamuseProvider({ fetch: fetch as unknown as typeof globalThis.fetch });
    await expect(p.getWord({ difficulty: "hard" })).rejects.toThrow(/no hard words/);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("throws on HTTP errors and malformed bodies", async () => {
    const bad = new DatamuseProvider({ fetch: (() => json({}, 503)) as unknown as typeof fetch });
    await expect(bad.getWord({ difficulty: "easy" })).rejects.toThrow(/503/);
    const odd = new DatamuseProvider({
      fetch: (() => json({ nope: 1 })) as unknown as typeof fetch,
    });
    await expect(odd.getWord({ difficulty: "easy" })).rejects.toThrow(/Unexpected/);
  });
});

describe("WordnikProvider", () => {
  it("filters proper nouns, unsafe and excluded words", async () => {
    const fetch = vi.fn<(url: string) => Promise<Response>>(() =>
      json([{ word: "London" }, { word: "shit" }, { word: "lantern" }, { word: "meadow" }]),
    );
    const p = new WordnikProvider("key", { fetch: fetch as unknown as typeof globalThis.fetch });
    const w = await p.getWord({ difficulty: "medium", exclude: ["lantern"] });
    expect(w).toMatchObject({ word: "meadow", difficulty: "medium", source: "wordnik" });
    const url = String(fetch.mock.calls[0]![0]);
    expect(url).toContain("api_key=key");
    expect(url).toContain("minCorpusCount=5000");
  });

  it("throws when nothing usable comes back or on errors", async () => {
    const empty = new WordnikProvider("k", {
      fetch: (() => json([{ word: "Paris" }])) as unknown as typeof fetch,
    });
    await expect(empty.getWord({ difficulty: "easy" })).rejects.toThrow(/no usable/);
    const down = new WordnikProvider("k", {
      fetch: (() => json({}, 401)) as unknown as typeof fetch,
    });
    await expect(down.getWord({ difficulty: "easy" })).rejects.toThrow(/401/);
    const odd = new WordnikProvider("k", { fetch: (() => json({})) as unknown as typeof fetch });
    await expect(odd.getWord({ difficulty: "easy" })).rejects.toThrow(/Unexpected/);
    expect(odd.supports({ difficulty: "easy", category: "food" })).toBe(false);
  });
});

describe("FallbackWordProvider", () => {
  const entry: WordEntry = {
    word: "safe",
    difficulty: "easy",
    category: "general",
    source: "bank",
  };
  const bank: WordProvider = { id: "bank", getWord: async () => entry };
  const broken: WordProvider = {
    id: "broken",
    getWord: async () => Promise.reject(new Error("down")),
  };
  const link = (provider: WordProvider) => ({ provider, breaker: new CircuitBreaker(provider.id) });

  it("falls through failures to the next provider and reports them", async () => {
    const onFallback = vi.fn();
    const chain = new FallbackWordProvider([link(broken), link(bank)], { onFallback });
    await expect(chain.getWord({ difficulty: "easy" })).resolves.toBe(entry);
    expect(onFallback).toHaveBeenCalledWith(expect.objectContaining({ provider: "broken" }));
  });

  it("skips providers that don't support the request", async () => {
    const picky: WordProvider = { ...broken, supports: () => false };
    const onFallback = vi.fn();
    const chain = new FallbackWordProvider([link(picky), link(bank)], { onFallback });
    await chain.getWord({ difficulty: "easy" });
    expect(onFallback).not.toHaveBeenCalled();
  });

  it("times out slow providers", async () => {
    const slow: WordProvider = { id: "slow", getWord: () => new Promise(() => {}) };
    const chain = new FallbackWordProvider([link(slow), link(bank)], { timeoutMs: 10 });
    await expect(chain.getWord({ difficulty: "easy" })).resolves.toBe(entry);
  });

  it("stops calling a provider once its circuit opens", async () => {
    const getWord = vi.fn(() => Promise.reject(new Error("down")));
    const flaky = { id: "flaky", getWord };
    const chain = new FallbackWordProvider([
      { provider: flaky, breaker: new CircuitBreaker("flaky", { failureThreshold: 2 }) },
      link(bank),
    ]);
    for (let i = 0; i < 5; i++) await chain.getWord({ difficulty: "easy" });
    expect(getWord).toHaveBeenCalledTimes(2);
  });

  it("throws an AggregateError when every provider fails", async () => {
    const chain = new FallbackWordProvider([link(broken)]);
    await expect(chain.getWord({ difficulty: "easy" })).rejects.toBeInstanceOf(AggregateError);
  });
});

describe("createWordService", () => {
  const bank = {
    bands: BANDS,
    entries: [
      { word: "apple", difficulty: "easy", category: "food", source: "curated" },
    ] as WordEntry[],
  };

  it("serves curated words without touching the network", async () => {
    const fetch = vi.fn();
    const svc = createWordService({ bank, fetch: fetch as unknown as typeof globalThis.fetch });
    const w = await svc.getWord({ difficulty: "easy" }, "curated");
    expect(w.source).toBe("curated");
    expect(fetch).not.toHaveBeenCalled();
    expect(svc.providers).toEqual(["datamuse", "curated"]);
  });

  it("uses live sources first and falls back to the bank when they fail", async () => {
    const fetch = vi.fn(() => json({}, 500));
    const svc = createWordService({
      bank,
      wordnikApiKey: "k",
      fetch: fetch as unknown as typeof globalThis.fetch,
    });
    expect(svc.providers).toEqual(["datamuse", "wordnik", "curated"]);
    const w = await svc.getWord({ difficulty: "easy" }, "live");
    expect(w.word).toBe("apple");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("mixed mode picks live or curated per round", async () => {
    const fetch = vi.fn(() => json([{ word: "house", tags: ["n", "f:236"] }]));
    const svc = createWordService({ bank, fetch: fetch as unknown as typeof globalThis.fetch });
    const curated = await svc.getWord({ difficulty: "easy" }, "mixed", { random: () => 0.9 });
    expect(curated.source).toBe("curated");
    const live = await svc.getWord({ difficulty: "easy" }, "mixed", { random: () => 0.1 });
    expect(live.source).toBe("datamuse");
  });
});
