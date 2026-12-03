"use client";

import { useState } from "react";
import { ApiError, gamesApi } from "@/lib/games/client";
import type { ExplainResponse } from "@/lib/games/types";
import { BookIcon } from "@/components/icons";

const SOURCE: Record<string, string> = {
  gemini: "Explained by Gemini",
  groq: "Explained by Groq",
  dictionary: "From the dictionary",
};

/**
 * "Teach me this word": on demand only, so the free AI quota is spent on players who want
 * it. Answers are cached per word on the server, so a popular word costs one call ever.
 */
export function WordExplanation({ gameId, word }: { gameId: string; word: string }) {
  const [state, setState] = useState<
    | { status: "idle" }
    | { status: "loading" }
    | { status: "done"; help: ExplainResponse["help"] }
    | { status: "error"; message: string }
  >({ status: "idle" });

  if (state.status === "idle" || state.status === "loading") {
    const loading = state.status === "loading";
    return (
      <button
        type="button"
        disabled={loading}
        aria-busy={loading}
        onClick={async () => {
          setState({ status: "loading" });
          try {
            const { help } = await gamesApi.explain(gameId);
            setState({ status: "done", help });
          } catch (err) {
            setState({
              status: "error",
              message: err instanceof ApiError ? err.message : "Couldn't explain it right now.",
            });
          }
        }}
        className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-sm px-4 py-2.5 text-sm font-medium ring-1 ring-line hover:ring-ink focus-visible:outline-3 focus-visible:outline-accent disabled:opacity-70"
      >
        {!loading && <BookIcon />}
        {loading ? "Thinking…" : `Teach me “${word.toLowerCase()}”`}
      </button>
    );
  }

  if (state.status === "error" || !state.help) {
    return (
      <p role="status" className="mt-3 text-sm text-muted">
        {state.status === "error" ? state.message : "No explanation available for this word."}
      </p>
    );
  }

  const { help } = state;
  if (help.source === "dictionary") {
    // Without AI the explanation is the dictionary entry, which is already shown below.
    return (
      <p role="status" className="mt-3 text-sm text-muted">
        AI explanations aren&apos;t available right now, so here&apos;s the dictionary entry.
      </p>
    );
  }
  return (
    <section
      aria-label={`About ${word.toLowerCase()}`}
      className="animate-pop mt-3 border-l-2 border-accent bg-paper/60 px-4 py-3 text-left text-sm"
    >
      <p>{help.explanation}</p>
      {help.example && <p className="mt-2 italic text-muted">“{help.example}”</p>}
      <p className="mt-2 text-xs text-muted">{SOURCE[help.source] ?? help.source}</p>
    </section>
  );
}
