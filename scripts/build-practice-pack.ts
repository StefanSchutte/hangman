/**
 * Builds the offline practice word pack (src/data/practice-pack.json) from the curated bank:
 * common single words (CEFR A1–B1, 4–9 letters) so practice works without a network.
 * Practice words live in the browser, so practice rounds never count for XP or leaderboards.
 *
 *   npm run words:practice
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { getWordBank } from "../src/lib/words/bank";
import { isAcceptableWord } from "../src/lib/words/safety";

const SIZE = 600;
const entries = getWordBank().entries.filter(
  (e) =>
    (e.cefr === "A1" || e.cefr === "A2" || e.cefr === "B1") &&
    /^[a-z]{4,9}$/.test(e.word) &&
    e.category !== "general" &&
    isAcceptableWord(e.word),
);

// Deterministic spread across the list (no randomness: the file should rebuild identically).
const step = entries.length / SIZE;
const pack = Array.from(
  { length: Math.min(SIZE, entries.length) },
  (_, i) => entries[Math.floor(i * step)]!,
).map((e) => [e.word, e.category] as const);

const out = join(process.cwd(), "src/data/practice-pack.json");
writeFileSync(out, JSON.stringify(pack) + "\n");
console.log(`[words:practice] ${pack.length} words from ${entries.length} candidates -> ${out}`);
