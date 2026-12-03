import type { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth/server";
import { apiError, enforceLimits, getPlayer, handleError, json } from "@/lib/games/http";
import { getGameRuntime } from "@/lib/games/server";
import { guestProfileId, userProfileId } from "@/lib/players/service";
import { BOARD_NAMES, type BoardName } from "@/lib/players/types";

/** GET /api/leaderboard?board=daily|xp|survival: top 20 plus your own rank. */
export async function GET(req: NextRequest) {
  const board = req.nextUrl.searchParams.get("board") ?? "daily";
  if (!(BOARD_NAMES as readonly string[]).includes(board)) {
    return apiError("bad_request", `board must be one of ${BOARD_NAMES.join(", ")}`);
  }
  const player = getPlayer(req);
  const { players, limits } = getGameRuntime();
  const limited = await enforceLimits([{ limiter: limits.movePerPlayer, key: player.id }]);
  if (limited) return limited;
  const user = await getSessionUser(req.headers);
  try {
    const viewer = user ? userProfileId(user.id) : guestProfileId(player.id);
    return json(await players.leaderboard(board as BoardName, viewer), player);
  } catch (err) {
    return handleError(err);
  }
}
