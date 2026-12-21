const SHELL_CACHE = 'dream-catalog-shell-v1';
const IMAGE_CACHE = 'dream-catalog-images-v1';
const MAX_IMAGE_ENTRIES = 500;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(['/', '/manifest.webmanifest', '/icon.svg'])).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== SHELL_CACHE && key !== IMAGE_CACHE)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never cache private API endpoints in the Service Worker (app manages auth-aware snapshot caching)
  if (url.pathname.startsWith('/api/')) {
    return;
  }

  // Google Drive product thumbnails: cache-first for fast repeat browsing & offline viewing
  if (url.hostname === 'drive.google.com' && url.pathname.startsWith('/thumbnail')) {
    event.respondWith(
      caches.open(IMAGE_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const response = await fetch(request);
          if (response.ok || response.type === 'opaque') {
            cache.put(request, response.clone()).then(async () => {
              const keys = await cache.keys();
              if (keys.length > MAX_IMAGE_ENTRIES) {
                await cache.delete(keys[0]);
              }
            }).catch(() => {});
          }
          return response;
        } catch {
          return Response.error();
        }
      })
    );
    return;
  }

  // Same-origin app shell & static assets: network-first for HTML, stale-while-revalidate for JS/CSS/fonts
  if (url.origin === self.location.origin) {
    if (request.mode === 'navigate') {
      event.respondWith(
        fetch(request)
          .then((response) => {
            if (response.ok) {
              caches.open(SHELL_CACHE).then((c) => c.put('/', response.clone())).catch(() => {});
            }
            return response;
          })
          .catch(() => caches.match('/'))
      );
      return;
    }

    event.respondWith(
      caches.match(request).then((cached) => {
        const fetched = fetch(request)
          .then((response) => {
            if (response.ok) {
              caches.open(SHELL_CACHE).then((c) => c.put(request, response.clone())).catch(() => {});
            }
            return response;
          })
          .catch(() => cached);
        return cached || fetched;
      })
    );
  }
});
