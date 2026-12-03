"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DIFFICULTY_CONFIG } from "@/lib/engine";
import { MODE_INFO } from "@/lib/games/modes";
import type { GameDTO, StartRequest } from "@/lib/games/types";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { playCue, vibrate } from "@/lib/sound";
import { useGame } from "@/hooks/useGame";
import { useSettings } from "@/hooks/useSettings";
import { GearIcon } from "@/components/icons";
import { Countdown } from "./Countdown";
import { Gallows } from "./Gallows";
import { HintList } from "./HintList";
import { Keyboard } from "./Keyboard";
import { ResultCard } from "./ResultCard";
import { WordDisplay } from "./WordDisplay";

export function Game({ request }: { request: StartRequest }) {
  const g = useGame(request);
  const prefs = useSettings() ?? DEFAULT_SETTINGS;

  const [solveText, setSolveText] = useState("");
  const [showSolve, setShowSolve] = useState(false);
  const nextRef = useRef<HTMLButtonElement>(null);
  const playedSeq = useRef(0);

  const game = g.game;
  const view = game?.view;
  const over = view !== undefined && view.status !== "playing";
  const gameId = game?.id;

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

  // Sound and haptics follow the player's settings.
  const { sound, haptics } = prefs;
  useEffect(() => {
    // Each event plays once, even if the settings change afterwards.
    if (!g.event || playedSeq.current === g.event.seq) return;
    playedSeq.current = g.event.seq;
    if (sound) playCue(g.event.type);
    if (haptics) vibrate(g.event.type);
  }, [g.event, sound, haptics]);
  const tick = useCallback(() => {
    if (sound) playCue("tick");
  }, [sound]);

  const shakeKey = g.event?.type === "miss" || g.event?.type === "lose" ? g.event.seq : 0;
  // Errors that "try again" can't fix get their own screen.
  const fatal =
    !view &&
    (g.error?.code === "invalid_duel" ||
      g.error?.code === "already_played" ||
      (g.error?.code === "unavailable" && (request.mode === "daily" || request.mode === "duel")));

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3 sm:px-6">
      <header className="flex items-center justify-between gap-2 py-1">
        <Link href="/" className="whitespace-nowrap font-display text-lg font-semibold sm:text-xl">
          Lexicon <span className="text-accent">Gallows</span>
        </Link>
        <div className="flex items-center gap-2 text-sm">
          {game && <ModeBadge game={game} />}
          {g.deadline !== null && !over && (
            <Countdown deadline={g.deadline} onExpire={g.refresh} onTick={tick} />
          )}
          {view && <Lives left={view.livesLeft} max={view.maxLives} />}
          <Link
            href="/settings"
            aria-label="Settings"
            className="rounded-full p-1.5 text-muted hover:text-ink focus-visible:outline-3 focus-visible:outline-accent"
          >
            <GearIcon />
          </Link>
        </div>
      </header>

      <p aria-live="polite" role="status" className="sr-only">
        {g.announcement}
      </p>

      {g.error && !fatal && (
        <p
          role="alert"
          className="mx-auto mt-2 w-full max-w-md rounded-xl bg-bad-soft px-4 py-2 text-center text-sm text-bad ring-1 ring-bad"
        >
          {g.error.message}
          {g.error.code === "network" && (
            <>
              {" "}
              <Link href="/practice" className="font-semibold underline underline-offset-4">
                Practise offline
              </Link>
            </>
          )}
        </p>
      )}

      {fatal ? (
        <CantPlay code={g.error!.code} message={g.error!.message} />
      ) : !view ? (
        <GameSkeleton failed={!g.busy && g.error !== null} onRetry={g.next} />
      ) : (
        <main className="grid flex-1 grid-rows-[minmax(0,1fr)_auto] gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:grid-rows-1 md:items-center md:gap-10">
          <div
            key={shakeKey}
            className={`mx-auto h-full max-h-[34svh] min-h-32 w-full max-w-72 md:h-[60vh] md:max-h-[28rem] md:max-w-sm ${shakeKey ? "animate-shake" : ""}`}
          >
            <Gallows
              lost={view.maxLives - view.livesLeft}
              maxLives={view.maxLives}
              won={view.status === "won"}
            />
          </div>

          <div className="flex flex-col items-center gap-5 md:gap-8">
            {game?.duel && (game.duel.from || game.duel.clue) && (
              <p className="max-w-md text-center text-sm">
                {game.duel.from && (
                  <span className="text-muted">
                    From <strong className="text-ink">{game.duel.from}</strong>
                    {game.duel.clue ? ": " : ""}
                  </span>
                )}
                {game.duel.clue && <q className="italic">{game.duel.clue}</q>}
              </p>
            )}
            <div className="flex min-h-6 flex-wrap items-center justify-center gap-2 text-sm text-muted">
              {game?.category ? (
                <span>
                  Category: <strong className="text-ink">{game.category}</strong>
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

            {!over && game && <HintList hints={game.hints} />}

            {over && game ? (
              <ResultCard
                game={game}
                progress={g.progress}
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
                  layout={prefs.keyboard}
                />
                <div className="flex w-full flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={g.hint}
                    disabled={g.hinting}
                    aria-busy={g.hinting}
                    className="rounded-full px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink focus-visible:outline-3 focus-visible:outline-accent disabled:opacity-70"
                  >
                    {g.hinting ? "Thinking…" : "Hint"}
                    <span className="ml-1 text-muted">
                      ({Math.max(0, (game?.freeHints ?? 0) - view.hintsUsed)} free)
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

function ModeBadge({ game }: { game: GameDTO }) {
  const { settings, daily, survival } = game;
  const level = DIFFICULTY_CONFIG[settings.difficulty].label;
  // The level is dropped on phones when the mode already says enough, to keep one line.
  const [main, extra] = daily
    ? [`Daily #${daily.number}`, null]
    : survival
      ? [`🔥 ${survival.streak}`, level]
      : settings.mode === "classic"
        ? [level, null]
        : [MODE_INFO[settings.mode].label, level];
  const label = (
    <>
      {main}
      {extra && <span className="hidden sm:inline"> · {extra}</span>}
    </>
  );
  return (
    <>
      {settings.mode === "classic" && settings.source !== "curated" && (
        <span className="hidden rounded-full px-3 py-1 text-muted ring-1 ring-line sm:inline">
          {settings.source === "live" ? "Live words" : "Mixed words"}
        </span>
      )}
      <span
        className="whitespace-nowrap rounded-full bg-card px-3 py-1 ring-1 ring-line"
        aria-label={
          survival
            ? `Survival streak ${survival.streak}, ${level}`
            : extra
              ? `${main}, ${extra}`
              : undefined
        }
      >
        {label}
      </span>
    </>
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

const CANT_PLAY: Record<string, { title: string; hint: string }> = {
  invalid_duel: { title: "Duel not found", hint: "Links last 30 days and must be copied in full." },
  already_played: { title: "Already played", hint: "Each duel link can be played once." },
  unavailable: { title: "Not available", hint: "Classic, Timed and Survival still work." },
};

function CantPlay({ code, message }: { code: string; message: string }) {
  const copy = CANT_PLAY[code] ?? CANT_PLAY.unavailable!;
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
      <h1 className="font-display text-3xl font-semibold">{copy.title}</h1>
      <p className="max-w-sm text-muted">
        {message}. {copy.hint}
      </p>
      <div className="flex gap-2">
        <Link
          href="/duel"
          className="rounded-full bg-accent px-5 py-2.5 font-semibold text-accent-ink"
        >
          Create a duel
        </Link>
        <Link href="/play" className="rounded-full px-5 py-2.5 font-medium ring-1 ring-line">
          Play classic
        </Link>
      </div>
    </main>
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
