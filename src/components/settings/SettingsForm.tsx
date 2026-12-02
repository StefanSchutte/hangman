"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { DIFFICULTIES, DIFFICULTY_CONFIG } from "@/lib/engine";
import { KEYBOARD_LAYOUTS, THEMES, type Settings } from "@/lib/settings";
import { playCue } from "@/lib/sound";
import { CATEGORIES, WORD_SOURCES } from "@/lib/words/types";
import { resetSettings, updateSettings, useSettings } from "@/hooks/useSettings";

const SOURCE_INFO: Record<(typeof WORD_SOURCES)[number], { label: string; hint: string }> = {
  curated: { label: "Word bank", hint: "8,000+ CEFR-levelled words. Fast and reliable." },
  live: { label: "Live", hint: "Fresh words from Datamuse, scored on the fly." },
  mixed: { label: "Mixed", hint: "Half and half, picked each round." },
};

const THEME_LABEL: Record<(typeof THEMES)[number], string> = {
  system: "Match device",
  light: "Paper",
  dark: "Chalkboard",
};

const KEYBOARD_LABEL: Record<(typeof KEYBOARD_LAYOUTS)[number], string> = {
  qwerty: "QWERTY",
  abc: "A to Z",
};

export function SettingsForm() {
  const settings = useSettings();
  const [saved, setSaved] = useState("");

  if (!settings) {
    return <div className="mt-8 h-96 animate-pulse rounded-2xl bg-line/40" aria-busy="true" />;
  }

  const set = <K extends keyof Settings>(key: K, value: Settings[K], label: string) => {
    updateSettings({ [key]: value } as Partial<Settings>);
    setSaved(`${label} saved.`);
  };

  return (
    <form className="mt-8 flex flex-col gap-8" onSubmit={(e) => e.preventDefault()}>
      <Section title="Words">
        <Choice
          legend="Difficulty"
          name="difficulty"
          value={settings.difficulty}
          options={DIFFICULTIES.map((d) => ({
            value: d,
            label: DIFFICULTY_CONFIG[d].label,
            hint: `${DIFFICULTY_CONFIG[d].lives} lives · ${DIFFICULTY_CONFIG[d].description}`,
          }))}
          onChange={(v) => set("difficulty", v, "Difficulty")}
          columns="sm:grid-cols-2"
        />
        <Choice
          legend="Word source"
          name="source"
          value={settings.source}
          options={WORD_SOURCES.map((s) => ({ value: s, ...SOURCE_INFO[s] }))}
          onChange={(v) => set("source", v, "Word source")}
          columns="sm:grid-cols-3"
        />
        <div>
          <label htmlFor="category" className="font-medium">
            Category
          </label>
          <select
            id="category"
            value={settings.category}
            onChange={(e) => set("category", e.target.value as Settings["category"], "Category")}
            className="mt-2 w-full rounded-xl bg-card px-4 py-3 capitalize ring-1 ring-line focus:outline-3 focus:outline-accent"
            aria-describedby="category-help"
          >
            <option value="any">Any category</option>
            {CATEGORIES.filter((c) => c !== "general").map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <p id="category-help" className="mt-1 text-sm text-muted">
            Live words have no categories, so live rounds use the word bank for these.
          </p>
        </div>
      </Section>

      <Section title="Look and feel">
        <Choice
          legend="Theme"
          name="theme"
          value={settings.theme}
          options={THEMES.map((t) => ({ value: t, label: THEME_LABEL[t] }))}
          onChange={(v) => set("theme", v, "Theme")}
          columns="grid-cols-3"
        />
        <Choice
          legend="On-screen keyboard"
          name="keyboard"
          value={settings.keyboard}
          options={KEYBOARD_LAYOUTS.map((k) => ({ value: k, label: KEYBOARD_LABEL[k] }))}
          onChange={(v) => set("keyboard", v, "Keyboard layout")}
          columns="grid-cols-2"
        />
        <Toggle
          label="Reduce motion"
          hint="Turns off the shake, pop and drawing animations (your device setting is always respected)."
          checked={settings.reduceMotion}
          onChange={(v) => set("reduceMotion", v, "Reduce motion")}
        />
      </Section>

      <Section title="Feedback">
        <Toggle
          label="Sound effects"
          hint="Short synthesised blips for hits, misses and results."
          checked={settings.sound}
          onChange={(v) => {
            set("sound", v, "Sound");
            if (v) playCue("win");
          }}
        />
        <Toggle
          label="Vibration"
          hint="On a miss, win or loss. Supported on most Android phones."
          checked={settings.haptics}
          onChange={(v) => {
            set("haptics", v, "Vibration");
            if (v) navigator.vibrate?.(40);
          }}
        />
      </Section>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Link
          href="/play"
          className="rounded-full bg-accent px-6 py-3 text-center font-semibold text-accent-ink focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          Play with these settings
        </Link>
        <button
          type="button"
          onClick={() => {
            resetSettings();
            setSaved("Settings reset to defaults.");
          }}
          className="rounded-full px-5 py-2.5 text-sm font-medium ring-1 ring-line hover:ring-ink"
        >
          Reset to defaults
        </button>
      </div>
      <p role="status" aria-live="polite" className="min-h-5 text-sm text-muted">
        {saved}
      </p>
    </form>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-5" aria-label={title}>
      <h2 className="border-b border-line pb-2 text-sm font-medium uppercase tracking-[0.2em] text-muted">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Choice<V extends string>({
  legend,
  name,
  value,
  options,
  onChange,
  columns,
}: {
  legend: string;
  name: string;
  value: V;
  options: { value: V; label: string; hint?: string }[];
  onChange: (value: V) => void;
  columns: string;
}) {
  return (
    <fieldset>
      <legend className="font-medium">{legend}</legend>
      <div className={`mt-2 grid gap-2 ${columns}`}>
        {options.map((o) => (
          <label
            key={o.value}
            className="flex cursor-pointer flex-col rounded-xl bg-card px-4 py-3 ring-1 ring-line hover:ring-ink has-[:checked]:ring-2 has-[:checked]:ring-accent has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-accent"
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            <span className="font-semibold">{o.label}</span>
            {o.hint && <span className="text-sm text-muted">{o.hint}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4">
      <span>
        <span className="font-medium">{label}</span>
        <span className="block text-sm text-muted">{hint}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className="relative mt-1 h-7 w-12 shrink-0 rounded-full bg-line transition-colors peer-checked:bg-accent peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent after:absolute after:left-1 after:top-1 after:h-5 after:w-5 after:rounded-full after:bg-card after:shadow after:transition-transform peer-checked:after:translate-x-5"
      />
    </label>
  );
}
