"use client";

import Link from "next/link";
import { useMe } from "@/hooks/useMe";

/** Header shortcut to your stats: level for everyone, a dot when signed in. */
export function PlayerChip() {
  const { me } = useMe();
  const label = me ? `Lv ${me.profile.level.level}` : "Stats";
  return (
    <Link
      href="/me"
      className="flex items-center gap-1.5 whitespace-nowrap rounded-full bg-card px-2.5 py-1.5 ring-1 ring-line hover:ring-ink sm:px-3"
    >
      <span aria-hidden className={`h-2 w-2 rounded-full ${me?.account ? "bg-good" : "bg-line"}`} />
      {label}
      {/* Spoken name starts with the visible text ("Lv 2"), as WCAG 2.5.3 requires. */}
      <span className="sr-only">
        {me ? `: your stats, ${me.account ? "signed in" : "guest"}` : ""}
      </span>
    </Link>
  );
}
