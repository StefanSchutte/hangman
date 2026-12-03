import type { NextRequest } from "next/server";
import { EmptyBody, handleMove } from "@/lib/games/moves";

/** POST /api/games/:id/hint  {}  (category, AI clue, example sentence, then letters) */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/games/[id]/hint">) {
  const { id } = await ctx.params;
  return handleMove(
    req,
    id,
    EmptyBody,
    (service, playerId, _body, profileId) => service.hint(playerId, id, profileId),
    {
      ai: true,
    },
  );
}
