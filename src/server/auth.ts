import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { getAccessCode } from './env.ts';
import { isHttpsRequest } from './http.ts';

export const COOKIE_NAME = 'catalog_session';
export const SESSION_MAX_AGE_SEC = 30 * 24 * 60 * 60; // 30 days

// Random per-instance fallback used only if neither COOKIE_SECRET nor ACCESS_CODE is set.
const EPHEMERAL_FALLBACK = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const explicit = process.env.COOKIE_SECRET?.trim();
  if (explicit) return explicit;
  const code = getAccessCode();
  if (code) {
    // Derive a deterministic signing key from ACCESS_CODE so sessions survive serverless cold starts.
    return crypto.createHash('sha256').update(`dream-catalog-session:${code}`, 'utf8').digest('hex');
  }
  return EPHEMERAL_FALLBACK;
}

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

export function isAuthRateLimited(ip: string): boolean {
  return checkRateLimit(authAttempts, ip, 12);
}

export function isApiRateLimited(ip: string): boolean {
  return checkRateLimit(apiRequests, ip, 90);
}

function sha256(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

export function constantTimeEquals(a: string, b: string): boolean {
  return crypto.timingSafeEqual(sha256(a), sha256(b));
}

export function signSessionToken(expUnixSec: number): string {
  const payload = String(expUnixSec);
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!/^\d+$/.test(payload) || !sig) return false;
  const exp = Number.parseInt(payload, 10);
  if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) return false;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expectedBuf);
}

export function parseCookies(header: string | undefined): Record<string, string> {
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

export function isRequestAuthenticated(req: IncomingMessage): boolean {
  if (!getAccessCode()) return true;
  const cookies = parseCookies(req.headers.cookie);
  return verifySessionToken(cookies[COOKIE_NAME]);
}

export function isSameOriginOrCustomHeader(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (origin) {
    try {
      const originHost = new URL(origin).host;
      const forwardedHost = req.headers['x-forwarded-host'];
      const hostHeader =
        (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) ||
        req.headers.host ||
        '';
      return Boolean(hostHeader && originHost === hostHeader.split(',')[0].trim());
    } catch {
      return false;
    }
  }
  const contentType = req.headers['content-type'];
  return Boolean(
    req.headers['x-requested-with'] ||
      (typeof contentType === 'string' && contentType.includes('application/json'))
  );
}

export function buildCookieHeader(req: IncomingMessage, value: string, maxAgeSec: number): string {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(value)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
  ];

  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}
