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

const source = z.enum(WORD_SOURCES).default("curated");
const withWords = {
  difficulty: z.enum(DIFFICULTIES),
  category: z.enum(CATEGORIES).optional(),
  source,
};

const StartGame = z.preprocess(
  // Requests without a mode are classic games (the original API shape).
  (v) => (v && typeof v === "object" && !("mode" in v) ? { ...v, mode: "classic" } : v),
  z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("classic"), ...withWords }),
    z.object({ mode: z.literal("timed"), ...withWords }),
    z.object({ mode: z.literal("survival"), source, continueFrom: z.uuid().optional() }),
    z.object({ mode: z.literal("daily") }),
    z.object({ mode: z.literal("duel"), token: z.string().min(1).max(600) }),
  ]),
);

/**
 * POST /api/games: start a game in any mode. Returns the masked game; the word stays on the
 * server. Daily and duel starts are idempotent: they resume the player's existing game.
 */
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
