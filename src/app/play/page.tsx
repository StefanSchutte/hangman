import type { Metadata } from "next";
import { Suspense } from "react";
import { Game } from "@/components/game/Game";
import { isDifficulty } from "@/lib/engine";
import { isCategory, isWordSource } from "@/lib/words/types";

export const metadata: Metadata = { title: "Play" };

/**
 * The page only reads the settings from the URL. The game itself is created by the
 * browser through POST /api/games, so the secret word never appears in the HTML.
 */
export default function PlayPage({ searchParams }: PageProps<"/play">) {
  return (
    <Suspense fallback={<PlaySkeleton />}>
      <PlayLoader searchParams={searchParams} />
    </Suspense>
  );
}

async function PlayLoader({ searchParams }: Pick<PageProps<"/play">, "searchParams">) {
  const params = await searchParams;
  const settings = {
    difficulty: isDifficulty(params.level) ? params.level : "easy",
    category: isCategory(params.category) ? params.category : undefined,
    source: isWordSource(params.source) ? params.source : "curated",
  } as const;
  // key resets the game when the URL settings change.
  return (
    <Game
      key={`${settings.difficulty}-${settings.category ?? "any"}-${settings.source}`}
      settings={settings}
    />
  );
}

function PlaySkeleton() {
  return (
    <div className="flex flex-1 items-center justify-center" aria-busy="true">
      <span className="sr-only">Loading game</span>
      <div className="h-40 w-32 animate-pulse rounded-xl bg-line/60" />
    </div>
  );
}
