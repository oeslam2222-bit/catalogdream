const SHELL_CACHE = 'dream-catalog-shell-v4';

const OFFLINE_HTML = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>كتالوج دريم — لا يوجد اتصال</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#F4F2EC;color:#17211D;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center}
    .card{max-width:360px;background:#fff;border:1px solid #DCE3DD;border-radius:18px;padding:28px;box-shadow:0 10px 30px -18px rgba(20,54,43,.35)}
    h1{margin:0 0 8px;font-size:20px;color:#1F4D3F}
    p{margin:0 0 20px;font-size:14px;line-height:1.7;color:#55625C}
    button{border:0;border-radius:12px;background:#1F4D3F;color:#fff;font-size:15px;font-weight:700;padding:12px 24px;cursor:pointer}
  </style>
</head>
<body>
  <div class="card">
    <h1>لا يوجد اتصال بالإنترنت</h1>
    <p>تعذر فتح الكتالوج الآن. تحقق من اتصال الإنترنت ثم أعد المحاولة.</p>
    <button onclick="location.reload()">إعادة المحاولة</button>
  </div>
</body>
</html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        cache.addAll([
          '/',
          '/manifest.webmanifest',
          '/logo.png',
          '/icon-192.png',
          '/icon-512.png',
          '/icon-maskable-512.png',
          '/apple-touch-icon.png',
        ])
      )
      .catch(() => undefined)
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

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Always fetch API/prices and external resources directly from network (never cache)
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) {
    return;
  }

  // Never cache raw uploaded spreadsheet assets
  if (url.pathname.toLowerCase().startsWith('/assets/aistudio')) {
    return;
  }

  // App shell HTML navigation: network-first, always resolving to a valid Response
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (response && response.ok) {
            const cache = await caches.open(SHELL_CACHE);
            cache.put('/', response.clone()).catch(() => undefined);
          }
          return response;
        } catch {
          const cached = await caches.match('/');
          if (cached) return cached;
          return new Response(OFFLINE_HTML, {
            status: 503,
            statusText: 'Service Unavailable',
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          });
        }
      })()
    );
    return;
  }

  // Static app shell files (JS/CSS/icons/manifest): network-first, always resolving to a valid Response
  event.respondWith(
    (async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(SHELL_CACHE);
          cache.put(request, response.clone()).catch(() => undefined);
        }
        return response;
      } catch {
        const cached = await caches.match(request);
        if (cached) return cached;
        return new Response('', {
          status: 504,
          statusText: 'Gateway Timeout',
        });
      }
    })()
  );
});
