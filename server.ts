import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { parseCatalogCsv, splitCatalogByImage } from './src/lib/csv.ts';
import { findExactCodeOrModelMatch } from './src/lib/search.ts';
import type {
  CatalogResponse,
  NoImageMatch,
  Product,
  PublicConfigResponse,
} from './src/types/catalog.ts';

const PORT = Number(process.env.PORT || 3000);
const REVALIDATE_MS = 15_000;
const FORCE_REFRESH_COOLDOWN_MS = 5_000;
const FETCH_TIMEOUT_MS = 15_000;
const COOKIE_NAME = 'catalog_session';
const SESSION_MAX_AGE_SEC = 30 * 24 * 60 * 60; // 30 days

// Server-only secrets — never sent to browser.
const COOKIE_SECRET =
  process.env.COOKIE_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const getSheetId = () => (process.env.SHEET_ID ?? '').trim();
const getSheetGid = () => (process.env.SHEET_GID ?? '0').trim() || '0';
const getAccessCode = () => (process.env.ACCESS_CODE ?? '').trim();
const getCompanyName = () =>
  (process.env.NEXT_PUBLIC_COMPANY_NAME ||
    process.env.VITE_COMPANY_NAME ||
    'شركة دريم للتجارة والتوزيع').trim();

// Path to optional brand logo placed at /public/logo.svg
const LOGO_SVG_PATH = path.resolve(process.cwd(), 'public/logo.svg');
const hasBrandLogo = () => fs.existsSync(LOGO_SVG_PATH);

// In-memory catalog cache (never stores an empty catalog, and never falls back to static files).
// `products` holds ONLY products with a valid Google Drive file ID.
interface CatalogCache {
  products: Product[];
  withoutImage: Product[];
  lastUpdated: string;
  fetchedAt: number;
  sheetKey: string;
}

let catalogCache: CatalogCache | null = null;
let inflightRefresh: Promise<CatalogCache> | null = null;

// Simple in-memory rate limit maps per IP.
const authAttempts = new Map<string, { count: number; resetAt: number }>();
const apiRequests = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(
  store: Map<string, { count: number; resetAt: number }>,
  ip: string,
  maxRequests: number,
  windowMs = 60_000
): boolean {
  const now = Date.now();
  if (store.size > 1000) {
    for (const [key, val] of store) {
      if (now > val.resetAt) store.delete(key);
    }
  }
  const entry = store.get(ip);
  if (!entry || now > entry.resetAt) {
    store.set(ip, { count: 1, resetAt: now + windowMs });
    return false;
  }
  entry.count += 1;
  return entry.count > maxRequests;
}

function isRateLimited(ip: string): boolean {
  return checkRateLimit(authAttempts, ip, 12);
}

function isApiRateLimited(ip: string): boolean {
  return checkRateLimit(apiRequests, ip, 90);
}

function sha256(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function constantTimeEquals(a: string, b: string): boolean {
  const ba = sha256(a);
  const bb = sha256(b);
  return crypto.timingSafeEqual(ba, bb);
}

function signToken(expUnixSec: number): string {
  const payload = String(expUnixSec);
  const sig = crypto
    .createHmac('sha256', COOKIE_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!/^\d+$/.test(payload) || !sig) return false;
  const exp = Number.parseInt(payload, 10);
  if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) return false;

  const expectedSig = crypto
    .createHmac('sha256', COOKIE_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expectedBuf);
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

function isRequestAuthenticated(req: Request): boolean {
  if (!getAccessCode()) return true;
  const cookies = parseCookies(req.headers.cookie);
  return verifyToken(cookies[COOKIE_NAME]);
}

function isSameOriginOrCustomHeader(req: Request): boolean {
  const origin = req.headers.origin;
  if (origin) {
    try {
      const originHost = new URL(origin).host;
      const hostHeader =
        (Array.isArray(req.headers['x-forwarded-host'])
          ? req.headers['x-forwarded-host'][0]
          : req.headers['x-forwarded-host']) ||
        req.headers.host ||
        '';
      return Boolean(hostHeader && originHost === hostHeader.split(',')[0].trim());
    } catch {
      return false;
    }
  }
  return Boolean(req.headers['x-requested-with'] || req.headers['content-type']?.includes('application/json'));
}

function buildCookieHeader(req: Request, value: string, maxAgeSec: number): string {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    process.env.NODE_ENV === 'production';

  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(value)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
  ];

  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

async function fetchFreshCatalog(): Promise<CatalogCache> {
  const sheetId = getSheetId();
  const sheetGid = getSheetGid();

  if (!sheetId) {
    catalogCache = null;
    throw new Error(
      'لم يتم ربط Google Sheet بعد. أضف SHEET_ID (و SHEET_GID اختيارياً) في متغيرات البيئة (Secrets) لتظهر البيانات مباشرة.'
    );
  }

  if (!/^[a-zA-Z0-9_-]{15,}$/.test(sheetId)) {
    catalogCache = null;
    throw new Error('صيغة SHEET_ID غير صحيحة.');
  }
  if (!/^\d+$/.test(sheetGid)) {
    catalogCache = null;
    throw new Error('صيغة SHEET_GID غير صحيحة.');
  }

  const sheetKey = `${sheetId}:${sheetGid}`;
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
    sheetId
  )}/export?format=csv&gid=${encodeURIComponent(sheetGid)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'text/csv,text/plain;q=0.9,*/*;q=0.1',
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
      redirect: 'follow',
    });

    if (!response.ok) {
      throw new Error(`فشل جلب البيانات من Google Sheets (رمز ${response.status}).`);
    }

    const contentType = response.headers.get('content-type');
    const csvText = await response.text();
    const allProducts = parseCatalogCsv(csvText, contentType);
    const { visible, withoutImage } = splitCatalogByImage(allProducts);

    if (visible.length === 0) {
      throw new Error('لم يتم العثور على أصناف تحتوي على صور صالحة من Google Drive.');
    }

    return {
      products: visible,
      withoutImage,
      lastUpdated: new Date().toISOString(),
      fetchedAt: Date.now(),
      sheetKey,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function getCatalogWithRevalidation(forceRefresh = false): Promise<{
  cache: CatalogCache;
  stale: boolean;
}> {
  const sheetId = getSheetId();
  const sheetGid = getSheetGid();
  if (!sheetId) {
    catalogCache = null;
    throw new Error(
      'لم يتم ربط Google Sheet بعد. أضف SHEET_ID (و SHEET_GID اختيارياً) في متغيرات البيئة (Secrets) لتظهر البيانات مباشرة.'
    );
  }

  const currentSheetKey = `${sheetId}:${sheetGid}`;
  if (catalogCache && catalogCache.sheetKey !== currentSheetKey) {
    catalogCache = null;
  }

  const now = Date.now();
  const ageMs = catalogCache ? now - catalogCache.fetchedAt : Infinity;
  const shouldUseCache =
    catalogCache !== null &&
    (forceRefresh ? ageMs < FORCE_REFRESH_COOLDOWN_MS : ageMs < REVALIDATE_MS);

  if (shouldUseCache && catalogCache) {
    return { cache: catalogCache, stale: false };
  }

  if (!inflightRefresh) {
    inflightRefresh = fetchFreshCatalog()
      .then((fresh) => {
        catalogCache = fresh;
        return fresh;
      })
      .finally(() => {
        inflightRefresh = null;
      });
  }

  try {
    const fresh = await inflightRefresh;
    return { cache: fresh, stale: false };
  } catch (err) {
    // Keep serving last good cached version ONLY for transient Google Sheets errors when SHEET_ID is valid.
    if (catalogCache && catalogCache.sheetKey === currentSheetKey) {
      console.error('[catalog] Refresh failed, serving last good cache:', err);
      return { cache: catalogCache, stale: true };
    }
    throw err;
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  // Global security & noindex headers
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (
      req.secure ||
      req.headers['x-forwarded-proto'] === 'https' ||
      process.env.NODE_ENV === 'production'
    ) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Never serve raw uploaded spreadsheet assets over HTTP
  app.use((req: Request, res: Response, next: NextFunction) => {
    let decodedPath = req.path;
    try {
      decodedPath = decodeURIComponent(req.path);
    } catch {
      decodedPath = req.path;
    }
    const normalized = path.posix.normalize(decodedPath).toLowerCase();
    if (normalized.startsWith('/assets/aistudio')) {
      res.status(404).end();
      return;
    }
    // Block dev-only image review routes in production
    if (
      process.env.NODE_ENV === 'production' &&
      (normalized === '/dev' ||
        normalized.startsWith('/dev/') ||
        normalized.startsWith('/api/dev/'))
    ) {
      res.status(404).end();
      return;
    }
    next();
  });

  // Prevent browser 404 errors on /favicon.ico
  app.get('/favicon.ico', (_req: Request, res: Response) => {
    const iconPath = path.resolve(process.cwd(), 'public/icon.svg');
    if (fs.existsSync(iconPath)) {
      res.type('image/svg+xml');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(iconPath);
      return;
    }
    res.status(204).end();
  });

  // Public bootstrap config — NEVER exposes SHEET_ID, SHEET_GID, or ACCESS_CODE.
  app.get('/api/config', (req: Request, res: Response) => {
    const requiresAccessCode = Boolean(getAccessCode());
    const payload: PublicConfigResponse = {
      companyName: getCompanyName(),
      requiresAccessCode,
      authenticated: isRequestAuthenticated(req),
      hasLogo: hasBrandLogo(),
      sheetConfigured: Boolean(getSheetId()),
    };
    res.setHeader('Cache-Control', 'no-store');
    res.json(payload);
  });

  // Server-side ACCESS_CODE verification setting a 30-day signed HttpOnly cookie.
  app.post('/api/auth/verify', (req: Request, res: Response) => {
    if (!isSameOriginOrCustomHeader(req)) {
      res.status(403).json({ error: 'طلب غير مسموح.' });
      return;
    }

    const expectedCode = getAccessCode();
    if (!expectedCode) {
      res.json({ ok: true });
      return;
    }

    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(ip)) {
      res.status(429).json({
        error: 'تم تجاوز عدد المحاولات المسموح. يرجى الانتظار دقيقة ثم المحاولة مرة أخرى.',
      });
      return;
    }

    const submitted = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!submitted || submitted.length > 128 || !constantTimeEquals(submitted, expectedCode)) {
      res.status(401).json({ error: 'كود الدخول غير صحيح. حاول مرة أخرى.' });
      return;
    }

    const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SEC;
    const token = signToken(exp);
    res.setHeader('Set-Cookie', buildCookieHeader(req, token, SESSION_MAX_AGE_SEC));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    if (!isSameOriginOrCustomHeader(req)) {
      res.status(403).json({ error: 'طلب غير مسموح.' });
      return;
    }
    res.setHeader('Set-Cookie', buildCookieHeader(req, '', 0));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
  });

  // Protected catalog endpoint — product data never leaves the server before ACCESS_CODE passes.
  app.get('/api/catalog', async (req: Request, res: Response) => {
    if (!isRequestAuthenticated(req)) {
      res.status(401).json({ error: 'يتطلب إدخال كود الدخول أولاً.' });
      return;
    }

    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (isApiRateLimited(ip)) {
      res.status(429).json({
        error: 'تم إرسال طلبات كثيرة جداً. يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.',
      });
      return;
    }

    if (!getSheetId()) {
      catalogCache = null;
      const response: CatalogResponse = {
        companyName: getCompanyName(),
        lastUpdated: '',
        products: [],
        unconfigured: true,
      };
      res.setHeader('Cache-Control', 'private, no-store');
      res.json(response);
      return;
    }

    const forceRefresh = req.query.refresh === '1';

    try {
      const { cache, stale } = await getCatalogWithRevalidation(forceRefresh);
      const response: CatalogResponse = {
        companyName: getCompanyName(),
        lastUpdated: cache.lastUpdated,
        products: cache.products,
        stale,
      };
      res.setHeader('Cache-Control', 'private, no-store');
      res.json(response);
    } catch (err) {
      console.error('[catalog] Failed to load catalog:', err);
      const isSafeArabicError =
        err instanceof Error && /[\u0600-\u06FF]/.test(err.message);
      const message = isSafeArabicError
        ? err.message
        : 'تعذر تحميل بيانات الكتالوج حالياً. يرجى المحاولة مرة أخرى.';
      res.setHeader('Cache-Control', 'private, no-store');
      res.status(503).json({ error: message });
    }
  });

  // Optional exact code/model lookup for products without an image (never included in catalog grid or PDF).
  app.get('/api/catalog/lookup', async (req: Request, res: Response) => {
    if (!isRequestAuthenticated(req)) {
      res.status(401).json({ error: 'يتطلب إدخال كود الدخول أولاً.' });
      return;
    }

    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (isApiRateLimited(ip)) {
      res.status(429).json({ error: 'تم إرسال طلبات كثيرة جداً.' });
      return;
    }

    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 64) : '';
    if (!q) {
      res.json({ match: null });
      return;
    }

    try {
      const { cache } = await getCatalogWithRevalidation(false);
      const found = findExactCodeOrModelMatch(cache.withoutImage, q);
      const match: NoImageMatch | null = found
        ? {
            code: found.code,
            name: found.name,
            displayName: found.displayName,
            model: found.model,
            price: found.price,
          }
        : null;
      res.setHeader('Cache-Control', 'private, no-store');
      res.json({ match });
    } catch {
      res.json({ match: null });
    }
  });

  // Dev-only endpoint for /dev/images visual crop audit (strictly blocked in production).
  app.get('/api/dev/images', async (_req: Request, res: Response) => {
    if (process.env.NODE_ENV === 'production') {
      res.status(404).end();
      return;
    }
    try {
      if (getSheetId()) {
        const { cache } = await getCatalogWithRevalidation(false);
        res.setHeader('Cache-Control', 'no-store');
        res.json({ products: cache.products });
        return;
      }
      const devCsvPath = path.resolve(
        process.cwd(),
        'public/assets/aistudio/____________________1fcad097'
      );
      if (fs.existsSync(devCsvPath)) {
        const csvText = await fs.promises.readFile(devCsvPath, 'utf8');
        const allProducts = parseCatalogCsv(csvText, 'text/csv');
        const { visible } = splitCatalogByImage(allProducts);
        res.setHeader('Cache-Control', 'no-store');
        res.json({ products: visible });
        return;
      }
      res.json({ products: [] });
    } catch {
      res.status(500).json({ error: 'تعذر قراءة الصور في وضع التطوير.' });
    }
  });

  // Ensure service worker is never cached aggressively by browsers
  app.get('/sw.js', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    next();
  });

  // Dev vs Production frontend serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Catalog server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
