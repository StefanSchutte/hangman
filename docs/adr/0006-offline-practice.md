# 0006: Installable app with offline practice, not offline games

- Status: accepted
- Date: 2026-12-03

## Context

Phase 8 makes the app installable (PWA) and asks what should happen offline. The real game is
server-authoritative (ADR 0002): the word never reaches the browser, and every guess is checked
by the server. That rules out playing real, scored games offline without giving up the
anti-cheat design.

## Decision

**Offline means practice.** A hand-written service worker (`public/sw.js`, about 90 lines)
does three things:

- **Precaching:** at install it caches `/practice` and every `/_next/static` asset its HTML
  references.
- **Static assets:** `/_next/static/*` (content-hashed, immutable) is served cache-first.
- **Offline fallback:** page navigations go to the network first; when that fails, the cached
  practice page is served. `/api/*` is never cached.

**Practice runs the real engine locally** with a bundled pack of 600 common words (CEFR
A1–B1, from the curated bank, `npm run words:practice`). Because the word is on the device,
practice is never scored, saved or ranked, and the page says so.

**No library.** Workbox or next-pwa would add a build plugin and a generated worker for what is
three cache rules. The hand-written worker is short enough to review in full, and the e2e suite
tests it: it goes offline, navigates to `/play`, and plays a practice letter.

**`upgrade-insecure-requests` was removed from the CSP.** The directive also applies inside
the service worker, where it rewrote precache requests on `http://localhost` to `https://` and
stalled installation in production builds under test. HSTS already forces HTTPS in
production, and every URL in the app is same-origin, so the directive added nothing.

Precaching also has time limits (10 s per asset, 30 s overall), and a failed precache
still lets the worker install: offline practice is a bonus, never a reason to break the app.

## Consequences

- The first visit online makes practice available offline; before that, there's nothing to
  serve.
- A new deploy changes asset hashes. The worker's install step re-precaches the practice page,
  and old caches are deleted on activate (bump `VERSION` in `sw.js` when the caching strategy
  changes).
- Next.js 16's experimental `useOffline` covers framework navigations and server actions. The
  game's API calls are plain `fetch`, so the game shows its own "you appear to be offline"
  message with a link to practice instead.
