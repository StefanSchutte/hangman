import type { Metadata } from "next";
import { DuelForm } from "@/components/duel/DuelForm";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = {
  title: "Duel a friend",
  description: "Pick a word, get a secret link, and see if your friend can solve it.",
};

export default function DuelPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-xl flex-1 px-5 pb-12 pt-8">
        <h1 className="font-display text-4xl font-semibold">Duel a friend</h1>
        <p className="mt-2 text-muted">
          Choose a word and we&apos;ll seal it in a link. The word is encrypted, so peeking at the
          URL won&apos;t give it away.
        </p>
        <DuelForm />
      </main>
    </>
  );
}
