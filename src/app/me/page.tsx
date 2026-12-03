import type { Metadata } from "next";
import { StatsView } from "@/components/players/StatsView";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = { title: "Your stats" };

/** Stats, XP and achievements: for guests and accounts alike. */
export default function MePage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 pb-12 pt-8">
        <h1 className="font-display text-4xl font-semibold">Your stats</h1>
        <StatsView />
      </main>
    </>
  );
}
