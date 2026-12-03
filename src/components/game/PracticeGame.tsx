"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import pack from "@/data/practice-pack.json";
import { createGame, guessLetter, solve, toPublicView, type GameState } from "@/lib/engine";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { playCue, vibrate } from "@/lib/sound";
import { useSettings } from "@/hooks/useSettings";
import { Gallows } from "./Gallows";
import { Keyboard } from "./Keyboard";
import { WordDisplay } from "./WordDisplay";

const WORDS = pack as [word: string, category: string][];
const RECENT_KEY = "hm:practice:recent";

function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** navigator.onLine as React state; assumes online during server rendering. */
function useOnline() {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}

function pickWord(): [string, string] {
  let recent: string[] = [];
  try {
    recent = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as string[];
  } catch {
    // ignore
  }
  const fresh = WORDS.filter(([w]) => !recent.includes(w));
  const pool = fresh.length ? fresh : WORDS;
  const pick = pool[Math.floor(Math.random() * pool.length)]!;
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([pick[0], ...recent].slice(0, 100)));
  } catch {
    // ignore
  }
  return pick;
}

/**
 * Offline practice: the same engine and components as the real game, running entirely in the
 * browser with a bundled word pack. Because the word is on the device, practice rounds are
 * deliberately not scored, not saved and never count for XP or leaderboards.
 */
export function PracticeGame() {
  const prefs = useSettings() ?? DEFAULT_SETTINGS;
  const online = useOnline();
  const [round, setRound] = useState<{ state: GameState; category: string } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [solveText, setSolveText] = useState("");
  const nextRef = useRef<HTMLButtonElement>(null);

  const newRound = useCallback(() => {
    const [word, category] = pickWord();
    setRound({ state: createGame(word, "easy"), category });
    setSolveText("");
    setAnnouncement(`New practice word with ${word.length} letters. Category: ${category}.`);
  }, []);

  // Pick the first word on the client (random + localStorage), never during server render.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    queueMicrotask(newRound);
  }, [newRound]);

  const view = useMemo(() => (round ? toPublicView(round.state) : null), [round]);
  const over = view !== null && view.status !== "playing";

  useEffect(() => {
    if (over) nextRef.current?.focus();
  }, [over]);

  const feedback = useCallback(
    (cue: "hit" | "miss" | "win" | "lose") => {
      if (prefs.sound) playCue(cue);
      if (prefs.haptics) vibrate(cue);
    },
    [prefs.sound, prefs.haptics],
  );

  const onGuess = useCallback(
    (letter: string) => {
      if (!round) return;
      const r = guessLetter(round.state, letter);
      if (r.state === round.state) return;
      setRound({ ...round, state: r.state });
      const v = toPublicView(r.state);
      if (v.status === "won") {
        feedback("win");
        setAnnouncement(`Solved! The word was ${v.word}.`);
      } else if (v.status === "lost") {
        feedback("lose");
        setAnnouncement(`Out of lives. The word was ${v.word}.`);
      } else {
        feedback(r.outcome === "hit" ? "hit" : "miss");
        setAnnouncement(
          r.outcome === "hit"
            ? `Yes, ${letter} is in the word.`
            : `No ${letter}. ${v.livesLeft} lives left.`,
        );
      }
    },
    [round, feedback],
  );

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3 sm:px-6">
      <header className="flex items-center justify-between gap-2 py-1">
        <Link href="/" className="whitespace-nowrap font-display text-lg font-semibold sm:text-xl">
          Lexicon <span className="text-accent">Gallows</span>
        </Link>
        <span className="rounded-full bg-card px-3 py-1 text-sm ring-1 ring-line">Practice</span>
      </header>

      <p className="mx-auto mt-2 w-full max-w-md rounded-xl bg-card px-4 py-2 text-center text-sm ring-1 ring-line">
        {online ? (
          <>
            Practice works offline and doesn&apos;t count for XP.{" "}
            <Link href="/play" className="underline decoration-line underline-offset-4">
              Play for real
            </Link>
          </>
        ) : (
          <>You&apos;re offline, so here&apos;s practice mode. It doesn&apos;t count for XP.</>
        )}
      </p>

      <p aria-live="polite" role="status" className="sr-only">
        {announcement}
      </p>

      {!view || !round ? (
        <div className="flex flex-1 items-center justify-center" aria-busy="true">
          <span className="sr-only">Picking a word</span>
        </div>
      ) : (
        <main className="grid flex-1 grid-rows-[minmax(0,1fr)_auto] gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:grid-rows-1 md:items-center md:gap-10">
          <div className="mx-auto h-full max-h-[34svh] min-h-32 w-full max-w-72 md:h-[60vh] md:max-h-[28rem] md:max-w-sm">
            <Gallows
              lost={view.maxLives - view.livesLeft}
              maxLives={view.maxLives}
              won={view.status === "won"}
            />
          </div>
          <div className="flex flex-col items-center gap-5 md:gap-8">
            <p className="text-sm text-muted">
              Category: <strong className="text-ink">{round.category}</strong>
              {view.wrongLetters.length > 0 && (
                <span>
                  {" "}
                  · Misses:{" "}
                  <span className="font-mono text-bad line-through">
                    {view.wrongLetters.join(" ")}
                  </span>
                </span>
              )}
            </p>
            <WordDisplay masked={view.masked} status={view.status} revealedByLoss={new Set()} />
            {over ? (
              <section className="animate-pop w-full max-w-md rounded-2xl bg-card p-5 text-center ring-1 ring-line">
                <h2 className="font-display text-2xl font-semibold">
                  {view.status === "won" ? "Solved!" : "Hanged."}
                </h2>
                <button
                  ref={nextRef}
                  type="button"
                  onClick={newRound}
                  className="mt-4 w-full rounded-full bg-accent px-5 py-3 font-semibold text-accent-ink"
                >
                  Next practice word
                </button>
              </section>
            ) : (
              <>
                <Keyboard
                  guessed={view.guessed}
                  masked={view.masked}
                  disabled={over}
                  onGuess={onGuess}
                  layout={prefs.keyboard}
                />
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!solveText.trim()) return;
                    const r = solve(round.state, solveText);
                    setRound({ ...round, state: r.state });
                    setSolveText("");
                    feedback(toPublicView(r.state).status === "won" ? "win" : "miss");
                  }}
                >
                  <label htmlFor="practice-solve" className="sr-only">
                    Guess the whole word
                  </label>
                  <input
                    id="practice-solve"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={32}
                    value={solveText}
                    onChange={(e) => setSolveText(e.target.value)}
                    placeholder="Whole word"
                    className="w-40 rounded-full bg-card px-4 py-2 text-sm uppercase ring-1 ring-line focus:outline-3 focus:outline-accent"
                  />
                  <button
                    type="submit"
                    className="rounded-full px-4 py-2 text-sm font-medium ring-1 ring-line"
                  >
                    Solve
                  </button>
                </form>
              </>
            )}
          </div>
        </main>
      )}
    </div>
  );
}
