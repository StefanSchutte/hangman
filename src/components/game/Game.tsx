"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { nextWord } from "@/app/actions";
import { DIFFICULTY_CONFIG } from "@/lib/engine";
import type { Category, WordEntry, WordSource } from "@/lib/words/types";
import { useGame } from "@/hooks/useGame";
import { Gallows } from "./Gallows";
import { Keyboard } from "./Keyboard";
import { WordDefinition } from "./WordDefinition";
import { WordDisplay } from "./WordDisplay";

export function Game({
  initial,
  category,
  source = "curated",
}: {
  initial: WordEntry;
  category?: Category;
  source?: WordSource;
}) {
  const g = useGame(initial);
  const { view, score } = g;
  const cfg = DIFFICULTY_CONFIG[g.difficulty];
  const over = view.status !== "playing";
  const lost = view.maxLives - view.livesLeft;

  const [solveText, setSolveText] = useState("");
  const [showSolve, setShowSolve] = useState(false);
  const nextRef = useRef<HTMLButtonElement>(null);
  const [loading, startLoading] = useTransition();
  const [loadError, setLoadError] = useState(false);

  // Positions the player never found, highlighted after a loss.
  const missed = useMemo(() => {
    if (view.status !== "lost") return new Set<number>();
    return new Set(
      view.masked.flatMap((c, i) => (c && /[A-Z]/.test(c) && !view.guessed.includes(c) ? [i] : [])),
    );
  }, [view]);

  useEffect(() => {
    if (over) nextRef.current?.focus();
  }, [over]);

  // Light haptic feedback on a miss (Android browsers; ignored elsewhere).
  useEffect(() => {
    if (g.missTick > 0) navigator.vibrate?.(40);
  }, [g.missTick]);

  function newWord() {
    setLoadError(false);
    startLoading(async () => {
      try {
        const entry = await nextWord({
          difficulty: g.difficulty,
          category,
          source,
          exclude: g.recent,
        });
        setSolveText("");
        setShowSolve(false);
        g.next(entry);
      } catch {
        setLoadError(true);
      }
    });
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3 sm:px-6">
      <header className="flex items-center justify-between gap-2 py-1">
        <Link href="/" className="font-display text-lg font-semibold sm:text-xl">
          Lexicon <span className="text-accent">Gallows</span>
        </Link>
        <div className="flex items-center gap-2 text-sm">
          {source !== "curated" && (
            <span className="hidden rounded-full px-3 py-1 text-muted ring-1 ring-line sm:inline">
              {source === "live" ? "Live words" : "Mixed words"}
            </span>
          )}
          <span className="rounded-full bg-card px-3 py-1 ring-1 ring-line">{cfg.label}</span>
          <Lives left={view.livesLeft} max={view.maxLives} />
        </div>
      </header>

      <p aria-live="polite" role="status" className="sr-only">
        {g.announcement}
      </p>

      <main className="grid flex-1 grid-rows-[minmax(0,1fr)_auto] gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:grid-rows-1 md:items-center md:gap-10">
        <div
          key={g.missTick}
          className={`mx-auto h-full min-h-32 w-full max-w-72 md:h-[60vh] md:max-h-[28rem] md:max-w-sm ${g.missTick ? "animate-shake" : ""}`}
        >
          <Gallows lost={lost} maxLives={view.maxLives} won={view.status === "won"} />
        </div>

        <div className="flex flex-col items-center gap-5 md:gap-8">
          <div className="flex min-h-6 flex-wrap items-center justify-center gap-2 text-sm text-muted">
            {g.revealedCategory || over ? (
              <span>
                Category: <strong className="text-ink">{g.entry.category}</strong>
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

          {over ? (
            <ResultCard
              won={view.status === "won"}
              word={view.word ?? ""}
              entry={g.entry}
              total={score.total}
              breakdown={score}
              onNext={newWord}
              loading={loading}
              loadError={loadError}
              nextRef={nextRef}
            />
          ) : (
            <>
              <Keyboard
                guessed={view.guessed}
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
                    ({Math.max(0, cfg.freeHints - view.hintsUsed)} free)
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
  word,
  entry,
  total,
  breakdown,
  onNext,
  loading,
  loadError,
  nextRef,
}: {
  won: boolean;
  word: string;
  entry: WordEntry;
  total: number;
  breakdown: { base: number; livesBonus: number; speedBonus: number; hintPenalty: number };
  onNext: () => void;
  loading: boolean;
  loadError: boolean;
  nextRef: React.RefObject<HTMLButtonElement | null>;
}) {
  return (
    <section
      className={`animate-pop w-full max-w-md rounded-2xl p-5 text-center ring-1 ${won ? "bg-good-soft ring-good" : "bg-bad-soft ring-bad"}`}
      aria-labelledby="result-title"
    >
      <h2 id="result-title" className="font-display text-2xl font-semibold">
        {won ? "Solved!" : "Hanged."} <span className="sr-only">The word was {word}.</span>
      </h2>
      {won ? (
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-left text-sm">
          <dt className="text-muted">Base</dt>
          <dd className="text-right font-mono">{breakdown.base}</dd>
          <dt className="text-muted">Lives bonus</dt>
          <dd className="text-right font-mono">+{breakdown.livesBonus}</dd>
          <dt className="text-muted">Speed bonus</dt>
          <dd className="text-right font-mono">+{breakdown.speedBonus}</dd>
          {breakdown.hintPenalty > 0 && (
            <>
              <dt className="text-muted">Hints</dt>
              <dd className="text-right font-mono">-{breakdown.hintPenalty}</dd>
            </>
          )}
          <dt className="border-t border-line pt-1 font-semibold">Score</dt>
          <dd className="border-t border-line pt-1 text-right font-mono font-semibold">{total}</dd>
        </dl>
      ) : (
        <p className="mt-2 text-sm">Better luck with the next one.</p>
      )}
      <WordDefinition word={word} />
      <p className="mt-3 text-xs text-muted">
        {[entry.cefr && `CEFR ${entry.cefr}`, SOURCE_LABEL[entry.source ?? ""] ?? entry.source]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {loadError && (
        <p role="alert" className="mt-3 text-sm text-bad">
          Couldn&apos;t fetch a new word. Check your connection and try again.
        </p>
      )}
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
