# ADR 0001: Word sources and difficulty

- Status: accepted
- Date: 2026-12-01

## Context

The game needs a steady supply of words, graded by difficulty, that are safe to show
anyone. We looked at dictionary APIs:

| Source              | Free tier                     | Random words?              |
| ------------------- | ----------------------------- | -------------------------- |
| Merriam-Webster     | 1,000 req/day, non-commercial | No                         |
| Oxford Dictionaries | 500-call sandbox              | No                         |
| Wordnik             | Key required, terms changing  | Yes                        |
| Datamuse            | ~100k req/day, no key         | Pattern search + frequency |
| Free Dictionary API | No key, occasionally down     | No (definitions only)      |

None of them gives a reliable, graded, family-friendly random-word feed. Calling one on
every round would also add latency and a hard runtime dependency.

## Decision

1. **Curated bank as the default and the safety net.** `npm run words:build` combines the
   CEFR-J (A1–B2) and Octanove (C1–C2) vocabulary profiles (~8.4k playable words), WordNet
   categories and Datamuse frequencies into `src/data/word-bank.json`, which is committed.
   It is a versioned, static dataset, so it ships with the code and loads with no network
   or database, and changes to it show up in code review.
2. **Live providers behind a common `WordProvider` interface**: Datamuse always, Wordnik
   when `WORDNIK_API_KEY` is set. Each sits behind a circuit breaker (3 failures → open for
   60s) and a 2.5s timeout, and the chain always ends with the curated bank, so a player
   never sees an error because a third-party API is down.
3. **One difficulty model for every source.** `scoreWord()` blends familiarity (Zipf
   frequency + CEFR level), rare letters, distinct letters and length. The band cut-offs
   are **calibrated from the bank** (30/30/25/15% split), and live words are graded
   against the same bands.
4. **Safety filter on every source**: shape rules plus the `obscenity` profanity matcher
   and a short list of sensitive stems.
5. **Definitions** come from the Free Dictionary API, falling back to Datamuse, and are
   cached for weeks with Next.js `"use cache"`. Outages throw instead of returning null,
   so a failed lookup is never cached.

## Consequences

- The word bank does not need Postgres. The database (later phases) holds only user data:
  games, stats and AI hint cache.
- Rebuilding the bank needs network access once; results are cached in `scripts/.cache`.
- Breaker state is per serverless instance. That's enough to protect warm instances, and
  needs no shared store.

## Licences

CEFR-J Wordlist v1.5 (Tono Laboratory, TUFS): free for research and commercial use, with
citation. Octanove Vocabulary Profile C1/C2: CC BY-SA 4.0. WordNet 3.1: WordNet licence.
Credits appear in the app's footer and in the README.
