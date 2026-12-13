const GLB_CACHE = "webxr-glb-v1";

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.endsWith(".glb")) return;

  event.respondWith((async () => {
    const cache = await caches.open(GLB_CACHE);
    const cached = await cache.match(req);
    if (cached) return cached;

    const resp = await fetch(req);
    if (resp && resp.ok && resp.status === 200) {
      // Rimuove eventuali vecchie versioni (?v=...) dello stesso .glb
      const keys = await cache.keys();
      for (const k of keys) {
        const ku = new URL(k.url);
        if (ku.pathname === url.pathname && k.url !== req.url) {
          await cache.delete(k);
        }
      }
      await cache.put(req, resp.clone());
    }
    return resp;
  })());
});
