export interface CropBox {
  /** Left edge of the kept region as a percentage of source width (0..100). */
  left: number;
  /** Right edge of the kept region as a percentage of source width (0..100). */
  right: number;
  /** Top edge of the kept region as a percentage of source height (0..100). */
  top: number;
  /** Bottom edge of the kept region as a percentage of source height (0..100). */
  bottom: number;
}

export type ImageCropOverride = 'contain' | CropBox;

/**
 * Default crop region for square marketing-card images:
 * keeps left 6.5%..93.5% (87% width) and top 5%..79.5% (74.5% height),
 * hiding the gray frame, old printed price bar, and bottom info box.
 */
export const DEFAULT_SQUARE_CROP: CropBox = {
  left: 6.5,
  right: 93.5,
  top: 5,
  bottom: 79.5,
};

/**
 * Per-product exception list keyed by exact product code string.
 * Map a code to `'contain'` to disable cropping, or to a custom `{ left, right, top, bottom }`
 * crop box (percentages of the source image).
 *
 * Example:
 *   '1005813': 'contain',
 *   '1006001': { left: 4, right: 96, top: 4, bottom: 76 },
 */
export const IMAGE_CROP_OVERRIDES: Record<string, ImageCropOverride> = {};

/** Returns true when naturalWidth and naturalHeight are within 2% of each other. */
export function isNearlySquare(naturalWidth: number, naturalHeight: number): boolean {
  if (naturalWidth <= 0 || naturalHeight <= 0) return false;
  const maxDim = Math.max(naturalWidth, naturalHeight);
  return Math.abs(naturalWidth - naturalHeight) / maxDim <= 0.02;
}

export interface ComputedCropStyle {
  aspectRatio: string;
  width: string;
  height: string;
  left: string;
  top: string;
}

/** Converts a crop box into exact CSS percentages for absolute positioning inside an overflow-hidden wrapper. */
export function computeCropStyle(crop: CropBox = DEFAULT_SQUARE_CROP): ComputedCropStyle {
  const visibleW = crop.right - crop.left;
  const visibleH = crop.bottom - crop.top;
  const widthPct = (100 / visibleW) * 100;
  const heightPct = (100 / visibleH) * 100;
  const leftPct = (-crop.left / visibleW) * 100;
  const topPct = (-crop.top / visibleH) * 100;

  return {
    aspectRatio: `${visibleW} / ${visibleH}`,
    width: `${widthPct.toFixed(2)}%`,
    height: `${heightPct.toFixed(2)}%`,
    left: `${leftPct.toFixed(2)}%`,
    top: `${topPct.toFixed(2)}%`,
  };
}
