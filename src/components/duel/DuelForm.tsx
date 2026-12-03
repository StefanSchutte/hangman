"use client";

import { useState } from "react";
import { DIFFICULTIES, DIFFICULTY_CONFIG, type Difficulty } from "@/lib/engine";
import { ApiError, duelsApi } from "@/lib/games/client";
import type { DuelCreated } from "@/lib/games/types";

const field =
  "w-full rounded-xl bg-card px-4 py-3 ring-1 ring-line focus:outline-3 focus:outline-accent";

export function DuelForm() {
  const [word, setWord] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [clue, setClue] = useState("");
  const [from, setFrom] = useState("");
  const [hidden, setHidden] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<DuelCreated | null>(null);

  if (created) {
    return (
      <DuelLink
        duel={created}
        from={from}
        onAnother={() => {
          setCreated(null);
          setWord("");
          setClue("");
        }}
      />
    );
  }

  return (
    <form
      className="mt-8 flex flex-col gap-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          setCreated(
            await duelsApi.create({
              word,
              difficulty,
              clue: clue || undefined,
              from: from || undefined,
            }),
          );
        } catch (err) {
          setError(err instanceof ApiError ? err.message : "Something went wrong.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <div>
        <label htmlFor="duel-word" className="font-medium">
          Your word
        </label>
        <div className="mt-2 flex gap-2">
          <input
            id="duel-word"
            required
            type={hidden ? "password" : "text"}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            minLength={3}
            maxLength={24}
            pattern="[A-Za-z]+(?:[ '\-][A-Za-z]+)*"
            title="Letters, with single spaces, hyphens or apostrophes between words"
            value={word}
            onChange={(e) => setWord(e.target.value)}
            className={`${field} font-mono uppercase tracking-widest`}
            aria-describedby="duel-word-help"
          />
          <button
            type="button"
            onClick={() => setHidden((h) => !h)}
            aria-pressed={!hidden}
            className="shrink-0 rounded-xl px-4 text-sm font-medium ring-1 ring-line hover:ring-ink"
          >
            {hidden ? "Show" : "Hide"}
          </button>
        </div>
        <p id="duel-word-help" className="mt-1 text-sm text-muted">
          3–24 characters. Two-word phrases like &ldquo;paper crane&rdquo; work too.
        </p>
      </div>

      <fieldset>
        <legend className="font-medium">How many lives do they get?</legend>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {DIFFICULTIES.map((d) => (
            <label
              key={d}
              className="flex cursor-pointer flex-col rounded-xl bg-card px-3 py-2 ring-1 ring-line has-[:checked]:ring-2 has-[:checked]:ring-accent has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-accent"
            >
              <input
                type="radio"
                name="duel-difficulty"
                value={d}
                checked={difficulty === d}
                onChange={() => setDifficulty(d)}
                className="sr-only"
              />
              <span className="font-semibold">{DIFFICULTY_CONFIG[d].label}</span>
              <span className="text-sm text-muted">{DIFFICULTY_CONFIG[d].lives} lives</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor="duel-clue" className="font-medium">
          Clue <span className="font-normal text-muted">(optional)</span>
        </label>
        <input
          id="duel-clue"
          maxLength={80}
          value={clue}
          onChange={(e) => setClue(e.target.value)}
          placeholder="Something to get them started"
          className={`${field} mt-2`}
        />
      </div>

      <div>
        <label htmlFor="duel-from" className="font-medium">
          Your name <span className="font-normal text-muted">(optional)</span>
        </label>
        <input
          id="duel-from"
          maxLength={24}
          autoComplete="nickname"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          className={`${field} mt-2`}
        />
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-bad-soft px-4 py-2 text-sm text-bad ring-1 ring-bad"
        >
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        aria-busy={busy}
        className="rounded-sm bg-ink hover:bg-accent px-5 py-3 font-semibold text-paper focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-70"
      >
        {busy ? "Sealing…" : "Create duel link"}
      </button>
    </form>
  );
}

function DuelLink({
  duel,
  from,
  onAnother,
}: {
  duel: DuelCreated;
  from: string;
  onAnother: () => void;
}) {
  const [status, setStatus] = useState("");
  const url = `${location.origin}${duel.path}`;
  const message = `${from ? `${from} challenges` : "I challenge"} you to a game of Hangman: ${url}`;
  const canShare = typeof navigator !== "undefined" && "share" in navigator;

  return (
    <section
      className="animate-pop mt-8 rounded-2xl bg-card p-5 ring-1 ring-line"
      aria-labelledby="duel-ready"
    >
      <h2 id="duel-ready" className="font-display text-2xl font-semibold">
        Your duel is ready
      </h2>
      <p className="mt-1 text-sm text-muted">
        Word: <span className="font-mono tracking-widest">{duel.word}</span> · link works until{" "}
        {new Date(duel.expiresAt).toLocaleDateString()}
      </p>
      <label htmlFor="duel-url" className="sr-only">
        Duel link
      </label>
      <input
        id="duel-url"
        readOnly
        value={url}
        onFocus={(e) => e.currentTarget.select()}
        className="mt-4 w-full truncate rounded-xl bg-paper px-4 py-3 font-mono text-sm ring-1 ring-line"
      />
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          className="flex-1 rounded-sm bg-ink hover:bg-accent px-5 py-3 font-semibold text-paper"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setStatus("Link copied.");
            } catch {
              setStatus("Couldn't copy. Select the link and copy it yourself.");
            }
          }}
        >
          Copy link
        </button>
        {canShare && (
          <button
            type="button"
            className="flex-1 rounded-sm px-5 py-3 font-medium ring-1 ring-line hover:ring-ink"
            onClick={() => navigator.share({ text: message }).catch(() => {})}
          >
            Share…
          </button>
        )}
        <button
          type="button"
          onClick={onAnother}
          className="flex-1 rounded-sm px-5 py-3 font-medium ring-1 ring-line hover:ring-ink"
        >
          Make another
        </button>
      </div>
      <p role="status" className="mt-2 min-h-5 text-sm text-muted">
        {status}
      </p>
    </section>
  );
}
