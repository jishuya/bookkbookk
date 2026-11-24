/* global self, caches, CACHE, STATIC_FILES, CACHE_PREFIX, URL, fetch, Response */
const staticPaths = new Set(STATIC_FILES);
const offlinePath = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll([...staticPaths, offlinePath])));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin
    || url.pathname === "/api" || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match(offlinePath)) ?? Response.error();
    }));
  } else if (staticPaths.has(url.pathname) && !url.search) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match(request)) ?? fetch(request);
    })());
  }
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "ACTIVATE_UPDATE") event.waitUntil(self.skipWaiting());
});

const pushPaths = new Set(["/", "/samples", "/samples/details", "/settings", "/account", "/record", "/books", "/journal", "/decorate"]);

self.addEventListener("push", (event) => {
  let payload;
  try { payload = event.data?.json(); } catch { return; }
  if (!payload || typeof payload.title !== "string" || typeof payload.body !== "string") return;
  event.waitUntil(self.registration.showNotification(payload.title.slice(0, 60), {
    body: payload.body.slice(0, 180),
    icon: "/icons/icon-192.png",
    data: { path: pushPaths.has(payload.path) ? payload.path : "/" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = event.notification.data?.path;
  const target = new URL(pushPaths.has(path) ? path : "/", self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const exact = windows.find((client) => client.url === target);
    if (exact) return exact.focus();
    const current = windows.find((client) => new URL(client.url).origin === self.location.origin);
    if (current) {
      const moved = await current.navigate(target).catch(() => null);
      if (moved) return moved.focus();
    }
    return self.clients.openWindow(target);
  })());
});
