import { parseCatalogCsv, parseCatalogJson, splitCatalogByImage } from '../lib/csv.ts';
import type { Product } from '../types/catalog.ts';
import {
  BUNDLED_CATALOG_UPDATED_AT,
  BUNDLED_VISIBLE_PRODUCTS,
  BUNDLED_WITHOUT_IMAGE,
} from './bundledCatalog.ts';
import { getCatalogSourceUrl, getSheetGid, getSheetId } from './env.ts';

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

export function hasBundledCatalog(): boolean {
  return BUNDLED_VISIBLE_PRODUCTS.length > 0;
}

export function getBundledCatalogSnapshot(): CatalogSnapshot {
  return {
    products: BUNDLED_VISIBLE_PRODUCTS,
    withoutImage: BUNDLED_WITHOUT_IMAGE,
    lastUpdated: BUNDLED_CATALOG_UPDATED_AT,
    fetchedAt: Date.now(),
    sheetKey: 'bundled:default',
  };
}

/** Cache key for the active live data source: the sheet when configured, else the published app URL. */
export function getCatalogSourceKey(): string {
  const sheetId = getSheetId();
  if (sheetId) return `${sheetId}:${getSheetGid()}`;
  const remote = getCatalogSourceUrl();
  return remote ? `remote:${remote}` : '';
}

async function fetchPublishedCatalogPayload(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      cache: 'no-store',
      redirect: 'follow',
    });
    if (!response.ok) {
      throw new Error(`فشل جلب البيانات من الكتالوج المنشور (رمز ${response.status}).`);
    }
    return (await response.json()) as unknown;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('انتهت مهلة الاتصال بمصدر بيانات الكتالوج. حاول مرة أخرى.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** Reads the catalog from the published deployment (`CATALOG_SOURCE_URL`) when SHEET_ID is unset. */
export async function fetchLiveCatalogFromRemote(): Promise<CatalogSnapshot> {
  const sourceUrl = getCatalogSourceUrl();
  if (!sourceUrl) {
    throw new Error(
      'لم يتم ربط مصدر بيانات الكتالوج بعد. أضف SHEET_ID أو CATALOG_SOURCE_URL في متغيرات البيئة.'
    );
  }

  const payload = await fetchPublishedCatalogPayload(`${sourceUrl}/api/catalog`);
  const allProducts = parseCatalogJson(payload);
  const { visible, withoutImage } = splitCatalogByImage(allProducts);

  if (visible.length === 0) {
    throw new Error('لم يتم العثور على أصناف تحتوي على صور صالحة من Google Drive.');
  }

  const lastUpdated =
    payload &&
    typeof payload === 'object' &&
    typeof (payload as { lastUpdated?: unknown }).lastUpdated === 'string'
      ? ((payload as { lastUpdated: string }).lastUpdated)
      : new Date().toISOString();

  return {
    products: visible,
    withoutImage,
    lastUpdated,
    fetchedAt: Date.now(),
    sheetKey: `remote:${sourceUrl}`,
  };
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
      throw new Error(
        `تم قراءة ${allProducts.length} صنف من الشيت، لكن لم يتم العثور على روابط صور صالحة من Google Drive في عمود «رابط الصورة المباشر» أو «لينك الصورة». تأكد من رقم SHEET_GID وصحة الروابط.`
      );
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

export async function inspectGoogleSheet(
  sheetId: string,
  sheetGid: string
): Promise<{
  totalRows: number;
  withImageCount: number;
  withoutImageCount: number;
  groupCount: number;
  sampleNames: string[];
}> {
  if (!/^[a-zA-Z0-9_-]{15,}$/.test(sheetId)) {
    throw new Error('صيغة SHEET_ID غير صحيحة. انسخ المعرّف فقط بين /d/ و /edit من رابط الشيت.');
  }
  if (!/^\d+$/.test(sheetGid)) {
    throw new Error('صيغة SHEET_GID غير صحيحة. يجب أن يكون رقماً (مثل 0).');
  }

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
      throw new Error('تعذر العثور على Google Sheet. تأكد من صحة رابط الشيت ورقم الورقة (gid).');
    }
    if (!response.ok) {
      throw new Error(`فشل جلب البيانات من Google Sheets (رمز ${response.status}).`);
    }

    const contentType = response.headers.get('content-type');
    const csvText = await response.text();
    const allProducts = parseCatalogCsv(csvText, contentType);
    const { visible, withoutImage } = splitCatalogByImage(allProducts);
    const groups = new Set(visible.map((p) => p.group || 'عام'));

    return {
      totalRows: allProducts.length,
      withImageCount: visible.length,
      withoutImageCount: withoutImage.length,
      groupCount: groups.size,
      sampleNames: visible.slice(0, 3).map((p) => p.displayName || p.name),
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

export async function fetchLiveCatalog(): Promise<CatalogSnapshot> {
  return getSheetId() ? fetchLiveCatalogFromSheet() : fetchLiveCatalogFromRemote();
}

export async function getCatalogWithRevalidation(
  forceRefresh = false
): Promise<{ cache: CatalogSnapshot; stale: boolean }> {
  const currentSheetKey = getCatalogSourceKey();
  if (!currentSheetKey) {
    warmCache = null;
    if (hasBundledCatalog()) {
      return { cache: getBundledCatalogSnapshot(), stale: false };
    }
    throw new Error(
      'لم يتم ربط مصدر بيانات الكتالوج بعد. أضف SHEET_ID أو CATALOG_SOURCE_URL في متغيرات البيئة لتظهر البيانات مباشرة.'
    );
  }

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
    inflightRefresh = fetchLiveCatalog()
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
  const envConfigured = Boolean(getCatalogSourceKey());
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
