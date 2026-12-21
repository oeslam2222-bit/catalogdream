import { cleanText, toLatinDigits } from './text.ts';

/**
 * Matches common supplier model codes situated at the start or end of a product name:
 * Examples:
 *  - "SK-7043 - S"
 *  - "SK-3685 W"
 *  - "SK-7331 - L"
 *  - "SK7043"
 *  - "AB-123"
 *  - "X-100 PRO"
 */
const MODEL_CORE =
  '[A-Za-z]{1,4}\\s*-?\\s*\\d{2,6}(?:\\s*-\\s*[A-Za-z0-9]{1,3}|\\s+[A-Za-z]{1,2}(?=\\s|$)|[A-Za-z]{1,2})?';

const END_MODEL_RE = new RegExp(`(?:[\\s\\-–—/|]+|^)(${MODEL_CORE})\\s*$`);
const START_MODEL_RE = new RegExp(`^\\s*(${MODEL_CORE})(?:[\\s\\-–—/|]+|$)`);

function cleanupDisplayName(raw: string): string {
  return raw
    .replace(/^[\s\-–—/|،,.:]+/, '')
    .replace(/[\s\-–—/|،,.:]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function normalizeDisplayModel(raw: string): string {
  return toLatinDigits(cleanText(raw))
    .replace(/\s*-\s*/g, ' - ')
    .replace(/^([A-Za-z]{1,4})\s*-\s*(\d)/, '$1-$2')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Extracts a model number located at the start or end of the product name and returns
 * the cleaned display name without the model.
 * If extraction looks uncertain (leaves empty/too-short name or has no clear prefix+digits),
 * returns `{ model: null, displayName: originalName }` so no information is ever lost.
 */
export function extractModelFromName(rawName: string): {
  model: string | null;
  displayName: string;
} {
  const original = cleanText(rawName);
  if (!original) return { model: null, displayName: '' };

  // Prefer matching at the end of the name first (most common pattern in supplier sheets)
  const endMatch = original.match(END_MODEL_RE);
  if (endMatch && endMatch[1]) {
    const candidateModel = normalizeDisplayModel(endMatch[1]);
    const stripped = cleanupDisplayName(
      original.slice(0, original.length - endMatch[0].length)
    );
    // Guard: must have a meaningful remaining Arabic/text name (>= 3 chars)
    if (stripped.length >= 3 && /[A-Za-z]/.test(candidateModel) && /\d{2,}/.test(candidateModel)) {
      return { model: candidateModel, displayName: stripped };
    }
  }

  // Otherwise try matching at the start of the name (e.g. "SK-782 طقم برطمان...")
  const startMatch = original.match(START_MODEL_RE);
  if (startMatch && startMatch[1]) {
    const candidateModel = normalizeDisplayModel(startMatch[1]);
    const stripped = cleanupDisplayName(original.slice(startMatch[0].length));
    if (stripped.length >= 3 && /[A-Za-z]/.test(candidateModel) && /\d{2,}/.test(candidateModel)) {
      return { model: candidateModel, displayName: stripped };
    }
  }

  // Uncertain extraction: show the full original name untouched
  return { model: null, displayName: original };
}
