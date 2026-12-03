import Link from "next/link";
import { SettingsSummary } from "@/components/SettingsSummary";
import { SiteHeader } from "@/components/SiteHeader";
import { ArrowIcon } from "@/components/icons";
import { DIFFICULTIES, DIFFICULTY_CONFIG } from "@/lib/engine";
import { MODE_INFO, TIME_LIMIT_SECONDS } from "@/lib/games/modes";
import { CATEGORIES } from "@/lib/words/types";

/** The ways to play, set out like the numbered senses of a dictionary entry. */
const SENSES = [
  { href: "/daily", title: MODE_INFO.daily.label, text: MODE_INFO.daily.description },
  {
    href: "/play?mode=survival",
    title: MODE_INFO.survival.label,
    text: MODE_INFO.survival.description,
    note: "Easy, then Medium at 3 wins, Hard at 6, Expert at 10.",
  },
  {
    href: "/play?mode=timed",
    title: MODE_INFO.timed.label,
    text: MODE_INFO.timed.description,
    note: `${TIME_LIMIT_SECONDS.easy} seconds a word on Easy, up to ${TIME_LIMIT_SECONDS.expert} on Expert.`,
  },
  { href: "/duel", title: MODE_INFO.duel.label, text: MODE_INFO.duel.description },
  {
    href: "/practice",
    title: "Practice",
    text: "Works offline once you've visited. Doesn't count for XP.",
  },
] as const;

const LEVEL_NOTE: Record<string, string> = {
  easy: "everyday words",
  medium: "common but trickier",
  hard: "less common words",
  expert: "the dusty corners",
};

const rowLink =
  "group grid grid-cols-[2rem_1fr_auto] items-baseline gap-x-3 border-b border-line py-4 hover:bg-card focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent sm:grid-cols-[2.5rem_9rem_1fr_auto]";

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-5 pb-10 pt-8 sm:pt-14">
        {/* The entry */}
        <article aria-labelledby="headword" className="border-t-2 border-rule pt-6">
          <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span
              id="headword"
              className="font-display text-6xl font-semibold leading-none sm:text-7xl"
            >
              hang·man
            </span>
            <span className="font-mono text-muted">/ˈhaŋ.mən/</span>
            <span className="font-display text-lg italic text-muted">noun</span>
          </p>
          <h1 className="sr-only">Lexicon Gallows: Hangman</h1>
          <ol className="mt-5 max-w-2xl space-y-3 text-lg leading-relaxed">
            <li className="grid grid-cols-[1.5rem_1fr] items-baseline">
              <span className="font-display font-semibold">1.</span>
              <span>
                A word game: guess the hidden word one letter at a time, before the gallows is
                drawn.
              </span>
            </li>
            <li className="grid grid-cols-[1.5rem_1fr] items-baseline">
              <span className="font-display font-semibold">2.</span>
              <span>
                <em className="font-display text-xl">Lexicon Gallows.</em> The same game with words
                graded from everyday to obscure, a server that keeps the word secret until you
                finish, and no sign-up required.
              </span>
            </li>
          </ol>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
            <Link
              href="/play"
              className="inline-flex items-center justify-center gap-2 rounded-sm bg-ink px-7 py-3 text-lg font-semibold text-paper hover:bg-accent focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Play classic <ArrowIcon />
            </Link>
            <p className="text-sm text-muted">
              <SettingsSummary />
              {" · "}
              <Link
                href="/settings"
                className="underline decoration-line underline-offset-4 hover:text-ink hover:decoration-ink"
              >
                change
              </Link>
            </p>
          </div>
        </article>

        {/* Ways to play */}
        <section aria-labelledby="ways" className="mt-14">
          <h2 id="ways" className="smallcaps border-b-2 border-rule pb-2 text-muted">
            Ways to play
          </h2>
          <ol>
            {SENSES.map((s, i) => (
              <li key={s.href}>
                <Link href={s.href} className={rowLink}>
                  <span className="font-display text-xl text-muted">{i + 1}</span>
                  <span className="font-display text-2xl font-semibold group-hover:text-accent">
                    {s.title}
                  </span>
                  <span className="col-start-2 text-muted sm:col-start-3">
                    {s.text}
                    {"note" in s && s.note && (
                      <span className="mt-1 block text-sm text-muted">{s.note}</span>
                    )}
                  </span>
                  <span
                    aria-hidden
                    className="col-start-3 row-start-1 self-center text-muted group-hover:text-accent sm:col-start-4"
                  >
                    <ArrowIcon />
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </section>

        {/* Levels */}
        <section aria-labelledby="levels" className="mt-14">
          <h2 id="levels" className="smallcaps border-b-2 border-rule pb-2 text-muted">
            Classic, by level
          </h2>
          <table className="w-full text-left">
            <thead className="sr-only">
              <tr>
                <th>Level</th>
                <th>Words</th>
                <th>Lives</th>
                <th>Free hints</th>
                <th>Points</th>
              </tr>
            </thead>
            <tbody>
              {DIFFICULTIES.map((d) => {
                const cfg = DIFFICULTY_CONFIG[d];
                return (
                  <tr key={d} className="border-b border-line">
                    <th scope="row" className="py-3 pr-3 font-normal">
                      <Link
                        href={`/play?level=${d}`}
                        className="font-display text-xl font-semibold underline decoration-line underline-offset-4 hover:text-accent hover:decoration-accent"
                      >
                        {cfg.label}
                      </Link>
                    </th>
                    <td className="hidden py-3 pr-3 text-muted sm:table-cell">{LEVEL_NOTE[d]}</td>
                    <td className="py-3 pr-3 font-mono text-sm tabular-nums">{cfg.lives} lives</td>
                    <td className="py-3 pr-3 font-mono text-sm tabular-nums">
                      {cfg.freeHints} {cfg.freeHints === 1 ? "hint" : "hints"}
                    </td>
                    <td className="py-3 text-right font-mono text-sm tabular-nums">
                      {cfg.basePoints} pts
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {/* Categories, as an index line */}
        <section aria-labelledby="topics" className="mt-14">
          <h2 id="topics" className="smallcaps border-b-2 border-rule pb-2 text-muted">
            Classic, by topic
          </h2>
          <ul className="mt-4 flex flex-wrap gap-x-1 gap-y-2 text-lg leading-relaxed">
            {CATEGORIES.filter((c) => c !== "general").map((c, i, all) => (
              <li key={c}>
                <Link
                  href={`/play?category=${c}`}
                  className="underline decoration-line underline-offset-4 hover:text-accent hover:decoration-accent focus-visible:outline-3 focus-visible:outline-accent"
                >
                  {c}
                </Link>
                {i < all.length - 1 && (
                  <span aria-hidden className="text-muted">
                    {" · "}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>

        <footer className="mt-auto border-t border-line pt-6 text-xs leading-relaxed text-muted sm:mt-16">
          <p>
            Words from the{" "}
            <a
              className="underline"
              href="https://www.cefr-j.org/"
              target="_blank"
              rel="noreferrer"
            >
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
          </p>
        </footer>
      </main>
    </>
  );
}
