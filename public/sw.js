// Installable app shell. Pages come from the network first (an update is live at once) and fall back
// to the last copy when there is no signal; files that never change open straight from the phone.
const CACHE = "wx-v2";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) =>
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())),
);

async function keep(cache, request, response) {
  if (response.status !== 200 || response.redirected) return;
  await cache.put(request, response);
  const keys = await cache.keys();
  for (const old of keys.slice(0, Math.max(0, keys.length - 200))) await cache.delete(old);
}

self.addEventListener("fetch", (e) => {
  const request = e.request, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/") || url.pathname.endsWith(".apk")) return;
  const fixed = /^\/(_next\/static|brand|icons|models)\//.test(url.pathname);
  const data = /^\/(geo|vendor)\//.test(url.pathname);
  if (!fixed && !data && request.mode !== "navigate") return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const had = await cache.match(request);
      const fresh = () =>
        fetch(request).then((response) => {
          e.waitUntil(keep(cache, request, response.clone()).catch(() => {}));
          return response;
        });
      if (fixed && had) return had;
      if (data && had) {
        e.waitUntil(fresh().catch(() => {}));
        return had;
      }
      return fresh().catch((error) => {
        if (had) return had;
        throw error;
      });
    }),
  );
});

// Ready alerts from background renders.
self.addEventListener("push", (e) => {
  const d = e.data ? e.data.json() : {};
  e.waitUntil(self.registration.showNotification(d.title || "Jay's WX Command Suite", { body: d.body || "", icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", data: { url: d.url || "/gallery" } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.openWindow(e.notification.data.url));
});
