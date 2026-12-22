export const getSheetId = (): string => (process.env.SHEET_ID ?? '').trim();

export const getSheetGid = (): string => (process.env.SHEET_GID ?? '0').trim() || '0';

export const getAccessCode = (): string => (process.env.ACCESS_CODE ?? '').trim();

/**
 * Optional base URL of a published copy of this app (for example the Vercel
 * deployment). When SHEET_ID is not set, the catalog is read from
 * `${CATALOG_SOURCE_URL}/api/catalog` instead of failing with "unconfigured".
 */
export const getCatalogSourceUrl = (): string =>
  (process.env.CATALOG_SOURCE_URL ?? '').trim().replace(/\/+$/, '');

export const isCatalogConfigured = (): boolean =>
  Boolean(getSheetId() || getCatalogSourceUrl());

export const getCompanyName = (): string =>
  (
    process.env.NEXT_PUBLIC_COMPANY_NAME ||
    process.env.VITE_COMPANY_NAME ||
    'شركة دريم للتجارة والتوزيع'
  ).trim();
