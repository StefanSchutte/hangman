import { z } from "zod";
import { BLANK, type HelpContext, type WordHelp } from "./types";

/**
 * Shared prompt for every AI provider. The model only ever sees a validated game word
 * (letters, spaces, hyphens, apostrophes), so there is no user text to inject.
 */
export const SYSTEM_PROMPT = [
  "You write hints for a Hangman word game played by English learners.",
  "Never write the target word, any form of it, or its spelling in any hint.",
  "Use plain, friendly English a learner at the given level understands.",
  'Reply with one JSON object only, no markdown, with exactly these keys: "clue", "example", "explanation".',
  '"clue": one short sentence (max 15 words) that points to the meaning without naming it.',
  `"example": one natural sentence that uses the word, with the word replaced by ${BLANK}.`,
  '"explanation": two or three sentences teaching what the word means and how it is used.',
].join("\n");

const LEVEL_HINT: Record<HelpContext["difficulty"], string> = {
  easy: "beginner (A1-A2)",
  medium: "intermediate (B1-B2)",
  hard: "advanced (C1)",
  expert: "proficient (C2)",
};

export function userPrompt(ctx: HelpContext): string {
  const level = ctx.cefr ? `CEFR ${ctx.cefr}` : LEVEL_HINT[ctx.difficulty];
  const lines = [`Target word: "${ctx.word}"`, `Learner level: ${level}`];
  if (ctx.category && ctx.category !== "general") lines.push(`Topic: ${ctx.category}`);
  return lines.join("\n");
}

const RawHelp = z.object({
  clue: z.string().trim().min(3).max(200),
  example: z.string().trim().max(300).optional(),
  explanation: z.string().trim().min(10).max(700),
});

/** Pulls the first JSON object out of a model reply (models sometimes add code fences). */
export function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("No JSON object in the reply");
  return JSON.parse(text.slice(start, end + 1));
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Replaces the target word (and simple inflections of it, and each long part of a phrase)
 * with BLANK. Belt and braces: the prompt already forbids the word, but a hint must never
 * leak it even if a model ignores that.
 */
export function maskTarget(text: string, word: string): string {
  const target = word.toLowerCase().trim();
  const parts = [target, ...target.split(/[\s-]+/).filter((p) => p.length >= 4)];
  const stems = new Set<string>();
  for (const p of parts) {
    stems.add(p);
    if (p.length >= 4 && p.endsWith("e")) stems.add(p.slice(0, -1)); // bake -> bak(ing)
    if (p.length >= 5 && p.endsWith("y")) stems.add(p.slice(0, -1)); // carry -> carri(es)
  }
  const alternatives = [...stems].sort((a, b) => b.length - a.length).map(escape);
  const pattern = new RegExp(
    `\\b(?:${alternatives.join("|")})(?:s|es|ed|d|ing|er|ers|est|ly|ies|ied|ier|iest|ily|iness)?\\b`,
    "gi",
  );
  return text.replace(pattern, BLANK);
}

/** Validates and sanitises a model reply into WordHelp. Throws if it is unusable. */
export function parseHelp(text: string, ctx: HelpContext, source: string): WordHelp {
  const raw = RawHelp.parse(extractJson(text));
  const clue = maskTarget(raw.clue, ctx.word);
  // A clue that was mostly the word is useless; let the next provider try.
  if (clue.replaceAll(BLANK, "").replace(/\W/g, "").length < 3) {
    throw new Error("Clue gave the word away");
  }
  const example = raw.example ? maskTarget(raw.example, ctx.word) : undefined;
  return {
    clue,
    example: example?.includes(BLANK) ? example : undefined,
    explanation: raw.explanation,
    source,
  };
}
