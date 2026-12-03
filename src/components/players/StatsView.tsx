"use client";

import Link from "next/link";
import { useState } from "react";
import { DIFFICULTIES, DIFFICULTY_CONFIG } from "@/lib/engine";
import { authClient } from "@/lib/auth/client";
import { announceMeChanged } from "@/lib/players/client";
import type { MeResponse } from "@/lib/players/types";
import { useMe } from "@/hooks/useMe";
import { MissChart } from "./MissChart";
import { NicknameForm } from "./NicknameForm";
import { LockIcon, SealIcon } from "@/components/icons";

export function StatsView() {
  const { me, error } = useMe();
  if (error) return <p className="mt-8 text-bad">{error}</p>;
  if (!me)
    return <div className="mt-8 h-96 animate-pulse rounded-2xl bg-line/40" aria-busy="true" />;
  return <Loaded me={me} />;
}

function Loaded({ me }: { me: MeResponse }) {
  const { profile: p, account } = me;
  const s = p.stats;
  const winRate = s.played ? Math.round((s.won / s.played) * 100) : 0;
  const span = p.level.next - p.level.current;
  const into = p.xp - p.level.current;
  const missed = Object.entries(s.missedLetters)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
  const unlocked = p.achievements.filter((a) => a.unlockedAt).length;

  return (
    <div className="mt-6 flex flex-col gap-6">
      <section className="rounded-2xl bg-card p-5 ring-1 ring-line" aria-labelledby="level-title">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 id="level-title" className="font-display text-2xl font-semibold">
              Level {p.level.level}
            </h2>
            <p className="text-sm text-muted">
              {p.xp.toLocaleString()} XP · {(p.level.next - p.xp).toLocaleString()} to level{" "}
              {p.level.level + 1}
            </p>
          </div>
          <span className="rounded-sm bg-paper px-3 py-1 text-sm ring-1 ring-line">
            {p.nickname ?? "No nickname yet"}
          </span>
        </div>
        <div
          className="mt-3 h-2.5 overflow-hidden rounded-sm bg-line"
          role="progressbar"
          aria-label="Progress to next level"
          aria-valuemin={0}
          aria-valuemax={span}
          aria-valuenow={into}
        >
          <div
            className="h-full rounded-sm bg-accent"
            style={{ width: `${(into / span) * 100}%` }}
          />
        </div>
      </section>

      <AccountCard account={account} />

      <section aria-labelledby="numbers-title">
        <h2 id="numbers-title" className="sr-only">
          Numbers
        </h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[
            ["Played", s.played],
            ["Win rate", `${winRate}%`],
            ["Current streak", s.currentStreak],
            ["Best streak", s.bestStreak],
            ["Best survival run", s.bestSurvival],
            ["Daily streak", p.daily.streak],
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl bg-card p-4 ring-1 ring-line">
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="mt-1 font-display text-3xl font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <MissChart distribution={s.missDistribution} />

      <div className="grid gap-6 sm:grid-cols-2">
        <section
          className="rounded-2xl bg-card p-5 ring-1 ring-line"
          aria-labelledby="levels-title"
        >
          <h2 id="levels-title" className="font-semibold">
            By level
          </h2>
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="text-left text-muted">
                <th className="py-1 font-medium">Level</th>
                <th className="py-1 text-right font-medium">Won</th>
                <th className="py-1 text-right font-medium">Played</th>
              </tr>
            </thead>
            <tbody>
              {DIFFICULTIES.map((d) => (
                <tr key={d} className="border-t border-line">
                  <td className="py-1">{DIFFICULTY_CONFIG[d].label}</td>
                  <td className="py-1 text-right font-mono tabular-nums">
                    {s.byDifficulty[d].won}
                  </td>
                  <td className="py-1 text-right font-mono tabular-nums">
                    {s.byDifficulty[d].played}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section
          className="rounded-2xl bg-card p-5 ring-1 ring-line"
          aria-labelledby="missed-title"
        >
          <h2 id="missed-title" className="font-semibold">
            Letters you guess wrong most
          </h2>
          {missed.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No misses yet.</p>
          ) : (
            <ul className="mt-3 flex flex-wrap gap-2">
              {missed.map(([letter, n]) => (
                <li
                  key={letter}
                  className="rounded-lg bg-paper px-3 py-1.5 font-mono ring-1 ring-line"
                  aria-label={`${letter}, ${n} misses`}
                >
                  {letter} <span className="text-sm text-muted">×{n}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section aria-labelledby="ach-title">
        <h2 id="ach-title" className="font-semibold">
          Achievements{" "}
          <span className="text-muted">
            ({unlocked}/{p.achievements.length})
          </span>
        </h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {p.achievements.map((a) => (
            <li
              key={a.id}
              className={`flex items-start gap-3 rounded-2xl p-4 ring-1 ${a.unlockedAt ? "bg-card ring-line" : "text-muted ring-line"}`}
            >
              {a.unlockedAt ? (
                <SealIcon className="shrink-0 text-accent" />
              ) : (
                <LockIcon className="shrink-0 text-muted" />
              )}
              <span>
                <span className="block font-medium">
                  {a.title}
                  <span className="sr-only">{a.unlockedAt ? " (unlocked)" : " (locked)"}</span>
                </span>
                <span className="block text-sm text-muted">{a.description}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {p.recentWords.length > 0 && (
        <section aria-labelledby="words-title">
          <h2 id="words-title" className="font-semibold">
            Recent words
          </h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {p.recentWords.map((w) => (
              <li
                key={`${w.word}-${w.at}`}
                className={`rounded-lg px-3 py-1 font-mono text-sm ring-1 ${w.won ? "bg-good-soft ring-good" : "bg-bad-soft ring-bad"}`}
              >
                <span aria-hidden>{w.won ? "✓ " : "✗ "}</span>
                {w.word.toLowerCase()}
                <span className="sr-only">{w.won ? ", won" : ", lost"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-2xl bg-card p-5 ring-1 ring-line" aria-labelledby="name-title">
        <h2 id="name-title" className="font-semibold">
          Leaderboard name
        </h2>
        <p className="mb-3 text-sm text-muted">
          Optional. Pick one to appear on the{" "}
          <Link href="/leaderboard" className="underline">
            leaderboards
          </Link>
          .
        </p>
        <NicknameForm current={p.nickname} compact />
      </section>
    </div>
  );
}

function AccountCard({ account }: { account: MeResponse["account"] }) {
  const [busy, setBusy] = useState(false);
  if (account) {
    return (
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card p-5 ring-1 ring-line">
        <p className="text-sm">
          Signed in as <strong>{account.email}</strong>. Your progress follows you to any device.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await authClient.signOut();
            announceMeChanged();
            setBusy(false);
          }}
          className="rounded-sm px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink"
        >
          {busy ? "Signing out…" : "Sign out"}
        </button>
      </section>
    );
  }
  return (
    <section className="rounded-2xl bg-card p-5 ring-1 ring-line">
      <p className="text-sm">
        You&apos;re playing as a <strong>guest</strong>: everything is saved on this device. An
        account is optional. Create one only if you want your progress on other devices too.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link
          href="/account?mode=sign-up"
          className="rounded-sm bg-ink hover:bg-accent px-4 py-2 text-sm font-semibold text-paper"
        >
          Create a free account
        </Link>
        <Link
          href="/account"
          className="rounded-sm px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink"
        >
          Sign in
        </Link>
      </div>
    </section>
  );
}
