import "server-only";
import { getSessionUser } from "@/lib/auth/server";
import { guestProfileId, userProfileId } from "./service";

/**
 * Whose progress a request counts towards: the signed-in account if there is one, otherwise
 * this browser's guest profile. Games themselves always belong to the browser (hm_pid), so
 * signing in or out never strands a game in progress.
 */
export async function resolveProfileId(req: Request, playerId: string): Promise<string> {
  const user = await getSessionUser(req.headers);
  return user ? userProfileId(user.id) : guestProfileId(playerId);
}
