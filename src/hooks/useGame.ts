"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, gamesApi } from "@/lib/games/client";
import type { GameDTO, GameSettings, Hint } from "@/lib/games/types";
import type { GuessOutcome } from "@/lib/engine";

/**
 * Client controller for a server-authoritative game. The browser never knows the word
 * until the server reports the game is over.
 */
export interface UseGame {
  game: GameDTO | null;
  /** Letters sent but not yet confirmed by the server. */
  pending: readonly string[];
  busy: boolean;
  error: string | null;
  announcement: string;
  missTick: number;
  guess: (letter: string) => void;
  solve: (attempt: string) => void;
  hint: () => void;
  next: () => void;
}

const storageKey = (s: GameSettings) =>
  `hm:current:${s.difficulty}:${s.category ?? "any"}:${s.source}`;

function describeMove(game: GameDTO, outcome: GuessOutcome, letter?: string): string {
  const { view, result } = game;
  if (view.status === "won") return `You won! The word was ${result?.word}.`;
  if (view.status === "lost") return `Out of lives. The word was ${result?.word}.`;
  const lives = `${view.livesLeft} ${view.livesLeft === 1 ? "life" : "lives"} left`;
  if (!letter) return outcome === "miss" ? `Not quite. That cost 2 lives, ${lives}.` : "";
  if (outcome === "hit") {
    const count = view.masked.filter((c) => c === letter).length;
    return `Yes, ${letter} appears ${count === 1 ? "once" : `${count} times`}.`;
  }
  if (outcome === "miss") return `No ${letter}. ${lives}.`;
  if (outcome === "repeat") return `You already tried ${letter}.`;
  return "";
}

function describeHint(hint: Hint | null, game: GameDTO): string {
  if (!hint) return "No more hints for this word.";
  if (game.view.status === "won") {
    return `Hint revealed the last letter. The word was ${game.result?.word}.`;
  }
  return hint.kind === "category"
    ? `Hint: the category is ${hint.category}.`
    : `Hint: the word contains ${hint.letter}.`;
}

function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === "rate_limited") {
      return `Slow down a little. Try again in ${err.retryAfter ?? 1}s.`;
    }
    return err.message;
  }
  return "Something went wrong.";
}

export function useGame({ difficulty, category, source }: GameSettings): UseGame {
  const [game, setGame] = useState<GameDTO | null>(null);
  const [pending, setPending] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [missTick, setMissTick] = useState(0);

  // Moves run one at a time, in order, so fast typing never races.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const gameRef = useRef<GameDTO | null>(null);
  const key = storageKey({ difficulty, category, source });

  const apply = useCallback(
    (next: GameDTO) => {
      gameRef.current = next;
      setGame(next);
      sessionStorage.setItem(key, next.id);
    },
    [key],
  );

  const start = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const fresh = await gamesApi.start({ difficulty, category, source });
      apply(fresh);
      setPending([]);
      setAnnouncement(
        `New ${fresh.settings.difficulty} word with ${fresh.view.masked.length} characters.`,
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }, [apply, difficulty, category, source]);

  // Resume the game in this tab (survives reloads), or start a new one. The ref guard
  // keeps React's dev-mode double effect from creating two games.
  const initialisedFor = useRef<string | null>(null);
  useEffect(() => {
    if (initialisedFor.current === key) return;
    initialisedFor.current = key;
    (async () => {
      const saved = sessionStorage.getItem(key);
      if (saved) {
        try {
          const resumed = await gamesApi.get(saved);
          if (resumed.view.status === "playing") {
            apply(resumed);
            setAnnouncement("Welcome back. Your game was restored.");
            return;
          }
        } catch {
          // expired or unknown: start fresh
        }
      }
      await start();
    })();
  }, [key, apply, start]);

  const enqueue = useCallback((task: () => Promise<void>) => {
    queue.current = queue.current.then(task).catch(() => {});
  }, []);

  const guess = useCallback(
    (raw: string) => {
      const letter = raw.toUpperCase();
      const current = gameRef.current;
      if (!current || current.view.status !== "playing" || !/^[A-Z]$/.test(letter)) return;
      if (current.view.guessed.includes(letter)) {
        setAnnouncement(`You already tried ${letter}.`);
        return;
      }
      setPending((p) => (p.includes(letter) ? p : [...p, letter]));
      enqueue(async () => {
        const id = gameRef.current?.id;
        try {
          if (!id || gameRef.current?.view.status !== "playing") return;
          const { game: next, outcome } = await gamesApi.guess(id, letter);
          apply(next);
          setError(null);
          setAnnouncement(describeMove(next, outcome, letter));
          if (outcome === "miss") setMissTick((t) => t + 1);
        } catch (err) {
          setError(errorMessage(err));
        } finally {
          setPending((p) => p.filter((l) => l !== letter));
        }
      });
    },
    [apply, enqueue],
  );

  const solve = useCallback(
    (attempt: string) => {
      enqueue(async () => {
        const id = gameRef.current?.id;
        if (!id) return;
        try {
          const { game: next, outcome } = await gamesApi.solve(id, attempt);
          apply(next);
          setError(null);
          setAnnouncement(describeMove(next, outcome));
          if (outcome === "miss") setMissTick((t) => t + 1);
        } catch (err) {
          setError(errorMessage(err));
        }
      });
    },
    [apply, enqueue],
  );

  const hint = useCallback(() => {
    enqueue(async () => {
      const id = gameRef.current?.id;
      if (!id) return;
      try {
        const { game: next, hint: h } = await gamesApi.hint(id);
        apply(next);
        setError(null);
        setAnnouncement(describeHint(h, next));
      } catch (err) {
        setError(errorMessage(err));
      }
    });
  }, [apply, enqueue]);

  const next = useCallback(() => enqueue(start), [enqueue, start]);

  return { game, pending, busy, error, announcement, missTick, guess, solve, hint, next };
}
