/**
 * Pure functions that turn the CEFR-J / Octanove CSVs (+ WordNet categories and Datamuse
 * frequencies) into the curated word bank. All IO lives in scripts/build-word-bank.ts.
 */
import { DIFFICULTIES, type Difficulty } from "@/lib/engine/config";
import {
  CEFR_LEVELS,
  calibrateBands,
  difficultyForScore,
  isCefrLevel,
  scoreWord,
  type CefrLevel,
  type DifficultyBands,
} from "./difficulty";
import { isAcceptableWord } from "./safety";
import { CATEGORIES, type Category, type WordEntry } from "./types";

// ---------------------------------------------------------------- CSV

/** Minimal RFC 4180 parser: quoted fields, escaped quotes, commas and newlines in quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

// ---------------------------------------------------------------- source rows

export interface SourceRow {
  headword: string;
  pos: string;
  cefr: CefrLevel;
  topics: string[];
}

/** Reads either CSV (header: headword,pos,CEFR,...). Extra columns are treated as topic tags. */
export function rowsFromCsv(text: string): SourceRow[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) return [];
  const col = (name: string) => header.findIndex((h) => h.trim().toLowerCase() === name);
  const iWord = col("headword");
  const iPos = col("pos");
  const iCefr = col("cefr");
  if (iWord < 0 || iPos < 0 || iCefr < 0) throw new Error("CSV is missing headword/pos/CEFR");
  const topicCols = header
    .map((h, i) => ({ h: h.trim().toLowerCase(), i }))
    .filter(({ h }) => h.startsWith("coreinventory") || h === "threshold")
    .map(({ i }) => i);

  return rows.flatMap((r) => {
    const cefr = r[iCefr]?.trim().toUpperCase();
    if (!isCefrLevel(cefr)) return [];
    return [
      {
        headword: r[iWord]?.trim() ?? "",
        pos: r[iPos]?.trim().toLowerCase() ?? "",
        cefr,
        topics: topicCols.map((i) => r[i]?.trim() ?? "").filter(Boolean),
      },
    ];
  });
}

/** "a.m./A.M./am" -> first variant; returns null when unusable for Hangman. */
export function normaliseHeadword(headword: string): string | null {
  const first = headword.split("/")[0]!.trim().toLowerCase();
  return isAcceptableWord(first) ? first : null;
}

export const PLAYABLE_POS = new Set(["noun", "verb", "adjective", "adverb"]);

// ---------------------------------------------------------------- categories

/** Human-curated CEFR-J topic tags win over WordNet when they map cleanly. */
const TOPIC_CATEGORY: [prefix: string, category: Category][] = [
  ["work and jobs", "work"],
  ["education", "school"],
  ["objects and rooms", "home"],
  ["house and home", "home"],
  ["things in the town", "places"],
  ["nationalities and countries", "places"],
  ["food and drink", "food"],
  ["travel", "travel"],
  ["ways of travelling", "travel"],
  ["holidays", "travel"],
  ["hobbies", "hobbies"],
  ["leisure", "hobbies"],
  ["free time", "hobbies"],
  ["arts", "hobbies"],
  ["film", "hobbies"],
  ["books and literature", "hobbies"],
  ["media", "hobbies"],
  ["family life", "people"],
  ["relations with other people", "people"],
  ["personal", "people"],
  ["clothes", "things"],
  ["shopping", "things"],
  ["health and body", "body"],
  ["colours", "qualities"],
];

/** WordNet 3.x lexicographer files, indexed by lex_filenum. */
export const LEXNAMES = [
  "adj.all",
  "adj.pert",
  "adv.all",
  "noun.Tops",
  "noun.act",
  "noun.animal",
  "noun.artifact",
  "noun.attribute",
  "noun.body",
  "noun.cognition",
  "noun.communication",
  "noun.event",
  "noun.feeling",
  "noun.food",
  "noun.group",
  "noun.location",
  "noun.motive",
  "noun.object",
  "noun.person",
  "noun.phenomenon",
  "noun.plant",
  "noun.possession",
  "noun.process",
  "noun.quantity",
  "noun.relation",
  "noun.shape",
  "noun.state",
  "noun.substance",
  "noun.time",
  "verb.body",
  "verb.change",
  "verb.cognition",
  "verb.communication",
  "verb.competition",
  "verb.consumption",
  "verb.contact",
  "verb.creation",
  "verb.emotion",
  "verb.motion",
  "verb.perception",
  "verb.possession",
  "verb.social",
  "verb.stative",
  "verb.weather",
  "adj.ppl",
] as const;

const LEXNAME_CATEGORY: Partial<Record<string, Category>> = {
  "noun.animal": "animals",
  "noun.food": "food",
  "noun.plant": "nature",
  "noun.object": "nature",
  "noun.phenomenon": "nature",
  "noun.body": "body",
  "noun.person": "people",
  "noun.artifact": "things",
  "noun.location": "places",
  "noun.feeling": "feelings",
  "noun.motive": "feelings",
  "noun.substance": "science",
  "noun.process": "science",
  "noun.shape": "science",
  "verb.emotion": "feelings",
};

export function categorise(input: {
  pos: string;
  topics: readonly string[];
  lexname?: string;
}): Category {
  for (const topic of input.topics) {
    const t = topic.toLowerCase();
    const hit = TOPIC_CATEGORY.find(([prefix]) => t.startsWith(prefix));
    if (hit) return hit[1];
  }
  const fromLex = input.lexname ? LEXNAME_CATEGORY[input.lexname] : undefined;
  if (fromLex) return fromLex;
  if (input.pos === "verb") return "actions";
  if (input.pos === "adjective" || input.pos === "adverb") return "qualities";
  return "general";
}

// ---------------------------------------------------------------- WordNet

/** Parses one index.<pos> line; returns the lemma and its synset offsets (most common first). */
export function parseWordNetIndexLine(line: string): { lemma: string; offsets: number[] } | null {
  if (line.startsWith(" ") || line.trim() === "") return null; // licence header
  const parts = line.trim().split(/\s+/);
  const synsetCount = Number(parts[2]);
  if (!Number.isInteger(synsetCount) || synsetCount < 1) return null;
  const offsets = parts.slice(-synsetCount).map(Number);
  return { lemma: parts[0]!.replace(/_/g, " "), offsets };
}

/** Reads the lexicographer file name of the synset at a byte offset in a data.<pos> file. */
export function lexnameAt(data: string, offset: number): string | undefined {
  const fields = data.slice(offset, offset + 40).split(" ");
  return LEXNAMES[Number(fields[1])];
}

// ---------------------------------------------------------------- bank

export interface Candidate {
  word: string;
  pos: string;
  cefr: CefrLevel;
  topics: string[];
}

/** Dedupes by word, keeping the lowest CEFR level and merging topic tags. */
export function mergeCandidates(rows: readonly SourceRow[]): Candidate[] {
  const byWord = new Map<string, Candidate>();
  for (const row of rows) {
    if (!PLAYABLE_POS.has(row.pos)) continue;
    const word = normaliseHeadword(row.headword);
    if (!word) continue;
    const existing = byWord.get(word);
    if (!existing) {
      byWord.set(word, { word, pos: row.pos, cefr: row.cefr, topics: [...row.topics] });
      continue;
    }
    const lower = CEFR_LEVELS.indexOf(row.cefr) < CEFR_LEVELS.indexOf(existing.cefr);
    byWord.set(word, {
      word,
      pos: lower ? row.pos : existing.pos,
      cefr: lower ? row.cefr : existing.cefr,
      topics: [...new Set([...existing.topics, ...row.topics])],
    });
  }
  return [...byWord.values()].sort((a, b) => a.word.localeCompare(b.word));
}

export interface ScoredCandidate extends Candidate {
  zipf?: number;
  lexname?: string;
}

export interface BuiltBank {
  bands: DifficultyBands;
  entries: WordEntry[];
}

export function buildBank(candidates: readonly ScoredCandidate[]): BuiltBank {
  const scored = candidates.map((c) => ({
    c,
    score: scoreWord({ word: c.word, zipf: c.zipf, cefr: c.cefr }).score,
  }));
  const bands = calibrateBands(scored.map((s) => s.score));
  const entries = scored.map(({ c, score }) => ({
    word: c.word,
    difficulty: difficultyForScore(score, bands),
    category: categorise(c),
    cefr: c.cefr,
    zipf: c.zipf === undefined ? undefined : Math.round(c.zipf * 100) / 100,
    score,
    source: "curated",
  }));
  return { bands, entries };
}

// ---------------------------------------------------------------- file format

/** Compact on-disk format: one tuple per word keeps the JSON small. */
export type BankTuple = [
  word: string,
  difficulty: number,
  category: number,
  cefr: number,
  zipf: number | null,
  score: number,
];

export interface BankFile {
  version: 1;
  generatedAt: string;
  sources: string[];
  bands: DifficultyBands;
  difficulties: readonly Difficulty[];
  categories: readonly Category[];
  cefr: readonly CefrLevel[];
  words: BankTuple[];
}

export function encodeBank(
  bank: BuiltBank,
  meta: { generatedAt: string; sources: string[] },
): BankFile {
  return {
    version: 1,
    ...meta,
    bands: bank.bands,
    difficulties: DIFFICULTIES,
    categories: CATEGORIES,
    cefr: CEFR_LEVELS,
    words: bank.entries.map((e) => [
      e.word,
      DIFFICULTIES.indexOf(e.difficulty),
      CATEGORIES.indexOf(e.category),
      e.cefr ? CEFR_LEVELS.indexOf(e.cefr) : -1,
      e.zipf ?? null,
      e.score ?? 0,
    ]),
  };
}

export function decodeBank(file: BankFile): BuiltBank {
  if (file.version !== 1) throw new Error(`Unsupported word bank version ${String(file.version)}`);
  const entries = file.words.map(([word, d, c, cefr, zipf, score]) => ({
    word,
    difficulty: file.difficulties[d]!,
    category: file.categories[c]!,
    cefr: cefr >= 0 ? file.cefr[cefr] : undefined,
    zipf: zipf ?? undefined,
    score,
    source: "curated",
  }));
  return { bands: file.bands, entries };
}
