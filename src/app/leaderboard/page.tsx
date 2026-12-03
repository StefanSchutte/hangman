import type { Metadata } from "next";
import { Leaderboard } from "@/components/players/Leaderboard";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = { title: "Leaderboards" };

export default function LeaderboardPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-xl flex-1 px-5 pb-12 pt-8">
        <h1 className="font-display text-4xl font-semibold">Leaderboards</h1>
        <p className="mt-2 text-muted">
          Players who chose a nickname. Guests welcome, no account needed.
        </p>
        <Leaderboard />
      </main>
    </>
  );
}
