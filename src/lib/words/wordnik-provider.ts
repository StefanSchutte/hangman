import type { Difficulty } from "@/lib/engine/config";
import { DEFAULT_BANDS, scoreWord, type DifficultyBands } from "./difficulty";
import { isAcceptableWord } from "./safety";
import type { ProviderOptions, WordEntry, WordProvider, WordRequest } from "./types";

type Fetch = typeof fetch;

/** Wordnik corpus-count windows per level (higher count = more common word). */
const CORPUS: Record<
  Difficulty,
  { min: number; max: number; minLength: number; maxLength: number }
> = {
  easy: { min: 20_000, max: -1, minLength: 4, maxLength: 7 },
  medium: { min: 5_000, max: 50_000, minLength: 5, maxLength: 9 },
  hard: { min: 1_000, max: 10_000, minLength: 6, maxLength: 10 },
  expert: { min: 100, max: 2_000, minLength: 5, maxLength: 12 },
};

const EXCLUDED_POS = [
  "proper-noun",
  "proper-noun-plural",
  "proper-noun-posessive",
  "abbreviation",
  "affix",
  "suffix",
  "family-name",
  "given-name",
  "noun-posessive",
].join(",");

/**
 * Optional live source using Wordnik's randomWords endpoint. Enabled only when
 * WORDNIK_API_KEY is set. The level comes from Wordnik's corpus counts.
 */
export class WordnikProvider implements WordProvider {
  readonly id = "wordnik";
  private readonly fetch: Fetch;
  private readonly bands: DifficultyBands;

  constructor(
    private readonly apiKey: string,
    options: { fetch?: Fetch; bands?: DifficultyBands } = {},
  ) {
    this.fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.bands = options.bands ?? DEFAULT_BANDS;
  }

  supports(request: WordRequest): boolean {
    return request.category === undefined;
  }

  async getWord(request: WordRequest, options: ProviderOptions = {}): Promise<WordEntry> {
    const random = options.random ?? Math.random;
    const c = CORPUS[request.difficulty];
    const params = new URLSearchParams({
      hasDictionaryDef: "true",
      excludePartOfSpeech: EXCLUDED_POS,
      minCorpusCount: String(c.min),
      maxCorpusCount: String(c.max),
      minLength: String(c.minLength),
      maxLength: String(c.maxLength),
      limit: "50",
      api_key: this.apiKey,
    });
    const res = await this.fetch(`https://api.wordnik.com/v4/words.json/randomWords?${params}`, {
      signal: options.signal,
    });
    if (!res.ok) throw new Error(`Wordnik responded ${res.status}`);
    const body = (await res.json()) as { word?: string }[];
    if (!Array.isArray(body)) throw new Error("Unexpected Wordnik response");

    const exclude = new Set((request.exclude ?? []).map((w) => w.toLowerCase()));
    const words = body
      .map((w) => w.word ?? "")
      .filter((w) => w === w.toLowerCase() && isAcceptableWord(w) && !exclude.has(w));
    if (words.length === 0) throw new Error("Wordnik returned no usable words");

    const word = words[Math.floor(random() * words.length)]!;
    return {
      word,
      difficulty: request.difficulty,
      category: "general",
      score: scoreWord({ word }, this.bands).score,
      source: this.id,
    };
  }
}
