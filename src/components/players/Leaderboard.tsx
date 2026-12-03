"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/games/client";
import { playersApi } from "@/lib/players/client";
import { BOARD_NAMES, type BoardName, type LeaderboardView } from "@/lib/players/types";
import { NicknameForm } from "./NicknameForm";

const TAB: Record<BoardName, { label: string; unit: string }> = {
  daily: { label: "Today", unit: "pts" },
  xp: { label: "All-time XP", unit: "XP" },
  survival: { label: "Survival", unit: "words" },
};

export function Leaderboard() {
  const [board, setBoard] = useState<BoardName>("daily");
  const [view, setView] = useState<LeaderboardView | null>(null);
  const [error, setError] = useState<string | null>(null);

  // State is only set in the promise callbacks (never synchronously in the effect), and a
  // stale response for a previous tab is ignored.
  const load = useCallback((b: BoardName, isCurrent: () => boolean = () => true) => {
    return playersApi.leaderboard(b).then(
      (v) => {
        if (!isCurrent()) return;
        setView(v);
        setError(null);
      },
      (err: unknown) => {
        if (isCurrent()) {
          setError(err instanceof ApiError ? err.message : "Couldn't load the leaderboard.");
        }
      },
    );
  }, []);

  useEffect(() => {
    let current = true;
    void load(board, () => current);
    return () => {
      current = false;
    };
  }, [board, load]);

  return (
    <div className="mt-6">
      <div
        role="tablist"
        aria-label="Leaderboards"
        className="grid grid-cols-3 border-b border-line"
      >
        {BOARD_NAMES.map((b) => (
          <button
            key={b}
            type="button"
            role="tab"
            aria-selected={board === b}
            onClick={() => {
              setView(null);
              setBoard(b);
            }}
            className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-semibold ${board === b ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"}`}
          >
            {TAB[b].label}
          </button>
        ))}
      </div>

      {error && <p className="mt-6 text-bad">{error}</p>}
      {!view && !error && (
        <div className="mt-6 h-64 animate-pulse rounded-2xl bg-line/40" aria-busy="true" />
      )}

      {view && (
        <section className="mt-6" aria-label={view.title}>
          <p className="text-sm text-muted">
            {view.title}
            {view.date ? ` · ${view.date} (UTC)` : ""}
          </p>
          {view.entries.length === 0 ? (
            <p className="mt-4 rounded-2xl bg-card p-5 text-center text-muted ring-1 ring-line">
              Nobody here yet. Be the first!
            </p>
          ) : (
            <ol className="mt-2 border-t-2 border-rule">
              {view.entries.map((e) => (
                <li
                  key={`${e.rank}-${e.nickname}`}
                  className={`grid grid-cols-[2.5rem_1fr_auto] items-baseline gap-3 border-b border-line px-2 py-3 ${e.isMe ? "bg-card" : ""}`}
                >
                  <span
                    className={`font-display text-2xl ${e.rank <= 3 ? "text-accent" : "text-muted"}`}
                  >
                    {e.rank}
                  </span>
                  <span className="truncate">
                    <span className="font-medium">{e.nickname}</span>
                    {e.isMe && <span className="text-sm text-muted"> (you)</span>}
                    <span className="ml-2 text-xs text-muted">Lv {e.level}</span>
                  </span>
                  <span className="font-mono tabular-nums">
                    {e.score.toLocaleString()}{" "}
                    <span className="text-xs text-muted">{TAB[board].unit}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
          {view.me && !view.entries.some((e) => e.isMe) && (
            <p className="mt-3 text-sm">
              You&apos;re <strong>#{view.me.rank}</strong> with {view.me.score.toLocaleString()}{" "}
              {TAB[board].unit}.
            </p>
          )}
          {view.needsNickname && (
            <div className="mt-6 rounded-2xl bg-card p-5 ring-1 ring-line">
              <p className="mb-3 text-sm">
                Want to be on the board? Pick a nickname. No account needed.
              </p>
              <NicknameForm current={null} compact onSaved={() => void load(board)} />
            </div>
          )}
        </section>
      )}
    </div>
  );
}
