import { toNextJsHandler } from "better-auth/next-js";
import { apiError } from "@/lib/games/http";
import { getAuth } from "@/lib/auth/server";

/** Better Auth's endpoints (sign-up, sign-in, sign-out, session), mounted at /api/auth/*. */
async function handle(req: Request, method: "GET" | "POST") {
  const auth = getAuth();
  if (!auth)
    return apiError("unavailable", "Accounts aren't available right now. Guest play works.");
  return toNextJsHandler(auth)[method](req);
}

export const GET = (req: Request) => handle(req, "GET");
export const POST = (req: Request) => handle(req, "POST");
