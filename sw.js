const CACHE_NAME = "edebiyat-yani-basinda-pwa-v2";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./offline.html",
  "./manifest.webmanifest",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/apple-touch-icon.png"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const urls = SHELL_ASSETS.map(path => new URL(path, self.registration.scope).toString());
    await cache.addAll(urls);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith("edebiyat-yani-basinda-") && name !== CACHE_NAME)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

// Sayfa açılışında güncel içeriği tercih et; internet yoksa açıklayıcı çevrimdışı ekranı göster.
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        return await fetch(request);
      } catch (_) {
        const fallbackUrl = new URL("./offline.html", self.registration.scope).toString();
        return (await caches.match(fallbackUrl)) || new Response(
          "İnternet bağlantısı yok. Lütfen yeniden bağlanıp tekrar deneyin.",
          { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }
        );
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && response.ok && response.type === "basic") {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    } catch (_) {
      return Response.error();
    }
  })());
});

self.addEventListener("push", event => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (_) {
    payload = { body: event.data ? event.data.text() : "" };
  }

  const title = payload.title || "Yakınında bir edebiyat durağı var";
  const options = {
    body: payload.body || "Yakınındaki edebiyat mekânlarını keşfet.",
    data: payload.data || payload,
    tag: payload.tag || "edebiyat-yakindaki-mekanlar",
    renotify: false
  };
  if (payload.icon) options.icon = payload.icon;
  if (payload.badge) options.badge = payload.badge;
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const data = event.notification.data || {};
  let target = new URL("./", self.registration.scope);

  if (Array.isArray(data.recordIds) && data.recordIds.length) {
    target.searchParams.set("mekanlar", data.recordIds.map(String).join(","));
  } else if (data.recordId != null) {
    target.searchParams.set("mekan", String(data.recordId));
  } else if (typeof data.url === "string") {
    try {
      const candidate = new URL(data.url, self.registration.scope);
      if (candidate.origin === self.location.origin) target = candidate;
    } catch (_) {}
  }

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(self.location.origin)) {
        const navigated = await client.navigate(target.href);
        if (navigated) return navigated.focus();
        return client.focus();
      }
    }
    return self.clients.openWindow(target.href);
  })());
});