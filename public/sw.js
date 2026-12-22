const SHELL_CACHE = 'dream-catalog-shell-v6';
const IMAGE_CACHE = 'dream-catalog-images-v1';
const FONT_CACHE = 'dream-catalog-fonts-v1';
const KEEP_CACHES = new Set([SHELL_CACHE, IMAGE_CACHE, FONT_CACHE]);
const MAX_IMAGE_ENTRIES = 700;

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
    <p>افتح التطبيق مرة واحدة أثناء الاتصال ليُحفظ تلقائياً للعمل أوفلاين.</p>
    <button onclick="location.reload()">إعادة المحاولة</button>
  </div>
</body>
</html>`;

function extractImageId(url) {
  try {
    if (url.pathname === '/api/image' || url.hostname === 'drive.google.com') {
      const id = url.searchParams.get('id');
      return id && /^[a-zA-Z0-9_-]{10,}$/.test(id) ? id : null;
    }
    if (url.hostname.endsWith('googleusercontent.com')) {
      const m = url.pathname.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
      return m ? m[1] : null;
    }
  } catch {
    return null;
  }
  return null;
}

async function trimImageCache(cache) {
  try {
    const keys = await cache.keys();
    if (keys.length <= MAX_IMAGE_ENTRIES) return;
    const removeCount = keys.length - MAX_IMAGE_ENTRIES;
    await Promise.all(keys.slice(0, removeCount).map((k) => cache.delete(k)));
  } catch {
    // Ignore quota/trim errors
  }
}

async function findFallbackImageById(cache, driveId) {
  if (!driveId) return null;
  try {
    const proxied400 = await cache.match(`/api/image?id=${encodeURIComponent(driveId)}&sz=400`);
    if (proxied400) return proxied400;
    const proxied800 = await cache.match(`/api/image?id=${encodeURIComponent(driveId)}&sz=800`);
    if (proxied800) return proxied800;
    const keys = await cache.keys();
    for (const req of keys) {
      if (req.url.includes(driveId)) {
        const hit = await cache.match(req);
        if (hit) return hit;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function isCacheableImageRequest(url) {
  if (url.origin === self.location.origin && url.pathname === '/api/image') {
    return true;
  }
  if (url.hostname === 'drive.google.com' && url.pathname === '/thumbnail') {
    return true;
  }
  if (url.hostname.endsWith('googleusercontent.com') && url.pathname.startsWith('/d/')) {
    return true;
  }
  return false;
}

function isGoogleFontRequest(url) {
  return (
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  );
}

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
          .filter((key) => !KEEP_CACHES.has(key))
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

  // Never cache raw uploaded spreadsheet assets
  if (url.pathname.toLowerCase().startsWith('/assets/aistudio')) {
    return;
  }

  // 1. Product images (/api/image + Google Drive thumbnails): cache-first with Drive ID fallback
  if (isCacheableImageRequest(url)) {
    const driveId = extractImageId(url);
    event.respondWith(
      (async () => {
        const cache = await caches.open(IMAGE_CACHE);
        const exact = await cache.match(request);
        if (exact) return exact;

        try {
          const response = await fetch(request);
          if (response && (response.ok || response.type === 'opaque')) {
            cache
              .put(request, response.clone())
              .then(() => trimImageCache(cache))
              .catch(() => undefined);
          }
          return response;
        } catch {
          const fallback = await findFallbackImageById(cache, driveId);
          if (fallback) return fallback;
          return new Response('', {
            status: 504,
            statusText: 'Offline Image Unavailable',
          });
        }
      })()
    );
    return;
  }

  // 2. Google Fonts: cache-first so Arabic typography renders cleanly offline
  if (isGoogleFontRequest(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(FONT_CACHE);
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const response = await fetch(request);
          if (response && (response.ok || response.type === 'opaque')) {
            cache.put(request, response.clone()).catch(() => undefined);
          }
          return response;
        } catch {
          return new Response('', {
            status: 504,
            statusText: 'Font Unavailable Offline',
          });
        }
      })()
    );
    return;
  }

  // 3. Always send other API calls and external URLs straight to network
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) {
    return;
  }

  // 4. App shell HTML navigation: network-first, falling back to cached app shell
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

  // 5. Same-origin static assets (JS/CSS/icons/manifest): stale-while-revalidate for instant offline open
  event.respondWith(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      const cached = await cache.match(request);
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            cache.put(request, response.clone()).catch(() => undefined);
          }
          return response;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkFetch);
        return cached;
      }

      const fresh = await networkFetch;
      if (fresh) return fresh;
      return new Response('', {
        status: 504,
        statusText: 'Gateway Timeout',
      });
    })()
  );
});
