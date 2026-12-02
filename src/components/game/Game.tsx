"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { DIFFICULTY_CONFIG, type ScoreBreakdown } from "@/lib/engine";
import type { GameResult, GameSettings } from "@/lib/games/types";
import { useGame } from "@/hooks/useGame";
import { Gallows } from "./Gallows";
import { Keyboard } from "./Keyboard";
import { WordDefinition } from "./WordDefinition";
import { WordDisplay } from "./WordDisplay";

export function Game({ settings }: { settings: GameSettings }) {
  const g = useGame(settings);
  const cfg = DIFFICULTY_CONFIG[settings.difficulty];

  const [solveText, setSolveText] = useState("");
  const [showSolve, setShowSolve] = useState(false);
  const nextRef = useRef<HTMLButtonElement>(null);

  const view = g.game?.view;
  const over = view !== undefined && view.status !== "playing";
  const gameId = g.game?.id;

  // Positions the player never found, highlighted after a loss.
  const missed = useMemo(() => {
    if (view?.status !== "lost") return new Set<number>();
    return new Set(
      view.masked.flatMap((c, i) => (c && /[A-Z]/.test(c) && !view.guessed.includes(c) ? [i] : [])),
    );
  }, [view]);

  useEffect(() => {
    if (over) nextRef.current?.focus();
  }, [over]);

  // Reset the solve box whenever a new game arrives.
  const [solveFor, setSolveFor] = useState(gameId);
  if (solveFor !== gameId) {
    setSolveFor(gameId);
    setSolveText("");
    setShowSolve(false);
  }

  // Light haptic feedback on a miss (Android browsers; ignored elsewhere).
  useEffect(() => {
    if (g.missTick > 0) navigator.vibrate?.(40);
  }, [g.missTick]);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3 sm:px-6">
      <header className="flex items-center justify-between gap-2 py-1">
        <Link href="/" className="font-display text-lg font-semibold sm:text-xl">
          Lexicon <span className="text-accent">Gallows</span>
        </Link>
        <div className="flex items-center gap-2 text-sm">
          {settings.source !== "curated" && (
            <span className="hidden rounded-full px-3 py-1 text-muted ring-1 ring-line sm:inline">
              {settings.source === "live" ? "Live words" : "Mixed words"}
            </span>
          )}
          <span className="rounded-full bg-card px-3 py-1 ring-1 ring-line">{cfg.label}</span>
          {view && <Lives left={view.livesLeft} max={view.maxLives} />}
        </div>
      </header>

      <p aria-live="polite" role="status" className="sr-only">
        {g.announcement}
      </p>

      {g.error && (
        <p
          role="alert"
          className="mx-auto mt-2 w-full max-w-md rounded-xl bg-bad-soft px-4 py-2 text-center text-sm text-bad ring-1 ring-bad"
        >
          {g.error}
        </p>
      )}

      {!view ? (
        <GameSkeleton failed={!g.busy && g.error !== null} onRetry={g.next} />
      ) : (
        <main className="grid flex-1 grid-rows-[minmax(0,1fr)_auto] gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:grid-rows-1 md:items-center md:gap-10">
          <div
            key={g.missTick}
            className={`mx-auto h-full min-h-32 w-full max-w-72 md:h-[60vh] md:max-h-[28rem] md:max-w-sm ${g.missTick ? "animate-shake" : ""}`}
          >
            <Gallows
              lost={view.maxLives - view.livesLeft}
              maxLives={view.maxLives}
              won={view.status === "won"}
            />
          </div>

          <div className="flex flex-col items-center gap-5 md:gap-8">
            <div className="flex min-h-6 flex-wrap items-center justify-center gap-2 text-sm text-muted">
              {g.game?.category ? (
                <span>
                  Category: <strong className="text-ink">{g.game.category}</strong>
                </span>
              ) : (
                <span>{view.masked.filter((c) => c !== " ").length} letters</span>
              )}
              {view.wrongLetters.length > 0 && (
                <span aria-label={`Wrong letters: ${view.wrongLetters.join(", ")}`}>
                  · Misses:{" "}
                  <span className="font-mono text-bad line-through">
                    {view.wrongLetters.join(" ")}
                  </span>
                </span>
              )}
            </div>

            <WordDisplay masked={view.masked} status={view.status} revealedByLoss={missed} />

            {over && g.game?.result ? (
              <ResultCard
                won={view.status === "won"}
                result={g.game.result}
                onNext={g.next}
                loading={g.busy}
                nextRef={nextRef}
              />
            ) : (
              <>
                <Keyboard
                  guessed={view.guessed}
                  pending={g.pending}
                  masked={view.masked}
                  disabled={over}
                  onGuess={g.guess}
                />
                <div className="flex w-full flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={g.hint}
                    className="rounded-full px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink focus-visible:outline-3 focus-visible:outline-accent"
                  >
                    Hint
                    <span className="ml-1 text-muted">
                      ({Math.max(0, (g.game?.freeHints ?? 0) - view.hintsUsed)} free)
                    </span>
                  </button>
                  {showSolve ? (
                    <form
                      className="flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (solveText.trim()) g.solve(solveText);
                        setSolveText("");
                      }}
                    >
                      <label htmlFor="solve" className="sr-only">
                        Guess the whole word
                      </label>
                      <input
                        id="solve"
                        autoFocus
                        autoComplete="off"
                        autoCapitalize="characters"
                        spellCheck={false}
                        maxLength={32}
                        value={solveText}
                        onChange={(e) => setSolveText(e.target.value)}
                        placeholder="Whole word"
                        className="w-40 rounded-full bg-card px-4 py-2 text-sm uppercase ring-1 ring-line focus:outline-3 focus:outline-accent"
                      />
                      <button
                        type="submit"
                        className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink"
                      >
                        Solve
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowSolve(true)}
                      className="rounded-full px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink focus-visible:outline-3 focus-visible:outline-accent"
                    >
                      Solve it <span className="text-muted">(-2 lives if wrong)</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </main>
      )}
    </div>
  );
}

function GameSkeleton({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  if (failed) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3">
        <p className="text-muted">Couldn&apos;t start a game.</p>
        <button
          type="button"
          onClick={onRetry}
          className="rounded-full bg-accent px-5 py-2.5 font-semibold text-accent-ink"
        >
          Try again
        </button>
      </div>
    );
  }
  return (
    <div className="flex flex-1 items-center justify-center" aria-busy="true">
      <span className="sr-only">Starting a game</span>
      <div className="h-40 w-32 animate-pulse rounded-xl bg-line/60" />
    </div>
  );
}

function Lives({ left, max }: { left: number; max: number }) {
  return (
    <span
      className="flex items-center gap-1"
      aria-label={`${left} of ${max} lives left`}
      role="img"
    >
      {Array.from({ length: max }, (_, i) => (
        <span
          key={i}
          aria-hidden
          className={`h-2.5 w-2.5 rounded-full transition-colors ${i < left ? "bg-accent" : "bg-transparent ring-1 ring-line"}`}
        />
      ))}
    </span>
  );
}

const SOURCE_LABEL: Record<string, string> = {
  curated: "CEFR word bank",
  datamuse: "Datamuse (live)",
  wordnik: "Wordnik (live)",
};

function ResultCard({
  won,
  result,
  onNext,
  loading,
  nextRef,
}: {
  won: boolean;
  result: GameResult;
  onNext: () => void;
  loading: boolean;
  nextRef: React.RefObject<HTMLButtonElement | null>;
}) {
  const s: ScoreBreakdown = result.score;
  return (
    <section
      className={`animate-pop w-full max-w-md rounded-2xl p-5 text-center ring-1 ${won ? "bg-good-soft ring-good" : "bg-bad-soft ring-bad"}`}
      aria-labelledby="result-title"
    >
      <h2 id="result-title" className="font-display text-2xl font-semibold">
        {won ? "Solved!" : "Hanged."} <span className="sr-only">The word was {result.word}.</span>
      </h2>
      {won ? (
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-left text-sm">
          <dt className="text-muted">Base</dt>
          <dd className="text-right font-mono">{s.base}</dd>
          <dt className="text-muted">Lives bonus</dt>
          <dd className="text-right font-mono">+{s.livesBonus}</dd>
          <dt className="text-muted">Speed bonus</dt>
          <dd className="text-right font-mono">+{s.speedBonus}</dd>
          {s.hintPenalty > 0 && (
            <>
              <dt className="text-muted">Hints</dt>
              <dd className="text-right font-mono">-{s.hintPenalty}</dd>
            </>
          )}
          <dt className="border-t border-line pt-1 font-semibold">Score</dt>
          <dd className="border-t border-line pt-1 text-right font-mono font-semibold">
            {s.total}
          </dd>
        </dl>
      ) : (
        <p className="mt-2 text-sm">Better luck with the next one.</p>
      )}
      <WordDefinition word={result.word} />
      <p className="mt-3 text-xs text-muted">
        {[
          result.cefr && `CEFR ${result.cefr}`,
          SOURCE_LABEL[result.wordSource ?? ""] ?? result.wordSource,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <button
        ref={nextRef}
        type="button"
        onClick={onNext}
        disabled={loading}
        aria-busy={loading}
        className="mt-4 w-full rounded-full bg-accent px-5 py-3 font-semibold text-accent-ink focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-70"
      >
        {loading ? "Finding a word…" : "Next word"}
      </button>
    </section>
  );
}
