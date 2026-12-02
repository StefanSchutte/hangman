"use client";

import { useSyncExternalStore } from "react";
import { SETTINGS_KEY, applyDocumentSettings, parseSettings, type Settings } from "@/lib/settings";

const listeners = new Set<() => void>();
let cache: { raw: string | null; value: Settings } | null = null;
/** Settings kept in memory when storage refuses a write (quota, blocked storage). */
let unsaved: string | null = null;

function read(): Settings {
  let raw: string | null = unsaved;
  if (raw === null) {
    try {
      raw = localStorage.getItem(SETTINGS_KEY);
    } catch {
      // storage blocked (private mode, policies): defaults
    }
  }
  // Same string, same object: useSyncExternalStore needs a stable snapshot.
  if (cache?.raw !== raw) cache = { raw, value: parseSettings(raw) };
  return cache.value;
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  // Another tab changed the settings.
  const onStorage = (e: StorageEvent) => {
    if (e.key === SETTINGS_KEY || e.key === null) {
      applyDocumentSettings(read());
      onChange();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function updateSettings(patch: Partial<Settings>): Settings {
  const next = { ...read(), ...patch };
  const raw = JSON.stringify(next);
  try {
    localStorage.setItem(SETTINGS_KEY, raw);
    unsaved = null;
  } catch {
    // Not persisted, but kept in memory so it still applies until the page is closed.
    unsaved = raw;
  }
  applyDocumentSettings(next);
  listeners.forEach((l) => l());
  return next;
}

export function resetSettings() {
  try {
    localStorage.removeItem(SETTINGS_KEY);
  } catch {
    // ignore
  }
  unsaved = null;
  cache = null;
  const next = read();
  applyDocumentSettings(next);
  listeners.forEach((l) => l());
}

/**
 * The player's saved settings, or null while the page hydrates (the server can't see
 * localStorage). Callers that need real values wait for non-null.
 */
export function useSettings(): Settings | null {
  return useSyncExternalStore<Settings | null>(subscribe, read, () => null);
}
