import { describe, expect, it } from "vitest";
import { DIFFICULTIES, createGame } from "@/lib/engine";
import {
  buildBank,
  categorise,
  decodeBank,
  encodeBank,
  lexnameAt,
  mergeCandidates,
  normaliseHeadword,
  parseCsv,
  parseWordNetIndexLine,
  rowsFromCsv,
} from "@/lib/words/bank-builder";
import {
  DEFAULT_BANDS,
  calibrateBands,
  difficultyForScore,
  familiarity,
  isCefrLevel,
  scoreWord,
} from "@/lib/words/difficulty";
import { isAcceptableWord, isPlayableShape, isSafeWord } from "@/lib/words/safety";
import { getWordBank } from "@/lib/words/bank";
import { CATEGORIES, isCategory, isWordSource } from "@/lib/words/types";

describe("scoreWord", () => {
  it("ranks common, letter-rich words easier than rare, repetitive ones", () => {
    const house = scoreWord({ word: "house", zipf: 5.6, cefr: "A1" });
    const jazz = scoreWord({ word: "jazz", zipf: 4.2, cefr: "B1" });
    expect(house.score).toBeLessThan(jazz.score);
    expect(house.difficulty).toBe("easy");
    expect(jazz.difficulty).toBe("expert");
  });

  it("treats rarer and higher-level words as harder, all else equal", () => {
    expect(scoreWord({ word: "planet", zipf: 5 }).score).toBeLessThan(
      scoreWord({ word: "planet", zipf: 2 }).score,
    );
    expect(scoreWord({ word: "planet", cefr: "A2" }).score).toBeLessThan(
      scoreWord({ word: "planet", cefr: "C2" }).score,
    );
  });

  it("blends frequency and CEFR, with a neutral default when both are unknown", () => {
    expect(familiarity(7, "A1")).toBe(0);
    expect(familiarity(1, "C2")).toBe(1);
    expect(familiarity(4, "A1")).toBeCloseTo(0.2);
    expect(familiarity()).toBe(0.6);
  });

  it("stays within 0-100 at the extremes", () => {
    for (const w of [
      { word: "a", zipf: 7.5 },
      { word: "zzzz", zipf: 0 },
      { word: "pneumonoultramicroscopic" },
    ]) {
      const { score } = scoreWord(w);
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(100);
    }
  });

  it("maps scores to levels using bands", () => {
    expect(difficultyForScore(0)).toBe("easy");
    expect(difficultyForScore(40)).toBe("medium");
    expect(difficultyForScore(50)).toBe("hard");
    expect(difficultyForScore(90)).toBe("expert");
    expect(difficultyForScore(40, { easy: 50, medium: 60, hard: 70 })).toBe("easy");
  });

  it("validates CEFR levels", () => {
    expect(isCefrLevel("B2")).toBe(true);
    expect(isCefrLevel("D1")).toBe(false);
  });
});

describe("calibrateBands", () => {
  it("splits scores by the configured level shares", () => {
    const scores = Array.from({ length: 100 }, (_, i) => i);
    expect(calibrateBands(scores)).toEqual({ easy: 30, medium: 60, hard: 85 });
  });

  it("keeps bands strictly increasing for flat data and defaults for no data", () => {
    const flat = calibrateBands(Array(50).fill(40));
    expect(flat.easy).toBeLessThan(flat.medium);
    expect(flat.medium).toBeLessThan(flat.hard);
    expect(calibrateBands([])).toEqual(DEFAULT_BANDS);
  });
});

describe("safety", () => {
  it("accepts ordinary words and phrases", () => {
    expect(isAcceptableWord("meadow")).toBe(true);
    expect(isAcceptableWord("ice cream")).toBe(true);
    expect(isAcceptableWord("well-known")).toBe(true);
    expect(isAcceptableWord("skill")).toBe(true);
    expect(isAcceptableWord("executive")).toBe(true);
  });

  it("rejects bad shapes", () => {
    expect(isPlayableShape("ab")).toBe(false);
    expect(isPlayableShape("Paris")).toBe(false);
    expect(isPlayableShape("rock'n'roll")).toBe(false);
    expect(isPlayableShape("a--b")).toBe(false);
    expect(isPlayableShape("x".repeat(17))).toBe(false);
  });

  it("rejects profanity and sensitive words", () => {
    expect(isSafeWord("fuck")).toBe(false);
    expect(isSafeWord("murderer")).toBe(false);
    expect(isSafeWord("suicidal")).toBe(false);
    expect(isSafeWord("assess")).toBe(true);
  });
});

describe("bank builder", () => {
  it("parses quoted CSV fields with commas, quotes and newlines", () => {
    const rows = parseCsv('a,"b, c","say ""hi"""\r\n"multi\nline",x,\n\n');
    expect(rows).toEqual([
      ["a", "b, c", 'say "hi"'],
      ["multi\nline", "x", ""],
    ]);
    expect(parseCsv("last,row")).toEqual([["last", "row"]]);
  });

  it("reads CEFR rows and topic columns from either source file", () => {
    const cefrj = rowsFromCsv(
      "headword,pos,CEFR,CoreInventory 1,CoreInventory 2,Threshold\n" +
        'kitchen,noun,A1,"Objects and rooms",,\n' +
        "bad,noun,Z9,,,\n",
    );
    expect(cefrj).toEqual([
      { headword: "kitchen", pos: "noun", cefr: "A1", topics: ["Objects and rooms"] },
    ]);
    const octanove = rowsFromCsv("headword,pos,CEFR,notes\ncloak,noun,C1,\n");
    expect(octanove).toEqual([{ headword: "cloak", pos: "noun", cefr: "C1", topics: [] }]);
    expect(rowsFromCsv("")).toEqual([]);
    expect(() => rowsFromCsv("word,level\nx,A1\n")).toThrow(/missing/);
  });

  it("normalises headwords", () => {
    expect(normaliseHeadword("a.m./A.M./am/AM")).toBeNull();
    expect(normaliseHeadword("Colour/color")).toBe("colour");
    expect(normaliseHeadword("ice cream")).toBe("ice cream");
  });

  it("merges duplicates keeping the lowest level and dropping function words", () => {
    const merged = mergeCandidates([
      { headword: "light", pos: "adjective", cefr: "A2", topics: [] },
      { headword: "light", pos: "noun", cefr: "A1", topics: ["Objects and rooms"] },
      { headword: "light", pos: "verb", cefr: "B1", topics: [] },
      { headword: "the", pos: "determiner", cefr: "A1", topics: [] },
    ]);
    expect(merged).toEqual([
      { word: "light", pos: "noun", cefr: "A1", topics: ["Objects and rooms"] },
    ]);
  });

  it("categorises from topic tags first, then WordNet, then part of speech", () => {
    expect(categorise({ pos: "noun", topics: ["Food and drink"], lexname: "noun.animal" })).toBe(
      "food",
    );
    expect(categorise({ pos: "noun", topics: [], lexname: "noun.animal" })).toBe("animals");
    expect(categorise({ pos: "verb", topics: [], lexname: "verb.motion" })).toBe("actions");
    expect(categorise({ pos: "verb", topics: [], lexname: "verb.emotion" })).toBe("feelings");
    expect(categorise({ pos: "adjective", topics: ["Unmapped topic"] })).toBe("qualities");
    expect(categorise({ pos: "noun", topics: [], lexname: "noun.cognition" })).toBe("general");
  });

  it("reads WordNet index and data lines", () => {
    expect(parseWordNetIndexLine("  1 This software and database is being provided")).toBeNull();
    expect(parseWordNetIndexLine("dog n 3 5 @ ~ #m #p %p 3 2 02086723 10133978 10042764")).toEqual({
      lemma: "dog",
      offsets: [2086723, 10133978, 10042764],
    });
    const parsed = parseWordNetIndexLine("ice_cream n 1 2 @ ~ 1 0 07629060")!;
    expect(parsed).toEqual({ lemma: "ice cream", offsets: [7629060] });
    expect(parseWordNetIndexLine("broken n x")).toBeNull();

    const data = "xxxxx00001740 05 n 01 dog 0 001 @ 00002 n 0000 | a dog";
    expect(lexnameAt(data, 5)).toBe("noun.animal");
  });

  it("builds, encodes and decodes a bank without losing data", () => {
    const bank = buildBank([
      { word: "house", pos: "noun", cefr: "A1", topics: [], zipf: 5.6, lexname: "noun.artifact" },
      { word: "jazz", pos: "noun", cefr: "B1", topics: ["Hobbies and pastimes"], zipf: 4.2 },
      { word: "quixotic", pos: "adjective", cefr: "C2", topics: [] },
      { word: "meadow", pos: "noun", cefr: "B2", topics: [], zipf: 3.4, lexname: "noun.object" },
    ]);
    expect(bank.entries.map((e) => e.category)).toEqual([
      "things",
      "hobbies",
      "qualities",
      "nature",
    ]);
    const file = encodeBank(bank, { generatedAt: "2026-01-01T00:00:00Z", sources: ["test"] });
    expect(file.words[0]).toEqual(["house", expect.any(Number), 6, 0, 5.6, expect.any(Number)]);
    expect(decodeBank(JSON.parse(JSON.stringify(file)))).toEqual(bank);
    expect(() => decodeBank({ ...file, version: 2 as 1 })).toThrow(/Unsupported/);
  });
});

describe("type guards", () => {
  it("validate categories and sources", () => {
    expect(isCategory("animals")).toBe(true);
    expect(isCategory("weapons")).toBe(false);
    expect(isWordSource("live")).toBe(true);
    expect(isWordSource("random")).toBe(false);
  });
});

describe("generated word bank (src/data/word-bank.json)", () => {
  const bank = getWordBank();

  it("is large and every word is playable and safe", () => {
    expect(bank.entries.length).toBeGreaterThan(5000);
    const words = new Set<string>();
    for (const e of bank.entries) {
      expect(isAcceptableWord(e.word), e.word).toBe(true);
      expect(() => createGame(e.word, e.difficulty)).not.toThrow();
      words.add(e.word);
    }
    expect(words.size).toBe(bank.entries.length);
  });

  it("fills every level in roughly the intended proportions", () => {
    const shares = { easy: 0.3, medium: 0.3, hard: 0.25, expert: 0.15 };
    for (const d of DIFFICULTIES) {
      const share = bank.entries.filter((e) => e.difficulty === d).length / bank.entries.length;
      expect(Math.abs(share - shares[d]), d).toBeLessThan(0.08);
    }
  });

  it("has words for every category", () => {
    for (const c of CATEGORIES) {
      expect(bank.entries.filter((e) => e.category === c).length, c).toBeGreaterThan(20);
    }
  });

  it("puts beginner vocabulary mostly in the easier levels", () => {
    const a1 = bank.entries.filter((e) => e.cefr === "A1");
    const easyish = a1.filter((e) => e.difficulty === "easy" || e.difficulty === "medium");
    expect(easyish.length / a1.length).toBeGreaterThan(0.7);
  });
});
