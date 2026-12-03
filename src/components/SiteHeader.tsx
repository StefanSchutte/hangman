import Link from "next/link";
import { PlayerChip } from "./players/PlayerChip";
import { GearIcon } from "./icons";

const link = "rounded-full px-2 py-1.5 hover:bg-card hover:ring-1 hover:ring-line sm:px-2.5";

/** Header for the non-game pages. */
export function SiteHeader() {
  return (
    <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-1 px-4 pt-4 sm:gap-2 sm:px-5">
      <Link href="/" className="whitespace-nowrap font-display text-base font-semibold sm:text-lg">
        Lexicon <span className="text-accent">Gallows</span>
      </Link>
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
          className="rounded-full p-1.5 text-muted hover:text-ink focus-visible:outline-3 focus-visible:outline-accent"
        >
          <GearIcon />
        </Link>
      </nav>
    </header>
  );
}
