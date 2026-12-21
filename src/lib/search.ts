import type {
  GroupedCatalogSection,
  ParsedSearchQuery,
  Product,
  RankedProduct,
  SearchScope,
  SortOption,
} from '../types/catalog.ts';
import { normalizeArabic, normalizeModelKey, toLatinDigits } from './text.ts';

/** Extracts model tokens such as SK-7331, SK7331, and bare numeric suffix 7331. */
export function extractModelTokens(text: string): {
  fullKeys: string[];
  numericParts: string[];
} {
  const ascii = toLatinDigits(text).toLowerCase();
  const matches = ascii.match(/[a-z]{1,6}[-_\s]?\d{2,}[a-z0-9]*/gi) ?? [];
  const fullKeys = new Set<string>();
  const numericParts = new Set<string>();

  for (const m of matches) {
    const key = normalizeModelKey(m);
    if (key) fullKeys.add(key);
    const digitsMatch = key.match(/\d{2,}/);
    if (digitsMatch) numericParts.add(digitsMatch[0]);
  }

  return {
    fullKeys: Array.from(fullKeys),
    numericParts: Array.from(numericParts),
  };
}

/**
 * Damerau-Levenshtein distance bounded to maxDistance (returns maxDistance + 1 early).
 * Used strictly for 1-typo tolerance on words with 4+ characters when no direct matches exist.
 */
export function damerauLevenshteinBounded(
  a: string,
  b: string,
  maxDistance = 1
): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDistance) return maxDistance + 1;

  const dp: number[][] = Array.from({ length: la + 1 }, () =>
    new Array<number>(lb + 1).fill(0)
  );
  for (let i = 0; i <= la; i++) dp[i][0] = i;
  for (let j = 0; j <= lb; j++) dp[0][j] = j;

  for (let i = 1; i <= la; i++) {
    let rowMin = maxDistance + 1;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDistance) return maxDistance + 1;
  }

  return dp[la][lb];
}

function formatNum(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
}

/**
 * Parses a single search box input supporting:
 * - Arabic/Latin text words in any order, partial matching
 * - Model numbers with or without prefix ("7331", "SK7331", "SK-7331")
 * - Single numeric price/code match ("199")
 * - Price range ("100-200", "100 - 200", "من 100 الى 200")
 * - Comparisons ("اقل من 100", "اكثر من 500", "< 100", "> 500")
 */
export function parseSearchQuery(raw: string): ParsedSearchQuery {
  const normalizedFull = normalizeArabic(raw);
  if (!normalizedFull) {
    return {
      raw,
      normalizedFull: '',
      words: [],
      minPrice: null,
      maxPrice: null,
      minInclusive: true,
      maxInclusive: true,
      priceLabel: null,
      exactNumeric: null,
    };
  }

  let remainder = normalizedFull;
  let minPrice: number | null = null;
  let maxPrice: number | null = null;
  let minInclusive = true;
  let maxInclusive = true;
  let priceLabel: string | null = null;

  const numPat = '(\\d+(?:\\.\\d+)?)';

  // Pattern 1: "من 100 الى/حتى/لحد 200" or "بين 100 و 200"
  const arabicRange = new RegExp(
    `(?:من|بين)\\s*${numPat}\\s*(?:الي|حتي|لحد|و|-|–|—|\\.\\.)\\s*${numPat}`
  );
  const arabicRangeMatch = remainder.match(arabicRange);
  if (arabicRangeMatch) {
    const a = Number.parseFloat(arabicRangeMatch[1]);
    const b = Number.parseFloat(arabicRangeMatch[2]);
    minPrice = Math.min(a, b);
    maxPrice = Math.max(a, b);
    minInclusive = true;
    maxInclusive = true;
    priceLabel = `السعر: ${formatNum(minPrice)} – ${formatNum(maxPrice)} ج.م`;
    remainder = remainder.replace(arabicRangeMatch[0], ' ');
  }

  // Pattern 2: "100-200" (only when NOT preceded by letters like SK-7331!)
  if (minPrice === null && maxPrice === null) {
    const dashRange = new RegExp(
      `(?:^|\\s)${numPat}\\s*(?:-|–|—|\\.\\.)\\s*${numPat}(?=\\s|$)`
    );
    const dashMatch = remainder.match(dashRange);
    if (dashMatch) {
      const a = Number.parseFloat(dashMatch[1]);
      const b = Number.parseFloat(dashMatch[2]);
      minPrice = Math.min(a, b);
      maxPrice = Math.max(a, b);
      minInclusive = true;
      maxInclusive = true;
      priceLabel = `السعر: ${formatNum(minPrice)} – ${formatNum(maxPrice)} ج.م`;
      remainder = remainder.replace(dashMatch[0], ' ');
    }
  }

  // Pattern 3: Less than ("اقل من 100", "تحت 100", "< 100", "<= 100")
  if (maxPrice === null) {
    const ltMatch = remainder.match(
      new RegExp(`(<=|<|اقل من|اصغر من|تحت|حتي|لحد)\\s*${numPat}`)
    );
    if (ltMatch) {
      const op = ltMatch[1];
      maxPrice = Number.parseFloat(ltMatch[2]);
      maxInclusive = op === '<=' || op === 'حتي' || op === 'لحد';
      priceLabel = maxInclusive
        ? `السعر حتى ${formatNum(maxPrice)} ج.م`
        : `السعر أقل من ${formatNum(maxPrice)} ج.م`;
      remainder = remainder.replace(ltMatch[0], ' ');
    }
  }

  // Pattern 4: Greater than ("اكثر من 500", "اعلى من 500", "فوق 500", "> 500", ">= 500")
  if (minPrice === null) {
    const gtMatch = remainder.match(
      new RegExp(`(>=|>|اكثر من|اعلي من|اكبر من|فوق)\\s*${numPat}`)
    );
    if (gtMatch) {
      const op = gtMatch[1];
      minPrice = Number.parseFloat(gtMatch[2]);
      minInclusive = op === '>=';
      priceLabel = minInclusive
        ? `السعر من ${formatNum(minPrice)} ج.م فأكثر`
        : `السعر أكثر من ${formatNum(minPrice)} ج.م`;
      remainder = remainder.replace(gtMatch[0], ' ');
    }
  }

  const words = remainder
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean);

  const exactNumeric =
    minPrice === null &&
    maxPrice === null &&
    words.length === 1 &&
    /^\d+(?:\.\d+)?$/.test(words[0])
      ? Number.parseFloat(words[0])
      : null;

  return {
    raw,
    normalizedFull,
    words,
    minPrice,
    maxPrice,
    minInclusive,
    maxInclusive,
    priceLabel,
    exactNumeric,
  };
}

interface IndexedProduct {
  product: Product;
  codeNorm: string;
  codeKey: string;
  nameNorm: string;
  fullNameNorm: string;
  nameTokens: string[];
  familyNorm: string;
  groupNorm: string;
  combinedNorm: string;
  combinedTokens: string[];
  modelKeys: string[];
  modelDigits: string[];
}

export function buildSearchIndex(products: Product[]): IndexedProduct[] {
  return products.map((product) => {
    const codeNorm = normalizeArabic(product.code);
    const codeKey = normalizeModelKey(product.code);
    const nameNorm = normalizeArabic(product.displayName || product.name);
    const fullNameNorm = normalizeArabic(product.name);
    const modelNorm = normalizeArabic(product.model || '');
    const familyNorm = normalizeArabic(product.family);
    const groupNorm = normalizeArabic(product.group);
    const combinedNorm = `${fullNameNorm} ${codeNorm} ${modelNorm} ${familyNorm} ${groupNorm}`;
    const nameTokens = fullNameNorm
      .split(/[\s\-_/\\|.,()*+&]+/)
      .filter(Boolean);
    const combinedTokens = combinedNorm
      .split(/[\s\-_/\\|.,()*+&]+/)
      .filter(Boolean);
    const models = extractModelTokens(
      `${product.code} ${product.model || ''} ${product.name}`
    );

    return {
      product,
      codeNorm,
      codeKey,
      nameNorm,
      fullNameNorm,
      nameTokens,
      familyNorm,
      groupNorm,
      combinedNorm,
      combinedTokens,
      modelKeys: models.fullKeys,
      modelDigits: models.numericParts,
    };
  });
}

function passesPriceFilter(price: number, query: ParsedSearchQuery): boolean {
  if (query.minPrice !== null) {
    if (query.minInclusive ? price < query.minPrice : price <= query.minPrice) {
      return false;
    }
  }
  if (query.maxPrice !== null) {
    if (query.maxInclusive ? price > query.maxPrice : price >= query.maxPrice) {
      return false;
    }
  }
  return true;
}

function wordMatchesDirect(
  item: IndexedProduct,
  word: string,
  scope: SearchScope
): boolean {
  const wordKey = normalizeModelKey(word);

  if (scope === 'code') {
    if (wordKey.length > 0 && item.codeKey.includes(wordKey)) return true;
    if (item.codeNorm.includes(word)) return true;
    if (
      wordKey.length > 0 &&
      item.modelKeys.some((mk) => mk.includes(wordKey) || wordKey.includes(mk))
    ) {
      return true;
    }
    if (
      /^\d+$/.test(word) &&
      item.modelDigits.some((d) => d === word || d.includes(word))
    ) {
      return true;
    }
    return false;
  }

  if (scope === 'name') {
    return item.fullNameNorm.includes(word);
  }

  // scope === 'all'
  // Pure numeric token matches exact price OR substring in code/name/family/group OR model digits
  if (/^\d+(?:\.\d+)?$/.test(word)) {
    const num = Number.parseFloat(word);
    if (Math.abs(item.product.price - num) < 0.001) return true;
    if (item.modelDigits.some((d) => d === word || d.includes(word))) return true;
    return item.combinedNorm.includes(word);
  }

  // Model-like word containing letters + digits (e.g., SK-7331 / SK7331)
  if (/[a-z]/.test(wordKey) && /\d/.test(wordKey)) {
    if (item.codeKey.includes(wordKey)) return true;
    if (item.modelKeys.some((mk) => mk.includes(wordKey) || wordKey.includes(mk))) {
      return true;
    }
    const strippedCombined = normalizeModelKey(item.combinedNorm);
    if (strippedCombined.includes(wordKey)) return true;
  }

  return item.combinedNorm.includes(word);
}

function wordMatchesFuzzy(
  item: IndexedProduct,
  word: string,
  scope: SearchScope
): boolean {
  if (wordMatchesDirect(item, word, scope)) return true;
  if (scope === 'code') return false;
  // Tolerate 1 typo ONLY on words of 4+ letters
  if (word.length < 4 || /^\d+$/.test(word)) return false;

  const tokens = scope === 'name' ? item.nameTokens : item.combinedTokens;
  return tokens.some(
    (token) =>
      token.length >= 3 &&
      damerauLevenshteinBounded(word, token, 1) <= 1
  );
}

/**
 * Ranking order:
 * 0: Exact code match
 * 1: Exact model match (e.g. "7331", "SK7331", "SK-7331")
 * 2: Name starts with query
 * 3: Name contains query
 * 4: Everything else (multi-word/partial across fields or price)
 */
function computeRank(item: IndexedProduct, query: ParsedSearchQuery): number {
  const qNorm = normalizeArabic(query.words.join(' '));
  const qKey = normalizeModelKey(qNorm);

  if (!qNorm) return 4;

  // 0: Exact code
  if (item.codeNorm === qNorm || (qKey.length > 0 && item.codeKey === qKey)) {
    return 0;
  }

  // 1: Exact model (with or without prefix: "7331", "SK7331", "SK-7331")
  if (qKey.length > 0 && query.words.length === 1) {
    if (item.modelKeys.includes(qKey) || item.modelDigits.includes(qKey)) {
      return 1;
    }
  }

  // 2: Name starts with query
  if (item.nameNorm.startsWith(qNorm)) {
    return 2;
  }

  // 3: Name contains query
  if (item.nameNorm.includes(qNorm)) {
    return 3;
  }

  return 4;
}

export function searchProducts(
  productsOrIndex: Product[] | IndexedProduct[],
  rawQuery: string,
  scope: SearchScope = 'all'
): { items: RankedProduct[]; parsed: ParsedSearchQuery; usedFuzzy: boolean } {
  // When searching strictly by code or name, avoid stripping numbers into price ranges
  const parsed: ParsedSearchQuery =
    scope === 'all'
      ? parseSearchQuery(rawQuery)
      : {
          raw: rawQuery,
          normalizedFull: normalizeArabic(rawQuery),
          words: normalizeArabic(rawQuery)
            .split(/\s+/)
            .map((w) => w.trim())
            .filter(Boolean),
          minPrice: null,
          maxPrice: null,
          minInclusive: true,
          maxInclusive: true,
          priceLabel: null,
          exactNumeric: null,
        };

  const index: IndexedProduct[] =
    productsOrIndex.length > 0 && 'combinedNorm' in productsOrIndex[0]
      ? (productsOrIndex as IndexedProduct[])
      : buildSearchIndex(productsOrIndex as Product[]);

  if (!parsed.normalizedFull) {
    return {
      items: index.map((entry) => ({
        product: entry.product,
        rank: 4,
        fuzzy: false,
      })),
      parsed,
      usedFuzzy: false,
    };
  }

  // Pass 1: Direct matching across all words + price filter
  const directMatches: RankedProduct[] = [];
  for (const item of index) {
    if (!passesPriceFilter(item.product.price, parsed)) continue;
    const allMatch = parsed.words.every((w) => wordMatchesDirect(item, w, scope));
    if (allMatch) {
      directMatches.push({
        product: item.product,
        rank: computeRank(item, parsed),
        fuzzy: false,
      });
    }
  }

  if (directMatches.length > 0) {
    directMatches.sort((a, b) => a.rank - b.rank);
    return { items: directMatches, parsed, usedFuzzy: false };
  }

  // Pass 2: 1-typo tolerance on 4+ letter words ONLY when there are no direct matches
  const hasFuzzyEligibleWord =
    scope !== 'code' &&
    parsed.words.some((w) => w.length >= 4 && !/^\d+$/.test(w));
  if (!hasFuzzyEligibleWord) {
    return { items: [], parsed, usedFuzzy: false };
  }

  const fuzzyMatches: RankedProduct[] = [];
  for (const item of index) {
    if (!passesPriceFilter(item.product.price, parsed)) continue;
    const allMatch = parsed.words.every((w) => wordMatchesFuzzy(item, w, scope));
    if (allMatch) {
      fuzzyMatches.push({
        product: item.product,
        rank: computeRank(item, parsed),
        fuzzy: true,
      });
    }
  }

  fuzzyMatches.sort((a, b) => a.rank - b.rank);
  return { items: fuzzyMatches, parsed, usedFuzzy: fuzzyMatches.length > 0 };
}

export function sortProducts(
  ranked: RankedProduct[],
  sort: SortOption
): Product[] {
  if (sort === 'default') {
    return ranked.map((r) => r.product);
  }
  const products = ranked.map((r) => r.product);
  return [...products].sort((a, b) => {
    switch (sort) {
      case 'price-asc':
        return a.price - b.price || a.name.localeCompare(b.name, 'ar');
      case 'price-desc':
        return b.price - a.price || a.name.localeCompare(b.name, 'ar');
      case 'name-asc':
        return a.name.localeCompare(b.name, 'ar');
      default:
        return 0;
    }
  });
}

/** Groups products strictly by المجموعة then العائلة. */
export function groupProductsByGroupThenFamily(
  products: Product[]
): GroupedCatalogSection[] {
  const groupMap = new Map<string, Map<string, Product[]>>();

  for (const product of products) {
    const grp = product.group || 'عام';
    const fam = product.family || 'عام';
    if (!groupMap.has(grp)) {
      groupMap.set(grp, new Map());
    }
    const famMap = groupMap.get(grp)!;
    if (!famMap.has(fam)) {
      famMap.set(fam, []);
    }
    famMap.get(fam)!.push(product);
  }

  return Array.from(groupMap.entries()).map(([group, famMap]) => {
    const families = Array.from(famMap.entries()).map(([family, items]) => ({
      family,
      items,
    }));
    const totalCount = families.reduce((sum, f) => sum + f.items.length, 0);
    return { group, families, totalCount };
  });
}

/**
 * Returns the first product matching an exact code or exact model key (used on the server
 * to return at most one compact row when a rep searches an exact code/model without an image).
 */
export function findExactCodeOrModelMatch(
  products: Product[],
  rawQuery: string
): Product | null {
  const qNorm = normalizeArabic(rawQuery);
  const qKey = normalizeModelKey(qNorm);
  if (!qNorm || qKey.length < 2) return null;
  // Require a single code/model token containing digits
  if (qNorm.includes(' ') && !/^[a-z]{1,6}\s+\d{2,}$/i.test(qNorm)) return null;
  if (!/\d/.test(qKey)) return null;

  for (const p of products) {
    const codeKey = normalizeModelKey(p.code);
    if (codeKey === qKey) return p;
  }
  if (qKey.length < 3) return null;
  for (const p of products) {
    const models = extractModelTokens(`${p.code} ${p.model || ''} ${p.name}`);
    if (models.fullKeys.includes(qKey) || models.numericParts.includes(qKey)) {
      return p;
    }
  }
  return null;
}

