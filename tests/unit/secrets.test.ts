import { describe, expect, it, vi } from "vitest";
import {
  DUEL_TTL_MS,
  DuelInput,
  duelId,
  openDuel,
  pickDailyWord,
  sealDuel,
} from "@/lib/games/secrets";
import { dailyDate, dailyNumber, msUntilNextDaily, survivalDifficulty } from "@/lib/games/modes";
import { secretFromEnv } from "@/lib/games/server";
import { getWordBank } from "@/lib/words/bank";

const SECRET = "a".repeat(40);
const duel = {
  word: "PAPER CRANE",
  difficulty: "hard" as const,
  clue: "Fold it",
  createdAt: 1_000,
};

describe("duel links", () => {
  it("round-trips without the word being readable in the token", () => {
    const token = sealDuel(duel, SECRET);
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(Buffer.from(token, "base64url").toString("latin1")).not.toContain("PAPER");
    expect(openDuel(token, SECRET, 2_000)).toEqual({ ...duel, from: undefined });
    // A fresh IV every time: the same duel never yields the same link.
    expect(sealDuel(duel, SECRET)).not.toBe(token);
  });

  it("rejects tampered, forged, malformed and expired tokens", () => {
    const token = sealDuel(duel, SECRET);
    const bytes = Buffer.from(token, "base64url");
    bytes[bytes.length - 1]! ^= 1;
    expect(openDuel(bytes.toString("base64url"), SECRET, 2_000)).toBeNull();
    expect(openDuel(token, "b".repeat(40), 2_000)).toBeNull();
    expect(openDuel("short", SECRET)).toBeNull();
    expect(openDuel("!".repeat(60), SECRET)).toBeNull();
    expect(openDuel(token, SECRET, 1_000 + DUEL_TTL_MS + 1)).toBeNull();
    expect(openDuel(token, SECRET, 1_000 - 120_000)).toBeNull();
  });

  it("accepts only the exact token it issued, so an edited link can't replay a duel", () => {
    const token = sealDuel({ ...duel, createdAt: Date.now() }, SECRET);
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const opening = [...alphabet]
      .flatMap((c) => [token.slice(0, -1) + c, token + c])
      .filter((v) => openDuel(v, SECRET) !== null);
    expect(opening).toEqual([token]);
  });

  it("gives each token a stable short id", () => {
    const token = sealDuel(duel, SECRET);
    expect(duelId(token)).toBe(duelId(token));
    expect(duelId(token)).toHaveLength(22);
  });

  it("validates player-chosen words and text", () => {
    expect(DuelInput.parse({ word: "  paper   crane " })).toMatchObject({
      word: "PAPER CRANE",
      difficulty: "medium",
    });
    expect(DuelInput.parse({ word: "café", clue: "  hot   drink ", from: "" })).toMatchObject({
      word: "CAFE",
      clue: "hot drink",
      from: undefined,
    });
    for (const word of ["ox", "abc1", "a--b", "x".repeat(25), "bitch", "hello!"]) {
      expect(DuelInput.safeParse({ word }).success, word).toBe(false);
    }
    expect(DuelInput.safeParse({ word: "apple", clue: "<script>" }).success).toBe(false);
    expect(DuelInput.safeParse({ word: "apple", from: "a slut" }).success).toBe(false);
    // Clues may mention topics the word filter avoids, just not profanity.
    expect(DuelInput.safeParse({ word: "orca", clue: "A killer whale" }).success).toBe(true);
    expect(DuelInput.safeParse({ word: "kill" }).success).toBe(false);
  });
});

describe("daily word", () => {
  const { entries } = getWordBank();

  it("is deterministic per date, medium, single-word, and depends on the secret", () => {
    const a = pickDailyWord(entries, "2026-12-02", SECRET);
    expect(pickDailyWord(entries, "2026-12-02", SECRET)).toBe(a);
    expect(a.difficulty).toBe("medium");
    expect(a.word).toMatch(/^[a-z]+$/);
    const week = ["03", "04", "05", "06", "07", "08", "09"].map(
      (d) => pickDailyWord(entries, `2026-12-${d}`, SECRET).word,
    );
    expect(new Set(week).size).toBeGreaterThan(5);
    const other = ["02", ...week].map(
      (_, i) =>
        pickDailyWord(entries, `2026-12-${String(i + 2).padStart(2, "0")}`, "c".repeat(40)).word,
    );
    expect(other).not.toEqual([a.word, ...week]);
  });

  it("numbers days from launch and counts down to midnight UTC", () => {
    const noon = Date.UTC(2026, 11, 2, 12);
    expect(dailyDate(noon)).toBe("2026-12-02");
    expect(dailyNumber("2026-12-01")).toBe(1);
    expect(dailyNumber("2027-01-01")).toBe(32);
    expect(msUntilNextDaily(noon)).toBe(12 * 3_600_000);
  });
});

describe("survival ramp", () => {
  it("raises the level with the streak", () => {
    expect([0, 2, 3, 5, 6, 9, 10, 40].map(survivalDifficulty)).toEqual([
      "easy",
      "easy",
      "medium",
      "medium",
      "hard",
      "hard",
      "expert",
      "expert",
    ]);
  });
});

describe("GAME_SECRET", () => {
  it("fails closed in production and falls back to a dev key elsewhere", () => {
    const strong = "s".repeat(32);
    expect(secretFromEnv({ NODE_ENV: "production", GAME_SECRET: strong })).toBe(strong);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(secretFromEnv({ NODE_ENV: "production" })).toBeNull();
    expect(secretFromEnv({ NODE_ENV: "production", GAME_SECRET: "short" })).toBeNull();
    expect(error).toHaveBeenCalledTimes(2);
    error.mockRestore();
    expect(secretFromEnv({ NODE_ENV: "development" })).toMatch(/dev-only/);
  });
});
