"use client";

import { useState } from "react";
import { MAX_MISS_BUCKET } from "@/lib/players/progress";

/**
 * "Misses per win": one series, so one colour and no legend (the heading names it).
 * Horizontal bars ≤ 16px thick, square at the baseline and rounded at the value end; only
 * the most common bucket is labelled, every bar has a hover/focus tooltip, and a table view
 * carries all the numbers.
 */
export function MissChart({ distribution }: { distribution: readonly number[] }) {
  const [active, setActive] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const total = distribution.reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...distribution);
  const top = distribution.indexOf(Math.max(...distribution));
  const label = (i: number) => (i === MAX_MISS_BUCKET ? `${i}+` : String(i));
  const describe = (i: number, n: number) =>
    `${n} ${n === 1 ? "win" : "wins"} with ${label(i)} ${i === 1 ? "miss" : "misses"}`;

  return (
    <figure className="rounded-2xl bg-card p-5 ring-1 ring-line">
      <figcaption className="flex items-baseline justify-between gap-3">
        <span>
          <span className="block font-semibold">Misses per win</span>
          <span className="text-sm text-muted">
            {total === 0
              ? "Win a game to see this."
              : `How many wrong guesses your ${total} wins took`}
          </span>
        </span>
        {total > 0 && (
          <button
            type="button"
            onClick={() => setAsTable((t) => !t)}
            aria-pressed={asTable}
            className="shrink-0 text-sm text-muted underline decoration-line underline-offset-4 hover:text-ink"
          >
            {asTable ? "Show chart" : "Show table"}
          </button>
        )}
      </figcaption>

      {total > 0 &&
        (asTable ? (
          <table className="mt-4 w-full text-sm">
            <thead>
              <tr className="text-left text-muted">
                <th className="py-1 font-medium">Misses</th>
                <th className="py-1 text-right font-medium">Wins</th>
              </tr>
            </thead>
            <tbody>
              {distribution.map((n, i) => (
                <tr key={i} className="border-t border-line">
                  <td className="py-1">{label(i)}</td>
                  <td className="py-1 text-right font-mono tabular-nums">{n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <ul className="mt-4 flex flex-col" role="list">
            {distribution.map((n, i) => (
              <li
                key={i}
                tabIndex={0}
                aria-label={describe(i, n)}
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                // The whole row is the hit target, much bigger than the bar itself.
                className="relative grid grid-cols-[2rem_1fr_2.5rem] items-center gap-2 rounded-md py-[3px] outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span className="text-right font-mono text-sm text-muted">{label(i)}</span>
                <span className="relative h-4">
                  {n > 0 && (
                    <span
                      className={`absolute inset-y-0 left-0 rounded-r bg-chart transition-opacity ${active !== null && active !== i ? "opacity-50" : ""}`}
                      style={{ width: `${Math.max(2, (n / max) * 100)}%` }}
                    />
                  )}
                </span>
                <span className="font-mono text-sm tabular-nums text-ink">
                  {i === top ? n : ""}
                </span>
                {active === i && (
                  <span
                    role="tooltip"
                    className="pointer-events-none absolute -top-8 left-10 z-10 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-xs text-paper shadow"
                  >
                    {describe(i, n)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ))}
    </figure>
  );
}
