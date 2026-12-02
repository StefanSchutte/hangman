# 0004: AI hints on free tiers

- Status: accepted
- Date: 2026-12-02

## Context

Phase 6 adds AI-written hints and a "teach me this word" explanation. The project runs on free
tiers only, and free AI quotas are small and change often. A Flash-class free tier can be as
low as tens of requests per day, and model IDs are renamed or retired every few months. Hints
are also shown mid-game, so they must never give the word away, even if a model ignores its
instructions. And the game has to work for everyone when no AI is configured or reachable.

## Decision

**A provider chain, not a single API.** `WordHelpService` tries Gemini (Google AI Studio free
tier), then Groq, then a dictionary stand-in built from the Free Dictionary entry. Each AI
provider sits behind a circuit breaker (2 failures, 2-minute cooldown) and an 8-second timeout,
the same pattern as the word providers in ADR 0001. Without any key the game still has clues:
the dictionary supplies them.

**Plain REST adapters instead of an SDK.** Each adapter is about 30 lines of `fetch`, sends only
long-standing request fields, and asks for JSON in the prompt. The reply is parsed defensively,
pulling the first JSON object out of any surrounding prose or code fences. This avoids an SDK
dependency whose surface changes faster than these two endpoints, and it reuses the existing
resilience code. Models are configurable (`GEMINI_MODEL`, `GROQ_MODEL`) so a renamed free model
is an environment change, not a deploy.

**Cache per word, generate once.** Help is cached in Redis under `hm:ai:v1:<word>`: AI answers
for 90 days, dictionary stand-ins for 6 hours, so AI gets another chance later. Concurrent
requests for the same word share one in-flight generation (single-flight), so the daily word at
midnight costs one call, not one per player. A shared daily budget (`AI_DAILY_BUDGET`, default
200 new generations, a sliding window in Upstash) stops a burst of new words from draining the
free quota. Past it, hints quietly use the dictionary.

**Hints escalate and are paid for.** The order is category, then the AI clue, then an example
sentence with the word blanked out, then one letter per hint. Each step counts toward
`hintsUsed`, so the existing scoring charges for hints past the free ones. The slow AI call
happens before the compare-and-set write, never inside it. If no help is available, that step
falls through to a letter and is retried on the next hint.

**The word can't leak.** The system prompt forbids the word. `maskTarget()` then replaces the
word, its simple inflections (-s, -ed, -ing, -er, -ies, …) and each long part of a phrase with a
blank in every mid-game field. A clue that is little more than the word is rejected, so the next
provider tries. The explanation, which uses the word freely, is only served by
`POST /api/games/:id/explain` after the round is over, to the game's owner, and is rate-limited
(`aiPerPlayer`).

**On demand.** Hints are generated only when a player asks for one, and explanations only when
the player taps "Teach me". Nothing is pre-generated at game start, which would spend quota on
rounds that never use it.

## Consequences

- Without keys the app is fully playable; clue quality depends on the dictionary's first sense
  (sometimes vague), which is the gap AI fills.
- The first player to need a given word waits for one AI call (typically 1–3 s, with a
  "Thinking…" state); everyone after gets the cached answer instantly.
- Masking is heuristic. It errs toward over-masking (it can blank a short unrelated word that
  shares a stem). That's the safe direction for a guessing game.
- The default model IDs reflect the free line-ups as of December 2026 and will need occasional
  updates through the environment variables.
