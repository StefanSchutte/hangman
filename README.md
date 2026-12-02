# Lexicon Gallows

A modern, mobile-first Hangman built to production standards: a cheat-proof, server-authoritative
game API, a pure and fully tested game engine, a graded word bank built from open linguistic data,
resilient live word sources, an accessible UI, and CI on every push.

> Status: **phases 1–4 done** (scaffold, engine, UI, word system, server-authoritative games). See [Roadmap](#roadmap).

## Features (today)

- **Cheat-proof**: the word, timing and score live on the server; the browser only sees masked letters
- Four difficulty levels (Easy → Expert) with different lives, scoring and hint rules
- ~8,400-word bank graded by CEFR level (A1–C2) and real-world frequency, in 16 categories
- Optional **live words** from Datamuse (and Wordnik with a key), graded with the same model
- "Learn the word" card after each round: definition, example, pronunciation audio
- Animated SVG gallows that scales the drawing to the number of lives
- On-screen keyboard (thumb-sized on phones) plus physical keyboard support; fast typing is queued
- Reload-safe: an in-progress game resumes after a refresh
- Whole-word "Solve it" guesses (cost 2 lives if wrong)
- Score breakdown: base, lives bonus, speed bonus, hint penalty
- Screen-reader announcements for every guess, colour never the only signal, reduced-motion support

## Architecture

```
src/
  lib/engine/       Pure game logic (no React): createGame, guessLetter, solve, scoring
                    toPublicView() is the anti-cheat boundary: it never includes the word mid-game
  lib/words/
    difficulty.ts   scoreWord(): familiarity (Zipf + CEFR), rare/distinct letters, length
    bank-builder.ts Pure pipeline: CSV → candidates → categories → calibrated levels
    *-provider.ts   WordProvider implementations (curated bank, Datamuse, Wordnik)
    fallback-provider.ts  Chain with per-provider circuit breaker + timeout
    definitions.ts  Free Dictionary → Datamuse fallback, Zod-validated
    safety.ts       Shape rules + profanity/sensitive-word filter
  lib/resilience/   CircuitBreaker, withTimeout
  lib/games/
    service.ts      GameService: start/guess/solve/hint, ownership, toDTO() (the only output)
    store.ts        GameStore: Redis (Lua compare-and-set) or in-memory; mutateGame() retries
    rate-limit.ts   Sliding-window limits (Upstash in production)
    http.ts         Player cookie, CSRF/origin check, Zod body parsing, error mapping
    client.ts       Typed fetch client used by the useGame hook
  app/api/games/    REST route handlers (thin wrappers over GameService)
  data/word-bank.json   Generated, committed word bank
  app/actions.ts    Server action: defineWord (cached dictionary lookup)
scripts/build-word-bank.ts   Rebuilds the bank from open data
docs/adr/           Architecture decision records
tests/unit/         Vitest specs (engine held at 100% line coverage)
```

### Word pipeline

```
CEFR-J + Octanove CSVs ─┐
WordNet 3.1 categories ─┼─► bank-builder ─► scoreWord ─► calibrateBands ─► word-bank.json
Datamuse frequencies ───┘                                (30/30/25/15 split)

Request ─► curated? ───────────────────────────────► curated bank
        └► live?    ─► Datamuse ─► Wordnik ─► curated bank   (each behind breaker + timeout)
```

Why a committed dataset instead of a database or a live API per round: see
[ADR 0001](docs/adr/0001-word-sources.md).

### Game API

All endpoints use an anonymous `hm_pid` HttpOnly cookie, accept and return JSON, and are
rate-limited. A game is only visible to the player who started it. See
[ADR 0002](docs/adr/0002-server-authoritative-games.md).

| Method & path               | Body                                 | Returns             |
| --------------------------- | ------------------------------------ | ------------------- |
| `POST /api/games`           | `{ difficulty, category?, source? }` | `GameDTO` (201)     |
| `GET /api/games/:id`        | –                                    | `GameDTO`           |
| `POST /api/games/:id/guess` | `{ letter }`                         | `{ game, outcome }` |
| `POST /api/games/:id/solve` | `{ attempt }` (wrong costs 2 lives)  | `{ game, outcome }` |
| `POST /api/games/:id/hint`  | `{}` (category first, then a letter) | `{ game, hint }`    |

`GameDTO.view.word` and `GameDTO.result` stay `null` until the game is won or lost.
Errors are `{ error: { code, message } }` with 400/403/404/409/429 (+ `Retry-After`)/503.

## Getting started

Requires Node.js 22+.

```bash
npm install
npm run dev          # http://localhost:3000
```

Environment variables (see `.env.example`). Locally they are all optional; without Redis the
app uses an in-memory store.

| Variable                                              | Purpose                                        |
| ----------------------------------------------------- | ---------------------------------------------- |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Game storage + rate limits (production)        |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN`               | Same, as named by Vercel's Upstash integration |
| `WORDNIK_API_KEY`                                     | Adds Wordnik to the live word-source chain     |

| Script                  | What it does                                           |
| ----------------------- | ------------------------------------------------------ |
| `npm run test`          | Unit tests                                             |
| `npm run test:coverage` | Unit tests with coverage gates                         |
| `npm run typecheck`     | Route types + `tsc --noEmit`                           |
| `npm run lint`          | ESLint                                                 |
| `npm run format`        | Prettier                                               |
| `npm run build`         | Production build                                       |
| `npm run words:build`   | Rebuild `src/data/word-bank.json` (needs network once) |

## Roadmap

1. ✅ Scaffold, tooling, CI
2. ✅ Game engine + responsive UI
3. ✅ Word system: CEFR-graded bank, Datamuse/Wordnik providers with circuit breaker and
   fallback, definitions
4. ✅ Server-authoritative games: REST API, Redis/in-memory store with compare-and-set,
   rate limits, CSRF checks, security headers
5. Settings page and modes: Daily Challenge, Survival, Timed, Duel link
6. AI hints (Gemini free tier, Groq fallback) cached per word
7. Accounts (Auth.js, Neon Postgres), stats, XP, leaderboards
8. PWA, Lighthouse/a11y audit, Playwright e2e, docs

## Credits

- CEFR-J Wordlist v1.5, compiled by Yukio Tono, Tokyo University of Foreign Studies
  ([cefr-j.org](https://www.cefr-j.org/))
- Octanove Vocabulary Profile C1/C2 v1.0, Octanove Labs, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- [WordNet 3.1](https://wordnet.princeton.edu/), Princeton University
- [Datamuse API](https://www.datamuse.com/api/) and [Free Dictionary API](https://dictionaryapi.dev/)
