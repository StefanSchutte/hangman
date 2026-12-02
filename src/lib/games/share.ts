import { MODE_INFO } from "./modes";
import type { GameDTO } from "./types";

/**
 * Spoiler-free result to paste in a chat: one square per guess in order (green hit,
 * red miss), so friends see how it went without seeing the word.
 */
export function shareText(game: GameDTO, url?: string): string {
  const { view, result, daily, duel, survival, settings } = game;
  const won = view.status === "won";
  const letters = new Set(view.masked.filter((c): c is string => c !== null));
  const squares = view.guessed.map((l) => (letters.has(l) ? "🟩" : "🟥")).join("");

  const title = daily
    ? `Lexicon Gallows Daily #${daily.number}`
    : duel
      ? `Lexicon Gallows duel${duel.from ? ` from ${duel.from}` : ""}`
      : `Lexicon Gallows ${MODE_INFO[settings.mode].label}`;

  const outcome = won
    ? `✅ Solved with ${view.livesLeft}/${view.maxLives} lives`
    : view.timedOut
      ? "⏱️ Out of time"
      : "❌ Hanged";
  const lines = [title, outcome];
  if (survival) lines.push(`🔥 Streak ${survival.streak} · ${survival.total} pts`);
  else if (won && result) lines.push(`🏅 ${result.score.total} pts`);
  if (squares) lines.push(squares + (view.hintsUsed > 0 ? ` 💡${view.hintsUsed}` : ""));
  if (url) lines.push(url);
  return lines.join("\n");
}

/** Uses the native share sheet when there is one, otherwise the clipboard. */
export async function shareResult(text: string): Promise<"shared" | "copied" | "failed"> {
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      await navigator.share({ text });
      return "shared";
    }
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") return "shared";
    return "failed";
  }
}
