import Papa from 'papaparse';
import type { Product } from '../types/catalog.ts';
import { extractDriveFileId } from './drive.ts';
import { extractModelFromName } from './model.ts';
import { cleanText, normalizeArabic, parsePriceValue } from './text.ts';

const REQUIRED_HEADERS = {
  code: normalizeArabic('الكود'),
  name: normalizeArabic('اسم الصنف'),
  family: normalizeArabic('العائلة'),
  group: normalizeArabic('المجموعة'),
  price: normalizeArabic('سعر البيع'),
} as const;

const DIRECT_IMAGE_HEADER = normalizeArabic('رابط الصورة المباشر');
const IMAGE_HEADER = normalizeArabic('لينك الصورة');

export function looksLikeHtmlResponse(body: string, contentType?: string | null): boolean {
  if (contentType && contentType.toLowerCase().includes('text/html')) {
    return true;
  }
  const head = body.replace(/^\uFEFF/, '').trimStart().slice(0, 200).toLowerCase();
  return (
    head.startsWith('<!doctype html') ||
    head.startsWith('<html') ||
    head.startsWith('<head') ||
    head.startsWith('<body') ||
    head.startsWith('<script')
  );
}

/**
 * Parses a Google Sheet CSV export using papaparse.
 * - Matches columns strictly by header name (never by position)
 * - Accepts `رابط الصورة المباشر` and/or `لينك الصورة` (prefers direct URL when valid)
 * - Strips hidden RTL/LTR marks and trims all values
 * - Keeps `code` strictly as a string
 * - Skips rows with an empty code
 * - Keeps the FIRST row when duplicate codes occur
 * - Parses prices containing commas or Arabic digits
 * - Throws on HTML payloads, parse failures, missing required headers, or empty catalog
 */
export function parseCatalogCsv(csvText: string, contentType?: string | null): Product[] {
  const raw = String(csvText ?? '');
  if (!raw.trim()) {
    throw new Error('ملف البيانات فارغ.');
  }
  if (looksLikeHtmlResponse(raw, contentType)) {
    throw new Error('تم استلام صفحة HTML بدلاً من ملف CSV. تأكد من صلاحية مشاركة الشيت.');
  }

  const sanitized = raw.replace(/^\uFEFF/, '');
  const parsed = Papa.parse<Record<string, string>>(sanitized, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (header) => normalizeArabic(header),
    transform: (value) => cleanText(value),
  });

  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    throw new Error(`فشل قراءة ملف CSV: ${parsed.errors[0]?.message ?? 'خطأ غير معروف'}`);
  }

  const actualHeaders = new Set((parsed.meta.fields ?? []).map((h) => normalizeArabic(h)));

  const missingHeaders: string[] = [];
  if (!actualHeaders.has(REQUIRED_HEADERS.code)) missingHeaders.push('الكود');
  if (!actualHeaders.has(REQUIRED_HEADERS.name)) missingHeaders.push('اسم الصنف');
  if (!actualHeaders.has(REQUIRED_HEADERS.family)) missingHeaders.push('العائلة');
  if (!actualHeaders.has(REQUIRED_HEADERS.group)) missingHeaders.push('المجموعة');
  if (!actualHeaders.has(REQUIRED_HEADERS.price)) missingHeaders.push('سعر البيع');
  if (!actualHeaders.has(DIRECT_IMAGE_HEADER) && !actualHeaders.has(IMAGE_HEADER)) {
    missingHeaders.push('رابط الصورة المباشر أو لينك الصورة');
  }

  if (missingHeaders.length > 0) {
    throw new Error(`أعمدة مفقودة في الجدول: ${missingHeaders.join('، ')}`);
  }

  const seenCodes = new Set<string>();
  const products: Product[] = [];

  for (const row of parsed.data) {
    const code = cleanText(String(row[REQUIRED_HEADERS.code] ?? ''));
    if (!code) continue;
    if (seenCodes.has(code)) continue;
    seenCodes.add(code);

    const name = cleanText(String(row[REQUIRED_HEADERS.name] ?? '')) || code;
    const { model, displayName } = extractModelFromName(name);
    const family = cleanText(String(row[REQUIRED_HEADERS.family] ?? '')) || 'عام';
    const group = cleanText(String(row[REQUIRED_HEADERS.group] ?? '')) || 'عام';
    const rawPrice = cleanText(String(row[REQUIRED_HEADERS.price] ?? ''));
    const price = parsePriceValue(rawPrice);
    const rawDirectImage = cleanText(String(row[DIRECT_IMAGE_HEADER] ?? ''));
    const rawImage = cleanText(String(row[IMAGE_HEADER] ?? ''));
    const imageId = extractDriveFileId(rawDirectImage) ?? extractDriveFileId(rawImage);

    products.push({
      code,
      name,
      displayName,
      model,
      family,
      group,
      price,
      imageId,
    });
  }

  if (products.length === 0) {
    throw new Error('لم يتم العثور على أي أصناف صالحة داخل الجدول.');
  }

  return products;
}

/**
 * Parses a published catalog JSON payload (`{ products, lastUpdated }` or a bare
 * products array) into clean Product records. Used when the catalog is read from
 * the live deployment through `CATALOG_SOURCE_URL` instead of the Google Sheet.
 */
export function parseCatalogJson(payload: unknown): Product[] {
  const rawList = Array.isArray(payload)
    ? payload
    : payload &&
        typeof payload === 'object' &&
        Array.isArray((payload as { products?: unknown }).products)
      ? ((payload as { products: unknown[] }).products)
      : null;
  if (!rawList) {
    throw new Error('ملف بيانات الكتالوج غير صالح.');
  }

  const seenCodes = new Set<string>();
  const products: Product[] = [];

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const code = cleanText(String(row.code ?? ''));
    if (!code || seenCodes.has(code)) continue;
    seenCodes.add(code);

    const name = cleanText(String(row.name ?? '')) || code;
    const extracted = extractModelFromName(name);
    const rawImageId = typeof row.imageId === 'string' ? row.imageId.trim() : '';
    const imageId = /^[a-zA-Z0-9_-]{10,}$/.test(rawImageId) ? rawImageId : null;
    const rawPrice = row.price;
    const price =
      typeof rawPrice === 'number' && Number.isFinite(rawPrice)
        ? rawPrice
        : parsePriceValue(String(rawPrice ?? ''));

    products.push({
      code,
      name,
      displayName: cleanText(String(row.displayName ?? '')) || extracted.displayName || name,
      model: row.model === null ? null : cleanText(String(row.model ?? '')) || extracted.model,
      family: cleanText(String(row.family ?? '')) || 'عام',
      group: cleanText(String(row.group ?? '')) || 'عام',
      price,
      imageId,
    });
  }

  if (products.length === 0) {
    throw new Error('لم يتم العثور على أي أصناف صالحة داخل البيانات.');
  }

  return products;
}

/** Filters strictly to products that carry a valid Google Drive file ID. */
export function filterProductsWithValidImage(products: Product[]): Product[] {
  return products.filter(
    (p): p is Product & { imageId: string } =>
      typeof p.imageId === 'string' && /^[a-zA-Z0-9_-]{10,}$/.test(p.imageId)
  );
}

/** Splits parsed products into visible (valid Drive image ID) and imageless buckets. */
export function splitCatalogByImage(products: Product[]): {
  visible: Product[];
  withoutImage: Product[];
} {
  const visible: Product[] = [];
  const withoutImage: Product[] = [];
  for (const p of products) {
    if (typeof p.imageId === 'string' && /^[a-zA-Z0-9_-]{10,}$/.test(p.imageId)) {
      visible.push(p);
    } else {
      withoutImage.push(p);
    }
  }
  return { visible, withoutImage };
}

