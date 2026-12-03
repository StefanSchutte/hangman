import "server-only";
import { betterAuth } from "better-auth";
import { accountsUnavailableReason, authOptions } from "./options";

/** One instance per server process (kept across dev hot reloads). */
const cache = globalThis as typeof globalThis & { __hmAuth?: ReturnType<typeof betterAuth> | null };
/** The Better Auth instance, or null when accounts are switched off (see above). */
export function getAuth() {
  if (cache.__hmAuth !== undefined) return cache.__hmAuth;
  const reason = accountsUnavailableReason();
  if (reason) {
    console.error(`[auth] Accounts are disabled: ${reason}. Guest play is unaffected.`);
    cache.__hmAuth = null;
  } else {
    cache.__hmAuth = betterAuth(authOptions());
  }
  return cache.__hmAuth;
}

/** The signed-in user for a request, or null (guests, or accounts switched off). */
export async function getSessionUser(headers: Headers) {
  const auth = getAuth();
  if (!auth) return null;
  try {
    const session = await auth.api.getSession({ headers });
    return session
      ? { id: session.user.id, email: session.user.email, name: session.user.name }
      : null;
  } catch (err) {
    console.error("[auth] session lookup failed", err);
    return null;
  }
}
