/*
 * Lexicon Gallows service worker: offline practice, nothing else.
 *
 * - /_next/static/* is content-hashed and immutable: cache-first.
 * - Page navigations go to the network; when that fails (offline), the cached /practice page
 *   is served, so the app still opens and you can practise.
 * - /api/* is never cached: real games are server-authoritative and must stay fresh.
 */
const VERSION = "v1";
const STATIC_CACHE = `hm-static-${VERSION}`;
const PAGE_CACHE = `hm-pages-${VERSION}`;
const OFFLINE_PAGE = "/practice";
const EXTRA = ["/manifest.webmanifest", "/icon/192", "/icon/512"];

/** Caches the practice page plus every static asset its HTML references. */
async function precache() {
  const pages = await caches.open(PAGE_CACHE);
  const res = await fetch(OFFLINE_PAGE, { cache: "reload" });
  if (!res.ok) return;
  await pages.put(OFFLINE_PAGE, res.clone());
  const html = await res.text();
  // Asset URLs end at a quote, a backslash (escaped JSON in the RSC payload), whitespace or ")".
  const assets = [...new Set(html.match(/\/_next\/static\/[^"'\\\s)]+/g) ?? [])];
  const statics = await caches.open(STATIC_CACHE);
  await Promise.all(
    [...assets, ...EXTRA].map((url) =>
      withTimeout(statics.add(url), 10_000).catch(() => undefined),
    ),
  );
}

/** A slow or hung request must never block installation forever. */
function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms)),
  ]);
}

self.addEventListener("install", (event) => {
  // Offline practice is a bonus: even if precaching fails, install and serve normally.
  event.waitUntil(
    withTimeout(precache(), 30_000)
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("hm-") && k !== STATIC_CACHE && k !== PAGE_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(STATIC_CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          // Keep the offline page fresh whenever it is visited online.
          if (res.ok && url.pathname === OFFLINE_PAGE) {
            const copy = res.clone();
            caches.open(PAGE_CACHE).then((c) => c.put(OFFLINE_PAGE, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(OFFLINE_PAGE)) || Response.error()),
    );
  }
});
