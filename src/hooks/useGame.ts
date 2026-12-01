"use client";

import { useCallback, useMemo, useReducer } from "react";
import {
  createGame,
  getStatus,
  guessLetter,
  scoreGame,
  solve,
  takeHint,
  toPublicView,
  type Difficulty,
  type GameState,
} from "@/lib/engine";
import type { WordEntry } from "@/lib/words/types";

/**
 * Local game controller. In the server-authoritative phase this hook keeps the
 * same public API but talks to /api/games instead of holding the word itself.
 */
interface State {
  game: GameState;
  entry: WordEntry;
  recent: string[];
  announcement: string;
  /** Increments on every miss so the UI can replay a shake animation. */
  missTick: number;
  revealedCategory: boolean;
}

type Action =
  | { type: "guess"; letter: string; now: number }
  | { type: "solve"; attempt: string; now: number }
  | { type: "hint"; now: number }
  | { type: "new"; entry: WordEntry; now: number };

function startState(entry: WordEntry, now: number, recent: string[] = []): State {
  return {
    game: createGame(entry.word, entry.difficulty, { now }),
    entry,
    recent: [...recent, entry.word].slice(-30),
    announcement: `New ${entry.difficulty} word with ${[...entry.word].length} characters.`,
    missTick: 0,
    revealedCategory: false,
  };
}

function endMessage(game: GameState): string | null {
  const status = getStatus(game);
  if (status === "won") return `You won! The word was ${game.word}.`;
  if (status === "lost") return `Out of lives. The word was ${game.word}.`;
  return null;
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "guess": {
      const { state: game, outcome } = guessLetter(state.game, action.letter, action.now);
      if (outcome === "repeat")
        return { ...state, announcement: `You already tried ${action.letter}.` };
      if (outcome !== "hit" && outcome !== "miss") return state;
      const view = toPublicView(game);
      const count = [...game.word].filter((c) => c === action.letter).length;
      const msg =
        endMessage(game) ??
        (outcome === "hit"
          ? `Yes, ${action.letter} appears ${count === 1 ? "once" : `${count} times`}.`
          : `No ${action.letter}. ${view.livesLeft} ${view.livesLeft === 1 ? "life" : "lives"} left.`);
      return {
        ...state,
        game,
        announcement: msg,
        missTick: outcome === "miss" ? state.missTick + 1 : state.missTick,
      };
    }
    case "solve": {
      const { state: game, outcome } = solve(state.game, action.attempt, action.now);
      if (outcome === "invalid") return { ...state, announcement: "Use letters only." };
      if (outcome === "finished") return state;
      const msg =
        endMessage(game) ?? `Not quite. That cost 2 lives, ${toPublicView(game).livesLeft} left.`;
      return {
        ...state,
        game,
        announcement: msg,
        missTick: outcome === "miss" ? state.missTick + 1 : state.missTick,
      };
    }
    case "hint": {
      if (getStatus(state.game) !== "playing") return state;
      const game = takeHint(state.game);
      if (!state.revealedCategory) {
        return {
          ...state,
          game,
          revealedCategory: true,
          announcement: `Hint: the category is ${state.entry.category}.`,
        };
      }
      // Later hints reveal the first missing letter (AI clues replace this in the AI phase).
      const missing = [...state.game.word].find(
        (c) => /[A-Z]/.test(c) && !state.game.guessed.includes(c),
      );
      if (!missing) return state;
      const { state: revealed } = guessLetter(game, missing, action.now);
      return {
        ...state,
        game: revealed,
        announcement: endMessage(revealed) ?? `Hint: the word contains ${missing}.`,
      };
    }
    case "new":
      return startState(action.entry, action.now, state.recent);
  }
}

export function useGame(initial: WordEntry) {
  const [state, dispatch] = useReducer(reducer, initial, (entry) => startState(entry, Date.now()));

  const view = useMemo(() => toPublicView(state.game), [state.game]);
  const score = useMemo(() => scoreGame(state.game), [state.game]);

  const guess = useCallback(
    (letter: string) => dispatch({ type: "guess", letter, now: Date.now() }),
    [],
  );
  const trySolve = useCallback(
    (attempt: string) => dispatch({ type: "solve", attempt, now: Date.now() }),
    [],
  );
  const hint = useCallback(() => dispatch({ type: "hint", now: Date.now() }), []);
  const next = useCallback(
    (entry: WordEntry) => dispatch({ type: "new", entry, now: Date.now() }),
    [],
  );

  return {
    view,
    score,
    entry: state.entry,
    recent: state.recent,
    announcement: state.announcement,
    missTick: state.missTick,
    revealedCategory: state.revealedCategory,
    difficulty: state.game.difficulty as Difficulty,
    guess,
    solve: trySolve,
    hint,
    next,
  };
}
