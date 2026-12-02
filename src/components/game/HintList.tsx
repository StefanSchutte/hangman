import type { ShownHint } from "@/lib/games/types";

const SOURCE: Record<string, string> = {
  gemini: "AI clue (Gemini)",
  groq: "AI clue (Groq)",
  dictionary: "From the dictionary",
};

/** Clue and example hints stay visible for the rest of the round. */
export function HintList({ hints = [] }: { hints?: readonly ShownHint[] }) {
  // Defaults to [] so a response from an older server (during a deploy) can't break the page.
  const shown = hints.filter((h) => h.kind === "clue" || h.kind === "example");
  if (shown.length === 0) return null;
  return (
    <ul className="flex w-full max-w-md flex-col gap-2" aria-label="Hints">
      {shown.map((h) => (
        <li
          key={h.kind}
          className="animate-pop rounded-xl bg-card px-4 py-2.5 text-sm ring-1 ring-line"
        >
          <span className="block text-xs font-medium uppercase tracking-wider text-muted">
            {h.kind === "clue" ? "Clue" : "Example"}
            {"source" in h && SOURCE[h.source] ? ` · ${SOURCE[h.source]}` : ""}
          </span>
          {"text" in h &&
            (h.kind === "example" ? <Blanked text={h.text} /> : <span>{h.text}</span>)}
        </li>
      ))}
    </ul>
  );
}

/** Shows the blank as a visible gap that screen readers announce as "blank". */
function Blanked({ text }: { text: string }) {
  const parts = text.split("_____");
  return (
    <span>
      {parts.map((p, i) => (
        <span key={i}>
          {p}
          {i < parts.length - 1 && (
            <span
              className="mx-0.5 inline-block w-12 border-b-2 border-ink align-baseline"
              role="img"
              aria-label="blank"
            />
          )}
        </span>
      ))}
    </span>
  );
}
