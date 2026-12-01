import { describe, expect, it, vi } from "vitest";
import { lookupDefinition } from "@/lib/words/definitions";

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const freeDictionary = [
  {
    word: "meadow",
    phonetics: [{ text: "/ˈmɛdəʊ/", audio: "https://example.test/meadow.mp3" }],
    meanings: [
      {
        partOfSpeech: "noun",
        definitions: [
          { definition: "A field of grass.", example: "Cows grazed in the meadow." },
          { definition: "Second." },
          { definition: "Third, dropped." },
        ],
      },
    ],
    sourceUrls: ["https://en.wiktionary.org/wiki/meadow"],
  },
  {
    word: "meadow",
    meanings: [{ partOfSpeech: "noun", definitions: [{ definition: "Merged sense." }] }],
  },
];

function router(routes: Record<string, () => Promise<Response>>) {
  return vi.fn((url: string) => {
    const key = Object.keys(routes).find((k) => url.includes(k));
    return key ? routes[key]!() : Promise.reject(new Error(`unexpected ${url}`));
  }) as unknown as typeof fetch;
}

describe("lookupDefinition", () => {
  it("uses Free Dictionary, merges homographs and trims the result", async () => {
    const def = await lookupDefinition(" Meadow ", {
      fetch: router({ dictionaryapi: () => json(freeDictionary) }),
    });
    expect(def).toMatchObject({
      word: "meadow",
      phonetic: "/ˈmɛdəʊ/",
      audioUrl: "https://example.test/meadow.mp3",
      source: "free-dictionary",
      sourceUrl: "https://en.wiktionary.org/wiki/meadow",
    });
    expect(def!.meanings).toHaveLength(1);
    expect(def!.meanings[0]!.definitions).toEqual([
      { definition: "A field of grass.", example: "Cows grazed in the meadow." },
      { definition: "Second.", example: undefined },
    ]);
  });

  it("falls back to Datamuse when Free Dictionary has no entry", async () => {
    const def = await lookupDefinition("quokka", {
      fetch: router({
        dictionaryapi: () => json({ title: "No Definitions Found" }, 404),
        datamuse: () => json([{ word: "quokka", defs: ["n\tA small wallaby.", "x\tOdd tag."] }]),
      }),
    });
    expect(def).toEqual({
      word: "quokka",
      source: "datamuse",
      meanings: [
        { partOfSpeech: "noun", definitions: [{ definition: "A small wallaby." }] },
        { partOfSpeech: "other", definitions: [{ definition: "Odd tag." }] },
      ],
    });
  });

  it("falls back to Datamuse when Free Dictionary is down", async () => {
    const def = await lookupDefinition("quokka", {
      fetch: router({
        dictionaryapi: () => json({}, 500),
        datamuse: () => json([{ word: "quokka", defs: ["n\tA small wallaby."] }]),
      }),
    });
    expect(def?.source).toBe("datamuse");
  });

  it("returns null when the word is unknown everywhere", async () => {
    const def = await lookupDefinition("zzxq", {
      fetch: router({
        dictionaryapi: () => json({}, 404),
        datamuse: () => json([{ word: "zzz", defs: ["n\tNot it."] }]),
      }),
    });
    expect(def).toBeNull();
  });

  it("throws when no dictionary can be reached, so outages are not cached", async () => {
    await expect(
      lookupDefinition("meadow", {
        fetch: router({ dictionaryapi: () => json({}, 503), datamuse: () => json({}, 503) }),
      }),
    ).rejects.toBeInstanceOf(AggregateError);
  });

  it("returns null if only the fallback is down after a clean miss", async () => {
    const def = await lookupDefinition("meadow", {
      fetch: router({ dictionaryapi: () => json([], 200), datamuse: () => json({}, 503) }),
    });
    expect(def).toBeNull();
  });
});
