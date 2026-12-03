import type { NextRequest } from "next/server";
import { EmptyBody, handleMove } from "@/lib/games/moves";

/** POST /api/games/:id/explain  {}  "Teach me this word", once the round is over. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/games/[id]/explain">) {
  const { id } = await ctx.params;
  return handleMove(
    req,
    id,
    EmptyBody,
    (service, playerId, _body, profileId) => service.explain(playerId, id, profileId),
    {
      ai: true,
    },
  );
}
