import type { Metadata } from "next";
import { Suspense } from "react";
import { Game } from "@/components/game/Game";
import { GameShellSkeleton } from "@/components/game/GameShellSkeleton";

export const metadata: Metadata = {
  title: "You've been challenged",
  description: "A friend picked a word for you. Can you save the stick figure?",
  // Duel links are private invitations: keep them out of search results.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** The token is opaque (AES-GCM sealed); only the server can read the word inside. */
export default function DuelPlayPage({ params }: PageProps<"/duel/[token]">) {
  return (
    <Suspense fallback={<GameShellSkeleton />}>
      <DuelLoader params={params} />
    </Suspense>
  );
}

async function DuelLoader({ params }: Pick<PageProps<"/duel/[token]">, "params">) {
  const { token } = await params;
  return <Game request={{ mode: "duel", token }} />;
}
