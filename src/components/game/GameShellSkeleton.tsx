import { Wordmark } from "@/components/Wordmark";
import { Gallows } from "./Gallows";

const ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];

/**
 * The game's layout, drawn before a word has arrived: gallows frame, empty slots, a resting
 * keyboard. It renders on the server, so the page paints at once, and nothing moves when the
 * real game replaces it (same sizes, no layout shift).
 */
export function GameLoadingFrame({ label = "Loading game" }: { label?: string }) {
  return (
    <main
      aria-busy="true"
      className="grid flex-1 grid-rows-[minmax(0,1fr)_auto] gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:grid-rows-1 md:items-center md:gap-10"
    >
      <span className="sr-only">{label}</span>
      <div className="mx-auto h-full max-h-[34svh] min-h-32 w-full max-w-72 md:h-[60vh] md:max-h-[28rem] md:max-w-sm">
        <Gallows lost={0} maxLives={6} won={false} />
      </div>
      <div className="flex flex-col items-center gap-5 md:gap-8" aria-hidden>
        <p className="min-h-6 text-sm text-muted">Choosing a word…</p>
        <div className="flex gap-2">
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className="h-10 w-9 animate-pulse border-b-[3px] border-line sm:w-11" />
          ))}
        </div>
        <div className="flex w-full flex-col items-center gap-1.5 sm:gap-2">
          {ROWS.map((row) => (
            <div key={row} className="flex w-full justify-center gap-1 sm:gap-1.5">
              {[...row].map((letter) => (
                <span
                  key={letter}
                  className="flex h-12 min-w-0 max-w-12 flex-1 items-center justify-center rounded-lg bg-card font-mono text-lg font-medium text-muted shadow-[0_2px_0_var(--line)] ring-1 ring-line sm:h-14 sm:text-xl"
                >
                  {letter}
                </span>
              ))}
            </div>
          ))}
        </div>
        <div className="flex w-full flex-wrap items-center justify-center gap-2 text-sm text-muted">
          <span className="rounded-sm px-4 py-2 font-medium ring-1 ring-line">Hint</span>
          <span className="rounded-sm px-4 py-2 font-medium ring-1 ring-line">
            Solve it (-2 lives if wrong)
          </span>
        </div>
      </div>
    </main>
  );
}

/** Whole-page placeholder (header + frame) while the play page's settings or route load. */
export function GameShellSkeleton({ label = "Loading game" }: { label?: string }) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3 sm:px-6">
      <header className="flex items-center justify-between gap-2 border-b border-line pb-2">
        <Wordmark />
      </header>
      <GameLoadingFrame label={label} />
    </div>
  );
}
