# Lexicon Gallows

A modern, mobile-first Hangman built to production standards: a pure, fully tested game engine,
a graded word bank built from open linguistic data, resilient live word sources, accessible UI,
and CI on every push.

> Status: **phases 1–3 done** (scaffold, engine, UI, word system). See [Roadmap](#roadmap).

## Features (today)

- Four difficulty levels (Easy → Expert) with different lives, scoring and hint rules
- ~8,400-word bank graded by CEFR level (A1–C2) and real-world frequency, in 16 categories
- Optional **live words** from Datamuse (and Wordnik with a key), graded with the same model
- "Learn the word" card after each round: definition, example, pronunciation audio
- Animated SVG gallows that scales the drawing to the number of lives
- On-screen keyboard (thumb-sized on phones) plus physical keyboard support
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
  data/word-bank.json   Generated, committed word bank
  app/actions.ts    Server actions (Zod-validated): nextWord, defineWord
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

## Getting started

Requires Node.js 22+.

```bash
npm install
npm run dev          # http://localhost:3000
```

Optional environment variables (`.env.local`):

| Variable          | Purpose                                    |
| ----------------- | ------------------------------------------ |
| `WORDNIK_API_KEY` | Adds Wordnik to the live word-source chain |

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
4. Server-authoritative games: the word never reaches the browser (Upstash Redis sessions, rate limits)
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
