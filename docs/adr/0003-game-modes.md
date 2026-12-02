# 0003: Game modes on a server-authoritative core

- Status: accepted
- Date: 2026-12-02

## Context

Phase 5 adds four modes on top of classic play: Timed, Survival, Daily and Duel. Each one has
a rule a cheating client would love to bend: stop the clock, replay a lost daily, fork a
survival run to farm points, or read a friend's word out of the link. ADR 0002 already keeps
the word and the score on the server; the modes must not reopen those holes.

## Decision

**One start endpoint, a discriminated union.** `POST /api/games` takes `{ mode, ... }`,
validated by a Zod discriminated union. A body without `mode` is a classic game, so the
original API keeps working. Moves (`guess`, `solve`, `hint`) are the same for every mode.

**Timed: the deadline lives in the engine.** `createGame` takes `timeLimitMs` and stores an
absolute `deadline`. Every engine move first calls `expireIfDue(state, now)`, so a move that
arrives late is refused and the round is lost at the deadline itself. Reads also apply the
timeout, so an idle player sees the loss without making a move. The client only shows
`timeLeftMs` (relative, so clock skew between devices doesn't matter) and asks the server for
the result when its countdown reaches zero.

**Survival: a chain of games, each continued once.** A survival game carries
`meta.run = { id, streak, total }` as it stood before that game. Continuing needs the id of a
_won_ survival game owned by the player; the new game is claimed under `next:<previous id>`
with an atomic set-if-absent (`claimRef`, Redis `SET NX`). Two concurrent "next" requests get
the same game, so a run cannot be forked. Difficulty ramps from the streak: Easy, then Medium
at 3 wins, Hard at 6, Expert at 10.

**Daily: HMAC of the date, one attempt per player.** The word is
`pool[HMAC-SHA256(secret, "YYYY-MM-DD") mod n]` over the medium single words of the curated
bank. The code is public, but tomorrow's word can't be computed without `GAME_SECRET`. Each
player's daily game is claimed under `daily:<date>:<player>`, so starting again resumes (or
shows) the same game instead of dealing a fresh attempt.

**Duel: the link is the duel.** `POST /api/duels` validates the word (shape, length,
profanity filter), then seals `{ word, difficulty, clue, from, createdAt }` with AES-256-GCM
under a key derived from `GAME_SECRET`. The token is the URL. Nothing is stored until someone
plays it, GCM authentication rejects tampered or forged links, and tokens expire after 30
days. Opening the same link again resumes the same game (`duel:<token hash>:<player>`), so a
loss can't be retried by reloading. Duel pages are `noindex` and send no referrer.

**Settings stay on the device.** Preferences (level, source, category, theme, keyboard
layout, motion, sound, vibration) live in `localStorage`, parsed with per-field fallbacks so
one bad value never resets the rest. An inline script applies the theme before first paint.
They move to the database with accounts in phase 7.

## Consequences

- One secret (`GAME_SECRET`) now matters in production. Without a proper one, production
  fails closed: Daily and Duel return 503 while the other modes keep working, rather than
  falling back to the dev key that sits in this public repo.
- "One attempt" is per anonymous player, and the player is an unsigned cookie. Clearing
  cookies or opening a private window gives a fresh daily or duel attempt. That is accepted
  until accounts arrive (phase 7), when attempts will be tied to a signed-in user. IP-based
  limits were rejected because classrooms and offices share one address.
- Duel tokens are accepted only in the exact canonical form they were issued in, and the
  resume key hashes the decoded bytes. Base64 tolerates spare bits and a dangling character,
  so an edited URL would otherwise open the same duel as a "new" one. The "already played"
  marker lasts as long as the link (30 days), longer than the game record.
- Daily and survival pointers (`claimRef`) share the games' 24 h TTL. A daily game therefore can't outlive its
  day, and an abandoned survival chain cleans itself up.
- A losing concurrent start leaves one orphaned game that expires unused. That is cheaper
  than a distributed lock.
- Duels are anonymous: the creator can't see who played. Results travel back by sharing the
  spoiler-free emoji text.
