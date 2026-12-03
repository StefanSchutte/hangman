/**
 * Creates or updates Better Auth's tables (user, session, account, verification) in Postgres.
 * Runs during the Vercel build (see "vercel-build" in package.json): production builds only,
 * and never fatal. A database hiccup must not block a deploy, because guest play doesn't
 * need the database at all; accounts just stay unavailable until the next successful run.
 *
 *   npm run auth:migrate
 */
import { getMigrations } from "better-auth/db/migration";
import { authOptions } from "../src/lib/auth/options";

async function main() {
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") {
    console.log(`[auth:migrate] ${process.env.VERCEL_ENV} build: skipping (production only).`);
    return;
  }
  if (!process.env.DATABASE_URL && !process.env.POSTGRES_URL) {
    console.log("[auth:migrate] No DATABASE_URL: skipping (accounts use memory locally).");
    return;
  }
  const options = authOptions();
  const { toBeCreated, toBeAdded, runMigrations } = await getMigrations(options);
  if (toBeCreated.length === 0 && toBeAdded.length === 0) {
    console.log("[auth:migrate] Schema is up to date.");
  } else {
    console.log(
      `[auth:migrate] Creating ${toBeCreated.map((t) => t.table).join(", ") || "no tables"}; ` +
        `adding columns to ${toBeAdded.map((t) => t.table).join(", ") || "no tables"}.`,
    );
    await runMigrations();
    console.log("[auth:migrate] Done.");
  }
  // Close the pool so the build step can exit.
  const db = options.database as { end?: () => Promise<void> };
  await db.end?.();
}

main().catch((err) => {
  // Loud but not fatal on Vercel; fatal when run by hand so problems are obvious.
  console.error("[auth:migrate] Failed:", err);
  if (!process.env.VERCEL) process.exit(1);
});
