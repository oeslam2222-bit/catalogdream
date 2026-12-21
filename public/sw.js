const SHELL_CACHE = 'dream-catalog-shell-v3';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        cache.addAll(['/', '/manifest.webmanifest', '/logo.png', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/apple-touch-icon.png'])
      )
      .catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== SHELL_CACHE)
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

  // Always fetch API/prices and external resources directly from network (never cache)
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) {
    return;
  }

  // Block caching of raw assets path
  if (url.pathname.toLowerCase().startsWith('/assets/aistudio')) {
    return;
  }

  // App shell HTML navigation: network-first, falling back to cached shell when offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            caches
              .open(SHELL_CACHE)
              .then((c) => c.put('/', response.clone()))
              .catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match('/'))
    );
    return;
  }

  // Static app shell files (JS/CSS/icons/manifest): network-first with cache fallback
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          caches
            .open(SHELL_CACHE)
            .then((c) => c.put(request, response.clone()))
            .catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});
