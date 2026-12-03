import { z } from "zod";

// This module runs in the browser. Zod 4 probes for eval() (new Function) to JIT-compile
// parsers; our CSP forbids eval, so the probe would log a CSP violation on every page.
z.config({ jitless: true });
import { DIFFICULTIES } from "@/lib/engine/config";
import { CATEGORIES, WORD_SOURCES } from "@/lib/words/types";

export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export const KEYBOARD_LAYOUTS = ["qwerty", "abc"] as const;
export type KeyboardLayout = (typeof KEYBOARD_LAYOUTS)[number];

/**
 * Player preferences, kept in localStorage for guests. Every field falls back to its default
 * on its own, so a stale or hand-edited value never resets the rest.
 */
export const SettingsSchema = z.object({
  difficulty: z.enum(DIFFICULTIES).catch("easy"),
  category: z.union([z.enum(CATEGORIES), z.literal("any")]).catch("any"),
  source: z.enum(WORD_SOURCES).catch("curated"),
  theme: z.enum(THEMES).catch("system"),
  keyboard: z.enum(KEYBOARD_LAYOUTS).catch("qwerty"),
  reduceMotion: z.boolean().catch(false),
  sound: z.boolean().catch(true),
  haptics: z.boolean().catch(true),
});
export type Settings = z.output<typeof SettingsSchema>;

export const DEFAULT_SETTINGS: Settings = SettingsSchema.parse({});

export function parseSettings(raw: string | null): Settings {
  if (!raw) return DEFAULT_SETTINGS;
  try {
    const value: unknown = JSON.parse(raw);
    return SettingsSchema.parse(value && typeof value === "object" ? value : {});
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export const SETTINGS_KEY = "hm:settings";

/**
 * Runs before first paint (inline in <head>) so the saved theme never flashes. It mirrors
 * applyDocumentSettings() below; keep the two in step.
 */
export const SETTINGS_BOOT_SCRIPT = `try{var s=JSON.parse(localStorage.getItem(${JSON.stringify(
  SETTINGS_KEY,
)})||"{}"),d=document.documentElement;if(s.theme==="light"||s.theme==="dark")d.dataset.theme=s.theme;if(s.reduceMotion===true)d.dataset.motion="reduce"}catch(e){}`;

export function applyDocumentSettings(s: Settings, root = document.documentElement) {
  if (s.theme === "system") delete root.dataset.theme;
  else root.dataset.theme = s.theme;
  if (s.reduceMotion) root.dataset.motion = "reduce";
  else delete root.dataset.motion;
}
