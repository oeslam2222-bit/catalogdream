import { parseCatalogCsv, splitCatalogByImage } from '../lib/csv.ts';
import type { Product } from '../types/catalog.ts';
import { getSheetGid, getSheetId } from './env.ts';

const REVALIDATE_MS = 15_000;
const FORCE_REFRESH_COOLDOWN_MS = 5_000;
const FETCH_TIMEOUT_MS = 15_000;

export interface CatalogSnapshot {
  products: Product[];
  withoutImage: Product[];
  lastUpdated: string;
  fetchedAt: number;
  sheetKey: string;
}

// Optional warm-instance cache only; serverless cold starts always fetch live from Google Sheet.
let warmCache: CatalogSnapshot | null = null;
let inflightRefresh: Promise<CatalogSnapshot> | null = null;

export function clearWarmCache(): void {
  warmCache = null;
}

export async function fetchLiveCatalogFromSheet(): Promise<CatalogSnapshot> {
  const sheetId = getSheetId();
  const sheetGid = getSheetGid();

  if (!sheetId) {
    warmCache = null;
    throw new Error(
      'لم يتم ربط Google Sheet بعد. أضف SHEET_ID (و SHEET_GID اختيارياً) في متغيرات البيئة لتظهر البيانات مباشرة.'
    );
  }

  if (!/^[a-zA-Z0-9_-]{15,}$/.test(sheetId)) {
    warmCache = null;
    throw new Error('صيغة SHEET_ID غير صحيحة. انسخ المعرّف فقط بين /d/ و /edit من رابط الشيت.');
  }
  if (!/^\d+$/.test(sheetGid)) {
    warmCache = null;
    throw new Error('صيغة SHEET_GID غير صحيحة. يجب أن يكون رقماً (مثل 0).');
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

    if (response.status === 401 || response.status === 403) {
      throw new Error(
        'الشيت غير متاح للعامة. افتح مشاركة Google Sheet واجعلها «أي شخص لديه الرابط — عارض».'
      );
    }
    if (response.status === 404) {
      throw new Error('تعذر العثور على Google Sheet. تأكد من صحة SHEET_ID و SHEET_GID.');
    }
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
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('انتهت مهلة الاتصال بـ Google Sheets. حاول مرة أخرى.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function getCatalogWithRevalidation(
  forceRefresh = false
): Promise<{ cache: CatalogSnapshot; stale: boolean }> {
  const sheetId = getSheetId();
  const sheetGid = getSheetGid();
  if (!sheetId) {
    warmCache = null;
    throw new Error(
      'لم يتم ربط Google Sheet بعد. أضف SHEET_ID (و SHEET_GID اختيارياً) في متغيرات البيئة لتظهر البيانات مباشرة.'
    );
  }

  const currentSheetKey = `${sheetId}:${sheetGid}`;
  if (warmCache && warmCache.sheetKey !== currentSheetKey) {
    warmCache = null;
  }

  const now = Date.now();
  const ageMs = warmCache ? now - warmCache.fetchedAt : Infinity;
  const shouldUseCache =
    warmCache !== null &&
    (forceRefresh ? ageMs < FORCE_REFRESH_COOLDOWN_MS : ageMs < REVALIDATE_MS);

  if (shouldUseCache && warmCache) {
    return { cache: warmCache, stale: false };
  }

  if (!inflightRefresh) {
    inflightRefresh = fetchLiveCatalogFromSheet()
      .then((fresh) => {
        warmCache = fresh;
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
    if (warmCache && warmCache.sheetKey === currentSheetKey) {
      return { cache: warmCache, stale: true };
    }
    throw err;
  }
}

export function sanitizeArabicError(err: unknown): string {
  if (err instanceof Error && /[\u0600-\u06FF]/.test(err.message)) {
    return err.message;
  }
  return 'تعذر تحميل بيانات الكتالوج حالياً. يرجى المحاولة مرة أخرى.';
}

export async function getHealthStatus(): Promise<{
  ok: boolean;
  envConfigured: boolean;
  sheetReachable: boolean;
  productCount: number;
}> {
  const envConfigured = Boolean(getSheetId());
  if (!envConfigured) {
    return {
      ok: true,
      envConfigured: false,
      sheetReachable: false,
      productCount: 0,
    };
  }

  try {
    const { cache } = await getCatalogWithRevalidation(false);
    return {
      ok: true,
      envConfigured: true,
      sheetReachable: true,
      productCount: cache.products.length,
    };
  } catch {
    return {
      ok: false,
      envConfigured: true,
      sheetReachable: false,
      productCount: 0,
    };
  }
}
