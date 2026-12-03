import Link from "next/link";
import { SettingsSummary } from "@/components/SettingsSummary";
import { SiteHeader } from "@/components/SiteHeader";
import { DIFFICULTIES, DIFFICULTY_CONFIG } from "@/lib/engine";
import { MODE_INFO, TIME_LIMIT_SECONDS } from "@/lib/games/modes";
import { CATEGORIES } from "@/lib/words/types";

const PIPS: Record<string, number> = { easy: 1, medium: 2, hard: 3, expert: 4 };

const MODES = [
  { mode: "daily", href: "/daily", icon: "📅" },
  { mode: "survival", href: "/play?mode=survival", icon: "🔥" },
  { mode: "timed", href: "/play?mode=timed", icon: "⏱️" },
  { mode: "duel", href: "/duel", icon: "⚔️" },
] as const;

const card =
  "group flex h-full flex-col rounded-2xl bg-card p-5 ring-1 ring-line transition hover:-translate-y-0.5 hover:ring-ink focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent";

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-5 pb-10 pt-8 sm:pt-12">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-muted">
          Hangman, done properly
        </p>
        <h1 className="mt-2 font-display text-5xl font-semibold leading-none sm:text-7xl">
          Lexicon <span className="text-accent">Gallows</span>
        </h1>
        <p className="mt-4 max-w-xl text-lg text-muted">
          Cheat-proof Hangman with levelled words. Easy draws on everyday words; Expert digs into
          the dictionary&apos;s dusty corners.
        </p>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
          <Link
            href="/play"
            className="rounded-full bg-accent px-8 py-3.5 text-center text-lg font-semibold text-accent-ink transition hover:-translate-y-0.5 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Play classic
          </Link>
          <p className="text-sm text-muted">
            <SettingsSummary />
            {" · "}
            <Link
              href="/settings"
              className="underline decoration-line underline-offset-4 hover:decoration-ink"
            >
              change
            </Link>
          </p>
        </div>

        <h2 className="mt-12 text-sm font-medium uppercase tracking-[0.2em] text-muted">Modes</h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {MODES.map(({ mode, href, icon }) => (
            <li key={mode}>
              <Link href={href} className={card}>
                <span className="flex items-center justify-between">
                  <span className="font-display text-2xl font-semibold">
                    {MODE_INFO[mode].label}
                  </span>
                  <span aria-hidden className="text-2xl">
                    {icon}
                  </span>
                </span>
                <span className="mt-1 text-muted">{MODE_INFO[mode].description}</span>
                {mode === "timed" && (
                  <span className="mt-3 text-sm">
                    {TIME_LIMIT_SECONDS.easy}s (Easy) to {TIME_LIMIT_SECONDS.expert}s (Expert) per
                    word
                  </span>
                )}
                {mode === "survival" && (
                  <span className="mt-3 text-sm">
                    Easy → Medium at 3 wins → Hard at 6 → Expert at 10
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-muted">
          No signal?{" "}
          <Link
            href="/practice"
            className="underline decoration-line underline-offset-4 hover:decoration-ink"
          >
            Practice mode
          </Link>{" "}
          works offline once you&apos;ve visited (install the app from your browser&apos;s menu).
        </p>

        <h2 className="mt-12 text-sm font-medium uppercase tracking-[0.2em] text-muted">
          Classic by level
        </h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {DIFFICULTIES.map((d) => {
            const cfg = DIFFICULTY_CONFIG[d];
            return (
              <li key={d}>
                <Link href={`/play?level=${d}`} className={card}>
                  <span className="flex items-center justify-between">
                    <span className="font-display text-2xl font-semibold">{cfg.label}</span>
                    <span className="flex gap-1" aria-hidden>
                      {Array.from({ length: 4 }, (_, i) => (
                        <span
                          key={i}
                          className={`h-2 w-5 rounded-full ${i < PIPS[d]! ? "bg-accent" : "bg-line"}`}
                        />
                      ))}
                    </span>
                  </span>
                  <span className="mt-1 text-muted">{cfg.description}</span>
                  <span className="mt-3 text-sm">
                    {cfg.lives} lives · {cfg.freeHints} free{" "}
                    {cfg.freeHints === 1 ? "hint" : "hints"} · {cfg.basePoints} pts
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>

        <h2 className="mt-12 text-sm font-medium uppercase tracking-[0.2em] text-muted">
          Classic by category
        </h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {CATEGORIES.filter((c) => c !== "general").map((c) => (
            <li key={c}>
              <Link
                href={`/play?category=${c}`}
                className="inline-block rounded-full bg-card px-4 py-2 capitalize ring-1 ring-line hover:ring-ink focus-visible:outline-3 focus-visible:outline-accent"
              >
                {c}
              </Link>
            </li>
          ))}
        </ul>

        <footer className="mt-auto pt-12 text-xs leading-relaxed text-muted">
          Words from the{" "}
          <a className="underline" href="https://www.cefr-j.org/" target="_blank" rel="noreferrer">
            CEFR-J Wordlist v1.5
          </a>{" "}
          (Tono Laboratory, TUFS) and the{" "}
          <a
            className="underline"
            href="https://github.com/openlanguageprofiles/olp-en-cefrj"
            target="_blank"
            rel="noreferrer"
          >
            Octanove Vocabulary Profile
          </a>{" "}
          (CC BY-SA 4.0); categories from WordNet 3.1; frequencies and live words from{" "}
          <a
            className="underline"
            href="https://www.datamuse.com/api/"
            target="_blank"
            rel="noreferrer"
          >
            Datamuse
          </a>
          ; definitions from the{" "}
          <a
            className="underline"
            href="https://dictionaryapi.dev/"
            target="_blank"
            rel="noreferrer"
          >
            Free Dictionary API
          </a>
          .
        </footer>
      </main>
    </>
  );
}
