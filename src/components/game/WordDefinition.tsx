"use client";

import { useEffect, useState } from "react";
import { defineWord } from "@/app/actions";
import type { Definition } from "@/lib/words/definitions";

type Loaded = { word: string; definition: Definition | null };

const SOURCES: Record<Definition["source"], string> = {
  "free-dictionary": "Free Dictionary API",
  datamuse: "Datamuse",
};

/** "Learn the word" panel shown after each round. */
export function WordDefinition({ word }: { word: string }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (!word) return;
    let cancelled = false;
    defineWord(word)
      .catch(() => null)
      .then((definition) => {
        if (!cancelled) setLoaded({ word, definition });
      });
    return () => {
      cancelled = true;
    };
  }, [word]);

  const ready = loaded?.word === word;
  const def = ready ? loaded.definition : null;

  return (
    <div className="mt-4 rounded-xl bg-card/70 p-4 text-left ring-1 ring-line" aria-live="polite">
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-display text-xl font-semibold lowercase">{word.toLowerCase()}</p>
        {def?.phonetic && <p className="font-mono text-sm text-muted">{def.phonetic}</p>}
        {def?.audioUrl && <PlayAudio url={def.audioUrl} word={word} />}
      </div>

      {!ready && (
        <div className="mt-2 space-y-2" aria-busy="true">
          <span className="sr-only">Looking up the definition</span>
          <div className="h-3 w-5/6 animate-pulse rounded bg-line" />
          <div className="h-3 w-2/3 animate-pulse rounded bg-line" />
        </div>
      )}

      {ready && !def && (
        <p className="mt-1 text-sm text-muted">No definition found for this one.</p>
      )}

      {def && (
        <>
          <dl className="mt-2 space-y-2 text-sm">
            {def.meanings.map((m) => (
              <div key={m.partOfSpeech}>
                <dt className="text-xs font-semibold uppercase tracking-wider text-muted">
                  {m.partOfSpeech}
                </dt>
                {m.definitions.map((d, i) => (
                  <dd key={i} className="mt-0.5">
                    {d.definition}
                    {d.example && <span className="block italic text-muted">“{d.example}”</span>}
                  </dd>
                ))}
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-muted">
            Source:{" "}
            {def.sourceUrl ? (
              <a href={def.sourceUrl} target="_blank" rel="noreferrer" className="underline">
                {SOURCES[def.source]}
              </a>
            ) : (
              SOURCES[def.source]
            )}
          </p>
        </>
      )}
    </div>
  );
}

function PlayAudio({ url, word }: { url: string; word: string }) {
  return (
    <button
      type="button"
      onClick={() => void new Audio(url).play().catch(() => {})}
      aria-label={`Hear how ${word.toLowerCase()} is pronounced`}
      className="ml-auto rounded-full p-1.5 ring-1 ring-line hover:ring-ink focus-visible:outline-3 focus-visible:outline-accent"
    >
      <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden>
        <path d="M9 4 5 7.5H2v5h3L9 16V4Zm3.5 2.2a5 5 0 0 1 0 7.6l-1-1.1a3.5 3.5 0 0 0 0-5.4l1-1.1Zm2.2-2.3a8 8 0 0 1 0 12.2l-1-1.1a6.5 6.5 0 0 0 0-10l1-1.1Z" />
      </svg>
    </button>
  );
}
