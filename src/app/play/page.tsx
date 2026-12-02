import type { Metadata } from "next";
import { Suspense } from "react";
import { PlayWithSettings, type PlayOverrides } from "@/components/game/PlayWithSettings";
import { GameShellSkeleton } from "@/components/game/GameShellSkeleton";
import { isDifficulty } from "@/lib/engine";
import { isWordSource, isCategory } from "@/lib/words/types";

export const metadata: Metadata = { title: "Play" };

/**
 * /play?mode=classic|timed|survival&level=&category=&source=
 * URL values override the player's saved settings field by field. The game itself is
 * created by the browser through POST /api/games, so the word never appears in the HTML.
 */
export default function PlayPage({ searchParams }: PageProps<"/play">) {
  return (
    <Suspense fallback={<GameShellSkeleton />}>
      <PlayLoader searchParams={searchParams} />
    </Suspense>
  );
}

async function PlayLoader({ searchParams }: Pick<PageProps<"/play">, "searchParams">) {
  const params = await searchParams;
  const mode = params.mode === "timed" || params.mode === "survival" ? params.mode : "classic";
  const overrides: PlayOverrides = {
    mode,
    difficulty: isDifficulty(params.level) ? params.level : undefined,
    category:
      params.category === "any" ? "any" : isCategory(params.category) ? params.category : undefined,
    source: isWordSource(params.source) ? params.source : undefined,
  };
  return <PlayWithSettings overrides={overrides} />;
}
