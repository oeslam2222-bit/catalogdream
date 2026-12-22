import type { IncomingMessage, ServerResponse } from 'node:http';
import { findExactCodeOrModelMatch } from '../lib/search.ts';
import type {
  CatalogResponse,
  NoImageMatch,
  PublicConfigResponse,
} from '../types/catalog.ts';
import {
  SESSION_MAX_AGE_SEC,
  buildCookieHeader,
  constantTimeEquals,
  isApiRateLimited,
  isAuthRateLimited,
  isRequestAuthenticated,
  isSameOriginOrCustomHeader,
  signSessionToken,
} from './auth.ts';
import {
  clearWarmCache,
  getCatalogWithRevalidation,
  getHealthStatus,
  sanitizeArabicError,
} from './catalogService.ts';
import {
  getAccessCode,
  getCatalogSourceUrl,
  getCompanyName,
  getSheetId,
  isCatalogConfigured,
} from './env.ts';
import {
  applySecurityHeaders,
  getClientIp,
  getQueryParam,
  readJsonBody,
  sendJson,
} from './http.ts';

export function handleConfig(
  req: IncomingMessage,
  res: ServerResponse,
  hasLogo: boolean
): void {
  applySecurityHeaders(req, res);
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'طريقة الطلب غير مدعومة.' });
    return;
  }

  const payload: PublicConfigResponse = {
    companyName: getCompanyName(),
    requiresAccessCode: Boolean(getAccessCode()),
    authenticated: isRequestAuthenticated(req),
    hasLogo,
    sheetConfigured: isCatalogConfigured(),
  };
  sendJson(res, 200, payload, 'no-store');
}

export async function handleHealth(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  applySecurityHeaders(req, res);
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'طريقة الطلب غير مدعومة.' });
    return;
  }

  const status = await getHealthStatus();
  sendJson(res, 200, status, 'no-store');
}

export async function handleAuthVerify(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  applySecurityHeaders(req, res);
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'طريقة الطلب غير مدعومة.' });
    return;
  }
  if (!isSameOriginOrCustomHeader(req)) {
    sendJson(res, 403, { error: 'طلب غير مسموح.' });
    return;
  }

  const expectedCode = getAccessCode();
  if (!expectedCode) {
    sendJson(res, 200, { ok: true }, 'no-store');
    return;
  }

  const ip = getClientIp(req);
  if (isAuthRateLimited(ip)) {
    sendJson(res, 429, {
      error: 'تم تجاوز عدد المحاولات المسموح. يرجى الانتظار دقيقة ثم المحاولة مرة أخرى.',
    });
    return;
  }

  let body: Record<string, unknown> = {};
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 413, { error: 'حجم الطلب غير مسموح.' });
    return;
  }

  const submitted = typeof body.code === 'string' ? body.code.trim() : '';
  if (!submitted || submitted.length > 128 || !constantTimeEquals(submitted, expectedCode)) {
    sendJson(res, 401, { error: 'كود الدخول غير صحيح. حاول مرة أخرى.' });
    return;
  }

  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SEC;
  const token = signSessionToken(exp);
  res.setHeader('Set-Cookie', buildCookieHeader(req, token, SESSION_MAX_AGE_SEC));
  sendJson(res, 200, { ok: true }, 'no-store');
}

export function handleAuthLogout(
  req: IncomingMessage,
  res: ServerResponse
): void {
  applySecurityHeaders(req, res);
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'طريقة الطلب غير مدعومة.' });
    return;
  }
  if (!isSameOriginOrCustomHeader(req)) {
    sendJson(res, 403, { error: 'طلب غير مسموح.' });
    return;
  }

  res.setHeader('Set-Cookie', buildCookieHeader(req, '', 0));
  sendJson(res, 200, { ok: true }, 'no-store');
}

export async function handleCatalog(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  applySecurityHeaders(req, res);
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'طريقة الطلب غير مدعومة.' });
    return;
  }
  if (!isRequestAuthenticated(req)) {
    sendJson(res, 401, { error: 'يتطلب إدخال كود الدخول أولاً.' });
    return;
  }
  if (isApiRateLimited(getClientIp(req))) {
    sendJson(res, 429, {
      error: 'تم إرسال طلبات كثيرة جداً. يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.',
    });
    return;
  }

  if (!isCatalogConfigured()) {
    clearWarmCache();
    const response: CatalogResponse = {
      companyName: getCompanyName(),
      lastUpdated: '',
      products: [],
      unconfigured: true,
    };
    sendJson(res, 200, response, 'private, no-store');
    return;
  }

  const forceRefresh = getQueryParam(req, 'refresh') === '1';

  try {
    const { cache, stale } = await getCatalogWithRevalidation(forceRefresh);
    const response: CatalogResponse = {
      companyName: getCompanyName(),
      lastUpdated: cache.lastUpdated,
      products: cache.products,
      stale,
    };
    sendJson(res, 200, response, 'private, no-store');
  } catch (err) {
    sendJson(res, 503, { error: sanitizeArabicError(err) }, 'private, no-store');
  }
}

const IMAGE_ID_RE = /^[a-zA-Z0-9_-]{10,}$/;
const IMAGE_SIZES = new Set(['400', '800', '1000', '1600']);
const IMAGE_FETCH_TIMEOUT_MS = 12_000;
const IMAGE_MAX_BYTES = 8 * 1024 * 1024;

/** Streams a public Google Drive thumbnail through our own origin (used for direct PDF export). */
export async function handleImage(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  applySecurityHeaders(req, res);
  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.end();
    return;
  }

  const id = getQueryParam(req, 'id');
  const sizeRaw = getQueryParam(req, 'sz');
  const size = IMAGE_SIZES.has(sizeRaw) ? sizeRaw : '800';
  if (!IMAGE_ID_RE.test(id)) {
    res.statusCode = 400;
    res.end();
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), IMAGE_FETCH_TIMEOUT_MS);
  try {
    const upstream = await fetch(
      `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${size}`,
      {
        signal: controller.signal,
        redirect: 'follow',
        headers: { Accept: 'image/*' },
      }
    );
    const contentType = upstream.headers.get('content-type') || '';
    const contentLength = Number(upstream.headers.get('content-length') || '0');
    if (
      !upstream.ok ||
      !contentType.startsWith('image/') ||
      contentLength > IMAGE_MAX_BYTES
    ) {
      res.statusCode = 404;
      res.end();
      return;
    }
    const bytes = Buffer.from(await upstream.arrayBuffer());
    if (bytes.length === 0 || bytes.length > IMAGE_MAX_BYTES) {
      res.statusCode = 413;
      res.end();
      return;
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', String(bytes.length));
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.end(bytes);
  } catch {
    res.statusCode = 502;
    res.end();
  } finally {
    clearTimeout(timer);
  }
}

export async function handleCatalogLookup(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  applySecurityHeaders(req, res);
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'طريقة الطلب غير مدعومة.' });
    return;
  }
  if (!isRequestAuthenticated(req)) {
    sendJson(res, 401, { error: 'يتطلب إدخال كود الدخول أولاً.' });
    return;
  }
  if (isApiRateLimited(getClientIp(req))) {
    sendJson(res, 429, { error: 'تم إرسال طلبات كثيرة جداً.' });
    return;
  }

  const q = getQueryParam(req, 'q').slice(0, 64);
  if (!q || !isCatalogConfigured()) {
    sendJson(res, 200, { match: null }, 'private, no-store');
    return;
  }

  // When reading from the published deployment, forward the lookup there.
  if (!getSheetId()) {
    try {
      const upstream = await fetch(
        `${getCatalogSourceUrl()}/api/catalog/lookup?q=${encodeURIComponent(q)}`,
        { headers: { Accept: 'application/json' }, cache: 'no-store' }
      );
      if (upstream.ok) {
        const data = (await upstream.json()) as { match?: NoImageMatch | null };
        sendJson(res, 200, { match: data.match ?? null }, 'private, no-store');
        return;
      }
    } catch {
      // Fall through to an empty result
    }
    sendJson(res, 200, { match: null }, 'private, no-store');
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
    sendJson(res, 200, { match }, 'private, no-store');
  } catch {
    sendJson(res, 200, { match: null }, 'private, no-store');
  }
}
