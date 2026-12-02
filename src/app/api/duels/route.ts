import type { NextRequest } from "next/server";
import {
  apiError,
  checkWriteRequest,
  clientIp,
  enforceLimits,
  getPlayer,
  json,
  readJson,
} from "@/lib/games/http";
import { DUEL_TTL_MS, DuelInput, sealDuel } from "@/lib/games/secrets";
import { getGameRuntime } from "@/lib/games/server";
import type { DuelCreated } from "@/lib/games/types";

/**
 * POST /api/duels  { word, difficulty?, clue?, from? }
 * Seals a custom word into an encrypted link. Nothing is stored: the link is the duel.
 */
export async function POST(req: NextRequest) {
  const bad = checkWriteRequest(req);
  if (bad) return bad;
  const body = await readJson(req, DuelInput);
  if ("error" in body) return body.error;

  const player = getPlayer(req);
  const { limits, secret } = getGameRuntime();
  if (!secret) return apiError("unavailable", "Duels aren't configured on this server yet");
  const limited = await enforceLimits([{ limiter: limits.duelPerIp, key: clientIp(req) }]);
  if (limited) return limited;

  const createdAt = Date.now();
  const token = sealDuel({ ...body.data, createdAt }, secret);
  const created: DuelCreated = {
    token,
    path: `/duel/${token}`,
    word: body.data.word,
    expiresAt: createdAt + DUEL_TTL_MS,
  };
  return json(created, player, { status: 201 });
}
