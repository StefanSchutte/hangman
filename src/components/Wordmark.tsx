import Link from "next/link";

/** The masthead: the name set in the book serif, "Gallows" in proofreader's red italic. */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/"
      className={`whitespace-nowrap font-display text-lg font-semibold tracking-tight sm:text-xl ${className}`}
    >
      Lexicon <em className="font-medium text-accent">Gallows</em>
    </Link>
  );
}
