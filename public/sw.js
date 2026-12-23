/**
 * DWSA Business Manager - Safe PWA Service Worker
 * Only caches static media assets. Never intercepts Next.js RSC, chunks, or server navigation.
 */

const CACHE_NAME = "dwsa-static-v2";
const STATIC_ASSETS = [
  "/manifest.webmanifest",
  "/icon-192.png",
  "/icon-512.png",
  "/icon.png",
];

// 1. Install event: Cache only icons and manifest
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS);
    })
  );
  self.skipWaiting();
});

// 2. Activate event: purge all old corrupted caches immediately
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            console.log("[SW] Deleting legacy cache:", key);
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// 3. Fetch event: Only intercept static image / icon requests
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // NEVER intercept Next.js RSC, dynamic pages, API routes, or server actions
  if (
    request.method !== "GET" ||
    request.headers.get("RSC") ||
    url.searchParams.has("_rsc") ||
    url.pathname.startsWith("/api") ||
    url.pathname.startsWith("/_next") ||
    !url.pathname.match(/\.(png|jpg|jpeg|svg|ico|webmanifest)$/)
  ) {
    return; // Pass directly to network
  }

  // Cache-first for images and static media
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      });
    })
  );
});
