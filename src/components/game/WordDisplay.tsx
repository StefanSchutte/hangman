import type { GameStatus } from "@/lib/engine";

type Slot = { ch: string | null; i: number };

/** Slot sizes by the longest word, so 14-letter words still fit a 375px phone. */
function sizeFor(longest: number) {
  if (longest <= 7) return "h-12 w-9 text-3xl sm:h-16 sm:w-12 sm:text-5xl";
  if (longest <= 10) return "h-10 w-7 text-2xl sm:h-12 sm:w-9 sm:text-3xl";
  return "h-9 w-5 text-xl sm:h-12 sm:w-8 sm:text-3xl";
}

export function WordDisplay({
  masked,
  status,
  revealedByLoss,
}: {
  masked: readonly (string | null)[];
  status: GameStatus;
  /** Letters the player never found; shown in a different style after a loss. */
  revealedByLoss: ReadonlySet<number>;
}) {
  const spoken = masked.map((c) => (c === null ? "blank" : c === " " ? "space" : c)).join(", ");
  const letterCount = masked.filter((c) => c !== null && /[A-Z]/.test(c)).length;

  // Group slots into words so a phrase only wraps between words, never inside one.
  const words: Slot[][] = [[]];
  masked.forEach((ch, i) => {
    if (ch === " ") words.push([]);
    else words.at(-1)!.push({ ch, i });
  });
  const size = sizeFor(Math.max(...words.map((w) => w.length)));

  return (
    <div
      className="flex flex-wrap justify-center gap-x-5 gap-y-3 sm:gap-x-8"
      aria-label={`Word, ${masked.length} characters: ${spoken}`}
      role="group"
      data-testid="word"
    >
      {words.map((word, w) => (
        <span key={w} className="flex gap-1 sm:gap-2" aria-hidden>
          {word.map(({ ch, i }) => {
            const missed = revealedByLoss.has(i);
            return (
              <span
                key={i}
                className={[
                  "flex items-end justify-center border-b-[3px] font-display font-semibold uppercase",
                  size,
                  status === "won" ? "border-good text-good" : "border-ink",
                  missed ? "text-bad" : "",
                ].join(" ")}
              >
                {ch !== null && <span className={missed ? "" : "animate-pop"}>{ch}</span>}
              </span>
            );
          })}
        </span>
      ))}
      <span className="sr-only">{letterCount} letters revealed</span>
    </div>
  );
}
