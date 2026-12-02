import type { NextRequest } from "next/server";
import { EmptyBody, handleMove } from "@/lib/games/moves";

/** POST /api/games/:id/hint  {}  (category first, then a letter) */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/games/[id]/hint">) {
  const { id } = await ctx.params;
  return handleMove(req, id, EmptyBody, (service, playerId) => service.hint(playerId, id));
}
