import Link from "next/link";
import { PlayerChip } from "./players/PlayerChip";
import { GearIcon } from "./icons";
import { Wordmark } from "./Wordmark";

const link =
  "px-2 py-1.5 underline-offset-4 decoration-line hover:underline hover:decoration-ink focus-visible:outline-3 focus-visible:outline-accent sm:px-2.5";

/** Header for the non-game pages: a masthead over a fine rule. */
export function SiteHeader() {
  return (
    <header className="mx-auto w-full max-w-3xl px-4 pt-4 sm:px-5">
      <div className="flex items-center justify-between gap-1 border-b border-line pb-3 sm:gap-2">
        <Wordmark />
        <nav aria-label="Main" className="flex items-center gap-0.5 text-sm">
          <Link href="/daily" className={link}>
            Daily
          </Link>
          <Link href="/duel" className={`${link} hidden sm:inline`}>
            Duel
          </Link>
          <Link href="/leaderboard" className={link}>
            Ranks
          </Link>
          <PlayerChip />
          <Link
            href="/settings"
            aria-label="Settings"
            className="p-1.5 text-muted hover:text-ink focus-visible:outline-3 focus-visible:outline-accent"
          >
            <GearIcon />
          </Link>
        </nav>
      </div>
    </header>
  );
}
