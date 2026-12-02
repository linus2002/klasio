/*
 * Klasio service worker — offline support.
 *
 * - Static build assets (/_next/static) are cached on first use (immutable).
 * - Page navigations are network-first; the last successful copy of each page
 *   is kept so previously opened lessons and classwork can be read offline.
 * - Files the user explicitly saves for offline ("Save offline") are stored in
 *   the "klasio-saved" cache and served from it when the network fails.
 * - API calls other than file downloads are never cached.
 * - All caches are cleared when the page posts {type:"clear"} (on sign-out).
 */
const VERSION = "v1";
const STATIC = `klasio-static-${VERSION}`;
const PAGES = `klasio-pages-${VERSION}`;
const SAVED = "klasio-saved";
const OFFLINE_URL = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(PAGES).then((c) => c.add(new Request(OFFLINE_URL, { cache: "reload" }))).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("klasio-") && ![STATIC, PAGES, SAVED].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "clear") {
    event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("klasio-")).map((k) => caches.delete(k)))));
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(STATIC).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
    return;
  }

  if (url.pathname.startsWith("/api/files/")) {
    // Network first; fall back to a copy the user saved for offline use.
    event.respondWith(fetch(req).catch(async () => (await caches.match(req, { ignoreSearch: true })) || new Response("Offline", { status: 503 })));
    return;
  }

  if (url.pathname.startsWith("/api/")) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && res.type === "basic") {
            const copy = res.clone();
            caches.open(PAGES).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(req)) || (await caches.match(OFFLINE_URL)) || new Response("You are offline.", { status: 503, headers: { "content-type": "text/plain" } })),
    );
  }
});
