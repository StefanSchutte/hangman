import { describe, expect, it } from "vitest";
import {
  DIFFICULTY_CONFIG,
  SOLVE_PENALTY,
  createGame,
  getStatus,
  guessLetter,
  isDifficulty,
  livesLeft,
  maskWord,
  normaliseWord,
  solve,
  takeHint,
  toPublicView,
  expireIfDue,
  type GameState,
} from "@/lib/engine";

const T0 = 1_000_000;

function play(state: GameState, letters: string): GameState {
  return [...letters].reduce((s, l) => guessLetter(s, l, T0 + 1000).state, state);
}

describe("createGame", () => {
  it("normalises the word and uses difficulty lives", () => {
    const g = createGame("  Café ", "easy", { now: T0 });
    expect(g.word).toBe("CAFE");
    expect(g.maxLives).toBe(DIFFICULTY_CONFIG.easy.lives);
    expect(g.startedAt).toBe(T0);
  });

  it("accepts custom lives within range", () => {
    expect(createGame("cat", "hard", { lives: 3 }).maxLives).toBe(3);
    expect(() => createGame("cat", "hard", { lives: 0 })).toThrow();
    expect(() => createGame("cat", "hard", { lives: 1.5 })).toThrow();
    expect(() => createGame("cat", "hard", { lives: 13 })).toThrow();
  });

  it("rejects words with no letters or unsupported characters", () => {
    expect(() => createGame(" - ", "easy")).toThrow(/at least one letter/);
    expect(() => createGame("abc1", "easy")).toThrow(/Unsupported/);
  });

  it("collapses whitespace in phrases", () => {
    expect(normaliseWord(" ice   cream ")).toBe("ICE CREAM");
  });
});

describe("guessLetter", () => {
  it("reports hits and misses and is case-insensitive", () => {
    const g = createGame("apple", "medium", { now: T0 });
    const hit = guessLetter(g, "p");
    expect(hit.outcome).toBe("hit");
    expect(hit.state.guessed).toEqual(["P"]);

    const miss = guessLetter(hit.state, "Z");
    expect(miss.outcome).toBe("miss");
    expect(livesLeft(miss.state)).toBe(DIFFICULTY_CONFIG.medium.lives - 1);
  });

  it("ignores repeats and invalid input without costing lives", () => {
    const g = play(createGame("apple", "medium"), "Z");
    expect(guessLetter(g, "z").outcome).toBe("repeat");
    expect(guessLetter(g, "1").outcome).toBe("invalid");
    expect(guessLetter(g, "ab").outcome).toBe("invalid");
    expect(livesLeft(g)).toBe(DIFFICULTY_CONFIG.medium.lives - 1);
  });

  it("wins when every letter is found and records finish time", () => {
    const g = play(createGame("apple", "easy", { now: T0 }), "APL");
    expect(getStatus(g)).toBe("playing");
    const won = guessLetter(g, "E", T0 + 5000).state;
    expect(getStatus(won)).toBe("won");
    expect(won.finishedAt).toBe(T0 + 5000);
  });

  it("loses when lives run out and then refuses further guesses", () => {
    const lost = play(createGame("cat", "expert"), "BDEFG");
    expect(getStatus(lost)).toBe("lost");
    expect(livesLeft(lost)).toBe(0);
    expect(lost.finishedAt).not.toBeNull();
    expect(guessLetter(lost, "C").outcome).toBe("finished");
  });

  it("reveals spaces, hyphens and apostrophes for free", () => {
    const g = createGame("rock'n roll-on", "easy");
    expect(maskWord(g).filter((c) => c !== null)).toEqual(["'", " ", "-"]);
  });
});

describe("solve", () => {
  it("wins immediately on a correct whole-word guess", () => {
    const res = solve(createGame("apple", "hard", { now: T0 }), " apple ", T0 + 10);
    expect(res.outcome).toBe("hit");
    expect(getStatus(res.state)).toBe("won");
    expect(res.state.finishedAt).toBe(T0 + 10);
  });

  it("costs SOLVE_PENALTY lives on a wrong guess and can end the game", () => {
    const g = createGame("apple", "hard", { lives: 3 });
    const first = solve(g, "ample");
    expect(first.outcome).toBe("miss");
    expect(livesLeft(first.state)).toBe(3 - SOLVE_PENALTY);
    const second = solve(first.state, "angle");
    expect(getStatus(second.state)).toBe("lost");
    expect(solve(second.state, "apple").outcome).toBe("finished");
  });

  it("rejects attempts with invalid characters", () => {
    expect(solve(createGame("apple", "easy"), "app1e").outcome).toBe("invalid");
  });
});

describe("hints", () => {
  it("counts hints only while playing", () => {
    const g = takeHint(takeHint(createGame("apple", "easy")));
    expect(g.hintsUsed).toBe(2);
    const lost = play(createGame("cat", "expert"), "BDEFG");
    expect(takeHint(lost)).toBe(lost);
  });
});

describe("toPublicView (anti-cheat boundary)", () => {
  it("never exposes the word while the game is running", () => {
    const g = play(createGame("secret", "medium"), "EZ");
    const view = toPublicView(g);
    expect(view.word).toBeNull();
    expect(JSON.stringify(view)).not.toContain("SECRET");
    expect(view.masked).toEqual([null, "E", null, null, "E", null]);
    expect(view.wrongLetters).toEqual(["Z"]);
    expect(view.status).toBe("playing");
  });

  it("reveals the word once the game is over", () => {
    const lost = play(createGame("cat", "expert"), "BDEFG");
    const view = toPublicView(lost);
    expect(view.word).toBe("CAT");
    expect(view.masked).toEqual(["C", "A", "T"]);
  });
});

describe("isDifficulty", () => {
  it("guards unknown values", () => {
    expect(isDifficulty("hard")).toBe(true);
    expect(isDifficulty("insane")).toBe(false);
    expect(isDifficulty(3)).toBe(false);
  });
});

describe("time limits", () => {
  const timed = () => createGame("apple", "easy", { now: 0, timeLimitMs: 1_000 });

  it("reports time left and refuses bad limits", () => {
    expect(toPublicView(timed(), 400).timeLeftMs).toBe(600);
    expect(toPublicView(createGame("apple", "easy")).timeLeftMs).toBeNull();
    expect(() => createGame("apple", "easy", { timeLimitMs: 0 })).toThrow();
  });

  it("loses the round at the deadline, and late moves don't count", () => {
    const g = guessLetter(timed(), "a", 999).state;
    expect(getStatus(g)).toBe("playing");
    expect(expireIfDue(g, 999)).toBe(g);
    const late = guessLetter(g, "p", 1_000);
    expect(late.outcome).toBe("finished");
    expect(late.state).toMatchObject({ timedOut: true, finishedAt: 1_000, guessed: ["A"] });
    expect(getStatus(late.state)).toBe("lost");
    expect(toPublicView(late.state, 5_000)).toMatchObject({ timedOut: true, timeLeftMs: null });
    expect(solve(g, "apple", 2_000).state.solved).toBe(false);
    expect(takeHint(g, 2_000).hintsUsed).toBe(0);
  });

  it("never times out a finished game", () => {
    const won = solve(timed(), "apple", 500).state;
    expect(expireIfDue(won, 10_000)).toBe(won);
  });
});
