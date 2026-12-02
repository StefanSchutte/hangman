import { DIFFICULTY_CONFIG, type Difficulty } from "./config";

export type GameStatus = "playing" | "won" | "lost";
export type GuessOutcome = "hit" | "miss" | "repeat" | "invalid" | "finished";

/** Full game state. Contains the secret word, so it must stay on the trusted side. */
export interface GameState {
  readonly word: string;
  readonly difficulty: Difficulty;
  readonly maxLives: number;
  readonly guessed: readonly string[];
  /** Wrong whole-word attempts (each costs SOLVE_PENALTY lives). */
  readonly failedSolves: number;
  readonly solved: boolean;
  readonly hintsUsed: number;
  readonly startedAt: number;
  readonly finishedAt: number | null;
  /** Timed mode: the round is lost once the clock passes this instant (epoch ms). */
  readonly deadline?: number | null;
  /** Set when the deadline passed before the word was found. */
  readonly timedOut?: boolean;
}

/** What a player is allowed to see. The word is only included once the game is over. */
export interface PublicGameView {
  readonly masked: readonly (string | null)[];
  readonly difficulty: Difficulty;
  readonly maxLives: number;
  readonly livesLeft: number;
  readonly guessed: readonly string[];
  readonly wrongLetters: readonly string[];
  readonly status: GameStatus;
  readonly hintsUsed: number;
  readonly word: string | null;
  /** Timed mode: milliseconds left when this view was made (null when untimed or over). */
  readonly timeLeftMs: number | null;
  readonly timedOut: boolean;
}

export interface GuessResult {
  readonly state: GameState;
  readonly outcome: GuessOutcome;
}

export const SOLVE_PENALTY = 2;
const LETTER = /^[A-Z]$/;

/** Normalises a word: uppercase, trimmed, internal whitespace collapsed. */
export function normaliseWord(raw: string): string {
  return raw.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().replace(/\s+/g, " ").toUpperCase();
}

/** Letters the player has to find (spaces, hyphens and apostrophes are shown for free). */
export function lettersToFind(word: string): Set<string> {
  return new Set([...word].filter((ch) => LETTER.test(ch)));
}

export function createGame(
  rawWord: string,
  difficulty: Difficulty,
  options: { now?: number; lives?: number; timeLimitMs?: number } = {},
): GameState {
  const word = normaliseWord(rawWord);
  if (lettersToFind(word).size === 0) {
    throw new Error("A game word must contain at least one letter A-Z");
  }
  if (!/^[A-Z '-]+$/.test(word)) {
    throw new Error(`Unsupported characters in word: ${rawWord}`);
  }
  const lives = options.lives ?? DIFFICULTY_CONFIG[difficulty].lives;
  if (!Number.isInteger(lives) || lives < 1 || lives > 12) {
    throw new Error("Lives must be an integer between 1 and 12");
  }
  if (options.timeLimitMs !== undefined && !(options.timeLimitMs > 0)) {
    throw new Error("A time limit must be positive");
  }
  const startedAt = options.now ?? Date.now();
  return {
    word,
    difficulty,
    maxLives: lives,
    guessed: [],
    failedSolves: 0,
    solved: false,
    hintsUsed: 0,
    startedAt,
    finishedAt: null,
    deadline: options.timeLimitMs === undefined ? null : startedAt + options.timeLimitMs,
    timedOut: false,
  };
}

export function wrongLetters(state: GameState): string[] {
  return state.guessed.filter((l) => !state.word.includes(l));
}

export function livesLeft(state: GameState): number {
  const lost = wrongLetters(state).length + state.failedSolves * SOLVE_PENALTY;
  return Math.max(0, state.maxLives - lost);
}

export function getStatus(state: GameState): GameStatus {
  if (state.solved) return "won";
  if (state.timedOut) return "lost";
  const needed = lettersToFind(state.word);
  if ([...needed].every((l) => state.guessed.includes(l))) return "won";
  if (livesLeft(state) === 0) return "lost";
  return "playing";
}

export function maskWord(state: GameState, revealAll = false): (string | null)[] {
  return [...state.word].map((ch) => {
    if (!LETTER.test(ch)) return ch;
    return revealAll || state.guessed.includes(ch) ? ch : null;
  });
}

/**
 * Applies the time limit: a round still in play past its deadline is lost, finishing at the
 * deadline itself. Every move goes through this, so a late move can never count.
 */
export function expireIfDue(state: GameState, now = Date.now()): GameState {
  if (state.deadline == null || now < state.deadline || getStatus(state) !== "playing") {
    return state;
  }
  return { ...state, timedOut: true, finishedAt: state.deadline };
}

function finish(state: GameState, now: number): GameState {
  return getStatus(state) === "playing" ? state : { ...state, finishedAt: now };
}

export function guessLetter(current: GameState, rawLetter: string, now = Date.now()): GuessResult {
  const state = expireIfDue(current, now);
  if (getStatus(state) !== "playing") return { state, outcome: "finished" };
  const letter = rawLetter.trim().toUpperCase();
  if (!LETTER.test(letter)) return { state, outcome: "invalid" };
  if (state.guessed.includes(letter)) return { state, outcome: "repeat" };

  const next = finish({ ...state, guessed: [...state.guessed, letter] }, now);
  return { state: next, outcome: state.word.includes(letter) ? "hit" : "miss" };
}

/** Guess the whole word. A wrong attempt costs SOLVE_PENALTY lives. */
export function solve(current: GameState, attempt: string, now = Date.now()): GuessResult {
  const state = expireIfDue(current, now);
  if (getStatus(state) !== "playing") return { state, outcome: "finished" };
  const guess = normaliseWord(attempt);
  if (!/^[A-Z '-]+$/.test(guess)) return { state, outcome: "invalid" };

  if (guess === state.word) {
    return { state: { ...state, solved: true, finishedAt: now }, outcome: "hit" };
  }
  const next = finish({ ...state, failedSolves: state.failedSolves + 1 }, now);
  return { state: next, outcome: "miss" };
}

/** Named takeHint (not useHint) so React's hook lint rules don't mistake it for a hook. */
export function takeHint(current: GameState, now = Date.now()): GameState {
  const state = expireIfDue(current, now);
  if (getStatus(state) !== "playing") return state;
  return { ...state, hintsUsed: state.hintsUsed + 1 };
}

/** The anti-cheat boundary: everything a client may know about a game. */
export function toPublicView(state: GameState, now = Date.now()): PublicGameView {
  const status = getStatus(state);
  const over = status !== "playing";
  const timed = state.deadline != null && !over;
  return {
    masked: maskWord(state, over),
    difficulty: state.difficulty,
    maxLives: state.maxLives,
    livesLeft: livesLeft(state),
    guessed: [...state.guessed],
    wrongLetters: wrongLetters(state),
    status,
    hintsUsed: state.hintsUsed,
    word: over ? state.word : null,
    timeLeftMs: timed ? Math.max(0, state.deadline! - now) : null,
    timedOut: state.timedOut === true,
  };
}
