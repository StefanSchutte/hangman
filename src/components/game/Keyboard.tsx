"use client";

import { useEffect } from "react";
import type { KeyboardLayout } from "@/lib/settings";

const LAYOUTS: Record<KeyboardLayout, string[]> = {
  qwerty: ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"],
  abc: ["ABCDEFGHI", "JKLMNOPQR", "STUVWXYZ"],
};

export function Keyboard({
  guessed,
  pending = [],
  masked,
  disabled,
  onGuess,
  layout = "qwerty",
}: {
  layout?: KeyboardLayout;
  guessed: readonly string[];
  /** Letters sent to the server and awaiting confirmation. */
  pending?: readonly string[];
  /** The masked word; revealed letters tell us which guesses were hits. */
  masked: readonly (string | null)[];
  disabled: boolean;
  onGuess: (letter: string) => void;
}) {
  // Physical keyboard support, ignored while typing in a text field.
  useEffect(() => {
    if (disabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (/^[a-z]$/i.test(e.key)) {
        e.preventDefault();
        onGuess(e.key.toUpperCase());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [disabled, onGuess]);

  const inWord = new Set(masked.filter((c): c is string => c !== null));

  return (
    <div
      className="flex w-full flex-col items-center gap-1.5 sm:gap-2"
      aria-label="Letters"
      role="group"
    >
      {LAYOUTS[layout].map((row) => (
        <div key={row} className="flex w-full justify-center gap-1 sm:gap-1.5">
          {[...row].map((letter) => {
            const used = guessed.includes(letter);
            const hit = used && inWord.has(letter);
            const miss = used && !hit;
            const waiting = !used && pending.includes(letter);
            return (
              <button
                key={letter}
                type="button"
                onClick={() => onGuess(letter)}
                disabled={disabled || used || waiting}
                aria-busy={waiting || undefined}
                aria-label={`${letter}${hit ? ", in the word" : miss ? ", not in the word" : waiting ? ", checking" : ""}`}
                className={[
                  waiting ? "animate-pulse" : "",
                  "relative h-12 min-w-0 max-w-12 flex-1 rounded-lg text-lg font-semibold transition-[transform,background-color]",
                  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent sm:h-14 sm:text-xl",
                  hit
                    ? "bg-good-soft text-good ring-2 ring-good"
                    : miss
                      ? "bg-transparent text-muted line-through decoration-2 ring-1 ring-line"
                      : "bg-card text-ink shadow-[0_2px_0_var(--line)] ring-1 ring-line active:translate-y-0.5 enabled:hover:ring-ink",
                  disabled && !used ? "opacity-50" : "",
                ].join(" ")}
              >
                {letter}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
