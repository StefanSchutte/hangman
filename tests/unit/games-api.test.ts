import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";
import { POST as createDuel } from "@/app/api/duels/route";
import { POST as startGame } from "@/app/api/games/route";
import { GET as getGame } from "@/app/api/games/[id]/route";
import { POST as explain } from "@/app/api/games/[id]/explain/route";
import { POST as guess } from "@/app/api/games/[id]/guess/route";
import { POST as hint } from "@/app/api/games/[id]/hint/route";
import { POST as solve } from "@/app/api/games/[id]/solve/route";
import { PLAYER_COOKIE, checkWriteRequest } from "@/lib/games/http";
import { getGameRuntime } from "@/lib/games/server";
import type { DuelCreated, GameDTO, MoveResponse } from "@/lib/games/types";

const BASE = "http://localhost:3000";

function request(
  path: string,
  options: { body?: unknown; cookie?: string; headers?: Record<string, string>; ip?: string } = {},
) {
  const headers: Record<string, string> = {
    host: "localhost:3000",
    "x-real-ip": options.ip ?? "203.0.113.1",
    ...options.headers,
  };
  if (options.cookie) headers.cookie = `${PLAYER_COOKIE}=${options.cookie}`;
  if (options.body !== undefined) headers["content-type"] ??= "application/json";
  return new NextRequest(`${BASE}${path}`, {
    method: options.body === undefined ? "GET" : "POST",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

async function start(body: unknown = { difficulty: "easy" }, cookie?: string) {
  const res = await startGame(request("/api/games", { body, cookie }));
  const setCookie = res.headers.get("set-cookie") ?? "";
  const pid = cookie ?? /hm_pid=([^;]+)/.exec(setCookie)?.[1];
  return { res, pid: pid!, body: (await res.json()) as GameDTO, setCookie };
}

/** The real word, read from the server-side store (the client can't do this). */
async function secretWord(id: string) {
  return (await getGameRuntime().store.get(id))!.state.word;
}

describe("Games API", () => {
  beforeEach(() => {
    // Fresh runtime per test so rate limits don't leak between tests.
    delete (globalThis as { __hmGames?: unknown }).__hmGames;
  });

  it("starts a game, sets an HttpOnly player cookie and never sends the word", async () => {
    const { res, pid, body, setCookie } = await start();
    expect(res.status).toBe(201);
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=lax/i);
    expect(pid).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(body.result).toBeNull();
    const word = await secretWord(body.id);
    expect(JSON.stringify(body).toUpperCase()).not.toContain(word);
  });

  it("plays to the end; the word only appears in the final response", async () => {
    const { pid, body } = await start({ difficulty: "medium", source: "curated" });
    const word = await secretWord(body.id);
    const letters = [...new Set(word.replace(/[^A-Z]/g, ""))];
    let last: MoveResponse | null = null;
    for (const [i, letter] of letters.entries()) {
      const res = await guess(
        request(`/api/games/${body.id}/guess`, { body: { letter }, cookie: pid }),
        ctx(body.id),
      );
      expect(res.status).toBe(200);
      last = (await res.json()) as MoveResponse;
      const isLast = i === letters.length - 1;
      expect(last.game.result === null).toBe(!isLast);
    }
    expect(last!.game.view.status).toBe("won");
    expect(last!.game.result!.word).toBe(word);

    const resumed = await getGame(request(`/api/games/${body.id}`, { cookie: pid }), ctx(body.id));
    expect(((await resumed.json()) as GameDTO).view.status).toBe("won");
  });

  it("supports solve and hint", async () => {
    const { pid, body } = await start();
    const h = await hint(
      request(`/api/games/${body.id}/hint`, { body: {}, cookie: pid }),
      ctx(body.id),
    );
    expect((await h.json()).hint.kind).toBe("category");
    const word = await secretWord(body.id);
    const s = await solve(
      request(`/api/games/${body.id}/solve`, {
        body: { attempt: word.toLowerCase() },
        cookie: pid,
      }),
      ctx(body.id),
    );
    expect(((await s.json()) as MoveResponse).game.view.status).toBe("won");
  });

  it("returns 404 for another player's game or a missing cookie", async () => {
    const { body } = await start();
    const other = await start();
    const res = await guess(
      request(`/api/games/${body.id}/guess`, { body: { letter: "a" }, cookie: other.pid }),
      ctx(body.id),
    );
    expect(res.status).toBe(404);
    const anon = await getGame(request(`/api/games/${body.id}`), ctx(body.id));
    expect(anon.status).toBe(404);
    const anonMove = await guess(
      request(`/api/games/${body.id}/guess`, { body: { letter: "a" } }),
      ctx(body.id),
    );
    expect(anonMove.status).toBe(404);
  });

  it("validates input", async () => {
    const bad = await startGame(request("/api/games", { body: { difficulty: "insane" } }));
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.code).toBe("bad_request");

    const { pid, body } = await start();
    for (const payload of [{ letter: "ab" }, { letter: "1" }, {}]) {
      const res = await guess(
        request(`/api/games/${body.id}/guess`, { body: payload, cookie: pid }),
        ctx(body.id),
      );
      expect(res.status).toBe(400);
    }
    const res = await hint(
      request(`/api/games/${body.id}/hint`, { body: { cheat: true }, cookie: pid }),
      ctx(body.id),
    );
    expect(res.status).toBe(400);
  });

  it("rejects non-JSON and cross-site writes", async () => {
    const form = await startGame(
      request("/api/games", {
        body: { difficulty: "easy" },
        headers: { "content-type": "text/plain" },
      }),
    );
    expect(form.status).toBe(400);
    const cross = await startGame(
      request("/api/games", {
        body: { difficulty: "easy" },
        headers: { origin: "https://evil.test" },
      }),
    );
    expect(cross.status).toBe(403);
    const same = checkWriteRequest(
      request("/api/games", { body: {}, headers: { origin: "http://localhost:3000" } }),
    );
    expect(same).toBeNull();
    const junk = checkWriteRequest(
      request("/api/games", { body: {}, headers: { origin: "::::" } }),
    );
    expect(junk?.status).toBe(403);
  });

  it("rate-limits game creation with Retry-After", async () => {
    const { pid } = await start();
    let last: Response | null = null;
    for (let i = 0; i < 31; i++) {
      last = await startGame(request("/api/games", { body: { difficulty: "easy" }, cookie: pid }));
    }
    expect(last!.status).toBe(429);
    expect(Number(last!.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("rejects malformed JSON and oversized bodies", async () => {
    const raw = new NextRequest(`${BASE}/api/games`, {
      method: "POST",
      headers: { host: "localhost:3000", "content-type": "application/json" },
      body: "{nope",
    });
    expect((await startGame(raw)).status).toBe(400);
    const big = await startGame(request("/api/games", { body: { pad: "x".repeat(3000) } }));
    expect(big.status).toBe(400);
  });

  it("treats a body without a mode as classic, and validates each mode's fields", async () => {
    const { body } = await start({ difficulty: "hard" });
    expect(body.settings).toMatchObject({ mode: "classic", difficulty: "hard" });
    for (const bad of [
      { mode: "arcade" },
      { mode: "timed" },
      { mode: "survival", continueFrom: "not-a-uuid" },
      { mode: "duel" },
    ]) {
      const res = await startGame(request("/api/games", { body: bad }));
      expect(res.status, JSON.stringify(bad)).toBe(400);
    }
  });

  it("timed games report the clock", async () => {
    const { body } = await start({ mode: "timed", difficulty: "expert" });
    expect(body.view.timeLeftMs).toBeGreaterThan(119_000);
  });

  it("daily starts are idempotent per player", async () => {
    const first = await start({ mode: "daily" });
    expect(first.body.daily?.number).toBeGreaterThan(0);
    const again = await start({ mode: "daily" }, first.pid);
    expect(again.body.id).toBe(first.body.id);
    const someoneElse = await start({ mode: "daily" });
    expect(someoneElse.body.id).not.toBe(first.body.id);
    expect(await secretWord(someoneElse.body.id)).toBe(await secretWord(first.body.id));
  });

  it("survival continues only from a won game", async () => {
    const { pid, body } = await start({ mode: "survival" });
    const early = await startGame(
      request("/api/games", { body: { mode: "survival", continueFrom: body.id }, cookie: pid }),
    );
    expect(early.status).toBe(400);
    const word = await secretWord(body.id);
    await solve(
      request(`/api/games/${body.id}/solve`, { body: { attempt: word }, cookie: pid }),
      ctx(body.id),
    );
    const next = await start({ mode: "survival", continueFrom: body.id }, pid);
    expect(next.res.status).toBe(201);
    expect(next.body.survival).toMatchObject({ streak: 1, over: false });
  });

  it("creates duel links that hide the word and can be played", async () => {
    const res = await createDuel(
      request("/api/duels", { body: { word: "Lighthouse", clue: "Ships love it", from: "Ana" } }),
    );
    expect(res.status).toBe(201);
    const duel = (await res.json()) as DuelCreated;
    expect(duel.word).toBe("LIGHTHOUSE");
    expect(duel.path).toBe(`/duel/${duel.token}`);
    expect(duel.token.toUpperCase()).not.toContain("LIGHTHOUSE");

    const game = await start({ mode: "duel", token: duel.token });
    expect(game.body.duel).toEqual({ clue: "Ships love it", from: "Ana" });
    expect(game.body.view.masked).toHaveLength(10);
    expect(await secretWord(game.body.id)).toBe("LIGHTHOUSE");

    const forged = await startGame(
      request("/api/games", { body: { mode: "duel", token: "x".repeat(80) } }),
    );
    expect(forged.status).toBe(400);
    expect((await forged.json()).error.code).toBe("invalid_duel");
  });

  it("validates and rate-limits duel creation", async () => {
    const bad = await createDuel(request("/api/duels", { body: { word: "no" } }));
    expect(bad.status).toBe(400);
    const cross = await createDuel(
      request("/api/duels", { body: { word: "apple" }, headers: { origin: "https://evil.test" } }),
    );
    expect(cross.status).toBe(403);
    let last: Response | null = null;
    for (let i = 0; i < 21; i++) {
      last = await createDuel(
        request("/api/duels", { body: { word: "apple" }, ip: "198.51.100.7" }),
      );
    }
    expect(last!.status).toBe(429);
  });

  it("refuses to explain the word mid-game or to another player", async () => {
    const { pid, body } = await start();
    const early = await explain(
      request(`/api/games/${body.id}/explain`, { body: {}, cookie: pid }),
      ctx(body.id),
    );
    expect(early.status).toBe(400);
    expect(JSON.stringify(await early.json()).toUpperCase()).not.toContain(
      await secretWord(body.id),
    );
    const other = await start();
    const stranger = await explain(
      request(`/api/games/${body.id}/explain`, { body: {}, cookie: other.pid }),
      ctx(body.id),
    );
    expect(stranger.status).toBe(404);
  });
});
