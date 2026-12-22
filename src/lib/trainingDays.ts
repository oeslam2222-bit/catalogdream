import type { Product } from '../types/catalog.ts';
import { PDF_CARDS_PER_PAGE } from '../components/PrintCatalog.tsx';

/** Number of training days the catalog is split into. */
export const TRAINING_DAY_COUNT = 5;

export interface TrainingDayGroup {
  name: string;
  count: number;
}

export interface TrainingDay {
  /** 1-based day number. */
  day: number;
  groups: TrainingDayGroup[];
  productCount: number;
  /** PDF pages for the day: cover + index + product pages. */
  pdfPages: number;
  firstImageId: string | null;
  firstProductCode: string;
}

/**
 * Splits the catalog into training days by keeping every group whole and
 * choosing the most balanced contiguous split (smallest largest day) based on
 * the number of products in each group. Group order follows the catalog.
 */
export function buildTrainingDays(
  products: Product[],
  dayCount: number = TRAINING_DAY_COUNT
): TrainingDay[] {
  const order: string[] = [];
  const counts = new Map<string, number>();

  for (const product of products) {
    const key = product.group || 'عام';
    if (!counts.has(key)) {
      counts.set(key, 0);
      order.push(key);
    }
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const groupCount = order.length;
  if (groupCount === 0) return [];

  const days = Math.max(1, Math.min(Math.floor(dayCount) || 1, groupCount));

  // Prefix sums of products per group in catalog order.
  const prefix: number[] = [0];
  for (let i = 0; i < groupCount; i += 1) {
    prefix.push(prefix[i] + (counts.get(order[i]) ?? 0));
  }

  // DP: dp[d][i] = smallest possible largest-day size when the first i groups
  // are split into d contiguous days.
  const INF = Number.POSITIVE_INFINITY;
  const dp: number[][] = Array.from({ length: days + 1 }, () =>
    new Array<number>(groupCount + 1).fill(INF)
  );
  const cut: number[][] = Array.from({ length: days + 1 }, () =>
    new Array<number>(groupCount + 1).fill(-1)
  );
  dp[0][0] = 0;

  for (let d = 1; d <= days; d += 1) {
    for (let i = d; i <= groupCount - (days - d); i += 1) {
      for (let j = d - 1; j < i; j += 1) {
        if (dp[d - 1][j] === INF) continue;
        const worst = Math.max(dp[d - 1][j], prefix[i] - prefix[j]);
        if (worst < dp[d][i]) {
          dp[d][i] = worst;
          cut[d][i] = j;
        }
      }
    }
  }

  const bounds: number[] = [];
  let end = groupCount;
  for (let d = days; d >= 1; d -= 1) {
    const start = cut[d][end];
    bounds.unshift(start);
    end = start;
  }
  bounds.push(groupCount);

  const result: TrainingDay[] = [];
  for (let d = 0; d < days; d += 1) {
    const names = order.slice(bounds[d], bounds[d + 1]);
    const groupSet = new Set(names);
    let firstImageId: string | null = null;
    let firstProductCode = '';

    for (const product of products) {
      if (!groupSet.has(product.group || 'عام')) continue;
      if (!firstProductCode) firstProductCode = product.code;
      if (product.imageId) {
        firstImageId = product.imageId;
        firstProductCode = product.code;
        break;
      }
    }

    const productCount = prefix[bounds[d + 1]] - prefix[bounds[d]];
    // The PDF starts each group on a new page, so count pages per group.
    const productPages = names.reduce(
      (sum, name) => sum + Math.ceil((counts.get(name) ?? 0) / PDF_CARDS_PER_PAGE),
      0
    );
    const indexPages = Math.ceil(names.length / 26);
    result.push({
      day: d + 1,
      groups: names.map((name) => ({ name, count: counts.get(name) ?? 0 })),
      productCount,
      pdfPages: 1 + indexPages + productPages,
      firstImageId,
      firstProductCode,
    });
  }

  return result;
}
