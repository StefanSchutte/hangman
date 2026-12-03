# 0005: Progression for everyone, accounts optional

- Status: accepted
- Date: 2026-12-03

## Context

Phase 7 adds stats, XP, achievements and leaderboards, which usually come with sign-up. A
login wall chases casual players away, and this is a game people should be able to try in one
tap. Accounts are therefore optional: nothing in the game may require one.

The original plan named Auth.js. Since then Auth.js has moved into maintenance under the Better
Auth team, whose maintainers recommend Better Auth for new projects. Sign-in by email code or
magic link would need an email service, and sending to arbitrary addresses needs a verified
domain this project doesn't have yet.

## Decision

**Guests get the whole game.** Every browser already has an anonymous player id (`hm_pid`).
Its _profile_ (`g:<id>`) holds stats, XP, achievements and a daily streak, exactly like an
account's (`u:<id>`). Guests can choose a nickname and appear on leaderboards. An account only
adds one thing: progress that follows you to other devices.

**Games belong to the browser, progress to the profile.** Game ownership stays on `hm_pid`, so
signing in or out never strands a game in progress or grants a second daily attempt. Each move
resolves the profile it counts toward: the signed-in account if any, else the guest. The finish
is recorded exactly once, by the request whose compare-and-set write moved the game from
playing to over.

**Signing in merges.** After sign-in or sign-up, `POST /api/me/merge` folds the guest profile
into the account. Counters add up, bests take the maximum, achievements keep the earliest
unlock, and the current streak comes from whichever profile played last. The guest profile is
then deleted. Merging twice is harmless.

**Email + password with Better Auth.** Better Auth provides email/password with scrypt hashing,
session cookies with a signed cookie cache (most requests never touch the database), and
sign-in/up rate limits (5 sign-ins a minute, 5 sign-ups an hour per IP). There is no email
verification or password reset until there is a domain to send email from. The UI says so at
sign-up.

**Postgres for identity, Redis for play.** Users, sessions and accounts live in Postgres (Neon,
via the Vercel Marketplace), migrated by `scripts/migrate-auth.ts` during the Vercel build.
Sessions and auth rate limits are cached in Upstash Redis. Profiles and leaderboards (sorted
sets: daily score, all-time XP, best survival streak) stay in Redis: they change every game and
need ranking, which Redis does natively. Locally, without `DATABASE_URL`, Better Auth uses an
in-memory adapter, so development and tests need no infrastructure.

**Fail closed.** In production, accounts switch off (503 from `/api/auth/*`) without
`GAME_SECRET` or `DATABASE_URL`. Guest play, stats and leaderboards keep working. The auth
secret is derived from `GAME_SECRET`, so there is no extra secret to manage.

**Leaderboards are opt-in and hard to farm.** Only profiles with a nickname (3–20 characters,
profanity-filtered) are listed. Scores are computed on the server. Duels give no XP, since their
creator knows the word, and only the first daily per profile per day counts.

## Consequences

- A guest who clears cookies loses guest progress. That's the trade for zero friction, and the
  stats page says so and offers an account.
- Anyone can create many guest identities with nicknames. Acceptable for a casual game;
  per-IP rate limits cap the churn.
- Forgotten passwords can't be recovered yet. Adding a domain and an email provider later
  enables verification and reset without changing the data model.
