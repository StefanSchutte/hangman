import type { NextRequest } from "next/server";
import { z } from "zod";
import { DIFFICULTIES } from "@/lib/engine/config";
import {
  checkWriteRequest,
  clientIp,
  enforceLimits,
  getPlayer,
  handleError,
  json,
  readJson,
} from "@/lib/games/http";
import { getGameRuntime } from "@/lib/games/server";
import { CATEGORIES, WORD_SOURCES } from "@/lib/words/types";

const StartGame = z.object({
  difficulty: z.enum(DIFFICULTIES),
  category: z.enum(CATEGORIES).optional(),
  source: z.enum(WORD_SOURCES).default("curated"),
});

/** POST /api/games: start a game. Returns the masked game; the word stays on the server. */
export async function POST(req: NextRequest) {
  const bad = checkWriteRequest(req);
  if (bad) return bad;
  const body = await readJson(req, StartGame);
  if ("error" in body) return body.error;

  const player = getPlayer(req);
  const { service, limits } = getGameRuntime();
  const limited = await enforceLimits([
    { limiter: limits.createPerIp, key: clientIp(req) },
    { limiter: limits.createPerPlayer, key: player.id },
  ]);
  if (limited) return limited;

  try {
    return json(await service.start(player.id, body.data), player, { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}
