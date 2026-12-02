"use client";

import { DIFFICULTY_CONFIG } from "@/lib/engine";
import { useSettings } from "@/hooks/useSettings";

const SOURCE: Record<string, string> = {
  curated: "word bank",
  live: "live words",
  mixed: "mixed words",
};

/** "Easy · any category · word bank": what Classic will use. */
export function SettingsSummary() {
  const s = useSettings();
  if (!s) return <span className="invisible">Loading settings</span>;
  return (
    <span>
      {DIFFICULTY_CONFIG[s.difficulty].label} · {s.category === "any" ? "any category" : s.category}{" "}
      · {SOURCE[s.source]}
    </span>
  );
}
