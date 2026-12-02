import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_AI_DAILY_BUDGET,
  DEFAULT_GEMINI_MODEL,
  aiDailyBudget,
  aiProvidersFromEnv,
} from "@/lib/ai/config";
import { SYSTEM_PROMPT, extractJson, maskTarget, parseHelp, userPrompt } from "@/lib/ai/prompt";
import {
  AiHttpError,
  DictionaryHelpProvider,
  GeminiProvider,
  GroqProvider,
} from "@/lib/ai/providers";
import {
  AI_TTL_SECONDS,
  FALLBACK_TTL_SECONDS,
  MemoryHelpCache,
  RedisHelpCache,
  createWordHelpService,
  type HelpCache,
} from "@/lib/ai/service";
import { BLANK, type HelpContext, type HelpProvider, type WordHelp } from "@/lib/ai/types";

const ctx: HelpContext = { word: "apple", difficulty: "easy", category: "food", cefr: "A1" };
const reply = JSON.stringify({
  clue: "A round fruit that keeps the doctor away.",
  example: `She ate an ${BLANK} for lunch.`,
  explanation: "An apple is a round fruit with red or green skin.",
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("maskTarget", () => {
  it("hides the word and its inflections, but not words that merely contain it", () => {
    expect(maskTarget("Apples and an apple.", "apple")).toBe(`${BLANK} and an ${BLANK}.`);
    expect(maskTarget("She was baking; he baked.", "bake")).toBe(`She was ${BLANK}; he ${BLANK}.`);
    expect(maskTarget("He carries it; it was carried.", "carry")).toBe(
      `He ${BLANK} it; it was ${BLANK}.`,
    );
    expect(maskTarget("A pineapple is not one.", "apple")).toBe("A pineapple is not one.");
  });

  it("hides each long part of a phrase", () => {
    expect(maskTarget("Fold paper into a crane.", "paper crane")).toBe(
      `Fold ${BLANK} into a ${BLANK}.`,
    );
  });
});

describe("parseHelp", () => {
  it("accepts JSON wrapped in prose or code fences", () => {
    const help = parseHelp("Sure!\n```json\n" + reply + "\n```", ctx, "gemini");
    expect(help).toMatchObject({ source: "gemini", example: `She ate an ${BLANK} for lunch.` });
    expect(extractJson('x {"a":1} y')).toEqual({ a: 1 });
    expect(() => extractJson("no json here")).toThrow();
  });

  it("masks a leaked word, rejects a clue that is only the word, drops a blank-less example", () => {
    const leaky = JSON.stringify({
      clue: "An apple is a fruit.",
      example: "Fruit is good for you.",
      explanation: "Apples are fruit that grow on trees.",
    });
    const help = parseHelp(leaky, ctx, "groq");
    expect(help.clue).toBe(`An ${BLANK} is a fruit.`);
    expect(help.example).toBeUndefined();
    expect(help.explanation).toContain("Apples"); // shown only after the round

    const giveaway = JSON.stringify({ clue: "Apple!", explanation: "It is an apple, a fruit." });
    expect(() => parseHelp(giveaway, ctx, "groq")).toThrow(/gave the word away/);
    expect(() => parseHelp('{"clue": 3}', ctx, "groq")).toThrow();
  });

  it("builds the prompt from the level and topic", () => {
    expect(userPrompt(ctx)).toBe('Target word: "apple"\nLearner level: CEFR A1\nTopic: food');
    expect(userPrompt({ word: "x", difficulty: "expert", category: "general" })).toBe(
      'Target word: "x"\nLearner level: proficient (C2)',
    );
    expect(SYSTEM_PROMPT).toContain("Never write the target word");
  });
});

describe("providers", () => {
  it("Gemini: sends key in a header, prompt as system + user, parses the text", async () => {
    const f = vi.fn<typeof fetch>(async () =>
      json({ candidates: [{ content: { parts: [{ text: reply }] } }] }),
    );
    const help = await new GeminiProvider({ apiKey: "k", model: "m-1", fetch: f }).generate(ctx);
    expect(help.source).toBe("gemini");
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/m-1:generateContent");
    expect(String(url)).not.toContain("k");
    expect((init!.headers as Record<string, string>)["x-goog-api-key"]).toBe("k");
    const body = JSON.parse(String(init!.body));
    expect(body.systemInstruction.parts[0].text).toBe(SYSTEM_PROMPT);
    expect(body.contents[0].parts[0].text).toContain('"apple"');
  });

  it("Groq: OpenAI-style chat completion with a bearer token", async () => {
    const f = vi.fn<typeof fetch>(async () => json({ choices: [{ message: { content: reply } }] }));
    const help = await new GroqProvider({ apiKey: "k", model: "g-1", fetch: f }).generate(ctx);
    expect(help.source).toBe("groq");
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect((init!.headers as Record<string, string>).authorization).toBe("Bearer k");
    expect(JSON.parse(String(init!.body))).toMatchObject({ model: "g-1" });
  });

  it("throws on HTTP errors and empty replies", async () => {
    const limited = vi.fn<typeof fetch>(async () => json({}, 429));
    await expect(
      new GeminiProvider({ apiKey: "k", model: "m", fetch: limited }).generate(ctx),
    ).rejects.toBeInstanceOf(AiHttpError);
    const empty = vi.fn<typeof fetch>(async () => json({ choices: [] }));
    await expect(
      new GroqProvider({ apiKey: "k", model: "m", fetch: empty }).generate(ctx),
    ).rejects.toThrow();
  });

  it("dictionary: definition as the clue, dictionary example as the example, both masked", async () => {
    const provider = new DictionaryHelpProvider(async () => ({
      word: "apple",
      source: "free-dictionary",
      meanings: [
        {
          partOfSpeech: "noun",
          definitions: [
            { definition: "A common, round fruit; the apple tree's fruit." },
            { definition: "Something else.", example: "An apple a day keeps the doctor away." },
          ],
        },
      ],
    }));
    const help = await provider.generate(ctx);
    expect(help.clue).toBe(`Noun: A common, round fruit; the ${BLANK} tree's fruit.`);
    expect(help.example).toBe(`An ${BLANK} a day keeps the doctor away.`);
    expect(help.source).toBe("dictionary");
    await expect(new DictionaryHelpProvider(async () => null).generate(ctx)).rejects.toThrow();
  });
});

function fakeProvider(id: string, impl: () => Promise<WordHelp>): HelpProvider & { calls: number } {
  const p = {
    id,
    calls: 0,
    async generate() {
      p.calls++;
      return impl();
    },
  };
  return p;
}

const help = (source: string): WordHelp => ({
  clue: "A fruit.",
  explanation: "A fruit that grows on trees.",
  source,
});

class SpyCache implements HelpCache {
  inner = new MemoryHelpCache();
  ttls: number[] = [];
  get(word: string) {
    return this.inner.get(word);
  }
  set(word: string, h: WordHelp, ttl: number) {
    this.ttls.push(ttl);
    return this.inner.set(word, h, ttl);
  }
}

describe("WordHelpService", () => {
  it("falls through Gemini → Groq, then caches the answer for months", async () => {
    const gemini = fakeProvider("gemini", async () => {
      throw new Error("429");
    });
    const groq = fakeProvider("groq", async () => help("groq"));
    const cache = new SpyCache();
    const onFallback = vi.fn();
    const service = createWordHelpService({ ai: [gemini, groq], cache, onFallback });
    expect((await service.getHelp(ctx))?.source).toBe("groq");
    expect(onFallback).toHaveBeenCalledWith(expect.objectContaining({ provider: "gemini" }));
    expect(cache.ttls).toEqual([AI_TTL_SECONDS]);

    expect((await service.getHelp({ ...ctx, word: "APPLE" }))?.source).toBe("groq");
    expect(groq.calls).toBe(1); // second request was a cache hit
    expect(service.providers).toEqual(["gemini", "groq"]);
  });

  it("uses the dictionary when AI fails or the daily budget is spent, cached briefly", async () => {
    const gemini = fakeProvider("gemini", async () => help("gemini"));
    const dictionary = fakeProvider("dictionary", async () => help("dictionary"));
    const cache = new SpyCache();
    const service = createWordHelpService({
      ai: [gemini],
      fallback: dictionary,
      cache,
      allowAiCall: async () => false,
    });
    expect((await service.getHelp(ctx))?.source).toBe("dictionary");
    expect(gemini.calls).toBe(0);
    expect(cache.ttls).toEqual([FALLBACK_TTL_SECONDS]);

    const none = createWordHelpService({
      ai: [],
      fallback: fakeProvider("dictionary", async () => {
        throw new Error("down");
      }),
      cache: new MemoryHelpCache(),
    });
    expect(await none.getHelp(ctx)).toBeNull();
  });

  it("shares one generation between concurrent requests for the same word", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const gemini = fakeProvider("gemini", async () => {
      await gate;
      return help("gemini");
    });
    const service = createWordHelpService({ ai: [gemini], cache: new MemoryHelpCache() });
    const all = Promise.all([service.getHelp(ctx), service.getHelp(ctx), service.getHelp(ctx)]);
    release();
    expect((await all).map((h) => h?.source)).toEqual(["gemini", "gemini", "gemini"]);
    expect(gemini.calls).toBe(1);
  });

  it("stops calling a failing provider (circuit breaker) and times out slow ones", async () => {
    const flaky = fakeProvider("gemini", async () => {
      throw new Error("500");
    });
    const service = createWordHelpService({ ai: [flaky], cache: new MemoryHelpCache() });
    for (const word of ["a1", "a2", "a3", "a4"]) await service.getHelp({ ...ctx, word });
    expect(flaky.calls).toBe(2);

    const slow = fakeProvider("groq", () => new Promise(() => {}));
    const timed = createWordHelpService({
      ai: [slow],
      cache: new MemoryHelpCache(),
      timeoutMs: 20,
    });
    expect(await timed.getHelp(ctx)).toBeNull();
  });

  it("caches in Redis as JSON and reads either shape back", async () => {
    const data = new Map<string, unknown>();
    const redis = {
      get: async <T>(k: string) => (data.get(k) ?? null) as T | null,
      set: async (k: string, v: string) => data.set(k, v),
    };
    const cache = new RedisHelpCache(redis);
    await cache.set("v1:apple", help("gemini"), 10);
    expect(await cache.get("v1:apple")).toEqual(help("gemini"));
    data.set("hm:ai:v1:pear", help("groq"));
    expect((await cache.get("v1:pear"))?.source).toBe("groq");
    expect(await cache.get("v1:none")).toBeNull();
  });
});

describe("AI config", () => {
  it("enables providers from whichever keys exist, in fallback order", () => {
    expect(aiProvidersFromEnv({}).map((p) => p.id)).toEqual([]);
    expect(
      aiProvidersFromEnv({ GROQ_API_KEY: "g", GOOGLE_GENERATIVE_AI_API_KEY: "x" }).map((p) => p.id),
    ).toEqual(["gemini", "groq"]);
    expect(DEFAULT_GEMINI_MODEL).toMatch(/^gemini-/);
  });

  it("parses the daily budget, treating blank or junk as the default", () => {
    expect(aiDailyBudget({})).toBe(DEFAULT_AI_DAILY_BUDGET);
    expect(aiDailyBudget({ AI_DAILY_BUDGET: "" })).toBe(DEFAULT_AI_DAILY_BUDGET);
    expect(aiDailyBudget({ AI_DAILY_BUDGET: "lots" })).toBe(DEFAULT_AI_DAILY_BUDGET);
    expect(aiDailyBudget({ AI_DAILY_BUDGET: "0" })).toBe(0);
    expect(aiDailyBudget({ AI_DAILY_BUDGET: "50" })).toBe(50);
  });
});
