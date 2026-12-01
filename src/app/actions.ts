"use server";

import { z } from "zod";
import { DIFFICULTIES } from "@/lib/engine/config";
import type { Definition } from "@/lib/words/definitions";
import { getDefinition, getWordService } from "@/lib/words/server";
import { CATEGORIES, WORD_SOURCES, type WordEntry } from "@/lib/words/types";

const NextWordInput = z.object({
  difficulty: z.enum(DIFFICULTIES),
  category: z.enum(CATEGORIES).optional(),
  source: z.enum(WORD_SOURCES).default("curated"),
  exclude: z.array(z.string().max(32)).max(50).default([]),
});

/**
 * Picks the next word. (Until the server-authoritative phase the word is returned to the
 * client; afterwards this returns a game id and masked state only.)
 */
export async function nextWord(input: z.input<typeof NextWordInput>): Promise<WordEntry> {
  const { source, ...request } = NextWordInput.parse(input);
  return getWordService().getWord(request, source);
}

const WordInput = z.string().regex(/^[a-zA-Z' -]{1,32}$/);

export async function defineWord(word: string): Promise<Definition | null> {
  const parsed = WordInput.safeParse(word);
  if (!parsed.success) return null;
  try {
    return await getDefinition(parsed.data.toLowerCase());
  } catch {
    return null;
  }
}
