"use client";

import { useState } from "react";
import { ApiError } from "@/lib/games/client";
import { announceMeChanged, playersApi } from "@/lib/players/client";

/** Pick the name shown on leaderboards. Guests can do this too; no account needed. */
export function NicknameForm({
  current,
  onSaved,
  compact = false,
}: {
  current: string | null;
  onSaved?: (nickname: string) => void;
  compact?: boolean;
}) {
  const [value, setValue] = useState(current ?? "");
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          const { profile } = await playersApi.setNickname(value);
          setStatus({ ok: true, text: `Saved. You're “${profile.nickname}” on the leaderboards.` });
          onSaved?.(profile.nickname!);
          announceMeChanged();
        } catch (err) {
          setStatus({ ok: false, text: err instanceof ApiError ? err.message : "Couldn't save." });
        } finally {
          setBusy(false);
        }
      }}
    >
      <label htmlFor="nickname" className={compact ? "sr-only" : "font-medium"}>
        Leaderboard name
      </label>
      <div className="flex gap-2">
        <input
          id="nickname"
          required
          minLength={3}
          maxLength={20}
          autoComplete="nickname"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Pick a nickname"
          className="min-w-0 flex-1 rounded-xl bg-paper px-4 py-2.5 ring-1 ring-line focus:outline-3 focus:outline-accent"
        />
        <button
          type="submit"
          disabled={busy}
          className="shrink-0 rounded-xl bg-ink hover:bg-accent px-4 py-2.5 font-semibold text-paper disabled:opacity-70"
        >
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
      <p
        role="status"
        className={`min-h-5 text-sm ${status?.ok === false ? "text-bad" : "text-muted"}`}
      >
        {status?.text ?? (compact ? "" : "3–20 characters. Shown publicly on leaderboards.")}
      </p>
    </form>
  );
}
