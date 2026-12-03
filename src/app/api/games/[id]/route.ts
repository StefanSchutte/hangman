import type { NextRequest } from "next/server";
import { apiError, getPlayer, handleError, json } from "@/lib/games/http";
import { resolveProfileId } from "@/lib/players/http";
import { getGameRuntime } from "@/lib/games/server";

/** GET /api/games/:id: resume a game (e.g. after a page reload). */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/games/[id]">) {
  const { id } = await ctx.params;
  const player = getPlayer(req);
  if (player.isNew) return apiError("not_found", "Game not found");
  try {
    const profileId = await resolveProfileId(req, player.id);
    return json(await getGameRuntime().service.get(player.id, id, profileId), player);
  } catch (err) {
    return handleError(err);
  }
}
