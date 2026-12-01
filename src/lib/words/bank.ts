import bankJson from "@/data/word-bank.json";
import { decodeBank, type BankFile, type BuiltBank } from "./bank-builder";

let cached: BuiltBank | null = null;

/** The curated CEFR word bank, decoded once per server instance. */
export function getWordBank(): BuiltBank {
  cached ??= decodeBank(bankJson as unknown as BankFile);
  return cached;
}

export function getBankMeta(): Pick<BankFile, "generatedAt" | "sources"> & { size: number } {
  const file = bankJson as unknown as BankFile;
  return { generatedAt: file.generatedAt, sources: file.sources, size: file.words.length };
}
