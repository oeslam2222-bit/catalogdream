/**
 * Fast, direct native Canvas 2D + jsPDF generator for 108mm x 192mm mobile PDFs.
 *
 * Replaces DOM-cloning (`html2canvas-pro`) completely so exporting 500+ products
 * (~99 pages) finishes in seconds instead of hanging, stays lightweight in mobile
 * RAM, works 100% offline using the Cache API (`dream-catalog-images-v1`), and is
 * immune to browser extensions (such as auto-translation mutating the DOM).
 */

import type { Product } from '../types/catalog.ts';
import {
  DEFAULT_SQUARE_CROP,
  IMAGE_CROP_OVERRIDES,
  isNearlySquare,
  type CropBox,
} from '../config/imageCropOverrides.ts';
import { getProxiedImageUrl } from './drive.ts';
import { formatPriceEgp } from './text.ts';

export interface PdfExportProgress {
  loaded: number;
  total: number;
}

export interface CatalogPdfOptions {
  companyName: string;
  selectedGroup: string;
  selectedFamily: string;
  query: string;
  monthYear: string;
  printDate: string;
  products: Product[];
  filename: string;
  onStageChange?: (stage: 'images' | 'pages') => void;
  onProgress?: (progress: PdfExportProgress) => void;
  signal?: AbortSignal;
}

const PAGE_WIDTH_MM = 108;
const PAGE_HEIGHT_MM = 192;
/** 8 px/mm -> 864 x 1536 px (~203 DPI): crisp on mobile screens & lightweight PDF. */
const PX_PER_MM = 8;
const CANVAS_W = PAGE_WIDTH_MM * PX_PER_MM; // 864
const CANVAS_H = PAGE_HEIGHT_MM * PX_PER_MM; // 1536
const JPEG_QUALITY = 0.84;

const PDF_CARDS_PER_PAGE = 6; // 2 columns x 3 rows
const PDF_INDEX_PER_PAGE = 22;
const OFFLINE_IMAGE_CACHE = 'dream-catalog-images-v1';
const FONT_FAMILY = '"IBM Plex Sans Arabic", system-ui, -apple-system, sans-serif';
const PER_IMAGE_TIMEOUT_MS = 8_000;
const FETCH_CONCURRENCY = 12;

interface GroupTheme {
  primary: string;
  deep: string;
  soft: string;
  border: string;
  accent: string;
}

const GROUP_THEMES: GroupTheme[] = [
  { primary: '#1F4D3F', deep: '#123127', soft: '#EAF3EE', border: '#C7DCD1', accent: '#D4AE5F' },
  { primary: '#1C4E59', deep: '#103138', soft: '#E8F2F4', border: '#C2DAE0', accent: '#D6AE60' },
  { primary: '#3B5A33', deep: '#24391F', soft: '#EEF3EA', border: '#CBDAC4', accent: '#CFA455' },
  { primary: '#2D4858', deep: '#1A2C37', soft: '#EBF0F4', border: '#C5D3DD', accent: '#D4AE5F' },
  { primary: '#5A3A2E', deep: '#39231B', soft: '#F5EEEB', border: '#DFCFC8', accent: '#D6AF64' },
  { primary: '#255547', deep: '#15362C', soft: '#EBF4F1', border: '#C2DCD4', accent: '#D8B263' },
];

const mm = (val: number) => val * PX_PER_MM;

function createAbortError(): Error {
  const err = new Error('PDF_EXPORT_ABORTED');
  err.name = 'AbortError';
  return err;
}

/** ASCII-only file name so every browser and phone saves it with the same name. */
export function buildPdfFilename(prefix = 'Dream-Catalog', date = new Date()): string {
  const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
  const safePrefix = String(prefix || '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${safePrefix || 'Dream-Catalog'}-${iso}.pdf`;
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function setFont(
  ctx: CanvasRenderingContext2D,
  weight: 400 | 500 | 600 | 700,
  ptSize: number
) {
  // 1 pt = 0.352778 mm -> exact match to print typography
  const px = ptSize * 0.352778 * PX_PER_MM;
  ctx.font = `${weight} ${px.toFixed(1)}px ${FONT_FAMILY}`;
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  const clean = String(text || '').trim();
  if (!clean) return '';
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  const ellipsis = '…';
  let lo = 0;
  let hi = clean.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(clean.slice(0, mid) + ellipsis).width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo > 0 ? clean.slice(0, lo).trimEnd() + ellipsis : ellipsis;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        if (lines.length === maxLines - 1) {
          lines.push(truncateText(ctx, words.slice(i).join(' '), maxWidth));
          return lines;
        }
        current = truncateText(ctx, word, maxWidth);
      } else {
        lines.push(truncateText(ctx, word, maxWidth));
        if (lines.length >= maxLines) return lines;
      }
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

/** Loads a Blob into an ImageBitmap or HTMLImageElement. */
async function decodeImageBlob(
  blob: Blob
): Promise<{ source: CanvasImageSource; width: number; height: number; close?: () => void } | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => {
          try {
            bitmap.close();
          } catch {
            // Ignore close errors
          }
        },
      };
    } catch {
      // Fall through to HTMLImageElement fallback
    }
  }

  return new Promise((resolve) => {
    const objUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      resolve({ source: img, width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      resolve(null);
    };
    img.src = objUrl;
  });
}

async function fetchImageBlob(
  url: string,
  cache: Cache | null,
  imageId: string | null,
  signal?: AbortSignal
): Promise<Blob | null> {
  if (signal?.aborted) return null;

  // 1. Check Cache API first (instant when saved offline or visited earlier)
  if (cache) {
    try {
      const exact = await cache.match(url);
      if (exact && exact.ok) return await exact.blob();
      if (imageId) {
        const alt800 = await cache.match(`/api/image?id=${encodeURIComponent(imageId)}&sz=800`);
        if (alt800 && alt800.ok) return await alt800.blob();
      }
    } catch {
      // Continue to network fetch
    }
  }

  // 2. Network fetch with hard per-image timeout
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = window.setTimeout(() => controller.abort(), PER_IMAGE_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      credentials: 'same-origin',
    });
    if (!res.ok) return null;
    if (cache) {
      cache.put(url, res.clone()).catch(() => undefined);
    }
    return await res.blob();
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

async function loadLogoBitmap(): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  close?: () => void;
} | null> {
  try {
    const res = await fetch('/logo.png', { credentials: 'same-origin' });
    if (!res.ok) return null;
    return await decodeImageBlob(await res.blob());
  } catch {
    return null;
  }
}

/** Draws an image cropped to exact marketing-card bounds when nearly square. */
function drawCroppedProductImage(
  ctx: CanvasRenderingContext2D,
  img: { source: CanvasImageSource; width: number; height: number },
  productCode: string,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
) {
  const override = IMAGE_CROP_OVERRIDES[productCode];
  let crop: CropBox | null = null;
  if (override === 'contain') {
    crop = null;
  } else if (override) {
    crop = override;
  } else if (isNearlySquare(img.width, img.height)) {
    crop = DEFAULT_SQUARE_CROP;
  }

  const sx = crop ? (crop.left / 100) * img.width : 0;
  const sy = crop ? (crop.top / 100) * img.height : 0;
  const sw = crop ? ((crop.right - crop.left) / 100) * img.width : img.width;
  const sh = crop ? ((crop.bottom - crop.top) / 100) * img.height : img.height;

  const scale = Math.min(boxW / sw, boxH / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  const dx = boxX + (boxW - dw) / 2;
  const dy = boxY + (boxH - dh) / 2;

  ctx.drawImage(img.source, sx, sy, sw, sh, dx, dy, dw, dh);
}

function drawCoverCorners(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  len: number
) {
  ctx.save();
  ctx.strokeStyle = 'rgba(232, 202, 130, 0.72)';
  ctx.lineWidth = mm(0.42);
  // Top-right
  ctx.beginPath();
  ctx.moveTo(x + w - len, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + len);
  ctx.stroke();
  // Top-left
  ctx.beginPath();
  ctx.moveTo(x + len, y);
  ctx.lineTo(x, y);
  ctx.lineTo(x, y + len);
  ctx.stroke();
  // Bottom-right
  ctx.beginPath();
  ctx.moveTo(x + w - len, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y + h - len);
  ctx.stroke();
  // Bottom-left
  ctx.beginPath();
  ctx.moveTo(x + len, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + h - len);
  ctx.stroke();
  ctx.restore();
}

function drawOrnamentRule(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  y: number,
  barWidth: number,
  centered: boolean
) {
  ctx.save();
  ctx.fillStyle = '#E8CA82';
  const diamond = mm(1.55);
  const gap = mm(2.2);
  if (centered) {
    ctx.fillRect(centerX + diamond / 2 + gap, y - mm(0.25), barWidth, mm(0.5));
    ctx.fillRect(centerX - diamond / 2 - gap - barWidth, y - mm(0.25), barWidth, mm(0.5));
    ctx.translate(centerX, y);
  } else {
    // RTL right-aligned
    ctx.fillRect(centerX - barWidth, y - mm(0.25), barWidth, mm(0.5));
    ctx.translate(centerX - barWidth - gap - diamond / 2, y);
    ctx.fillRect(-gap - diamond / 2 - barWidth * 0.45, -mm(0.25), barWidth * 0.45, mm(0.5));
  }
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-diamond / 2, -diamond / 2, diamond, diamond);
  ctx.restore();
}

function drawLogoTile(
  ctx: CanvasRenderingContext2D,
  logo: { source: CanvasImageSource; width: number; height: number } | null,
  x: number,
  y: number,
  size: number,
  radius: number
) {
  ctx.save();
  roundRectPath(ctx, x, y, size, size, radius);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = 'rgba(232, 202, 130, 0.72)';
  ctx.lineWidth = mm(0.28);
  ctx.stroke();

  if (logo && logo.width > 0 && logo.height > 0) {
    const pad = size * 0.1;
    const inner = size - pad * 2;
    const sc = Math.min(inner / logo.width, inner / logo.height);
    const dw = logo.width * sc;
    const dh = logo.height * sc;
    ctx.drawImage(logo.source, x + (size - dw) / 2, y + (size - dh) / 2, dw, dh);
  }
  ctx.restore();
}

function drawBanner(
  ctx: CanvasRenderingContext2D,
  theme: GroupTheme,
  logo: { source: CanvasImageSource; width: number; height: number } | null,
  kicker: string,
  title: string,
  badgeText: string
) {
  const bx = mm(4.2);
  const by = mm(4);
  const bw = CANVAS_W - mm(8.4);
  const bh = mm(15.5);

  ctx.save();
  roundRectPath(ctx, bx, by, bw, bh, mm(3));
  const grad = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
  grad.addColorStop(0, theme.deep);
  grad.addColorStop(1, theme.primary);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.clip();

  // Subtle decorative arc
  ctx.beginPath();
  ctx.arc(bx + mm(6), by + mm(2), mm(13), 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.055)';
  ctx.fill();

  // Gold bottom stripe
  const goldGrad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  goldGrad.addColorStop(0, '#B98E3F');
  goldGrad.addColorStop(0.5, theme.accent);
  goldGrad.addColorStop(1, '#B98E3F');
  ctx.fillStyle = goldGrad;
  ctx.fillRect(bx, by + bh - mm(0.95), bw, mm(0.95));
  ctx.restore();

  // Left side: logo tile + count pill
  const logoSize = mm(8.4);
  drawLogoTile(ctx, logo, bx + mm(3.2), by + (bh - mm(0.95) - logoSize) / 2, logoSize, mm(2));

  setFont(ctx, 700, 6.2);
  const badgeW = Math.max(mm(14), ctx.measureText(badgeText).width + mm(4.4));
  const badgeH = mm(5.6);
  const badgeX = bx + mm(3.2) + logoSize + mm(2.2);
  const badgeY = by + (bh - mm(0.95) - badgeH) / 2;
  ctx.save();
  roundRectPath(ctx, badgeX, badgeY, badgeW, badgeH, mm(1.6));
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fill();
  ctx.strokeStyle = `${theme.accent}B0`;
  ctx.lineWidth = mm(0.24);
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, badgeX + badgeW / 2, badgeY + badgeH / 2 + mm(0.15));
  ctx.restore();

  // Right side: kicker + title
  const textRight = bx + bw - mm(3.8);
  const maxTextW = textRight - (badgeX + badgeW + mm(3));
  ctx.save();
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';

  setFont(ctx, 600, 5.8);
  ctx.fillStyle = '#E8CA82';
  ctx.fillText(truncateText(ctx, kicker, maxTextW), textRight, by + mm(6.0));

  setFont(ctx, 700, 10.6);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(truncateText(ctx, title, maxTextW), textRight, by + mm(11.8));
  ctx.restore();
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  theme: GroupTheme,
  leftText: string,
  pageNumber: number,
  totalPages: number
) {
  const y = CANVAS_H - mm(3.5) - mm(6.2);
  const h = mm(6.2);
  const x = mm(4.2);
  const w = CANVAS_W - mm(8.4);

  // Subtle divider line
  ctx.save();
  ctx.strokeStyle = 'rgba(23, 33, 29, 0.10)';
  ctx.lineWidth = mm(0.22);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.stroke();

  // Page number pill on left
  const label = `${pageNumber} / ${totalPages}`;
  setFont(ctx, 700, 6.4);
  const pillW = Math.max(mm(13.5), ctx.measureText(label).width + mm(4.4));
  const pillH = mm(4.6);
  const pillY = y + (h - pillH) / 2 + mm(0.35);
  roundRectPath(ctx, x, pillY, pillW, pillH, mm(1.4));
  const grad = ctx.createLinearGradient(x, pillY, x + pillW, pillY + pillH);
  grad.addColorStop(0, theme.deep);
  grad.addColorStop(1, theme.primary);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.direction = 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + pillW / 2, pillY + pillH / 2 + mm(0.12));

  // Right side: gold dot + metadata text
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.arc(x + w - mm(1.1), pillY + pillH / 2, mm(0.85), 0, Math.PI * 2);
  ctx.fill();

  setFont(ctx, 600, 5.9);
  ctx.fillStyle = '#55625C';
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    truncateText(ctx, leftText, w - pillW - mm(6)),
    x + w - mm(3.2),
    pillY + pillH / 2 + mm(0.1)
  );
  ctx.restore();
}

function drawCoverPage(
  ctx: CanvasRenderingContext2D,
  logo: { source: CanvasImageSource; width: number; height: number } | null,
  companyName: string,
  subtitle: string,
  monthYear: string,
  printDate: string,
  productCount: number,
  groupCount: number,
  totalPages: number
) {
  const splitY = mm(112);

  // Top emerald block
  ctx.save();
  const topGrad = ctx.createLinearGradient(0, 0, CANVAS_W, splitY);
  topGrad.addColorStop(0, '#0F2A22');
  topGrad.addColorStop(0.55, '#1B4639');
  topGrad.addColorStop(1, '#25604E');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, CANVAS_W, splitY);

  // Subtle decorative halos
  ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.beginPath();
  ctx.arc(mm(16), mm(20), mm(26), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(212, 174, 95, 0.09)';
  ctx.beginPath();
  ctx.arc(mm(96), mm(96), mm(28), 0, Math.PI * 2);
  ctx.fill();

  drawCoverCorners(ctx, mm(6), mm(6), CANVAS_W - mm(12), splitY - mm(12), mm(5.5));

  // Logo + brand top right
  drawLogoTile(ctx, logo, CANVAS_W - mm(10.5) - mm(13), mm(11), mm(13), mm(3));
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  setFont(ctx, 700, 9.5);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(truncateText(ctx, companyName, mm(52)), CANVAS_W - mm(26), mm(17.2));
  setFont(ctx, 500, 6.4);
  ctx.fillStyle = '#E8CA82';
  ctx.fillText('أدوات المطبخ والتقديم', CANVAS_W - mm(26), mm(21.8));

  // Date badge top left
  setFont(ctx, 600, 6.4);
  const dw = Math.max(mm(20), ctx.measureText(monthYear).width + mm(5.2));
  roundRectPath(ctx, mm(10.5), mm(13.5), dw, mm(6.8), mm(2));
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(232, 202, 130, 0.55)';
  ctx.lineWidth = mm(0.24);
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(monthYear, mm(10.5) + dw / 2, mm(13.5) + mm(3.5));

  // Title block
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  setFont(ctx, 600, 6.8);
  ctx.fillStyle = '#E8CA82';
  ctx.fillText('الإصدار المعتمد · أسعار محدّثة', CANVAS_W - mm(10.5), mm(50));

  setFont(ctx, 700, 24.5);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('كتالوج المنتجات', CANVAS_W - mm(10.5), mm(65));

  drawOrnamentRule(ctx, CANVAS_W - mm(10.5), mm(72.5), mm(19), false);

  setFont(ctx, 500, 8.6);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  const subLines = wrapLines(ctx, subtitle, CANVAS_W - mm(21), 2);
  subLines.forEach((line, idx) => {
    ctx.fillText(line, CANVAS_W - mm(10.5), mm(82) + idx * mm(5.8));
  });
  ctx.restore();

  // Gold separator bar
  ctx.save();
  const goldGrad = ctx.createLinearGradient(0, 0, CANVAS_W, 0);
  goldGrad.addColorStop(0, '#B98E3F');
  goldGrad.addColorStop(0.5, '#EED394');
  goldGrad.addColorStop(1, '#B98E3F');
  ctx.fillStyle = goldGrad;
  ctx.fillRect(0, splitY, CANVAS_W, mm(2.2));
  ctx.restore();

  // Bottom warm cream panel
  ctx.save();
  ctx.fillStyle = '#F4F2EC';
  ctx.fillRect(0, splitY + mm(2.2), CANVAS_W, CANVAS_H - splitY - mm(2.2));

  // Decorative emblem card
  const cardX = mm(9);
  const cardY = splitY + mm(9);
  const cardW = CANVAS_W - mm(18);
  const cardH = mm(31);
  roundRectPath(ctx, cardX, cardY, cardW, cardH, mm(4));
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#DCE3DD';
  ctx.lineWidth = mm(0.28);
  ctx.stroke();

  // Emblem rings + logo inside the cream card
  const cx = CANVAS_W / 2;
  const cy = cardY + cardH / 2;
  ctx.strokeStyle = 'rgba(31, 77, 63, 0.14)';
  ctx.lineWidth = mm(0.3);
  ctx.beginPath();
  ctx.arc(cx, cy, mm(12.2), 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(212, 174, 95, 0.52)';
  ctx.lineWidth = mm(0.4);
  ctx.beginPath();
  ctx.arc(cx, cy, mm(9.6), 0, Math.PI * 2);
  ctx.stroke();
  drawLogoTile(ctx, logo, cx - mm(7.4), cy - mm(7.4), mm(14.8), mm(3.2));

  // 3 colored stat cards
  const statsY = cardY + cardH + mm(7);
  const statsGap = mm(3);
  const statW = (cardW - statsGap * 2) / 3;
  const statH = mm(21);
  const stats = [
    { value: String(productCount), label: 'صنف', accent: '#1F4D3F' },
    { value: String(groupCount), label: 'مجموعة', accent: '#1C4E59' },
    { value: String(totalPages), label: 'صفحة', accent: '#C6973F' },
  ];
  stats.forEach((st, idx) => {
    const sx = cardX + cardW - (idx + 1) * statW - idx * statsGap;
    roundRectPath(ctx, sx, statsY, statW, statH, mm(3));
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#DCE3DD';
    ctx.lineWidth = mm(0.25);
    ctx.stroke();

    ctx.fillStyle = st.accent;
    roundRectPath(ctx, sx + mm(3.5), statsY + mm(2.2), statW - mm(7), mm(1.1), mm(0.6));
    ctx.fill();

    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    setFont(ctx, 700, 14.5);
    ctx.fillStyle = st.accent;
    ctx.fillText(st.value, sx + statW / 2, statsY + mm(12.8));

    ctx.direction = 'rtl';
    setFont(ctx, 600, 6.8);
    ctx.fillStyle = '#55625C';
    ctx.fillText(st.label, sx + statW / 2, statsY + mm(17.8));
  });

  // Footer strip
  setFont(ctx, 600, 6.6);
  ctx.fillStyle = '#55625C';
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`الأسعار بالجنيه المصري  ·  ${printDate}`, CANVAS_W / 2, CANVAS_H - mm(6.5));
  ctx.restore();
}

function drawIndexPage(
  ctx: CanvasRenderingContext2D,
  logo: { source: CanvasImageSource; width: number; height: number } | null,
  companyName: string,
  entries: Array<{ group: string; count: number; startPage: number; order: number; themeIndex: number }>,
  totalGroups: number,
  totalProducts: number,
  chunkIndex: number,
  pageNumber: number,
  totalPages: number
) {
  ctx.fillStyle = '#F4F2EC';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  drawBanner(
    ctx,
    GROUP_THEMES[0],
    logo,
    chunkIndex === 0 ? 'محتويات الإصدار' : 'تابع محتويات الإصدار',
    chunkIndex === 0 ? 'فهرس المجموعات' : 'فهرس المجموعات (تابع)',
    `${totalGroups} مجموعة`
  );

  // Intro line
  const introY = mm(24.5);
  ctx.save();
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  setFont(ctx, 600, 6.8);
  ctx.fillStyle = '#55625C';
  ctx.fillText('توزيع الأصناف على صفحات الكتالوج', CANVAS_W - mm(4.8), introY);
  ctx.textAlign = 'left';
  setFont(ctx, 700, 6.8);
  ctx.fillStyle = '#1F4D3F';
  ctx.fillText(`${totalProducts} صنف`, mm(4.8), introY);
  ctx.restore();

  const columns = entries.length <= 10 ? 1 : 2;
  const rows = Math.max(1, Math.ceil(entries.length / columns));
  const areaX = mm(4.2);
  const areaY = mm(29);
  const areaW = CANVAS_W - mm(8.4);
  const areaH = CANVAS_H - areaY - mm(12.5);
  const colGap = mm(2.6);
  const rowGap = mm(2.2);
  const cellW = (areaW - colGap * (columns - 1)) / columns;
  const cellH = Math.min(mm(14.5), (areaH - rowGap * (rows - 1)) / rows);

  entries.forEach((entry, idx) => {
    const col = idx % columns;
    const row = Math.floor(idx / columns);
    const theme = GROUP_THEMES[entry.themeIndex];
    // RTL column placement
    const x = areaX + (columns - 1 - col) * (cellW + colGap);
    const y = areaY + row * (cellH + rowGap);

    ctx.save();
    roundRectPath(ctx, x, y, cellW, cellH, mm(2.2));
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = mm(0.24);
    ctx.stroke();

    // Right accent strip
    ctx.fillStyle = theme.primary;
    roundRectPath(ctx, x + cellW - mm(1.4), y + mm(0.6), mm(1.4), cellH - mm(1.2), mm(0.7));
    ctx.fill();

    // Number badge (right)
    const numSize = Math.min(mm(7.4), cellH - mm(3.2));
    const numX = x + cellW - mm(3.0) - numSize;
    const numY = y + (cellH - numSize) / 2;
    roundRectPath(ctx, numX, numY, numSize, numSize, mm(1.6));
    ctx.fillStyle = theme.soft;
    ctx.fill();
    ctx.fillStyle = theme.primary;
    setFont(ctx, 700, 6.6);
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(entry.order).padStart(2, '0'), numX + numSize / 2, numY + numSize / 2 + mm(0.1));

    // Page badge (left)
    const pgW = Math.min(mm(9.2), cellH - mm(2.4));
    const pgH = Math.min(mm(7.2), cellH - mm(3.4));
    const pgX = x + mm(2.2);
    const pgY = y + (cellH - pgH) / 2;
    roundRectPath(ctx, pgX, pgY, pgW, pgH, mm(1.6));
    const grad = ctx.createLinearGradient(pgX, pgY, pgX + pgW, pgY + pgH);
    grad.addColorStop(0, theme.deep);
    grad.addColorStop(1, theme.primary);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    setFont(ctx, 700, 6.6);
    ctx.fillText(String(entry.startPage), pgX + pgW / 2, pgY + pgH / 2 + mm(0.1));

    // Group name & count
    const textRight = numX - mm(2.2);
    const maxTextW = textRight - (pgX + pgW + mm(1.8));
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    setFont(ctx, 700, columns === 1 ? 8.2 : 6.7);
    ctx.fillStyle = '#17211D';
    ctx.fillText(truncateText(ctx, entry.group, maxTextW), textRight, y + cellH * 0.46);

    setFont(ctx, 600, columns === 1 ? 6.4 : 5.6);
    ctx.fillStyle = '#5C6D65';
    ctx.fillText(`${entry.count} صنف`, textRight, y + cellH * 0.78);
    ctx.restore();
  });

  drawFooter(ctx, GROUP_THEMES[0], `${companyName} · الأسعار بالجنيه المصري`, pageNumber, totalPages);
}

function drawProductCard(
  ctx: CanvasRenderingContext2D,
  product: Product,
  img: { source: CanvasImageSource; width: number; height: number } | null,
  theme: GroupTheme,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const accentH = mm(1.2);
  const imgWrapH = mm(29.8);
  const priceBarH = mm(6.8);
  const bodyY = y + accentH + imgWrapH;
  const bodyH = h - accentH - imgWrapH - priceBarH;

  ctx.save();
  roundRectPath(ctx, x, y, w, h, mm(3));
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = mm(0.28);
  ctx.stroke();
  ctx.clip();

  // Top gradient accent bar
  const topGrad = ctx.createLinearGradient(x, y, x + w, y);
  topGrad.addColorStop(0, theme.accent);
  topGrad.addColorStop(0.55, theme.primary);
  topGrad.addColorStop(1, theme.deep);
  ctx.fillStyle = topGrad;
  ctx.fillRect(x, y, w, accentH);

  // Image stage
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(x, y + accentH, w, imgWrapH);
  if (img && img.width > 0 && img.height > 0) {
    drawCroppedProductImage(
      ctx,
      img,
      product.code,
      x + mm(1.1),
      y + accentH + mm(0.9),
      w - mm(2.2),
      imgWrapH - mm(1.8)
    );
  } else {
    ctx.fillStyle = '#FAF8F5';
    ctx.fillRect(x, y + accentH, w, imgWrapH);
    setFont(ctx, 500, 6.2);
    ctx.fillStyle = '#829089';
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('الصورة غير متاحة', x + w / 2, y + accentH + imgWrapH / 2);
  }

  // Divider below image
  ctx.strokeStyle = theme.soft;
  ctx.lineWidth = mm(0.28);
  ctx.beginPath();
  ctx.moveTo(x, y + accentH + imgWrapH);
  ctx.lineTo(x + w, y + accentH + imgWrapH);
  ctx.stroke();

  // Body: family + 2-line name + code/model chip
  const padX = mm(2.0);
  const textRight = x + w - padX;
  const maxTextW = w - padX * 2;
  let cursorY = bodyY + mm(2.4);

  if (product.family) {
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.arc(textRight - mm(0.65), cursorY - mm(0.65), mm(0.62), 0, Math.PI * 2);
    ctx.fill();

    setFont(ctx, 700, 5.8);
    ctx.fillStyle = theme.primary;
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(truncateText(ctx, product.family, maxTextW - mm(2.2)), textRight - mm(2.0), cursorY);
    cursorY += mm(2.9);
  }

  setFont(ctx, 700, 7.2);
  ctx.fillStyle = '#16231D';
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  const nameLines = wrapLines(ctx, product.displayName || product.name, maxTextW, 2);
  nameLines.forEach((line, idx) => {
    ctx.fillText(line, textRight, cursorY + idx * mm(3.25));
  });

  // Compact code & model chip at bottom of card body
  const chipText = product.model ? `كود ${product.code} · ${product.model}` : `كود ${product.code}`;
  setFont(ctx, 700, 5.4);
  const chipW = Math.min(maxTextW, ctx.measureText(chipText).width + mm(3.0));
  const chipH = mm(3.3);
  const chipX = x + w - padX - chipW;
  const chipY = bodyY + bodyH - chipH - mm(0.85);
  roundRectPath(ctx, chipX, chipY, chipW, chipH, mm(1.1));
  ctx.fillStyle = theme.soft;
  ctx.fill();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = mm(0.18);
  ctx.stroke();

  ctx.fillStyle = '#1E3129';
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(truncateText(ctx, chipText, chipW - mm(1.4)), chipX + chipW / 2, chipY + chipH / 2 + mm(0.1));

  // Bottom emerald/chapter price bar
  const py = y + h - priceBarH;
  const priceGrad = ctx.createLinearGradient(x, py, x + w, py);
  priceGrad.addColorStop(0, theme.deep);
  priceGrad.addColorStop(1, theme.primary);
  ctx.fillStyle = priceGrad;
  ctx.fillRect(x, py, w, priceBarH);

  ctx.fillStyle = `${theme.accent}B0`;
  ctx.fillRect(x, py, w, mm(0.32));

  setFont(ctx, 600, 5.8);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText('السعر', x + w - mm(2.2), py + priceBarH / 2 + mm(0.15));

  const numericPrice = formatPriceEgp(product.price).replace(' ج.م', '');
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  setFont(ctx, 700, 10.6);
  ctx.fillStyle = '#FFFFFF';
  const numW = ctx.measureText(numericPrice).width;
  ctx.fillText(numericPrice, x + mm(2.2), py + priceBarH / 2 + mm(0.18));

  setFont(ctx, 700, 6.4);
  ctx.fillStyle = '#F0D594';
  ctx.fillText('ج.م', x + mm(2.2) + numW + mm(1.0), py + priceBarH / 2 + mm(0.35));

  ctx.restore();
}

function drawBackCoverPage(
  ctx: CanvasRenderingContext2D,
  logo: { source: CanvasImageSource; width: number; height: number } | null,
  companyName: string,
  monthYear: string,
  printDate: string,
  productCount: number,
  groupCount: number,
  totalPages: number
) {
  ctx.save();
  const bg = ctx.createLinearGradient(0, 0, CANVAS_W, CANVAS_H);
  bg.addColorStop(0, '#0E261E');
  bg.addColorStop(0.5, '#194034');
  bg.addColorStop(1, '#235948');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  drawCoverCorners(ctx, mm(6), mm(6), CANVAS_W - mm(12), CANVAS_H - mm(12), mm(6));

  // Logo halo ring
  const cx = CANVAS_W / 2;
  const cy = mm(64);
  ctx.strokeStyle = 'rgba(232, 202, 130, 0.36)';
  ctx.lineWidth = mm(0.42);
  ctx.beginPath();
  ctx.arc(cx, cy, mm(19.5), 0, Math.PI * 2);
  ctx.stroke();
  drawLogoTile(ctx, logo, cx - mm(14), cy - mm(14), mm(28), mm(5.5));

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  setFont(ctx, 600, 7.2);
  ctx.fillStyle = '#E8CA82';
  ctx.fillText('دليل المبيعات والمنتجات', cx, mm(96));

  setFont(ctx, 700, 14.5);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(truncateText(ctx, companyName, CANVAS_W - mm(20)), cx, mm(106));

  drawOrnamentRule(ctx, cx, mm(112), mm(18), true);

  setFont(ctx, 500, 7.6);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.84)';
  const noteLines = wrapLines(
    ctx,
    'جميع الأسعار المعروضة بالجنيه المصري وقابلة للتحديث وفق آخر قائمة أسعار معتمدة.',
    CANVAS_W - mm(24),
    2
  );
  noteLines.forEach((line, idx) => {
    ctx.fillText(line, cx, mm(122) + idx * mm(5.5));
  });

  // Summary strip
  const boxW = CANVAS_W - mm(22);
  const boxX = mm(11);
  const boxY = mm(140);
  const boxH = mm(21);
  roundRectPath(ctx, boxX, boxY, boxW, boxH, mm(3.5));
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(232, 202, 130, 0.35)';
  ctx.lineWidth = mm(0.28);
  ctx.stroke();

  const items = [
    { v: String(productCount), l: 'صنف مصوّر' },
    { v: String(groupCount), l: 'مجموعة' },
    { v: String(totalPages), l: 'صفحة' },
  ];
  items.forEach((it, idx) => {
    const segW = boxW / 3;
    const scx = boxX + boxW - (idx + 0.5) * segW;
    ctx.direction = 'ltr';
    setFont(ctx, 700, 12.5);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(it.v, scx, boxY + mm(10.5));
    ctx.direction = 'rtl';
    setFont(ctx, 500, 6.2);
    ctx.fillStyle = '#E8CA82';
    ctx.fillText(it.l, scx, boxY + mm(16.2));
  });

  setFont(ctx, 600, 6.4);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.textBaseline = 'middle';
  ctx.fillText(`إصدار ${monthYear}  ·  ${printDate}`, cx, CANVAS_H - mm(11));
  ctx.restore();
}

/**
 * Generates and downloads a real multi-page mobile catalog PDF using direct Canvas 2D
 * rendering + jsPDF (zero DOM cloning, instant offline cache reuse, cancellable).
 */
export async function exportCatalogToPdf(options: CatalogPdfOptions): Promise<number> {
  const {
    companyName,
    selectedGroup,
    selectedFamily,
    query,
    monthYear,
    printDate,
    products,
    filename,
    onStageChange,
    onProgress,
    signal,
  } = options;

  if (products.length === 0) {
    throw new Error('No products to export.');
  }

  // Group products while preserving order
  const groupMap = new Map<string, Product[]>();
  for (const product of products) {
    const key = product.group || 'عام';
    if (!groupMap.has(key)) groupMap.set(key, []);
    groupMap.get(key)!.push(product);
  }
  const groups = Array.from(groupMap.entries());

  const indexChunks = chunkArray(
    groups.map(([group, items]) => ({ group, count: items.length })),
    PDF_INDEX_PER_PAGE
  );
  const indexPageCount = Math.max(1, indexChunks.length);

  let pageCursor = 2 + indexPageCount;
  const indexEntries: Array<{
    group: string;
    count: number;
    startPage: number;
    order: number;
    themeIndex: number;
    chunkIndex: number;
  }> = [];
  const groupPages: Array<{
    group: string;
    groupIndex: number;
    groupItemCount: number;
    pageItems: Product[];
    pageIndex: number;
    pagesCount: number;
    pageNumber: number;
  }> = [];

  groups.forEach(([groupName, items], groupIndex) => {
    const pages = chunkArray(items, PDF_CARDS_PER_PAGE);
    indexEntries.push({
      group: groupName,
      count: items.length,
      startPage: pageCursor,
      order: groupIndex + 1,
      themeIndex: groupIndex % GROUP_THEMES.length,
      chunkIndex: Math.floor(groupIndex / PDF_INDEX_PER_PAGE),
    });
    pages.forEach((pageItems, pageIndex) => {
      groupPages.push({
        group: groupName,
        groupIndex,
        groupItemCount: items.length,
        pageItems,
        pageIndex,
        pagesCount: pages.length,
        pageNumber: pageCursor + pageIndex,
      });
    });
    pageCursor += pages.length;
  });

  const totalPages = pageCursor;
  const subtitle =
    [selectedGroup, selectedFamily, query.trim() ? `بحث: ${query.trim()}` : '']
      .filter(Boolean)
      .join(' · ') || 'أدوات المطبخ والتقديم بأسعار محدّثة';

  // Ensure Arabic webfont + jsPDF are ready
  const [{ jsPDF }] = await Promise.all([
    import('jspdf'),
    document.fonts?.ready ? document.fonts.ready.catch(() => undefined) : Promise.resolve(),
  ]);

  if (signal?.aborted) throw createAbortError();

  // Stage 1: Fetch all unique sz=400 blobs into memory (Cache API hit is <1ms!)
  onStageChange?.('images');
  const uniqueItems = Array.from(
    new Map(
      products
        .map((p) => {
          const url = getProxiedImageUrl(p.imageId, 400);
          return url ? ([url, { url, imageId: p.imageId }] as const) : null;
        })
        .filter((x): x is readonly [string, { url: string; imageId: string | null }] => Boolean(x))
    ).values()
  );

  const cache = typeof caches !== 'undefined' ? await caches.open(OFFLINE_IMAGE_CACHE).catch(() => null) : null;
  const blobMap = new Map<string, Blob>();
  let loadedImages = 0;
  let cursor = 0;
  onProgress?.({ loaded: 0, total: uniqueItems.length });

  const logoPromise = loadLogoBitmap();

  async function fetchWorker() {
    while (cursor < uniqueItems.length) {
      if (signal?.aborted) return;
      const idx = cursor;
      cursor += 1;
      const item = uniqueItems[idx];
      const blob = await fetchImageBlob(item.url, cache, item.imageId, signal);
      if (blob) blobMap.set(item.url, blob);
      loadedImages += 1;
      if (!signal?.aborted) {
        onProgress?.({ loaded: loadedImages, total: uniqueItems.length });
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(FETCH_CONCURRENCY, Math.max(1, uniqueItems.length)) }, () =>
      fetchWorker()
    )
  );

  if (signal?.aborted) throw createAbortError();

  const logo = await logoPromise;

  // Stage 2: Draw every page directly onto one reused <canvas> and push JPEG to jsPDF
  onStageChange?.('pages');
  onProgress?.({ loaded: 0, total: totalPages });

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [PAGE_WIDTH_MM, PAGE_HEIGHT_MM],
    compress: true,
  });

  let writtenPages = 0;
  const pushPage = async () => {
    const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    if (writtenPages > 0) {
      pdf.addPage([PAGE_WIDTH_MM, PAGE_HEIGHT_MM], 'portrait');
    }
    pdf.addImage(dataUrl, 'JPEG', 0, 0, PAGE_WIDTH_MM, PAGE_HEIGHT_MM, undefined, 'FAST');
    writtenPages += 1;
    onProgress?.({ loaded: writtenPages, total: totalPages });
    // Yield cleanly so the progress bar animates and cancel button responds immediately
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
  };

  try {
    // 1. Cover page
    if (signal?.aborted) throw createAbortError();
    drawCoverPage(
      ctx,
      logo,
      companyName,
      subtitle,
      monthYear,
      printDate,
      products.length,
      groups.length,
      totalPages
    );
    await pushPage();

    // 2. Index pages
    for (let ci = 0; ci < indexChunks.length; ci += 1) {
      if (signal?.aborted) throw createAbortError();
      const entries = indexEntries.filter((e) => e.chunkIndex === ci);
      drawIndexPage(
        ctx,
        logo,
        companyName,
        entries,
        groups.length,
        products.length,
        ci,
        ci + 2,
        totalPages
      );
      await pushPage();
    }

    // 3. Product pages (decode only 6 images per page, then immediately release!)
    const gridX = mm(4.2);
    const gridY = mm(22.1);
    const gridGap = mm(2.4);
    const gridW = CANVAS_W - mm(8.4);
    const gridH = CANVAS_H - gridY - mm(11.9);
    const cardW = (gridW - gridGap) / 2;
    const cardH = (gridH - gridGap * 2) / 3;

    for (const page of groupPages) {
      if (signal?.aborted) throw createAbortError();
      const theme = GROUP_THEMES[page.groupIndex % GROUP_THEMES.length];

      ctx.fillStyle = '#F4F2EC';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      drawBanner(
        ctx,
        theme,
        logo,
        `القسم ${String(page.groupIndex + 1).padStart(2, '0')} من ${String(groups.length).padStart(2, '0')}${
          page.pagesCount > 1 ? ` · صفحة ${page.pageIndex + 1} / ${page.pagesCount}` : ''
        }`,
        page.group,
        `${page.groupItemCount} صنف`
      );

      // Decode up to 6 page images in parallel
      const decoded = await Promise.all(
        page.pageItems.map(async (p) => {
          const url = getProxiedImageUrl(p.imageId, 400);
          const blob = url ? blobMap.get(url) : undefined;
          return blob ? decodeImageBlob(blob) : null;
        })
      );

      page.pageItems.forEach((product, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        // RTL 2-column order: right card first
        const cx = gridX + (1 - col) * (cardW + gridGap);
        const cy = gridY + row * (cardH + gridGap);
        drawProductCard(ctx, product, decoded[idx], theme, cx, cy, cardW, cardH);
      });

      // Immediately release ImageBitmaps to keep mobile RAM minimal
      decoded.forEach((d) => d?.close?.());

      drawFooter(ctx, theme, `${companyName} · ${printDate}`, page.pageNumber, totalPages);
      await pushPage();
    }

    // 4. Closing back cover
    if (signal?.aborted) throw createAbortError();
    drawBackCoverPage(
      ctx,
      logo,
      companyName,
      monthYear,
      printDate,
      products.length,
      groups.length,
      totalPages
    );
    await pushPage();

    if (signal?.aborted) throw createAbortError();
    pdf.save(filename);
    return writtenPages;
  } finally {
    logo?.close?.();
    blobMap.clear();
    canvas.width = 0;
    canvas.height = 0;
  }
}
