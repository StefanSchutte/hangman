"use client"; // Error boundaries must be Client Components

import Link from "next/link";
import { useEffect } from "react";

/** Catches render errors in any page so one broken component never blanks the app. */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error("[app] render error", error);
  }, [error]);

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-5 text-center">
      <h1 className="font-display text-3xl font-semibold">Something went wrong</h1>
      <p className="max-w-sm text-muted">
        The page hit an unexpected error. Your game is saved on the server, so trying again usually
        picks up where you left off.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => retry()}
          className="rounded-sm bg-ink hover:bg-accent px-5 py-2.5 font-semibold text-paper focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          Try again
        </button>
        <Link href="/" className="rounded-sm px-5 py-2.5 font-medium ring-1 ring-line">
          Home
        </Link>
      </div>
    </main>
  );
}
