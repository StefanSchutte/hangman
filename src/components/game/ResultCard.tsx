"use client";

import Link from "next/link";
import { useState } from "react";
import type { ScoreBreakdown } from "@/lib/engine";
import { shareResult, shareText } from "@/lib/games/share";
import type { GameDTO } from "@/lib/games/types";
import type { ProgressSummary } from "@/lib/players/types";
import { SealIcon } from "@/components/icons";
import { NextDailyIn } from "./Countdown";
import { WordDefinition } from "./WordDefinition";
import { WordExplanation } from "./WordExplanation";

const SOURCE_LABEL: Record<string, string> = {
  curated: "CEFR word bank",
  datamuse: "Datamuse (live)",
  wordnik: "Wordnik (live)",
  duel: "Chosen by a friend",
};

const primary =
  "w-full rounded-sm bg-ink hover:bg-accent px-5 py-3 font-semibold text-paper focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-70";
const secondary =
  "w-full rounded-sm px-5 py-2.5 text-center font-medium ring-1 ring-line hover:ring-ink focus-visible:outline-3 focus-visible:outline-accent";

export function ResultCard({
  game,
  progress,
  onNext,
  loading,
  nextRef,
}: {
  game: GameDTO;
  onNext: () => void;
  loading: boolean;
  nextRef: React.RefObject<HTMLButtonElement | null>;
  progress?: ProgressSummary | null;
}) {
  const { view, result, survival, daily, duel } = game;
  const won = view.status === "won";
  if (!result) return null;
  const s: ScoreBreakdown = result.score;

  const title = won ? "Solved!" : view.timedOut ? "Out of time." : "Hanged.";

  return (
    <section
      className={`animate-pop w-full max-w-md border border-t-4 border-line bg-card p-5 text-center ${won ? "border-t-good" : "border-t-bad"}`}
      aria-labelledby="result-title"
    >
      <p className={`smallcaps text-sm ${won ? "text-good" : "text-bad"}`}>
        {won ? "Well played" : "Round over"}
      </p>
      <h2 id="result-title" className="font-display text-3xl font-semibold">
        {title} <span className="sr-only">The word was {result.word}.</span>
      </h2>

      {won ? (
        <dl className="mt-3 grid grid-cols-2 gap-y-1 text-left text-sm">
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
        !survival && <p className="mt-2 text-sm">Better luck with the next one.</p>
      )}

      {survival && (
        <p className="mt-3 border-y border-line px-3 py-2 text-sm">
          {survival.over ? (
            <>
              Run over: <strong>{survival.streak}</strong>{" "}
              {survival.streak === 1 ? "word" : "words"} · <strong>{survival.total}</strong> pts
            </>
          ) : (
            <>
              Streak <strong>{survival.streak}</strong> · run total{" "}
              <strong>{survival.total}</strong> pts
            </>
          )}
        </p>
      )}

      {progress && <ProgressBanner progress={progress} />}

      <WordExplanation gameId={game.id} word={result.word} />
      <WordDefinition word={result.word} />

      <p className="mt-3 text-xs text-muted">
        {[
          result.cefr && `CEFR ${result.cefr}`,
          SOURCE_LABEL[result.wordSource ?? ""] ?? result.wordSource,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>

      <div className="mt-4 flex flex-col gap-2">
        {daily ? (
          <>
            <ShareButton game={game} buttonRef={nextRef} className={primary} />
            <p className="text-sm text-muted">
              <NextDailyIn />
            </p>
            <Link href="/play" className={secondary}>
              Play classic
            </Link>
          </>
        ) : duel ? (
          <>
            <ShareButton game={game} buttonRef={nextRef} className={primary} />
            <Link href="/duel" className={secondary}>
              Send a duel back
            </Link>
          </>
        ) : (
          <>
            <button
              ref={nextRef}
              type="button"
              onClick={onNext}
              disabled={loading}
              aria-busy={loading}
              className={primary}
            >
              {loading
                ? "Finding a word…"
                : survival
                  ? survival.over
                    ? "Start a new run"
                    : "Next word"
                  : "Next word"}
            </button>
            {(survival?.over || game.settings.mode === "timed") && (
              <ShareButton game={game} className={secondary} />
            )}
          </>
        )}
      </div>
    </section>
  );
}

function ShareButton({
  game,
  className,
  buttonRef,
}: {
  game: GameDTO;
  className: string;
  buttonRef?: React.RefObject<HTMLButtonElement | null>;
}) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const [text, setText] = useState("");
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={className}
        onClick={async () => {
          const url = game.daily ? `${location.origin}/daily` : undefined;
          const message = shareText(game, url);
          setText(message);
          const r = await shareResult(message);
          setStatus(r === "failed" ? "failed" : r === "copied" ? "copied" : "idle");
        }}
      >
        {status === "copied" ? "Copied to clipboard" : "Share result"}
      </button>
      <span role="status" className="sr-only">
        {status === "copied" ? "Result copied to the clipboard" : ""}
      </span>
      {status === "failed" && (
        // Clipboard blocked (permissions, embedded browsers): let the player copy by hand.
        <label className="text-left text-sm">
          <span className="text-muted">Copy your result:</span>
          <textarea
            readOnly
            autoFocus
            rows={text.split("\n").length}
            value={text}
            onFocus={(e) => e.currentTarget.select()}
            className="mt-1 w-full resize-none rounded-xl bg-card p-3 font-mono text-sm ring-1 ring-line"
          />
        </label>
      )}
    </>
  );
}

/** XP, level-ups and achievements from the game that just ended. */
function ProgressBanner({ progress }: { progress: ProgressSummary }) {
  const { xpGained, level, leveledUp, unlocked } = progress;

  return (
    <div
      className="mt-3 rounded-xl bg-card px-4 py-3 text-left text-sm ring-1 ring-line"
      role="status"
    >
      <p className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {xpGained > 0 ? (
            <strong className="font-mono">+{xpGained} XP</strong>
          ) : (
            <span className="text-muted">No XP for duels or repeat dailies</span>
          )}
          {leveledUp && (
            <span className="ml-2 font-display italic">Level {level.level} reached</span>
          )}
        </span>
        <Link
          href="/me"
          className="text-muted underline decoration-line underline-offset-4 hover:text-ink"
        >
          Your stats
        </Link>
      </p>
      {unlocked.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1">
          {unlocked.map((a) => (
            <li key={a.id}>
              <SealIcon size={18} className="-mt-0.5 mr-1 inline text-accent" />
              <strong>{a.title}</strong> <span className="text-muted">· {a.description}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
