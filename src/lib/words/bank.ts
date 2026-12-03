import bankJson from "@/data/word-bank.json";
import { decodeBank, type BankFile, type BuiltBank } from "./bank-builder";
import { isBlockedWord } from "./safety";

let cached: BuiltBank | null = null;

/**
 * The curated CEFR word bank, decoded once per server instance. The blocklist runs again
 * here (not only when the bank was built), so a word added to it stops being served
 * immediately, without regenerating the bank. (The slower profanity matcher already ran at
 * build time.)
 */
export function getWordBank(): BuiltBank {
  if (!cached) {
    const bank = decodeBank(bankJson as unknown as BankFile);
    cached = { ...bank, entries: bank.entries.filter((e) => !isBlockedWord(e.word)) };
  }
  return cached;
}

export function getBankMeta(): Pick<BankFile, "generatedAt" | "sources"> & { size: number } {
  const file = bankJson as unknown as BankFile;
  return { generatedAt: file.generatedAt, sources: file.sources, size: file.words.length };
}
