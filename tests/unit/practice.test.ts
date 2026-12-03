import { describe, expect, it } from "vitest";
import pack from "@/data/practice-pack.json";
import { createGame, getStatus, guessLetter } from "@/lib/engine";
import { getWordBank } from "@/lib/words/bank";
import { isAcceptableWord, isBlockedWord } from "@/lib/words/safety";

describe("offline practice pack", () => {
  const words = pack as [string, string][];

  it("has 600 safe, common single words the engine accepts", () => {
    expect(words).toHaveLength(600);
    expect(new Set(words.map(([w]) => w)).size).toBe(600);
    for (const [word, category] of words) {
      expect(word, word).toMatch(/^[a-z]{4,9}$/);
      expect(isAcceptableWord(word), word).toBe(true);
      expect(category).not.toBe("general");
      expect(() => createGame(word, "easy")).not.toThrow();
    }
  });

  it("plays to the end with the same engine as the real game", () => {
    const [word] = words[0]!;
    let state = createGame(word, "easy");
    for (const letter of new Set(word.toUpperCase())) state = guessLetter(state, letter).state;
    expect(getStatus(state)).toBe("won");
  });
});

describe("blocklist at bank load time", () => {
  it("drops blocked words from the prebuilt bank without a rebuild", () => {
    expect(isBlockedWord("aborigine")).toBe(true);
    expect(isBlockedWord("suicidal")).toBe(true); // sensitive stem
    expect(isBlockedWord("apple")).toBe(false);
    expect(getWordBank().entries.some((e) => isBlockedWord(e.word))).toBe(false);
  });
});
