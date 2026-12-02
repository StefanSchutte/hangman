"use client";

import type { Difficulty } from "@/lib/engine";
import type { StartRequest } from "@/lib/games/types";
import type { Category, WordSource } from "@/lib/words/types";
import { useSettings } from "@/hooks/useSettings";
import { Game } from "./Game";
import { GameShellSkeleton } from "./GameShellSkeleton";

export interface PlayOverrides {
  mode: "classic" | "timed" | "survival";
  difficulty?: Difficulty;
  category?: Category | "any";
  source?: WordSource;
}

/**
 * Merges URL overrides with the saved settings. Waits for the settings to load (they live
 * in localStorage) so a game is never started with the wrong level.
 */
export function PlayWithSettings({ overrides }: { overrides: PlayOverrides }) {
  const settings = useSettings();
  if (!settings) return <GameShellSkeleton />;

  const source = overrides.source ?? settings.source;
  const category = overrides.category ?? settings.category;
  const request: StartRequest =
    overrides.mode === "survival"
      ? { mode: "survival", source }
      : {
          mode: overrides.mode,
          difficulty: overrides.difficulty ?? settings.difficulty,
          category: category === "any" ? undefined : category,
          source,
        };
  // key resets the game when the request changes.
  return <Game key={JSON.stringify(request)} request={request} />;
}
