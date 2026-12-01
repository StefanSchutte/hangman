import type { Difficulty } from "@/lib/engine/config";
import { categorise } from "./bank-builder";
import { DEFAULT_BANDS, scoreWord, type DifficultyBands } from "./difficulty";
import { isAcceptableWord } from "./safety";
import type { ProviderOptions, WordEntry, WordProvider, WordRequest } from "./types";

type Fetch = typeof fetch;

interface DatamuseWord {
  word: string;
  tags?: string[];
}

const LENGTHS: Record<Difficulty, [min: number, max: number]> = {
  easy: [4, 7],
  medium: [5, 9],
  hard: [6, 10],
  expert: [5, 12],
};

/** Easier levels start words with friendlier letters. */
const START_LETTERS: Record<Difficulty, string> = {
  easy: "abcdefghlmnprstw",
  medium: "abcdefghilmnoprstuw",
  hard: "abcdefghijklmnopqrstuvwy",
  expert: "abcdefghijklmnopqrstuvwxyz",
};

/** Ignore extremely rare tokens (typos, OCR noise) even for Expert. Zipf 1.5 ≈ 0.03 per million. */
const MIN_ZIPF = 1.5;

const POS: Record<string, string> = { n: "noun", v: "verb", adj: "adjective", adv: "adverb" };

/**
 * Live word source: asks Datamuse for words matching a random pattern (e.g. "k?????"),
 * scores each with our difficulty model and keeps those that land in the requested band.
 * Datamuse has no categories, so category requests go to the curated bank instead.
 */
export class DatamuseProvider implements WordProvider {
  readonly id = "datamuse";
  private readonly fetch: Fetch;
  private readonly bands: DifficultyBands;
  private readonly baseUrl: string;

  constructor(options: { fetch?: Fetch; bands?: DifficultyBands; baseUrl?: string } = {}) {
    this.fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.bands = options.bands ?? DEFAULT_BANDS;
    this.baseUrl = options.baseUrl ?? "https://api.datamuse.com";
  }

  supports(request: WordRequest): boolean {
    return request.category === undefined;
  }

  async getWord(request: WordRequest, options: ProviderOptions = {}): Promise<WordEntry> {
    const random = options.random ?? Math.random;
    const exclude = new Set((request.exclude ?? []).map((w) => w.toLowerCase()));
    const [min, max] = LENGTHS[request.difficulty];
    const letters = START_LETTERS[request.difficulty];

    for (let attempt = 0; attempt < 3; attempt++) {
      const first = letters[Math.floor(random() * letters.length)]!;
      const length = min + Math.floor(random() * (max - min + 1));
      const pattern = first + "?".repeat(length - 1);
      const url = `${this.baseUrl}/words?sp=${pattern}&md=fp&max=1000`;

      const res = await this.fetch(url, { signal: options.signal });
      if (!res.ok) throw new Error(`Datamuse responded ${res.status}`);
      const words = (await res.json()) as DatamuseWord[];
      if (!Array.isArray(words)) throw new Error("Unexpected Datamuse response");

      const matches = words.flatMap((w) => {
        const entry = this.toEntry(w);
        return entry && entry.difficulty === request.difficulty && !exclude.has(entry.word)
          ? [entry]
          : [];
      });
      if (matches.length > 0) return matches[Math.floor(random() * matches.length)]!;
    }
    throw new Error(`Datamuse had no ${request.difficulty} words after 3 attempts`);
  }

  private toEntry(w: DatamuseWord): WordEntry | null {
    const tags = w.tags ?? [];
    if (tags.includes("prop")) return null;
    const pos = tags.map((t) => POS[t]).find(Boolean);
    if (!pos || !isAcceptableWord(w.word)) return null;
    const f = Number(tags.find((t) => t.startsWith("f:"))?.slice(2));
    if (!(f > 0)) return null;
    const zipf = Math.log10(f) + 3;
    if (zipf < MIN_ZIPF) return null;

    const { score, difficulty } = scoreWord({ word: w.word, zipf }, this.bands);
    return {
      word: w.word,
      difficulty,
      category: categorise({ pos, topics: [] }),
      zipf: Math.round(zipf * 100) / 100,
      score,
      source: this.id,
    };
  }
}
