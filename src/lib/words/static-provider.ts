import { DIFFICULTIES } from "@/lib/engine/config";
import type { ProviderOptions, WordEntry, WordProvider, WordRequest } from "./types";

/**
 * Serves words from an in-memory list. Backs the curated CEFR bank.
 * If a category has no words at the requested level, it widens to the nearest levels
 * so category play never dead-ends.
 */
export class StaticWordProvider implements WordProvider {
  constructor(
    private readonly entries: readonly WordEntry[],
    readonly id: string = "static",
  ) {}

  async getWord(request: WordRequest, options: ProviderOptions = {}): Promise<WordEntry> {
    const random = options.random ?? Math.random;
    const exclude = new Set((request.exclude ?? []).map((w) => w.toLowerCase()));
    const inCategory = request.category
      ? this.entries.filter((e) => e.category === request.category)
      : this.entries;

    const pool = this.nearestLevelPool(inCategory, request.difficulty);
    if (pool.length === 0) {
      throw new Error(`No words for ${request.difficulty}/${request.category ?? "any"}`);
    }

    // Prefer unseen words; if the player has seen them all, allow repeats.
    const fresh = pool.filter((e) => !exclude.has(e.word.toLowerCase()));
    const choices = fresh.length > 0 ? fresh : pool;
    const pick = choices[Math.floor(random() * choices.length)]!;
    return { ...pick, source: pick.source ?? this.id };
  }

  private nearestLevelPool(entries: readonly WordEntry[], level: WordRequest["difficulty"]) {
    const target = DIFFICULTIES.indexOf(level);
    for (let distance = 0; distance < DIFFICULTIES.length; distance++) {
      const levels = new Set(
        [target - distance, target + distance]
          .filter((i) => i >= 0 && i < DIFFICULTIES.length)
          .map((i) => DIFFICULTIES[i]),
      );
      const pool = entries.filter((e) => levels.has(e.difficulty));
      if (pool.length > 0) return pool;
    }
    return [];
  }
}
