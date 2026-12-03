import type { NextRequest } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/server";
import {
  apiError,
  checkWriteRequest,
  enforceLimits,
  getPlayer,
  handleError,
  json,
  readJson,
} from "@/lib/games/http";
import { getGameRuntime } from "@/lib/games/server";
import { guestProfileId, userProfileId } from "@/lib/players/service";
import type { MeResponse } from "@/lib/players/types";

/** GET /api/me: your stats, XP, achievements, and account (if signed in). Works for guests. */
export async function GET(req: NextRequest) {
  const player = getPlayer(req);
  const user = await getSessionUser(req.headers);
  try {
    const { players } = getGameRuntime();
    const profile = user
      ? await players.view(userProfileId(user.id), "account")
      : await players.view(guestProfileId(player.id), "guest");
    const body: MeResponse = {
      profile,
      account: user ? { email: user.email, name: user.name } : null,
    };
    return json(body, player);
  } catch (err) {
    return handleError(err);
  }
}

const UpdateMe = z.object({ nickname: z.string().max(100) }).strict();

/** POST /api/me { nickname }: the name shown on leaderboards (guests too). */
export async function POST(req: NextRequest) {
  const bad = checkWriteRequest(req);
  if (bad) return bad;
  const body = await readJson(req, UpdateMe);
  if ("error" in body) return body.error;

  const player = getPlayer(req);
  const { players, limits } = getGameRuntime();
  const limited = await enforceLimits([{ limiter: limits.profilePerPlayer, key: player.id }]);
  if (limited) return limited;

  const user = await getSessionUser(req.headers);
  const profileId = user ? userProfileId(user.id) : guestProfileId(player.id);
  try {
    const profile = await players.setNickname(profileId, body.data.nickname);
    const res: MeResponse = {
      profile,
      account: user ? { email: user.email, name: user.name } : null,
    };
    return json(res, player);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return apiError("bad_request", err.issues[0]?.message ?? "Invalid nickname");
    }
    return handleError(err);
  }
}
