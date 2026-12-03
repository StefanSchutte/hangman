import type { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  apiError,
  checkWriteRequest,
  enforceLimits,
  getPlayer,
  handleError,
  json,
  readJson,
} from "./http";
import { resolveProfileId } from "@/lib/players/http";
import { getGameRuntime } from "./server";
import type { GameService } from "./service";

/**
 * Shared pipeline for move endpoints (guess, solve, hint):
 * CSRF check → body validation → player cookie → rate limit → service call.
 */
export async function handleMove<T extends z.ZodType, R>(
  req: NextRequest,
  gameId: string,
  schema: T,
  run: (service: GameService, playerId: string, body: z.output<T>, profileId: string) => Promise<R>,
  options: { ai?: boolean } = {},
): Promise<NextResponse> {
  const bad = checkWriteRequest(req);
  if (bad) return bad;
  const body = await readJson(req, schema);
  if ("error" in body) return body.error;

  const player = getPlayer(req);
  if (player.isNew) return apiError("not_found", "Game not found");
  const { service, limits } = getGameRuntime();
  const limited = await enforceLimits([
    { limiter: limits.movePerPlayer, key: player.id },
    ...(options.ai ? [{ limiter: limits.aiPerPlayer, key: player.id }] : []),
  ]);
  if (limited) return limited;

  try {
    const profileId = await resolveProfileId(req, player.id);
    return json(await run(service, player.id, body.data, profileId), player);
  } catch (err) {
    return handleError(err);
  }
}

export const GuessBody = z.object({ letter: z.string().regex(/^[A-Za-z]$/, "One letter A-Z") });
export const SolveBody = z.object({
  attempt: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[A-Za-z' -]+$/, "Letters, spaces, hyphens and apostrophes only"),
});
export const EmptyBody = z.object({}).strict();
