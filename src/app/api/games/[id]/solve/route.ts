import type { NextRequest } from "next/server";
import { SolveBody, handleMove } from "@/lib/games/moves";

/** POST /api/games/:id/solve  { attempt }  (a wrong attempt costs 2 lives) */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/games/[id]/solve">) {
  const { id } = await ctx.params;
  return handleMove(req, id, SolveBody, (service, playerId, body, profileId) =>
    service.solve(playerId, id, body.attempt, profileId),
  );
}
