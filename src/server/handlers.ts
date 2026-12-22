import type { IncomingMessage, ServerResponse } from 'node:http';
import { findExactCodeOrModelMatch } from '../lib/search.ts';
import { parseGoogleSheetInput } from '../lib/sheetUrl.ts';
import type {
  AdminSheetTestResponse,
  CatalogResponse,
  NoImageMatch,
  PublicConfigResponse,
} from '../types/catalog.ts';
import {
  ADMIN_SESSION_MAX_AGE_SEC,
  SESSION_MAX_AGE_SEC,
  buildAdminCookieHeader,
  buildCookieHeader,
  constantTimeEquals,
  isAdminAuthRateLimited,
  isAdminAuthenticated,
  isApiRateLimited,
  isAuthRateLimited,
  isRequestAuthenticated,
  isSameOriginOrCustomHeader,
  signAdminSessionToken,
  signSessionToken,
} from './auth.ts';
import {
  clearWarmCache,
  getCatalogWithRevalidation,
  getHealthStatus,
  hasBundledCatalog,
  inspectGoogleSheet,
  sanitizeArabicError,
} from './catalogService.ts';
import {
  getAccessCode,
  getAdminPassword,
  getCatalogSourceUrl,
  getCompanyName,
  getSheetId,
  isAdminPasswordConfigured,
  isCatalogConfigured,
  setRuntimeSheetOverride,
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
    sheetConfigured: isCatalogConfigured() || hasBundledCatalog(),
    adminConfigured: isAdminPasswordConfigured(),
    adminAuthenticated: isAdminAuthenticated(req),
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

  if (!isCatalogConfigured() && !hasBundledCatalog()) {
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
  if (!q || (!isCatalogConfigured() && !hasBundledCatalog())) {
    sendJson(res, 200, { match: null }, 'private, no-store');
    return;
  }

  // When reading from a published deployment (CATALOG_SOURCE_URL), forward the lookup there.
  const catalogSourceUrl = getCatalogSourceUrl();
  if (!getSheetId() && catalogSourceUrl) {
    try {
      const upstream = await fetch(
        `${catalogSourceUrl}/api/catalog/lookup?q=${encodeURIComponent(q)}`,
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

export async function handleAdminVerify(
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

  const expectedPassword = getAdminPassword();
  if (!expectedPassword) {
    sendJson(res, 503, {
      error:
        'لم يتم ضبط كلمة سر الإدارة بعد. أضف ADMIN_PASSWORD في إعدادات السيرفر السرية (Secrets / Vercel) ثم أعد المحاولة.',
    });
    return;
  }

  const ip = getClientIp(req);
  if (isAdminAuthRateLimited(ip)) {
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

  const submitted = typeof body.password === 'string' ? body.password.trim() : '';
  if (!submitted || submitted.length > 128 || !constantTimeEquals(submitted, expectedPassword)) {
    sendJson(res, 401, { error: 'كلمة السر غير صحيحة.' });
    return;
  }

  const exp = Math.floor(Date.now() / 1000) + ADMIN_SESSION_MAX_AGE_SEC;
  const token = signAdminSessionToken(exp);
  res.setHeader('Set-Cookie', buildAdminCookieHeader(req, token, ADMIN_SESSION_MAX_AGE_SEC));
  sendJson(res, 200, { ok: true }, 'no-store');
}

export function handleAdminLogout(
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

  res.setHeader('Set-Cookie', buildAdminCookieHeader(req, '', 0));
  sendJson(res, 200, { ok: true }, 'no-store');
}

export async function handleAdminTestSheet(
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
  if (!isAdminAuthenticated(req)) {
    sendJson(res, 401, { error: 'يلزم إدخال كلمة سر الإدارة أولاً.' });
    return;
  }
  if (isApiRateLimited(getClientIp(req))) {
    sendJson(res, 429, { error: 'تم إرسال طلبات كثيرة جداً. يرجى الانتظار قليلاً.' });
    return;
  }

  let body: Record<string, unknown> = {};
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 413, { error: 'حجم الطلب غير مسموح.' });
    return;
  }

  const rawUrlOrId = typeof body.sheetUrl === 'string' ? body.sheetUrl : '';
  const rawGid = typeof body.sheetGid === 'string' ? body.sheetGid : '';
  const parsed = parseGoogleSheetInput(rawUrlOrId, rawGid);
  if (!parsed.ok) {
    sendJson(res, 400, { ok: false, error: parsed.error });
    return;
  }

  try {
    const summary = await inspectGoogleSheet(parsed.value.sheetId, parsed.value.sheetGid);
    const payload: AdminSheetTestResponse = {
      ok: summary.withImageCount > 0,
      sheetId: parsed.value.sheetId,
      sheetGid: parsed.value.sheetGid,
      ...summary,
      error:
        summary.withImageCount === 0
          ? `تم قراءة ${summary.totalRows} صنف، لكن لا توجد روابط صور صالحة من Google Drive في عمود «رابط الصورة المباشر» أو «لينك الصورة». تأكد من رقم الورقة (gid) وصحة الروابط.`
          : undefined,
    };
    sendJson(res, 200, payload, 'no-store');
  } catch (err) {
    sendJson(res, 422, {
      ok: false,
      sheetId: parsed.value.sheetId,
      sheetGid: parsed.value.sheetGid,
      error: sanitizeArabicError(err),
    });
  }
}

export async function handleAdminSaveSheet(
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
  if (!isAdminAuthenticated(req)) {
    sendJson(res, 401, { error: 'يلزم إدخال كلمة سر الإدارة أولاً.' });
    return;
  }
  if (isApiRateLimited(getClientIp(req))) {
    sendJson(res, 429, { error: 'تم إرسال طلبات كثيرة جداً. يرجى الانتظار قليلاً.' });
    return;
  }

  let body: Record<string, unknown> = {};
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 413, { error: 'حجم الطلب غير مسموح.' });
    return;
  }

  const rawUrlOrId = typeof body.sheetUrl === 'string' ? body.sheetUrl : '';
  const rawGid = typeof body.sheetGid === 'string' ? body.sheetGid : '';
  const parsed = parseGoogleSheetInput(rawUrlOrId, rawGid);
  if (!parsed.ok) {
    sendJson(res, 400, { ok: false, error: parsed.error });
    return;
  }

  try {
    const summary = await inspectGoogleSheet(parsed.value.sheetId, parsed.value.sheetGid);
    if (summary.withImageCount === 0) {
      sendJson(res, 422, {
        ok: false,
        error: `تم قراءة ${summary.totalRows} صنف، لكن لا توجد روابط صور صالحة من Google Drive. لم يتم حفظ الرابط.`,
      });
      return;
    }

    setRuntimeSheetOverride(parsed.value.sheetId, parsed.value.sheetGid);
    clearWarmCache();

    sendJson(
      res,
      200,
      {
        ok: true,
        sheetId: parsed.value.sheetId,
        sheetGid: parsed.value.sheetGid,
        productCount: summary.withImageCount,
        groupCount: summary.groupCount,
        requiresEnvSyncForColdStart: Boolean(process.env.VERCEL),
      },
      'no-store'
    );
  } catch (err) {
    sendJson(res, 422, {
      ok: false,
      error: sanitizeArabicError(err),
    });
  }
}
