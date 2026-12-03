import type { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth/server";
import { apiError, checkWriteRequest, getPlayer, handleError, json } from "@/lib/games/http";
import { getGameRuntime } from "@/lib/games/server";
import { guestProfileId, userProfileId } from "@/lib/players/service";
import type { MeResponse } from "@/lib/players/types";

/**
 * POST /api/me/merge: after signing in, fold this browser's guest progress into the account.
 * Safe to call more than once: the guest profile is retired after the first merge.
 */
export async function POST(req: NextRequest) {
  const bad = checkWriteRequest(req);
  if (bad) return bad;
  const user = await getSessionUser(req.headers);
  if (!user) return apiError("forbidden", "Sign in first");
  const player = getPlayer(req);
  try {
    const profile = player.isNew
      ? await getGameRuntime().players.view(userProfileId(user.id), "account")
      : await getGameRuntime().players.merge(guestProfileId(player.id), userProfileId(user.id));
    const body: MeResponse = { profile, account: { email: user.email, name: user.name } };
    return json(body, player);
  } catch (err) {
    return handleError(err);
  }
}
