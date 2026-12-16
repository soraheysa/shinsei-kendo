/* Shinsei Challengers service worker.
   Deliberately small and safe for a signed-in app:
   - Pages (HTML), server actions, /auth, /api and anything cross-origin (Supabase) always go to the network
     and are NEVER cached, so one member's data is never shown to another and nothing goes stale.
   - Only immutable build files (/_next/static, hashed) and brand images/icons are cached, for fast start-up.
   - If a page can't load because the phone is offline, a branded offline page is shown instead. */
const VERSION = "v2";
const STATIC = `shinsei-static-${VERSION}`;
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/brand/logo-mark.svg", "/brand/logo-horizontal.svg", "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("shinsei-") && k !== STATIC).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function isStaticAsset(url) {
  return url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/brand/") || url.pathname.startsWith("/icons/");
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return; // server actions, sign-in, uploads: straight to network
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase and other APIs: never touched

  if (req.mode === "navigate") {
    // Network only; fall back to the offline page when there's no connection.
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok && res.type === "basic") {
          const copy = res.clone();
          caches.open(STATIC).then((c) => c.put(req, copy));
        }
        return res;
      })),
    );
  }
  // Everything else (RSC payloads, /api, images from storage) goes to the network as normal.
});

// Phone push notifications (2026-12-16): the server sends {title, body, url}; tapping opens that page.
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data ? event.data.text() : "" }; }
  const title = data.title || "Shinsei Challengers";
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || "",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    data: { url: data.url || "/d/shinsei/inbox" },
    tag: data.url || undefined,
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/d/shinsei/inbox", self.location.origin);
  if (target.origin !== self.location.origin) return; // only ever open our own pages
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
    for (const w of wins) if (new URL(w.url).origin === target.origin && "focus" in w) { w.navigate(target.href); return w.focus(); }
    return self.clients.openWindow(target.href);
  }));
});
