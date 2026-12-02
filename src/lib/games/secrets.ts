import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import { z } from "zod";
import { DIFFICULTIES } from "@/lib/engine/config";
import { normaliseWord } from "@/lib/engine/game";
import { isCleanText, isSafeWord } from "@/lib/words/safety";
import type { WordEntry } from "@/lib/words/types";
import { DAILY_DIFFICULTY } from "./modes";

/**
 * Server secrets for the daily word and duel links. Both are derived from one GAME_SECRET
 * with different labels, so a leak of one derived key says nothing about the other.
 */
export function deriveKey(secret: string, label: string): Buffer {
  return createHash("sha256").update(`${label}\0${secret}`).digest();
}

// ------------------------------------------------------------------ daily word

/**
 * Picks the daily word with an HMAC of the date. Anyone can read this code, but without the
 * server secret nobody can work out tomorrow's word in advance.
 */
export function pickDailyWord(
  entries: readonly WordEntry[],
  date: string,
  secret: string,
): WordEntry {
  const pool = entries.filter((e) => e.difficulty === DAILY_DIFFICULTY && !/[ -]/.test(e.word));
  if (pool.length === 0) throw new Error("The word bank has no daily-eligible words");
  const digest = createHmac("sha256", deriveKey(secret, "daily")).update(date).digest();
  return pool[digest.readUIntBE(0, 6) % pool.length]!;
}

// ------------------------------------------------------------------ duel links

export const DUEL_LIMITS = { minLetters: 3, maxLength: 24, clue: 80, from: 24 } as const;
export const DUEL_TTL_MS = 30 * 86_400_000;

const TEXT = /^[\p{L}\p{N} .,!?'"()-]*$/u;

/** A player-chosen word: letters with single spaces, hyphens or apostrophes between them. */
export const DuelWord = z
  .string()
  .transform((w) => normaliseWord(w))
  .refine((w) => /^[A-Z]+(?:[ '-][A-Z]+)*$/.test(w), "Letters only (spaces and hyphens allowed)")
  .refine(
    (w) => w.replace(/[^A-Z]/g, "").length >= DUEL_LIMITS.minLetters,
    `At least ${DUEL_LIMITS.minLetters} letters`,
  )
  .refine((w) => w.length <= DUEL_LIMITS.maxLength, `At most ${DUEL_LIMITS.maxLength} characters`)
  .refine((w) => isSafeWord(w), "Please choose a different word");

const cleanText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(TEXT, "Letters, numbers and simple punctuation only")
    .refine((t) => isCleanText(t.replace(/[^\p{L} -]/gu, " ")), "Please keep it friendly")
    .transform((t) => t.replace(/\s+/g, " ") || undefined)
    .optional();

export const DuelInput = z.object({
  word: DuelWord,
  difficulty: z.enum(DIFFICULTIES).default("medium"),
  clue: cleanText(DUEL_LIMITS.clue),
  from: cleanText(DUEL_LIMITS.from),
});
export type DuelInput = z.output<typeof DuelInput>;

const DuelPayload = z.object({
  v: z.literal(1),
  w: z.string(),
  d: z.enum(DIFFICULTIES),
  c: z.string().optional(),
  f: z.string().optional(),
  t: z.number(),
});

export interface Duel extends DuelInput {
  createdAt: number;
}

/**
 * Seals a duel into a URL-safe token with AES-256-GCM: the word is unreadable without the
 * server key, and any tampering fails authentication.
 * Layout: base64url( iv[12] | tag[16] | ciphertext ).
 */
export function sealDuel(duel: Duel, secret: string): string {
  const payload: z.input<typeof DuelPayload> = {
    v: 1,
    w: duel.word,
    d: duel.difficulty,
    c: duel.clue,
    f: duel.from,
    t: duel.createdAt,
  };
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(secret, "duel"), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

/** Opens a duel token; null if it is malformed, forged, tampered with or expired. */
export function openDuel(token: string, secret: string, now = Date.now()): Duel | null {
  if (!/^[A-Za-z0-9_-]{40,600}$/.test(token)) return null;
  try {
    const raw = Buffer.from(token, "base64url");
    // Base64 decoding ignores spare low bits and a dangling character, so several strings decode
    // to the same bytes. Only the exact string we issued is accepted; otherwise an edited link
    // would open the same duel under a new resume key and allow a replay.
    if (raw.toString("base64url") !== token) return null;
    const decipher = createDecipheriv(
      "aes-256-gcm",
      deriveKey(secret, "duel"),
      raw.subarray(0, 12),
    );
    decipher.setAuthTag(raw.subarray(12, 28));
    const text = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString();
    const p = DuelPayload.parse(JSON.parse(text));
    if (now - p.t > DUEL_TTL_MS || p.t - now > 60_000) return null;
    return { word: p.w, difficulty: p.d, clue: p.c, from: p.f, createdAt: p.t };
  } catch {
    return null;
  }
}

/**
 * Stable, non-reversible id for a duel (used to resume it). Hashes the decoded bytes rather
 * than the string, so spelling variants of one token can never get separate ids.
 */
export function duelId(token: string): string {
  return createHash("sha256")
    .update(Buffer.from(token, "base64url"))
    .digest("base64url")
    .slice(0, 22);
}

/** How long a duel's "already played" marker must live: the token's remaining life. */
export function duelRemainingSeconds(duel: Duel, now = Date.now()): number {
  return Math.max(60, Math.ceil((duel.createdAt + DUEL_TTL_MS - now) / 1000));
}
