# Lexicon Gallows

A modern, mobile-first Hangman built to production standards: a cheat-proof, server-authoritative
game API, a pure and fully tested game engine, a graded word bank built from open linguistic data,
resilient live word sources, an accessible UI, and CI on every push.

**▶ Play it live: [lexicon-gallows.vercel.app](https://lexicon-gallows.vercel.app)**
(deployed on Vercel; every push to `main` ships automatically)

> Status: **all 8 phases done**: engine, UI, word system, server-authoritative games, game
> modes, AI hints, progression with optional accounts, and an installable offline-capable app.

<p align="center">
  <img src="docs/demo.gif" alt="Solving a duel on a phone: letters are guessed and the word PUZZLE is revealed" width="300">
</p>

| Desktop                                                                | Phone                                                                                    |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| ![Home page in the dark theme](docs/screenshots/home-desktop-dark.png) | ![A game with AI clue and example sentence](docs/screenshots/hints-mobile-light.png)     |
| ![A duel in progress](docs/screenshots/game-desktop-light.png)         | ![Result card with score, XP and achievements](docs/screenshots/result-mobile-light.png) |

More: [stats](docs/screenshots/stats-mobile-light.png) ·
[leaderboard](docs/screenshots/leaderboard-mobile-light.png) ·
[settings](docs/screenshots/settings-mobile-dark.png) ·
[duel link](docs/screenshots/duel-created-mobile-dark.png)

**Quality at a glance**

| Check                                      | Result                                                                        |
| ------------------------------------------ | ----------------------------------------------------------------------------- |
| Lighthouse (mobile, live site)             | Performance 88–95 · Accessibility 100 · Best Practices 100 · SEO 100          |
| Unit tests (Vitest)                        | 180+ tests, ~90% line coverage, engine at 100%                                |
| End-to-end (Playwright, desktop + Pixel 7) | 34 checks incl. axe-core WCAG 2.2 AA scans, keyboard-only play, offline       |
| Security                                   | Server-authoritative words, CSP without eval, CSRF/origin checks, rate limits |

## Features (today)

- **Cheat-proof**: the word, timing and score live on the server; the browser only sees masked letters
- **Five modes**:
  - **Classic**: your level, category and word source
  - **Timed**: a server-enforced clock per word (75–120 s by level); late moves don't count
  - **Survival**: words get harder with every win (Easy → Expert); one loss ends the run
  - **Daily**: one word for everyone each UTC day, one attempt, spoiler-free emoji share
  - **Duel**: pick a word for a friend; it travels AES-256-GCM-encrypted inside the link
- **Settings page**: difficulty, word source, category, theme (device / day print / night print),
  keyboard layout (QWERTY or A–Z), reduce motion, sound effects, vibration. Saved locally and
  applied before first paint, so there is no theme flash
- **AI hints that escalate**: category, then an AI-written clue, then an example sentence with
  the word blanked out, then letters. Gemini (free tier) with Groq as fallback and the
  dictionary when no AI is available. Answers are cached per word, so each word costs at most
  one AI call, and hints are filtered so they can never spell out the word
- **"Teach me this word"** after each round: a short AI explanation for learners
- **Installable app (PWA)** with an **offline practice mode**: a service worker serves a cached
  practice page when there's no connection. Practice runs the same engine in the browser with a
  bundled word pack and never counts for XP
- **Progression without sign-up**: stats, XP and levels, 12 achievements, and leaderboards
  (today's daily, all-time XP, best survival run) for everyone. Guests pick a nickname to rank;
  no account is ever required
- **Optional accounts** (email + password) carry progress across devices; signing in merges
  everything earned as a guest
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
  lib/ai/
    providers.ts    Gemini + Groq adapters (plain REST) and a dictionary stand-in
    prompt.ts       Shared prompt, JSON extraction, maskTarget() so hints never leak the word
    service.ts      Fallback chain with breakers and timeouts, per-word cache (Redis),
                    single-flight, shared daily AI budget
  lib/players/
    progress.ts     Pure rules: stats, XP/levels, achievements, merging a guest into an account
    store.ts        Profiles (Redis JSON + compare-and-set) and leaderboards (sorted sets)
    service.ts      Records finished games, nicknames, leaderboards, guest → account merge
  lib/auth/         Better Auth (email + password): Postgres in prod, memory locally
  lib/resilience/   CircuitBreaker, withTimeout
  lib/games/
    service.ts      GameService: start (all modes)/guess/solve/hint, ownership, toDTO()
    modes.ts        Mode rules: time limits, survival ramp, daily numbering
    secrets.ts      Daily word (HMAC of the date) and duel links (AES-256-GCM)
    share.ts        Spoiler-free emoji result text
    store.ts        GameStore: Redis (Lua compare-and-set) or in-memory; mutateGame() retries;
                    claimRef() (SET NX) for one-daily-per-player and unforkable survival runs
    rate-limit.ts   Sliding-window limits (Upstash in production)
    http.ts         Player cookie, CSRF/origin check, Zod body parsing, error mapping
    client.ts       Typed fetch client used by the useGame hook
  app/api/          REST route handlers (thin wrappers over GameService)
  lib/settings.ts   Settings schema (per-field fallbacks) + pre-paint boot script
  hooks/            useGame (moves queue, timers, feedback events), useSettings (localStorage)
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
[ADR 0002](docs/adr/0002-server-authoritative-games.md) and, for the modes,
[ADR 0003](docs/adr/0003-game-modes.md). AI hints: [ADR 0004](docs/adr/0004-ai-hints.md). Optional accounts: [ADR 0005](docs/adr/0005-optional-accounts.md). Offline: [ADR 0006](docs/adr/0006-offline-practice.md).

| Method & path                 | Body                                    | Returns                |
| ----------------------------- | --------------------------------------- | ---------------------- |
| `POST /api/games`             | `{ mode, ... }` (see below)             | `GameDTO` (201)        |
| `GET /api/games/:id`          | –                                       | `GameDTO`              |
| `POST /api/games/:id/guess`   | `{ letter }`                            | `{ game, outcome }`    |
| `POST /api/games/:id/solve`   | `{ attempt }` (wrong costs 2 lives)     | `{ game, outcome }`    |
| `POST /api/games/:id/hint`    | `{}` (category, clue, example, letters) | `{ game, hint }`       |
| `POST /api/games/:id/explain` | `{}` (only once the round is over)      | `{ help }`             |
| `GET /api/me`                 | –                                       | your profile + account |
| `POST /api/me`                | `{ nickname }`                          | profile                |
| `POST /api/me/merge`          | `{}` (after sign-in)                    | profile                |
| `GET /api/leaderboard`        | `?board=daily                           | xp                     | survival` | top 20 + your rank |
| `/api/auth/*`                 | Better Auth (sign-up, sign-in, …)       |                        |
| `POST /api/duels`             | `{ word, difficulty?, clue?, from? }`   | `{ token, path }`      |

Start bodies by mode (a body without `mode` is `classic`):

| Mode       | Body                                       | Notes                               |
| ---------- | ------------------------------------------ | ----------------------------------- |
| `classic`  | `{ mode, difficulty, category?, source? }` |                                     |
| `timed`    | same as classic                            | `view.timeLeftMs` counts down       |
| `survival` | `{ mode, source?, continueFrom? }`         | continue only from a won game, once |
| `daily`    | `{ mode }`                                 | idempotent: resumes today's game    |
| `duel`     | `{ mode, token }`                          | idempotent per player and link      |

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

| Variable                                              | Purpose                                                  |
| ----------------------------------------------------- | -------------------------------------------------------- |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Game storage + rate limits (production)                  |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN`               | Same, as named by Vercel's Upstash integration           |
| `WORDNIK_API_KEY`                                     | Adds Wordnik to the live word-source chain               |
| `GAME_SECRET`                                         | Keys the daily word and duel links (32+ chars)           |
| `GEMINI_API_KEY`                                      | AI hints via Google AI Studio (free tier)                |
| `GROQ_API_KEY`                                        | Fallback AI provider (free tier)                         |
| `GEMINI_MODEL` / `GROQ_MODEL`                         | Override the default models                              |
| `AI_DAILY_BUDGET`                                     | New AI generations per day (default 200)                 |
| `DATABASE_URL`                                        | Postgres for accounts (set by Vercel's Neon integration) |

| Script                   | What it does                                                               |
| ------------------------ | -------------------------------------------------------------------------- |
| `npm run test`           | Unit tests                                                                 |
| `npm run test:coverage`  | Unit tests with coverage gates                                             |
| `npm run typecheck`      | Route types + `tsc --noEmit`                                               |
| `npm run lint`           | ESLint                                                                     |
| `npm run format`         | Prettier                                                                   |
| `npm run build`          | Production build                                                           |
| `npm run words:build`    | Rebuild `src/data/word-bank.json` (needs network once)                     |
| `npm run auth:migrate`   | Create/update the account tables (runs in the Vercel build)                |
| `npm run test:e2e`       | Playwright end-to-end tests (builds and starts the app; uses local Chrome) |
| `npm run media:capture`  | Re-capture README screenshots + demo GIF (needs `next start -p 3100`)      |
| `npm run words:practice` | Rebuild the offline practice word pack                                     |

## Roadmap

1. ✅ Scaffold, tooling, CI
2. ✅ Game engine + responsive UI
3. ✅ Word system: CEFR-graded bank, Datamuse/Wordnik providers with circuit breaker and
   fallback, definitions
4. ✅ Server-authoritative games: REST API, Redis/in-memory store with compare-and-set,
   rate limits, CSRF checks, security headers
5. ✅ Settings page and modes: Daily Challenge, Survival, Timed, Duel link
6. ✅ AI hints (Gemini free tier, Groq fallback, dictionary stand-in) cached per word
7. ✅ Stats, XP, achievements, leaderboards, optional email accounts (Better Auth, Neon)
8. ✅ Installable PWA + offline practice, Playwright e2e (desktop + mobile, axe accessibility
   scans, offline), Lighthouse audit, screenshots

## Credits

- CEFR-J Wordlist v1.5, compiled by Yukio Tono, Tokyo University of Foreign Studies
  ([cefr-j.org](https://www.cefr-j.org/))
- Octanove Vocabulary Profile C1/C2 v1.0, Octanove Labs, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- [WordNet 3.1](https://wordnet.princeton.edu/), Princeton University
- [Datamuse API](https://www.datamuse.com/api/) and [Free Dictionary API](https://dictionaryapi.dev/)
