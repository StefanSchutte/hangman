import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { ConflictError } from "./store";
import { GameError } from "./service";
import type { ApiErrorBody, ApiErrorCode } from "./types";
import type { RateLimiter } from "./rate-limit";

export const PLAYER_COOKIE = "hm_pid";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface Player {
  id: string;
  /** True when this request minted the id, so the response must set the cookie. */
  isNew: boolean;
}

/** Anonymous player identity: a random UUID in an HttpOnly cookie. */
export function getPlayer(req: NextRequest): Player {
  const existing = req.cookies.get(PLAYER_COOKIE)?.value;
  if (existing && UUID.test(existing)) return { id: existing, isNew: false };
  return { id: crypto.randomUUID(), isNew: true };
}

export function withPlayerCookie<T extends NextResponse>(res: T, player: Player): T {
  if (player.isNew) {
    res.cookies.set(PLAYER_COOKIE, player.id, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return res;
}

export function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-real-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

const STATUS: Record<ApiErrorCode, number> = {
  bad_request: 400,
  invalid_duel: 400,
  already_played: 409,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  rate_limited: 429,
  unavailable: 503,
};

export function apiError(code: ApiErrorCode, message: string, headers?: HeadersInit) {
  const body: ApiErrorBody = { error: { code, message } };
  return NextResponse.json(body, { status: STATUS[code], headers });
}

/**
 * Basic CSRF defence for cookie-authenticated JSON endpoints: browsers can't send a
 * cross-site JSON POST without a CORS preflight, and when an Origin is present it must
 * match this host.
 */
export function checkWriteRequest(req: NextRequest): NextResponse | null {
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return apiError("bad_request", "Content-Type must be application/json");
  }
  const origin = req.headers.get("origin");
  if (origin) {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    let originHost: string | null = null;
    try {
      originHost = new URL(origin).host;
    } catch {
      // fall through: an unparseable Origin is rejected below
    }
    if (!host || originHost !== host) return apiError("forbidden", "Cross-site request refused");
  }
  return null;
}

export async function readJson<T extends z.ZodType>(
  req: NextRequest,
  schema: T,
): Promise<{ data: z.output<T> } | { error: NextResponse }> {
  let raw: unknown;
  try {
    const text = await req.text();
    if (text.length > 2_000) return { error: apiError("bad_request", "Body too large") };
    raw = text ? JSON.parse(text) : {};
  } catch {
    return { error: apiError("bad_request", "Body must be valid JSON") };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return { error: apiError("bad_request", z.prettifyError(parsed.error)) };
  }
  return { data: parsed.data };
}

/** Applies every limiter; the first that refuses produces a 429 with Retry-After. */
export async function enforceLimits(
  checks: { limiter: RateLimiter; key: string }[],
): Promise<NextResponse | null> {
  for (const { limiter, key } of checks) {
    const res = await limiter.limit(key);
    if (!res.ok) {
      return apiError("rate_limited", "Too many requests, slow down a little.", {
        "Retry-After": String(res.retryAfter),
      });
    }
  }
  return null;
}

/** Maps domain errors to HTTP; anything unexpected is logged and hidden. */
export function handleError(err: unknown): NextResponse {
  if (err instanceof GameError) return apiError(err.code, err.message);
  if (err instanceof ConflictError) return apiError("conflict", "Too many simultaneous moves");
  console.error("[api] unexpected error", err);
  return apiError("unavailable", "Something went wrong. Please try again.");
}

export function json<T>(body: T, player: Player, init?: ResponseInit) {
  return withPlayerCookie(
    NextResponse.json(body, {
      ...init,
      headers: { "Cache-Control": "no-store", ...init?.headers },
    }),
    player,
  );
}
