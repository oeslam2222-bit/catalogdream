export const getSheetId = (): string => (process.env.SHEET_ID ?? '').trim();

export const getSheetGid = (): string => (process.env.SHEET_GID ?? '0').trim() || '0';

export const getAccessCode = (): string => (process.env.ACCESS_CODE ?? '').trim();

export const getCompanyName = (): string =>
  (
    process.env.NEXT_PUBLIC_COMPANY_NAME ||
    process.env.VITE_COMPANY_NAME ||
    'شركة دريم للتجارة والتوزيع'
  ).trim();
