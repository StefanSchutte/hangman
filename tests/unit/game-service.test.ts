import { describe, expect, it, vi } from "vitest";
import { GameError, GameService } from "@/lib/games/service";
import { MemoryGameStore } from "@/lib/games/store";
import type { GameDTO } from "@/lib/games/types";
import type { WordEntry, WordRequest } from "@/lib/words/types";

function setup(word = "apple", options: { cefr?: "A1" } = {}) {
  let t = 1_000;
  let n = 0;
  const store = new MemoryGameStore();
  const getWord = vi.fn(async (req: WordRequest): Promise<WordEntry> => ({
    word,
    difficulty: req.difficulty,
    category: "food",
    cefr: options.cefr,
    source: "curated",
  }));
  const service = new GameService({
    store,
    words: { getWord },
    now: () => t,
    newId: () => `game-${++n}`,
  });
  return { service, store, getWord, tick: (ms: number) => (t += ms) };
}

const leaks = (dto: GameDTO, word: string) =>
  JSON.stringify(dto).toUpperCase().includes(word.toUpperCase());

describe("GameService", () => {
  it("starts a game without revealing the word and remembers it as recent", async () => {
    const { service, store, getWord } = setup("apple");
    const dto = await service.start("p1", { difficulty: "medium", source: "curated" });
    expect(dto).toMatchObject({ id: "game-1", category: null, result: null, freeHints: 1 });
    expect(dto.view.masked).toEqual([null, null, null, null, null]);
    expect(leaks(dto, "apple")).toBe(false);
    expect(await store.recentWords("p1")).toEqual(["apple"]);

    await service.start("p1", { difficulty: "medium", category: "food", source: "live" });
    expect(getWord).toHaveBeenLastCalledWith(
      { difficulty: "medium", category: "food", exclude: ["apple"] },
      "live",
    );
  });

  it("plays a full winning game with server-side timing and score", async () => {
    const { service, tick } = setup("apple", { cefr: "A1" });
    const { id } = await service.start("p1", { difficulty: "easy", source: "curated" });

    const hit = await service.guess("p1", id, "p");
    expect(hit.outcome).toBe("hit");
    expect(hit.game.view.masked).toEqual([null, "P", "P", null, null]);
    expect(leaks(hit.game, "apple")).toBe(false);

    expect((await service.guess("p1", id, "z")).outcome).toBe("miss");
    expect((await service.guess("p1", id, "Z")).outcome).toBe("repeat");
    await service.guess("p1", id, "a");
    await service.guess("p1", id, "l");
    tick(10_000);
    const won = await service.guess("p1", id, "e");
    expect(won.game.view.status).toBe("won");
    expect(won.game.result).toMatchObject({ word: "APPLE", cefr: "A1", wordSource: "curated" });
    expect(won.game.result!.score.total).toBeGreaterThan(0);
    expect(won.game.category).toBe("food");
    expect((await service.guess("p1", id, "q")).outcome).toBe("finished");
  });

  it("solves whole words, charging 2 lives for a wrong attempt", async () => {
    const { service } = setup("apple");
    const { id } = await service.start("p1", { difficulty: "hard", source: "curated" });
    const wrong = await service.solve("p1", id, "angle");
    expect(wrong.outcome).toBe("miss");
    expect(wrong.game.view.livesLeft).toBe(4);
    const right = await service.solve("p1", id, "Apple");
    expect(right.game.result?.word).toBe("APPLE");
  });

  it("gives the category first, then letters, and stops when the game ends", async () => {
    const { service } = setup("ox");
    const { id } = await service.start("p1", { difficulty: "easy", source: "curated" });
    const first = await service.hint("p1", id);
    expect(first.hint).toEqual({ kind: "category", category: "food" });
    expect(first.game.category).toBe("food");
    expect(first.game.view.hintsUsed).toBe(1);

    const second = await service.hint("p1", id);
    expect(second.hint).toEqual({ kind: "letter", letter: "O" });
    const third = await service.hint("p1", id);
    expect(third.hint).toEqual({ kind: "letter", letter: "X" });
    expect(third.game.view.status).toBe("won");

    const after = await service.hint("p1", id);
    expect(after.hint).toBeNull();
    expect(after.game.view.hintsUsed).toBe(3);
  });

  it("hides other players' games behind a 404", async () => {
    const { service } = setup();
    const { id } = await service.start("p1", { difficulty: "easy", source: "curated" });
    for (const call of [
      () => service.get("p2", id),
      () => service.guess("p2", id, "a"),
      () => service.solve("p2", id, "apple"),
      () => service.hint("p2", id),
      () => service.get("p1", "unknown"),
    ]) {
      await expect(call()).rejects.toMatchObject({ code: "not_found" });
    }
    await expect(service.get("p2", id)).rejects.toBeInstanceOf(GameError);
  });

  it("applies simultaneous guesses without losing either", async () => {
    const { service } = setup("apple");
    const { id } = await service.start("p1", { difficulty: "easy", source: "curated" });
    await Promise.all([service.guess("p1", id, "a"), service.guess("p1", id, "p")]);
    const dto = await service.get("p1", id);
    expect([...dto.view.guessed].sort()).toEqual(["A", "P"]);
  });
});
