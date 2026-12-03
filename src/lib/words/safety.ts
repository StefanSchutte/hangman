import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from "obscenity";

const profanity = new RegExpMatcher({
  ...englishDataset.build(),
  ...englishRecommendedTransformers,
});

/**
 * Not profanity, but not something a casual word game should hand a player at random.
 * Matched as whole words or as the start of a word ("suicid" catches suicide/suicidal).
 */
const SENSITIVE_STEMS = [
  "abort",
  "abuse",
  "aids",
  "assassin",
  "bomb",
  "corpse",
  "drug",
  "genocid",
  "hitler",
  "holocaust",
  "kill",
  "massacr",
  "murder",
  "nazi",
  "overdose",
  "porn",
  "rape",
  "rapist",
  "slave",
  "slaughter",
  "suicid",
  "terror",
  "torture",
  "victim",
];

/**
 * Exact-match blocklist for slurs and words a general-audience game shouldn't serve that the
 * profanity matcher misses. Exact match (not prefix) so "hello" and "japan" stay playable.
 */
const BLOCKED_WORDS = new Set([
  "aborigine",
  "bastard",
  "bitch",
  "chink",
  "coon",
  "crap",
  "cripple",
  "dago",
  "damn",
  "drunk",
  "dyke",
  "fag",
  "gook",
  "gyp",
  "gypsy",
  "hell",
  "homo",
  "honky",
  "hooker",
  "jap",
  "kike",
  "midget",
  "naked",
  "negro",
  "nude",
  "paki",
  "pimp",
  "piss",
  "queer",
  "redskin",
  "retard",
  "retarded",
  "sexy",
  "slut",
  "spaz",
  "spic",
  "squaw",
  "tranny",
  "whore",
  "wop",
]);

export const MIN_LENGTH = 3;
export const MAX_LENGTH = 16;

/** Lowercase letters, optionally joined by single hyphens or spaces. */
const SHAPE = /^[a-z]+(?:[- ][a-z]+)*$/;

export function isPlayableShape(word: string): boolean {
  const letters = word.replace(/[^a-z]/g, "").length;
  return SHAPE.test(word) && letters >= MIN_LENGTH && word.length <= MAX_LENGTH;
}

/**
 * The cheap part of the safety check (exact blocklist + sensitive stems, no regex matcher).
 * Used when loading the prebuilt bank, which already passed the full check at build time.
 */
export function isBlockedWord(word: string): boolean {
  return word
    .toLowerCase()
    .split(/[- ]/)
    .some((part) => BLOCKED_WORDS.has(part) || SENSITIVE_STEMS.some((st) => part.startsWith(st)));
}

export function isSafeWord(word: string): boolean {
  const lower = word.toLowerCase();
  if (profanity.hasMatch(lower)) return false;
  return !lower
    .split(/[- ]/)
    .some((part) => BLOCKED_WORDS.has(part) || SENSITIVE_STEMS.some((s) => part.startsWith(s)));
}

/**
 * For free text players write (duel clues, names): no profanity or slurs, but topic words are
 * fine there ("a killer whale"), unlike for words the game hands out.
 */
export function isCleanText(text: string): boolean {
  const lower = text.toLowerCase();
  if (profanity.hasMatch(lower)) return false;
  return !lower.split(/[- ]/).some((part) => BLOCKED_WORDS.has(part));
}

/** A word may be served to players only if it has a playable shape and is safe. */
export function isAcceptableWord(word: string): boolean {
  return isPlayableShape(word) && isSafeWord(word);
}
