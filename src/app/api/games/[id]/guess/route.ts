import type { NextRequest } from "next/server";
import { GuessBody, handleMove } from "@/lib/games/moves";

/** POST /api/games/:id/guess  { letter } */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/games/[id]/guess">) {
  const { id } = await ctx.params;
  return handleMove(req, id, GuessBody, (service, playerId, body, profileId) =>
    service.guess(playerId, id, body.letter, profileId),
  );
}
