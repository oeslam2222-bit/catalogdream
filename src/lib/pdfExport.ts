/**
 * Direct client-side PDF export (no print dialog).
 * Every rendered `.pdf-page` element is captured with html2canvas-pro and written
 * as one real page of a 108mm x 192mm PDF file using jsPDF.
 *
 * Performance optimizations for large catalogs (500+ products / ~95+ pages):
 * - Concurrency-limited image preload with per-image timeouts (no 500-request burst)
 * - `ignoreElements` skips all sibling `.pdf-page` nodes during each capture
 * - Adaptive scale (2x for >30 pages, 2.5x otherwise) + JPEG 0.85 compression
 * - Full AbortSignal support so users can cancel anytime
 */

export interface PdfExportProgress {
  loaded: number;
  total: number;
}

const PER_IMAGE_TIMEOUT_MS = 8_000;
const PRELOAD_CONCURRENCY = 10;
const PAGE_WIDTH_MM = 108;
const PAGE_HEIGHT_MM = 192;
const JPEG_QUALITY = 0.85;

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

/**
 * Preloads unique image URLs with bounded concurrency and per-image timeouts
 * so large catalogs never saturate the browser or server proxy.
 */
export async function preloadPdfImages(
  urls: string[],
  onProgress?: (progress: PdfExportProgress) => void,
  signal?: AbortSignal
): Promise<void> {
  const total = urls.length;
  if (total === 0) {
    onProgress?.({ loaded: 0, total: 0 });
    return;
  }

  let loadedCount = 0;
  let cursor = 0;
  onProgress?.({ loaded: 0, total });

  const loadOne = (url: string) =>
    new Promise<void>((resolve) => {
      if (signal?.aborted) {
        resolve();
        return;
      }
      const img = new Image();
      img.decoding = 'async';
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        img.onload = null;
        img.onerror = null;
        loadedCount += 1;
        if (!signal?.aborted) {
          onProgress?.({ loaded: loadedCount, total });
        }
        resolve();
      };
      const onAbort = () => {
        img.src = '';
        finish();
      };
      const timer = window.setTimeout(finish, PER_IMAGE_TIMEOUT_MS);
      signal?.addEventListener('abort', onAbort, { once: true });
      img.onload = finish;
      img.onerror = finish;
      img.src = url;
    });

  async function worker() {
    while (cursor < total) {
      if (signal?.aborted) return;
      const idx = cursor;
      cursor += 1;
      await loadOne(urls[idx]);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(PRELOAD_CONCURRENCY, total) }, () => worker())
  );

  if (signal?.aborted) {
    throw createAbortError();
  }
}

/** Waits until every <img> inside the export host has finished loading (with short cap). */
export async function waitForElementImages(
  root: HTMLElement,
  timeoutMs = 5_000,
  signal?: AbortSignal
): Promise<void> {
  const images = Array.from(root.querySelectorAll('img')).filter((img) => !img.complete);
  if (images.length === 0) return;

  await Promise.all(
    images.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (signal?.aborted) {
            resolve();
            return;
          }
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            img.removeEventListener('load', finish);
            img.removeEventListener('error', finish);
            signal?.removeEventListener('abort', finish);
            window.clearTimeout(timer);
            resolve();
          };
          const timer = window.setTimeout(finish, timeoutMs);
          signal?.addEventListener('abort', finish, { once: true });
          img.addEventListener('load', finish);
          img.addEventListener('error', finish);
        })
    )
  );
}

/** Captures each `.pdf-page` element and saves a real PDF file. */
export async function exportElementPagesToPdf(
  host: HTMLElement,
  filename: string,
  onProgress?: (progress: PdfExportProgress) => void,
  signal?: AbortSignal
): Promise<number> {
  const pages = Array.from(host.querySelectorAll<HTMLElement>('.pdf-page'));
  if (pages.length === 0) {
    throw new Error('No PDF pages to render.');
  }

  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('html2canvas-pro'),
    import('jspdf'),
  ]);

  if (signal?.aborted) {
    throw createAbortError();
  }

  // Adaptive scale keeps full-catalog exports crisp yet fast & memory-safe on phones.
  const renderScale = pages.length > 30 ? 2 : 2.5;

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [PAGE_WIDTH_MM, PAGE_HEIGHT_MM],
    compress: true,
  });

  for (let i = 0; i < pages.length; i += 1) {
    if (signal?.aborted) {
      throw createAbortError();
    }

    const page = pages[i];
    onProgress?.({ loaded: i, total: pages.length });
    await new Promise<void>((resolve) => {
      window.setTimeout(() => requestAnimationFrame(() => resolve()), 0);
    });

    if (signal?.aborted) {
      throw createAbortError();
    }

    const rect = page.getBoundingClientRect();
    const isDarkPage =
      page.classList.contains('pdf-cover') ||
      page.classList.contains('pdf-back-cover');
    const canvas = await html2canvas(page, {
      scale: renderScale,
      backgroundColor: isDarkPage ? '#123127' : '#F4F2EC',
      useCORS: true,
      logging: false,
      imageTimeout: PER_IMAGE_TIMEOUT_MS,
      imageSmoothing: true,
      imageSmoothingQuality: 'high',
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      windowWidth: Math.round(rect.width),
      windowHeight: Math.round(rect.height),
      scrollX: 0,
      scrollY: 0,
      // Skip cloning all sibling .pdf-page nodes so each page capture stays O(1).
      ignoreElements: (el) =>
        el !== page && el.classList?.contains('pdf-page'),
    });

    const imageData = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    if (i > 0) {
      pdf.addPage([PAGE_WIDTH_MM, PAGE_HEIGHT_MM], 'portrait');
    }
    pdf.addImage(
      imageData,
      'JPEG',
      0,
      0,
      PAGE_WIDTH_MM,
      PAGE_HEIGHT_MM,
      undefined,
      'FAST'
    );
    canvas.width = 0;
    canvas.height = 0;
    onProgress?.({ loaded: i + 1, total: pages.length });
  }

  if (signal?.aborted) {
    throw createAbortError();
  }

  pdf.save(filename);
  return pages.length;
}
