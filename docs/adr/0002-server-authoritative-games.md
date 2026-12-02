# ADR 0002: Server-authoritative games

- Status: accepted
- Date: 2026-12-02

## Context

Most web Hangman games pick the word in the browser, so the answer is one "View source"
or DevTools away. Client-side scoring and timing can be faked just as easily. A leaderboard
(phase 7) is only meaningful if neither is possible.

## Decision

1. **The server owns the game.** `POST /api/games` picks the word and stores the full
   `GameState` server-side. The browser receives a `GameDTO` built by `toDTO()`, which uses
   the engine's `toPublicView()`: masked letters, lives, guesses. The word, the score and the
   CEFR/source details only appear once the game is over.
2. **Moves are commands.** `POST /api/games/:id/{guess|solve|hint}`. Timestamps come from
   the server clock, so the speed bonus can't be faked.
3. **Anonymous player identity**: a random UUID in an `HttpOnly`, `SameSite=Lax` cookie.
   A game belongs to the player who started it. Anyone else gets a 404, not a 403, so
   the endpoint doesn't confirm the game exists.
4. **Storage behind a `GameStore` interface**: Upstash Redis in production (REST, works on
   serverless), and an in-memory store for local dev and tests. Games expire after 24 hours.
5. **Optimistic concurrency.** Every write is a compare-and-set on a `version` field. In
   Redis that is a Lua script, so the check and the write are atomic. `mutateGame()`
   retries on conflict, so two fast taps never overwrite each other. A test caught exactly
   this race in the first in-memory version.
6. **Abuse controls.** Sliding-window rate limits (Upstash Ratelimit in production): game
   creation per IP and per player, and moves per player. Every body is validated with Zod
   and capped at 2 KB. Writes must be `application/json` with a same-origin `Origin`.
   That works as CSRF protection, because browsers can't send a cross-site JSON POST
   without a CORS preflight.
7. **Security headers** on every response: CSP (no nonces, so pages stay prerenderable),
   HSTS, `nosniff`, a strict referrer policy and a Permissions-Policy.

## Consequences

- Each guess is a network round trip (~50–150 ms). The client queues moves in order and
  shows the pending key straight away, so fast typing feels instant and never races.
- Production needs Redis. Without it the app still runs, but games are per-instance (a
  warning is logged).
- The REST API is small and documented, so other clients (a CLI, a bot) could use it.
