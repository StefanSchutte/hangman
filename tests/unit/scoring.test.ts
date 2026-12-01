import { describe, expect, it } from "vitest";
import {
  DIFFICULTY_CONFIG,
  createGame,
  guessLetter,
  scoreGame,
  solve,
  takeHint,
} from "@/lib/engine";

const T0 = 0;

describe("scoreGame", () => {
  it("scores zero for unfinished and lost games", () => {
    const g = createGame("cat", "easy", { now: T0 });
    expect(scoreGame(g).total).toBe(0);
    const lost = [..."BDEFGHIJ"].reduce((s, l) => guessLetter(s, l, 1).state, g);
    expect(scoreGame(lost).total).toBe(0);
  });

  it("gives a flawless fast win base + full lives + full speed bonus", () => {
    const won = solve(createGame("cat", "hard", { now: T0 }), "cat", T0 + 10_000).state;
    const base = DIFFICULTY_CONFIG.hard.basePoints;
    expect(scoreGame(won)).toEqual({
      base,
      livesBonus: base,
      speedBonus: base * 0.5,
      hintPenalty: 0,
      total: base * 2.5,
    });
  });

  it("drops the speed bonus for slow rounds", () => {
    const won = solve(createGame("cat", "hard", { now: T0 }), "cat", T0 + 10 * 60_000).state;
    expect(scoreGame(won).speedBonus).toBe(0);
  });

  it("only charges for hints beyond the free allowance", () => {
    const cfg = DIFFICULTY_CONFIG.easy;
    let g = createGame("cat", "easy", { now: T0 });
    for (let i = 0; i < cfg.freeHints + 2; i++) g = takeHint(g);
    const won = solve(g, "cat", T0 + 1000).state;
    expect(scoreGame(won).hintPenalty).toBe(Math.round(cfg.basePoints * cfg.hintCost * 2));
  });

  it("never goes below zero", () => {
    let g = createGame("cat", "expert", { now: T0 });
    for (let i = 0; i < 50; i++) g = takeHint(g);
    const won = solve(g, "cat", T0 + 1000).state;
    expect(scoreGame(won).total).toBe(0);
  });
});
