export interface RuntimeSheetOverride {
  sheetId: string;
  sheetGid: string;
  updatedAt: string;
}

// In-memory runtime override (takes effect immediately without touching files or exposing secrets).
let runtimeSheetOverride: RuntimeSheetOverride | null = null;

export function setRuntimeSheetOverride(sheetId: string, sheetGid: string): RuntimeSheetOverride {
  runtimeSheetOverride = {
    sheetId: sheetId.trim(),
    sheetGid: (sheetGid.trim() || '0'),
    updatedAt: new Date().toISOString(),
  };
  return runtimeSheetOverride;
}

export function getRuntimeSheetOverride(): RuntimeSheetOverride | null {
  return runtimeSheetOverride;
}

export function clearRuntimeSheetOverride(): void {
  runtimeSheetOverride = null;
}

export const getSheetId = (): string =>
  runtimeSheetOverride?.sheetId || (process.env.SHEET_ID ?? '').trim();

export const getSheetGid = (): string =>
  runtimeSheetOverride?.sheetGid || (process.env.SHEET_GID ?? '0').trim() || '0';

export const getAccessCode = (): string => (process.env.ACCESS_CODE ?? '').trim();

export const getAdminPassword = (): string => (process.env.ADMIN_PASSWORD ?? '').trim();

export const isAdminPasswordConfigured = (): boolean => Boolean(getAdminPassword());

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
