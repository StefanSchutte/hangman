import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as authGet, POST as authPost } from "@/app/api/auth/[...all]/route";
import { POST as startGame } from "@/app/api/games/route";
import { POST as solve } from "@/app/api/games/[id]/solve/route";
import { GET as leaderboard } from "@/app/api/leaderboard/route";
import { POST as merge } from "@/app/api/me/merge/route";
import { GET as getMe, POST as postMe } from "@/app/api/me/route";
import { accountsUnavailableReason } from "@/lib/auth/options";
import { getGameRuntime } from "@/lib/games/server";
import type { GameDTO } from "@/lib/games/types";
import type { LeaderboardView, MeResponse } from "@/lib/players/types";

const BASE = "http://localhost:3000";

/** A tiny cookie jar, like a browser's, per simulated visitor. */
function visitor() {
  const jar = new Map<string, string>();
  return {
    cookie: () => [...jar].map(([k, v]) => `${k}=${v}`).join("; "),
    keep(res: Response) {
      for (const line of res.headers.getSetCookie()) {
        const [pair] = line.split(";");
        const [k, v] = pair!.split("=");
        if (v === "" || /max-age=0/i.test(line)) jar.delete(k!);
        else jar.set(k!, v!);
      }
      return res;
    },
    req(path: string, body?: unknown) {
      return new NextRequest(`${BASE}${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          host: "localhost:3000",
          origin: BASE,
          "x-real-ip": "203.0.113.9",
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
          ...(jar.size ? { cookie: this.cookie() } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    },
  };
}

async function winAGame(v: ReturnType<typeof visitor>) {
  const start = v.keep(await startGame(v.req("/api/games", { difficulty: "easy" })));
  const { id } = (await start.json()) as GameDTO;
  const word = (await getGameRuntime().store.get(id))!.state.word;
  const res = v.keep(
    await solve(v.req(`/api/games/${id}/solve`, { attempt: word }), {
      params: Promise.resolve({ id }),
    }),
  );
  return (await res.json()) as { progress: { xpGained: number } };
}

describe("optional accounts", () => {
  beforeEach(() => {
    const g = globalThis as Record<string, unknown>;
    delete g.__hmGames;
    delete g.__hmAuth;
    delete g.__hmAuthMemoryDb;
  });

  it("guests get stats and XP with no account at all", async () => {
    const v = visitor();
    const won = await winAGame(v);
    expect(won.progress.xpGained).toBeGreaterThan(0);
    const me = (await v.keep(await getMe(v.req("/api/me"))).json()) as MeResponse;
    expect(me.account).toBeNull();
    expect(me.profile).toMatchObject({ kind: "guest", nickname: null });
    expect(me.profile.stats.won).toBe(1);
  });

  it("guests can pick a nickname and appear on leaderboards", async () => {
    const v = visitor();
    await winAGame(v);
    const bad = await postMe(v.req("/api/me", { nickname: "x" }));
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.message).toMatch(/at least 3/i);
    const ok = (await (
      await postMe(v.req("/api/me", { nickname: "Guest Star" }))
    ).json()) as MeResponse;
    expect(ok.profile.nickname).toBe("Guest Star");
    const board = (await (
      await leaderboard(v.req("/api/leaderboard?board=xp"))
    ).json()) as LeaderboardView;
    expect(board.entries[0]).toMatchObject({ nickname: "Guest Star", isMe: true });
    expect((await leaderboard(v.req("/api/leaderboard?board=nope"))).status).toBe(400);
  });

  it("signing up keeps guest progress, and later wins count for the account", async () => {
    const v = visitor();
    await winAGame(v);
    await postMe(v.req("/api/me", { nickname: "Learner" }));

    const signUp = v.keep(
      await authPost(
        v.req("/api/auth/sign-up/email", {
          email: "learner@example.test",
          password: "correct horse battery",
          name: "Learner",
        }),
      ),
    );
    expect(signUp.status).toBe(200);
    const merged = (await v.keep(await merge(v.req("/api/me/merge", {}))).json()) as MeResponse;
    expect(merged.account?.email).toBe("learner@example.test");
    expect(merged.profile).toMatchObject({ kind: "account", nickname: "Learner" });
    expect(merged.profile.stats.won).toBe(1);

    await winAGame(v);
    const me = (await (await getMe(v.req("/api/me"))).json()) as MeResponse;
    expect(me.profile.stats.won).toBe(2);

    const session = await authGet(v.req("/api/auth/get-session"));
    expect(((await session.json()) as { user: { email: string } }).user.email).toBe(
      "learner@example.test",
    );
  });

  it("rejects weak passwords and wrong credentials; merge needs a session", async () => {
    const v = visitor();
    const weak = await authPost(
      v.req("/api/auth/sign-up/email", { email: "a@example.test", password: "short", name: "A" }),
    );
    expect(weak.status).toBe(400);
    await authPost(
      v.req("/api/auth/sign-up/email", {
        email: "b@example.test",
        password: "long enough pass",
        name: "B",
      }),
    );
    const stranger = visitor();
    const wrong = await authPost(
      stranger.req("/api/auth/sign-in/email", {
        email: "b@example.test",
        password: "nope nope nope",
      }),
    );
    expect(wrong.status).toBe(401);
    expect((await merge(stranger.req("/api/me/merge", {}))).status).toBe(403);
  });

  it("production fails closed without a secret or database", () => {
    expect(accountsUnavailableReason({ NODE_ENV: "development" })).toBeNull();
    expect(accountsUnavailableReason({ NODE_ENV: "production" })).toMatch(/GAME_SECRET/);
    expect(
      accountsUnavailableReason({ NODE_ENV: "production", GAME_SECRET: "s".repeat(40) }),
    ).toMatch(/DATABASE_URL/);
    const ready = {
      NODE_ENV: "production",
      GAME_SECRET: "s".repeat(40),
      DATABASE_URL: "postgres://x",
    };
    // Outside Vercel there are no known hosts: refuse rather than trust any origin.
    expect(accountsUnavailableReason(ready)).toMatch(/no app hosts/);
    expect(
      accountsUnavailableReason({ ...ready, VERCEL_PROJECT_PRODUCTION_URL: "hangman.vercel.app" }),
    ).toBeNull();
    expect(accountsUnavailableReason({ ...ready, APP_HOSTS: "localhost:3100" })).toBeNull();
    // The e2e opt-in only relaxes the database requirement, never the secret.
    expect(
      accountsUnavailableReason({ NODE_ENV: "production", E2E_MEMORY_DB: "1", APP_HOSTS: "x" }),
    ).toMatch(/GAME_SECRET/);
  });
});
