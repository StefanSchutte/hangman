"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import { announceMeChanged, playersApi } from "@/lib/players/client";

type Mode = "sign-in" | "sign-up";

const field =
  "w-full rounded-xl bg-card px-4 py-3 ring-1 ring-line focus:outline-3 focus:outline-accent";

/**
 * Optional email + password account. Signing in or up folds this browser's guest progress
 * into the account, so nothing a guest earned is lost.
 */
export function AccountForm({ initialMode }: { initialMode: Mode }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [nickname, setNickname] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set once sign-in/up succeeded, so a retry only retries the guest-progress merge.
  const [signedIn, setSignedIn] = useState(false);
  const signUp = mode === "sign-up";

  return (
    <div className="mt-8">
      <div
        role="tablist"
        aria-label="Account"
        className="grid grid-cols-2 gap-1 rounded-full bg-card p-1 ring-1 ring-line"
      >
        {(["sign-in", "sign-up"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => {
              setMode(m);
              setError(null);
            }}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${mode === m ? "bg-accent text-accent-ink" : "text-muted hover:text-ink"}`}
          >
            {m === "sign-in" ? "Sign in" : "Create account"}
          </button>
        ))}
      </div>

      <form
        className="mt-6 flex flex-col gap-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          if (!signedIn) {
            const result = signUp
              ? await authClient.signUp.email({
                  email,
                  password,
                  name: nickname.trim() || email.split("@")[0]!,
                })
              : await authClient.signIn.email({ email, password });
            if (result.error) {
              setError(friendlyError(result.error.status, result.error.message));
              setBusy(false);
              return;
            }
            setSignedIn(true);
          }
          // Signed in; now move this browser's guest progress into the account (retry once).
          const merged = await playersApi
            .merge()
            .catch(() => playersApi.merge())
            .then(
              () => true,
              () => false,
            );
          announceMeChanged();
          if (!merged) {
            setError(
              "You're signed in, but your guest progress couldn't be moved yet. Press the button again to retry.",
            );
            setBusy(false);
            return;
          }
          if (signUp && nickname.trim()) await playersApi.setNickname(nickname).catch(() => {});
          router.push("/me");
        }}
      >
        <div>
          <label htmlFor="email" className="font-medium">
            Email
          </label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={`${field} mt-2`}
          />
        </div>
        <div>
          <label htmlFor="password" className="font-medium">
            Password
          </label>
          <input
            id="password"
            type="password"
            required
            minLength={8}
            maxLength={128}
            autoComplete={signUp ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={`${field} mt-2`}
            aria-describedby={signUp ? "password-help" : undefined}
          />
          {signUp && (
            <p id="password-help" className="mt-1 text-sm text-muted">
              At least 8 characters. There&apos;s no &ldquo;forgot password&rdquo; yet, so keep it
              somewhere safe.
            </p>
          )}
        </div>
        {signUp && (
          <div>
            <label htmlFor="signup-nickname" className="font-medium">
              Leaderboard name <span className="font-normal text-muted">(optional)</span>
            </label>
            <input
              id="signup-nickname"
              maxLength={20}
              autoComplete="nickname"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              className={`${field} mt-2`}
            />
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-xl bg-bad-soft px-4 py-2 text-sm text-bad ring-1 ring-bad"
          >
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          aria-busy={busy}
          className="rounded-full bg-accent px-5 py-3 font-semibold text-accent-ink focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-70"
        >
          {busy ? "One moment…" : signUp ? "Create account" : "Sign in"}
        </button>
      </form>

      <p className="mt-6 text-sm text-muted">
        Accounts are optional: you can{" "}
        <Link href="/play" className="underline decoration-line underline-offset-4 hover:text-ink">
          keep playing as a guest
        </Link>
        . Any progress you made as a guest on this device moves into your account when you sign in.
      </p>
    </div>
  );
}

function friendlyError(status: number, message?: string): string {
  if (status === 429) return "Too many attempts. Please wait a minute and try again.";
  if (status === 401) return "That email and password don't match.";
  if (status === 503) return "Accounts aren't available right now. You can still play as a guest.";
  return message || "Something went wrong. Please try again.";
}
