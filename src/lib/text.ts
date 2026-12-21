const HIDDEN_MARKS_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
const TASHKEEL_AND_TATWEEL_REGEX = /[\u064B-\u065F\u0670\u0640]/g;

/** Removes hidden RTL/LTR directional marks, zero-width chars, and BOM. */
export function stripHiddenMarks(input: string): string {
  return String(input ?? '').replace(HIDDEN_MARKS_REGEX, '');
}

/** Strips hidden marks, trims ends, and collapses internal whitespace. */
export function cleanText(input: string): string {
  return stripHiddenMarks(input).replace(/\s+/g, ' ').trim();
}

/** Converts Arabic-Indic (٠-٩) and Persian (۰-۹) digits to Latin (0-9). */
export function toLatinDigits(input: string): string {
  return input
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0));
}

/**
 * Normalizes Arabic & Latin text for instant search and header matching:
 * - Strips hidden RTL/LTR marks, tashkeel, and tatweel
 * - Converts Arabic/Persian digits to Latin
 * - Normalizes أ إ آ ٱ -> ا, ة -> ه, ى -> ي
 * - Lowercases and collapses extra spaces
 */
export function normalizeArabic(input: string): string {
  if (!input) return '';
  return toLatinDigits(stripHiddenMarks(input))
    .toLowerCase()
    .replace(TASHKEEL_AND_TATWEEL_REGEX, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Strips separators and lowercases to compare model codes like "SK-7331" and "SK7331". */
export function normalizeModelKey(input: string): string {
  return toLatinDigits(stripHiddenMarks(input))
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** Parses prices that may include commas, Arabic separators/digits, or currency labels. */
export function parsePriceValue(raw: string): number {
  const cleaned = toLatinDigits(stripHiddenMarks(raw))
    .replace(/[\u066C,٬]/g, '')
    .replace(/[\u066B٫]/g, '.')
    .replace(/[^\d.]/g, '');
  if (!cleaned) return 0;
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

/** Formats a numeric price cleanly with Egyptian Pound unit. */
export function formatPriceEgp(price: number): string {
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: Number.isInteger(price) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(price);
  return `${formatted} ج.م`;
}
