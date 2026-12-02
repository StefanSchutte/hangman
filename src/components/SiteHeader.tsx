import Link from "next/link";
import { GearIcon } from "./icons";

/** Header for the non-game pages. */
export function SiteHeader() {
  return (
    <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-5 pt-4">
      <Link href="/" className="font-display text-lg font-semibold">
        Lexicon <span className="text-accent">Gallows</span>
      </Link>
      <nav aria-label="Main" className="flex items-center gap-1 text-sm">
        <Link
          href="/daily"
          className="rounded-full px-3 py-1.5 hover:bg-card hover:ring-1 hover:ring-line"
        >
          Daily
        </Link>
        <Link
          href="/duel"
          className="rounded-full px-3 py-1.5 hover:bg-card hover:ring-1 hover:ring-line"
        >
          Duel
        </Link>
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
