import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Game } from "@/components/game/Game";
import { isDifficulty } from "@/lib/engine";
import { getWordService } from "@/lib/words/server";
import { isCategory, isWordSource } from "@/lib/words/types";

export const metadata: Metadata = { title: "Play" };

export default function PlayPage({ searchParams }: PageProps<"/play">) {
  return (
    <Suspense fallback={<PlaySkeleton />}>
      <PlayLoader searchParams={searchParams} />
    </Suspense>
  );
}

async function PlayLoader({ searchParams }: Pick<PageProps<"/play">, "searchParams">) {
  const params = await searchParams;
  // Each visit gets a fresh random word, so this must run per request, never at build time.
  await connection();
  const level = isDifficulty(params.level) ? params.level : "easy";
  const category = isCategory(params.category) ? params.category : undefined;
  const source = isWordSource(params.source) ? params.source : "curated";

  const initial = await getWordService().getWord({ difficulty: level, category }, source);
  // key resets the game when the URL settings change.
  return (
    <Game
      key={`${level}-${category ?? "any"}-${source}`}
      initial={initial}
      category={category}
      source={source}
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
