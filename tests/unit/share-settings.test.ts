import { describe, expect, it } from "vitest";
import { shareText } from "@/lib/games/share";
import type { GameDTO } from "@/lib/games/types";
import {
  DEFAULT_SETTINGS,
  SETTINGS_BOOT_SCRIPT,
  applyDocumentSettings,
  parseSettings,
} from "@/lib/settings";

function finished(overrides: Partial<GameDTO> = {}): GameDTO {
  return {
    id: "g1",
    settings: { mode: "daily", difficulty: "medium", source: "curated" },
    view: {
      masked: ["A", "P", "P", "L", "E"],
      difficulty: "medium",
      maxLives: 6,
      livesLeft: 5,
      guessed: ["E", "Z", "A", "P", "L"],
      wrongLetters: ["Z"],
      status: "won",
      hintsUsed: 1,
      word: "APPLE",
      timeLeftMs: null,
      timedOut: false,
    },
    category: "food",
    freeHints: 1,
    hints: [],
    result: {
      word: "APPLE",
      score: { base: 200, livesBonus: 167, speedBonus: 100, hintPenalty: 0, total: 467 },
    },
    daily: { date: "2026-12-02", number: 2 },
    ...overrides,
  };
}

describe("shareText", () => {
  it("summarises a daily result without giving the word away", () => {
    const text = shareText(finished(), "https://example.test/daily");
    expect(text).toBe(
      [
        "Lexicon Gallows Daily #2",
        "✅ Solved with 5/6 lives",
        "🏅 467 pts",
        "🟩🟥🟩🟩🟩 💡1",
        "https://example.test/daily",
      ].join("\n"),
    );
    expect(text).not.toContain("APPLE");
  });

  it("covers survival runs, timeouts and duels", () => {
    const base = finished();
    const lost = {
      ...base.view,
      status: "lost" as const,
      livesLeft: 0,
      timedOut: true,
      hintsUsed: 0,
    };
    expect(
      shareText({
        ...base,
        daily: undefined,
        settings: { ...base.settings, mode: "survival" },
        view: lost,
        survival: { streak: 4, total: 1800, over: true },
      }),
    ).toBe("Lexicon Gallows Survival\n⏱️ Out of time\n🔥 Streak 4 · 1800 pts\n🟩🟥🟩🟩🟩");
    expect(
      shareText({
        ...base,
        daily: undefined,
        duel: { from: "Ana" },
        view: { ...lost, timedOut: false },
      }),
    ).toMatch(/^Lexicon Gallows duel from Ana\n❌ Hanged/);
  });
});

describe("settings", () => {
  it("falls back per field, so one bad value doesn't reset the rest", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("not json")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("42")).toEqual(DEFAULT_SETTINGS);
    expect(
      parseSettings(JSON.stringify({ difficulty: "hard", theme: "neon", sound: "yes" })),
    ).toEqual({
      ...DEFAULT_SETTINGS,
      difficulty: "hard",
    });
  });

  it("applies theme and motion to the document, like the boot script", () => {
    const fake = { dataset: {} as Record<string, string> };
    applyDocumentSettings(
      { ...DEFAULT_SETTINGS, theme: "dark", reduceMotion: true },
      fake as never,
    );
    expect(fake.dataset).toEqual({ theme: "dark", motion: "reduce" });
    applyDocumentSettings(DEFAULT_SETTINGS, fake as never);
    expect(fake.dataset).toEqual({});

    const boot = { dataset: {} as Record<string, string> };
    const storage = { getItem: () => JSON.stringify({ theme: "light", reduceMotion: true }) };
    new Function("localStorage", "document", SETTINGS_BOOT_SCRIPT)(storage, {
      documentElement: boot,
    });
    expect(boot.dataset).toEqual({ theme: "light", motion: "reduce" });
  });
});
