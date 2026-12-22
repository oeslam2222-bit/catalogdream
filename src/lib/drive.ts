import { cleanText } from './text.ts';

const SAFE_DRIVE_ID_RE = /^[a-zA-Z0-9_-]{10,}$/;
const BARE_DRIVE_ID_RE = /^[a-zA-Z0-9_-]{20,}$/;

/**
 * Extracts a Google Drive file ID from:
 * - /file/d/ID/...
 * - ?id=ID or &id=ID
 * - bare Drive file ID
 * Returns null if the input is empty or not a valid Drive reference.
 */
export function extractDriveFileId(raw: string): string | null {
  const cleaned = cleanText(raw);
  if (!cleaned) return null;

  // Handle Google Sheets =IMAGE("...") formula wrapper if ever present
  const formulaMatch = cleaned.match(/=\s*IMAGE\s*\(\s*["']([^"']+)["']/i);
  const candidate = formulaMatch ? cleanText(formulaMatch[1]) : cleaned;

  // 1. /file/d/ID/ or /d/ID
  const pathMatch = candidate.match(/\/(?:file\/)?d\/([a-zA-Z0-9_-]{10,})/);
  if (pathMatch && SAFE_DRIVE_ID_RE.test(pathMatch[1])) {
    return pathMatch[1];
  }

  // 2. ?id=ID or &id=ID
  const queryMatch = candidate.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (queryMatch && SAFE_DRIVE_ID_RE.test(queryMatch[1])) {
    return queryMatch[1];
  }

  // 3. Bare ID (no slashes, spaces, or protocol)
  if (BARE_DRIVE_ID_RE.test(candidate)) {
    return candidate;
  }

  return null;
}

/** Builds a Google Drive thumbnail URL (w800 for cards/PDF, w1600 for details). */
export function getDriveThumbnailUrl(
  idOrUrl: string | null | undefined,
  size: 400 | 800 | 1000 | 1600 = 800
): string | null {
  if (!idOrUrl) return null;
  const id = SAFE_DRIVE_ID_RE.test(idOrUrl) ? idOrUrl : extractDriveFileId(idOrUrl);
  if (!id) return null;
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${size}`;
}

/**
 * Builds a same-origin image URL served by /api/image. Used for direct PDF export so
 * every image can be drawn into the export canvas without cross-origin errors.
 */
export function getProxiedImageUrl(
  idOrUrl: string | null | undefined,
  size: 400 | 800 | 1000 | 1600 = 800
): string | null {
  if (!idOrUrl) return null;
  const id = SAFE_DRIVE_ID_RE.test(idOrUrl) ? idOrUrl : extractDriveFileId(idOrUrl);
  if (!id) return null;
  return `/api/image?id=${encodeURIComponent(id)}&sz=${size}`;
}
