/**
 * Builds src/data/word-bank.json from open data:
 *   - CEFR-J Vocabulary Profile 1.5 (A1-B2) and Octanove Vocabulary Profile (C1-C2)
 *   - WordNet 3.1 lexicographer files for categories
 *   - Datamuse word frequencies (Google Books Ngram based) for familiarity
 *
 * Run:  npm run words:build
 * Network results are cached in scripts/.cache so re-runs are fast and offline-friendly.
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import wordnet from "wordnet-db";
import {
  buildBank,
  encodeBank,
  lexnameAt,
  mergeCandidates,
  parseWordNetIndexLine,
  rowsFromCsv,
  type ScoredCandidate,
} from "../src/lib/words/bank-builder";
import { DIFFICULTIES } from "../src/lib/engine/config";

const ROOT = path.resolve(import.meta.dirname, "..");
const CACHE = path.join(ROOT, "scripts", ".cache");
const OUT = path.join(ROOT, "src", "data", "word-bank.json");

// Pinned so the bank is reproducible.
const CEFR_COMMIT = "d4e45b75b38f27b30dfc5c44d8c571aec7e7092f";
const SOURCES = [
  "cefrj-vocabulary-profile-1.5.csv",
  "octanove-vocabulary-profile-c1c2-1.0.csv",
].map((file) => ({
  file,
  url: `https://raw.githubusercontent.com/openlanguageprofiles/olp-en-cefrj/${CEFR_COMMIT}/${file}`,
}));

async function cachedText(file: string, url: string): Promise<string> {
  const target = path.join(CACHE, file);
  if (existsSync(target)) return readFile(target, "utf8");
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed (${res.status}): ${url}`);
  const text = await res.text();
  await writeFile(target, text);
  return text;
}

async function loadWordNet(): Promise<Map<string, Map<string, string>>> {
  // pos (as used by CEFR-J) -> lemma -> lexname of its most common sense
  const files = { noun: "noun", verb: "verb", adjective: "adj", adverb: "adv" } as const;
  const result = new Map<string, Map<string, string>>();
  for (const [pos, suffix] of Object.entries(files)) {
    const index = await readFile(path.join(wordnet.path, `index.${suffix}`), "latin1");
    const data = await readFile(path.join(wordnet.path, `data.${suffix}`), "latin1");
    const map = new Map<string, string>();
    for (const line of index.split("\n")) {
      const parsed = parseWordNetIndexLine(line);
      if (!parsed) continue;
      const lexname = lexnameAt(data, parsed.offsets[0]!);
      if (lexname) map.set(parsed.lemma, lexname);
    }
    result.set(pos, map);
  }
  return result;
}

async function loadFrequencies(words: string[]): Promise<Map<string, number>> {
  const cacheFile = path.join(CACHE, "datamuse-frequency.json");
  const cache: Record<string, number | null> = existsSync(cacheFile)
    ? JSON.parse(await readFile(cacheFile, "utf8"))
    : {};
  const todo = words.filter((w) => !(w in cache));
  console.log(`Frequencies: ${words.length - todo.length} cached, ${todo.length} to fetch`);

  let done = 0;
  const CONCURRENCY = 6;
  async function worker(queue: string[]) {
    for (let w = queue.shift(); w !== undefined; w = queue.shift()) {
      const url = `https://api.datamuse.com/words?sp=${encodeURIComponent(w)}&md=f&max=1`;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
          if (!res.ok) throw new Error(String(res.status));
          const [hit] = (await res.json()) as { word: string; tags?: string[] }[];
          const tag = hit?.word === w ? hit.tags?.find((t) => t.startsWith("f:")) : undefined;
          const perMillion = tag ? Number(tag.slice(2)) : NaN;
          // Zipf = log10(frequency per billion words) = log10(per million) + 3
          cache[w] = perMillion > 0 ? Math.log10(perMillion) + 3 : null;
          break;
        } catch (err) {
          if (attempt === 2) console.warn(`  frequency lookup failed for "${w}": ${String(err)}`);
          else await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
        }
      }
      if (++done % 500 === 0) {
        console.log(`  ${done}/${todo.length}`);
        await writeFile(cacheFile, JSON.stringify(cache));
      }
    }
  }
  const queue = [...todo];
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker(queue)));
  await writeFile(cacheFile, JSON.stringify(cache));

  return new Map(
    Object.entries(cache).filter((e): e is [string, number] => typeof e[1] === "number"),
  );
}

async function main() {
  await mkdir(CACHE, { recursive: true });
  await mkdir(path.dirname(OUT), { recursive: true });

  const rows = (await Promise.all(SOURCES.map((s) => cachedText(s.file, s.url)))).flatMap(
    rowsFromCsv,
  );
  const candidates = mergeCandidates(rows);
  console.log(`Source rows: ${rows.length}, playable unique words: ${candidates.length}`);

  const [wn, freq] = await Promise.all([
    loadWordNet(),
    loadFrequencies(candidates.map((c) => c.word)),
  ]);

  const scored: ScoredCandidate[] = candidates.map((c) => ({
    ...c,
    zipf: freq.get(c.word),
    lexname: wn.get(c.pos)?.get(c.word),
  }));

  const bank = buildBank(scored);
  const file = encodeBank(bank, {
    generatedAt: new Date().toISOString(),
    sources: [
      `CEFR-J Wordlist v1.5, Tono Laboratory, TUFS (openlanguageprofiles/olp-en-cefrj@${CEFR_COMMIT.slice(0, 7)})`,
      "Octanove Vocabulary Profile C1/C2 v1.0, Octanove Labs (CC BY-SA 4.0)",
      "WordNet 3.1, Princeton University (categories)",
      "Datamuse API (word frequencies)",
    ],
  });
  await writeFile(OUT, JSON.stringify(file));

  // Summary for the build log.
  console.log(`\nBands: ${JSON.stringify(bank.bands)}`);
  for (const d of DIFFICULTIES) {
    const level = bank.entries.filter((e) => e.difficulty === d);
    const sample = level
      .filter((_, i) => i % Math.max(1, Math.floor(level.length / 8)) === 0)
      .slice(0, 8)
      .map((e) => e.word);
    console.log(`${d.padEnd(7)} ${String(level.length).padStart(5)}  e.g. ${sample.join(", ")}`);
  }
  const byCategory = Object.groupBy(bank.entries, (e) => e.category);
  console.log(
    "\nCategories:",
    Object.entries(byCategory)
      .map(([c, list]) => `${c} ${list?.length ?? 0}`)
      .join(", "),
  );
  console.log(
    `Zipf coverage: ${scored.filter((s) => s.zipf !== undefined).length}/${scored.length}`,
  );
  console.log(`\nWrote ${path.relative(ROOT, OUT)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
