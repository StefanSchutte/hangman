"use server";

import { z } from "zod";
import type { Definition } from "@/lib/words/definitions";
import { getDefinition } from "@/lib/words/server";

const WordInput = z.string().regex(/^[a-zA-Z' -]{1,32}$/);

/** Dictionary lookup for the "learn the word" card shown after a round. */
export async function defineWord(word: string): Promise<Definition | null> {
  const parsed = WordInput.safeParse(word);
  if (!parsed.success) return null;
  try {
    return await getDefinition(parsed.data.toLowerCase());
  } catch {
    return null;
  }
}
