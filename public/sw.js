// Offline support: keeps the app (page, script, map images) on the phone so it opens with no signal.
// API calls are never cached; the page keeps unsent checks in its own outbox and syncs them later.
const CACHE = "ffs-v18";
const SHELL = ["/", "/app.js", "/map.jpg", "/manifest.webmanifest", "/icon.svg", "/icon-192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: "reload" })).catch(() => {})))));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.pathname.startsWith("/api/") || url.pathname.startsWith("/cdn-cgi/")) return;

  // Pages: try the network first (so sign-in redirects still work), fall back to the saved copy offline.
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req).then((res) => {
        if (res.ok && url.origin === location.origin) caches.open(CACHE).then((c) => c.put("/", res.clone()));
        return res;
      }).catch(() => caches.match("/").then((r) => r || new Response("Offline and this page has not been saved yet. Open it once with signal.", { status: 503, headers: { "content-type": "text/plain" } }))),
    );
    return;
  }

  // The script must match the page, or a fresh page with an old script breaks (no guns drawn).
  // So app.js is network first like the page (saved copy if offline or after 4 s with weak signal).
  if (url.origin === location.origin && url.pathname === "/app.js") {
    e.respondWith(
      caches.open(CACHE).then((c) => {
        const net = fetch(req, { cache: "no-store" }).then((res) => {
          if (res.ok) c.put("/app.js", res.clone());
          return res;
        });
        const slow = new Promise((r) => setTimeout(r, 4000)).then(() => c.match("/app.js", { ignoreSearch: true }));
        return Promise.race([net.catch(() => c.match("/app.js", { ignoreSearch: true })), slow.then((hit) => hit || net)])
          .then((r) => r || net);
      }),
    );
    return;
  }

  // Everything else (images, fonts): serve the saved copy right away and refresh it in the background.
  e.respondWith(
    caches.open(CACHE).then(async (c) => {
      const hit = await c.match(req, { ignoreSearch: url.origin === location.origin });
      const net = fetch(req).then((res) => {
        if (res.ok || res.type === "opaque") c.put(req, res.clone());
        return res;
      }).catch(() => hit);
      return hit || net;
    }),
  );
});
