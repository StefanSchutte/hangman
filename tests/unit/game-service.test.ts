import { describe, expect, it, vi } from "vitest";
import type { HelpContext, WordHelp } from "@/lib/ai/types";
import { GameError, GameService } from "@/lib/games/service";
import { sealDuel, openDuel } from "@/lib/games/secrets";
import { MemoryGameStore } from "@/lib/games/store";
import type { GameDTO } from "@/lib/games/types";
import type { WordEntry, WordRequest } from "@/lib/words/types";

const SECRET = "test-secret-test-secret-test-secret";

function setup(
  word = "apple",
  options: { cefr?: "A1"; help?: (ctx: HelpContext) => Promise<WordHelp | null> } = {},
) {
  let t = Date.UTC(2026, 11, 2, 12);
  let n = 0;
  const store = new MemoryGameStore({ now: () => t });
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
    dailyWord: (date) => ({
      word: `daily${"x".repeat(Number(date.slice(-1)))}`,
      difficulty: "medium",
      category: "things",
    }),
    openDuel: (token) => openDuel(token, SECRET, t),
    help: options.help,
    now: () => t,
    newId: () => `game-${++n}`,
  });
  return { service, store, getWord, tick: (ms: number) => (t += ms), now: () => t };
}

const leaks = (dto: GameDTO, word: string) =>
  JSON.stringify(dto).toUpperCase().includes(word.toUpperCase());

describe("GameService", () => {
  it("starts a game without revealing the word and remembers it as recent", async () => {
    const { service, store, getWord } = setup("apple");
    const dto = await service.start("p1", {
      mode: "classic",
      difficulty: "medium",
      source: "curated",
    });
    expect(dto).toMatchObject({ id: "game-1", category: null, result: null, freeHints: 1 });
    expect(dto.view.masked).toEqual([null, null, null, null, null]);
    expect(leaks(dto, "apple")).toBe(false);
    expect(await store.recentWords("p1")).toEqual(["apple"]);

    await service.start("p1", {
      mode: "classic",
      difficulty: "medium",
      category: "food",
      source: "live",
    });
    expect(getWord).toHaveBeenLastCalledWith(
      { difficulty: "medium", category: "food", exclude: ["apple"] },
      "live",
    );
  });

  it("plays a full winning game with server-side timing and score", async () => {
    const { service, tick } = setup("apple", { cefr: "A1" });
    const { id } = await service.start("p1", {
      mode: "classic",
      difficulty: "easy",
      source: "curated",
    });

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
    const { id } = await service.start("p1", {
      mode: "classic",
      difficulty: "hard",
      source: "curated",
    });
    const wrong = await service.solve("p1", id, "angle");
    expect(wrong.outcome).toBe("miss");
    expect(wrong.game.view.livesLeft).toBe(4);
    const right = await service.solve("p1", id, "Apple");
    expect(right.game.result?.word).toBe("APPLE");
  });

  it("gives the category first, then letters, and stops when the game ends", async () => {
    const { service } = setup("ox");
    const { id } = await service.start("p1", {
      mode: "classic",
      difficulty: "easy",
      source: "curated",
    });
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
    const { id } = await service.start("p1", {
      mode: "classic",
      difficulty: "easy",
      source: "curated",
    });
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
    const { id } = await service.start("p1", {
      mode: "classic",
      difficulty: "easy",
      source: "curated",
    });
    await Promise.all([service.guess("p1", id, "a"), service.guess("p1", id, "p")]);
    const dto = await service.get("p1", id);
    expect([...dto.view.guessed].sort()).toEqual(["A", "P"]);
  });

  // ------------------------------------------------------------ modes

  it("timed mode: a deadline the server enforces, even on reads", async () => {
    const { service, tick } = setup("apple");
    const dto = await service.start("p1", { mode: "timed", difficulty: "easy" });
    expect(dto.view.timeLeftMs).toBe(75_000);
    tick(30_000);
    expect((await service.guess("p1", dto.id, "a")).game.view.timeLeftMs).toBe(45_000);
    tick(45_000);
    const late = await service.guess("p1", dto.id, "p");
    expect(late.outcome).toBe("finished");
    expect(late.game.view).toMatchObject({ status: "lost", timedOut: true, timeLeftMs: null });
    expect(late.game.view.guessed).toEqual(["A"]);
    expect(late.game.result?.word).toBe("APPLE");

    // Nobody moves: the timeout is applied (and saved) when the game is read.
    const idle = await service.start("p1", { mode: "timed", difficulty: "easy" });
    tick(80_000);
    expect((await service.get("p1", idle.id)).view.status).toBe("lost");
    expect((await service.hint("p1", idle.id)).hint).toBeNull();
  });

  it("survival: chains wins, ramps difficulty, totals the score and can't be forked", async () => {
    const { service, getWord } = setup("ox");
    let game = await service.start("p1", { mode: "survival" });
    expect(game.survival).toEqual({ streak: 0, total: 0, over: false });
    let total = 0;
    for (let i = 0; i < 3; i++) {
      await service.guess("p1", game.id, "o");
      const won = (await service.guess("p1", game.id, "x")).game;
      total += won.result!.score.total;
      expect(won.survival).toEqual({ streak: i + 1, total, over: false });
      const [a, b] = await Promise.all([
        service.start("p1", { mode: "survival", continueFrom: won.id }),
        service.start("p1", { mode: "survival", continueFrom: won.id }),
      ]);
      expect(a.id).toBe(b.id);
      game = a;
    }
    expect(game.settings.difficulty).toBe("medium");
    expect(getWord).toHaveBeenLastCalledWith(
      expect.objectContaining({ difficulty: "medium" }),
      "curated",
    );

    for (const l of "abcdefgh") await service.guess("p1", game.id, l);
    const lost = await service.get("p1", game.id);
    expect(lost.survival).toMatchObject({ streak: 3, total, over: true });
    await expect(
      service.start("p1", { mode: "survival", continueFrom: lost.id }),
    ).rejects.toMatchObject({ code: "bad_request" });
    const classic = await service.start("p1", { mode: "classic", difficulty: "easy" });
    await expect(
      service.start("p1", { mode: "survival", continueFrom: classic.id }),
    ).rejects.toMatchObject({ code: "bad_request" });
    await expect(
      service.start("p2", { mode: "survival", continueFrom: game.id }),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  it("daily: same word for everyone, one attempt per player per day", async () => {
    const { service, tick } = setup();
    const a = await service.start("p1", { mode: "daily" });
    const b = await service.start("p2", { mode: "daily" });
    expect(a.daily).toEqual({ date: "2026-12-02", number: 2 });
    expect(a.settings).toMatchObject({ mode: "daily", difficulty: "medium" });
    expect(a.id).not.toBe(b.id);
    expect(a.view.masked.length).toBe(b.view.masked.length);

    for (const l of "zqjvw") await service.guess("p1", a.id, l);
    const again = await service.start("p1", { mode: "daily" });
    expect(again.id).toBe(a.id);
    expect(again.view.guessed).toHaveLength(5);

    tick(86_400_000);
    const tomorrow = await service.start("p1", { mode: "daily" });
    expect(tomorrow.id).not.toBe(a.id);
    expect(tomorrow.daily?.number).toBe(3);
    expect(tomorrow.view.masked.length).not.toBe(a.view.masked.length);
  });

  it("duel: plays the sealed word, skips the category hint and resumes on reopen", async () => {
    const { service, now, getWord } = setup();
    const token = sealDuel(
      { word: "PAPER CRANE", difficulty: "hard", clue: "Fold it", from: "Sam", createdAt: now() },
      SECRET,
    );
    const dto = await service.start("p1", { mode: "duel", token });
    expect(getWord).not.toHaveBeenCalled();
    expect(dto.duel).toEqual({ clue: "Fold it", from: "Sam" });
    expect(dto.settings).toMatchObject({ mode: "duel", difficulty: "hard" });
    expect(dto.view.masked).toEqual([
      null,
      null,
      null,
      null,
      null,
      " ",
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(leaks(dto, "paper")).toBe(false);

    const h = await service.hint("p1", dto.id);
    expect(h.hint).toEqual({ kind: "letter", letter: "P" });
    expect(h.game.category).toBeNull();

    expect((await service.start("p1", { mode: "duel", token })).id).toBe(dto.id);
    expect((await service.start("p2", { mode: "duel", token })).id).not.toBe(dto.id);

    await expect(
      service.start("p1", { mode: "duel", token: token.slice(0, -2) + "AA" }),
    ).rejects.toMatchObject({ code: "invalid_duel" });
  });

  it("duel: stays played for the link's lifetime, even after the game record expires", async () => {
    const { service, now, tick } = setup();
    const token = sealDuel({ word: "OTTER", difficulty: "easy", createdAt: now() }, SECRET);
    const first = await service.start("p1", { mode: "duel", token });
    for (const l of "bcdfg") await service.guess("p1", first.id, l);
    tick(25 * 3_600_000); // game record (24 h) is gone; the link (30 days) is not
    await expect(service.start("p1", { mode: "duel", token })).rejects.toMatchObject({
      code: "already_played",
    });
    expect((await service.start("p2", { mode: "duel", token })).view.status).toBe("playing");
  });

  // ------------------------------------------------------------ AI hints

  const aiHelp = (ctx: HelpContext): WordHelp => ({
    clue: "A round fruit.",
    example: "She ate an _____ for lunch.",
    explanation: `An ${ctx.word} is a fruit.`,
    source: "gemini",
  });

  it("escalates hints: category, AI clue, example, then letters", async () => {
    const help = vi.fn(async (ctx: HelpContext) => aiHelp(ctx));
    const { service } = setup("apple", { cefr: "A1", help });
    const { id } = await service.start("p1", { mode: "classic", difficulty: "easy" });

    expect((await service.hint("p1", id)).hint).toEqual({ kind: "category", category: "food" });
    expect(help).not.toHaveBeenCalled(); // no AI call for the category step

    const clue = await service.hint("p1", id);
    expect(clue.hint).toEqual({ kind: "clue", text: "A round fruit.", source: "gemini" });
    expect(help).toHaveBeenCalledWith({
      word: "apple",
      difficulty: "easy",
      category: "food",
      cefr: "A1",
    });
    const example = await service.hint("p1", id);
    expect(example.hint).toMatchObject({ kind: "example" });
    expect(example.game.hints.map((h) => h.kind)).toEqual(["clue", "example"]);
    expect(example.game.view.hintsUsed).toBe(3);
    expect(leaks(example.game, "apple")).toBe(false);

    expect((await service.hint("p1", id)).hint).toEqual({ kind: "letter", letter: "A" });
    // Revealed hints survive a reload.
    expect((await service.get("p1", id)).hints).toHaveLength(2);
  });

  it("goes straight to letters when no help is available, and retries the AI later", async () => {
    let available = false;
    const help = vi.fn(async (ctx: HelpContext) => (available ? aiHelp(ctx) : null));
    const { service } = setup("ox", { help });
    const { id } = await service.start("p1", { mode: "classic", difficulty: "easy" });
    await service.hint("p1", id); // category
    expect((await service.hint("p1", id)).hint).toEqual({ kind: "letter", letter: "O" });
    available = true;
    expect((await service.hint("p1", id)).hint).toMatchObject({ kind: "clue" });

    const failing = setup("ox", { help: async () => Promise.reject(new Error("boom")) });
    const g = await failing.service.start("p1", { mode: "classic", difficulty: "easy" });
    await failing.service.hint("p1", g.id);
    expect((await failing.service.hint("p1", g.id)).hint).toMatchObject({ kind: "letter" });
  });

  it("duels skip the category and start with the AI clue", async () => {
    const help = vi.fn(async (ctx: HelpContext) => aiHelp(ctx));
    const { service, now } = setup("apple", { help });
    const token = sealDuel({ word: "OTTER", difficulty: "easy", createdAt: now() }, SECRET);
    const { id } = await service.start("p1", { mode: "duel", token });
    expect((await service.hint("p1", id)).hint).toMatchObject({ kind: "clue" });
    expect(help).toHaveBeenCalledWith(
      expect.objectContaining({ word: "otter", category: undefined }),
    );
  });

  it("explains the word only after the round, with the example filled in", async () => {
    const { service } = setup("apple", { help: async (ctx) => aiHelp(ctx) });
    const { id } = await service.start("p1", { mode: "classic", difficulty: "easy" });
    await expect(service.explain("p1", id)).rejects.toMatchObject({ code: "bad_request" });
    await service.solve("p1", id, "apple");
    expect(await service.explain("p1", id)).toEqual({
      help: {
        explanation: "An apple is a fruit.",
        example: "She ate an apple for lunch.",
        source: "gemini",
      },
    });
    await expect(service.explain("p2", id)).rejects.toMatchObject({ code: "not_found" });

    const bare = setup("pear");
    const g = await bare.service.start("p1", { mode: "classic", difficulty: "easy" });
    await bare.service.solve("p1", g.id, "pear");
    expect(await bare.service.explain("p1", g.id)).toEqual({ help: null });
  });
});
