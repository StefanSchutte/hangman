"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, gamesApi } from "@/lib/games/client";
import type { GameDTO, Hint, StartRequest } from "@/lib/games/types";
import type { ProgressSummary } from "@/lib/players/types";
import type { GuessOutcome } from "@/lib/engine";

/** Something the player should feel or hear (sound, vibration, shake). */
export interface GameEvent {
  type: "hit" | "miss" | "win" | "lose";
  /** Increments on every event so effects re-run for repeats. */
  seq: number;
}

/**
 * Client controller for a server-authoritative game. The browser never knows the word
 * until the server reports the game is over.
 */
export interface UseGame {
  game: GameDTO | null;
  /** Letters sent but not yet confirmed by the server. */
  pending: readonly string[];
  busy: boolean;
  error: { code: string; message: string } | null;
  announcement: string;
  event: GameEvent | null;
  /** Timed mode: local epoch ms when the clock runs out. */
  deadline: number | null;
  /** A hint request is in flight (AI hints can take a moment). */
  hinting: boolean;
  /** XP and achievements earned by the game that just ended. */
  progress: ProgressSummary | null;
  guess: (letter: string) => void;
  solve: (attempt: string) => void;
  hint: () => void;
  /** Ask the server for the latest state (e.g. when the clock hits zero). */
  refresh: () => void;
  next: () => void;
}

/** Classic, timed and survival games resume per tab; daily and duel resume on the server. */
function storageKey(r: StartRequest): string | null {
  switch (r.mode) {
    case "classic":
    case "timed":
      return `hm:current:${r.mode}:${r.difficulty}:${r.category ?? "any"}:${r.source ?? "curated"}`;
    case "survival":
      return `hm:current:survival:${r.source ?? "curated"}`;
    default:
      return null;
  }
}

/** A finished game is shown again after a reload only if it ended this recently. */
const SHOW_RESULT_FOR_MS = 10 * 60_000;

interface SavedGame {
  id: string;
  /** Local time the game was first seen finished, or null while in play. */
  endedAt: number | null;
}

function readSaved(key: string): SavedGame | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? "null") as SavedGame | null;
    return value && typeof value.id === "string" ? value : null;
  } catch {
    return null;
  }
}

function describeEnd(game: GameDTO): string {
  const { view, result } = game;
  if (view.status === "won") return `You won! The word was ${result?.word}.`;
  if (view.timedOut) return `Time's up. The word was ${result?.word}.`;
  return `Out of lives. The word was ${result?.word}.`;
}

function describeMove(game: GameDTO, outcome: GuessOutcome, letter?: string): string {
  const { view } = game;
  if (view.status !== "playing") return describeEnd(game);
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
  if (game.view.status !== "playing") return describeEnd(game);
  if (!hint) return "No more hints for this word.";
  switch (hint.kind) {
    case "category":
      return `Hint: the category is ${hint.category}.`;
    case "clue":
      return `Clue: ${hint.text}`;
    case "example":
      return `Example: ${hint.text.replaceAll("_____", "blank")}`;
    case "letter":
      return `Hint: the word contains ${hint.letter}.`;
  }
}

function describeStart(game: GameDTO): string {
  if (game.view.status !== "playing") {
    return game.daily ? "You've already played today's word." : describeEnd(game);
  }
  const length = `${game.view.masked.length} characters`;
  if (game.daily) return `Daily challenge number ${game.daily.number}: ${length}.`;
  if (game.duel) return `A duel${game.duel.from ? ` from ${game.duel.from}` : ""}: ${length}.`;
  if (game.survival)
    return `Survival word ${game.survival.streak + 1}, ${game.settings.difficulty}: ${length}.`;
  const timed = game.view.timeLeftMs
    ? ` You have ${Math.round(game.view.timeLeftMs / 1000)} seconds.`
    : "";
  return `New ${game.settings.difficulty} word with ${length}.${timed}`;
}

function toError(err: unknown): { code: string; message: string } {
  if (err instanceof ApiError) {
    if (err.code === "rate_limited") {
      return {
        code: err.code,
        message: `Slow down a little. Try again in ${err.retryAfter ?? 1}s.`,
      };
    }
    return { code: err.code, message: err.message };
  }
  return { code: "unknown", message: "Something went wrong." };
}

export function useGame(request: StartRequest): UseGame {
  const [game, setGame] = useState<GameDTO | null>(null);
  const [pending, setPending] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<UseGame["error"]>(null);
  const [announcement, setAnnouncement] = useState("");
  const [event, setEvent] = useState<GameEvent | null>(null);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [hinting, setHinting] = useState(false);
  const [progress, setProgress] = useState<ProgressSummary | null>(null);

  // Moves run one at a time, in order, so fast typing never races.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const gameRef = useRef<GameDTO | null>(null);
  const requestKey = JSON.stringify(request);
  const key = storageKey(request);

  const emit = useCallback((type: GameEvent["type"]) => {
    setEvent((e) => ({ type, seq: (e?.seq ?? 0) + 1 }));
  }, []);

  const apply = useCallback(
    (next: GameDTO, outcome?: GuessOutcome) => {
      const before = gameRef.current;
      gameRef.current = next;
      setGame(next);
      const left = next.view.timeLeftMs;
      setDeadline(left === null ? null : Date.now() + left);
      if (key) {
        const prev = readSaved(key);
        const endedAt =
          next.view.status === "playing"
            ? null
            : prev?.id === next.id && prev.endedAt !== null
              ? prev.endedAt
              : Date.now();
        sessionStorage.setItem(key, JSON.stringify({ id: next.id, endedAt } satisfies SavedGame));
      }
      const justEnded =
        before?.id === next.id &&
        before.view.status === "playing" &&
        next.view.status !== "playing";
      if (justEnded) emit(next.view.status === "won" ? "win" : "lose");
      else if (outcome === "hit" || outcome === "miss") emit(outcome);
    },
    [key, emit],
  );

  const start = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const current = gameRef.current;
      const body: StartRequest = JSON.parse(requestKey);
      // A won survival game continues the run; anything else starts fresh.
      if (body.mode === "survival" && current?.survival && current.view.status === "won") {
        body.continueFrom = current.id;
      }
      const fresh = await gamesApi.start(body);
      apply(fresh);
      setPending([]);
      setProgress(null);
      setAnnouncement(describeStart(fresh));
    } catch (err) {
      setError(toError(err));
    } finally {
      setBusy(false);
    }
  }, [apply, requestKey]);

  // Resume the game in this tab (survives reloads), or start a new one. The ref guard
  // keeps React's dev-mode double effect from creating two games.
  const initialisedFor = useRef<string | null>(null);
  useEffect(() => {
    if (initialisedFor.current === requestKey) return;
    initialisedFor.current = requestKey;
    (async () => {
      const saved = key ? readSaved(key) : null;
      if (saved) {
        try {
          const resumed = await gamesApi.get(saved.id);
          const playing = resumed.view.status === "playing";
          // A won survival word keeps its run going; any game that just ended keeps its result
          // on screen after a reload instead of silently dealing a new word.
          const runContinues = resumed.survival && resumed.view.status === "won";
          const justEnded =
            saved.endedAt === null || Date.now() - saved.endedAt < SHOW_RESULT_FOR_MS;
          if (playing || runContinues || justEnded) {
            apply(resumed);
            setAnnouncement(
              playing ? "Welcome back. Your game was restored." : describeEnd(resumed),
            );
            return;
          }
        } catch {
          // expired or unknown: start fresh
        }
      }
      await start();
    })();
  }, [requestKey, key, apply, start]);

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
          const { game: next, outcome, progress: p } = await gamesApi.guess(id, letter);
          if (p) setProgress(p);
          apply(next, outcome);
          setError(null);
          setAnnouncement(describeMove(next, outcome, letter));
        } catch (err) {
          setError(toError(err));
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
          const { game: next, outcome, progress: p } = await gamesApi.solve(id, attempt);
          if (p) setProgress(p);
          apply(next, outcome);
          setError(null);
          setAnnouncement(describeMove(next, outcome));
        } catch (err) {
          setError(toError(err));
        }
      });
    },
    [apply, enqueue],
  );

  const hint = useCallback(() => {
    setHinting(true);
    enqueue(async () => {
      const id = gameRef.current?.id;
      if (!id) return setHinting(false);
      try {
        const { game: next, hint: h, progress: p } = await gamesApi.hint(id);
        if (p) setProgress(p);
        apply(next, h?.kind === "letter" ? "hit" : undefined);
        setError(null);
        setAnnouncement(describeHint(h, next));
      } catch (err) {
        setError(toError(err));
      } finally {
        setHinting(false);
      }
    });
  }, [apply, enqueue]);

  const refresh = useCallback(() => {
    enqueue(async () => {
      const id = gameRef.current?.id;
      if (!id) return;
      try {
        const next = await gamesApi.get(id);
        apply(next);
        if (next.view.status !== "playing") setAnnouncement(describeEnd(next));
      } catch (err) {
        setError(toError(err));
      }
    });
  }, [apply, enqueue]);

  const next = useCallback(() => enqueue(start), [enqueue, start]);

  return {
    game,
    pending,
    busy,
    error,
    announcement,
    event,
    deadline,
    hinting,
    progress,
    guess,
    solve,
    hint,
    refresh,
    next,
  };
}
