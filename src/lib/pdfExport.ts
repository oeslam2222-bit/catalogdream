/**
 * Direct client-side PDF export (no print dialog).
 * Every rendered `.pdf-page` element is captured with html2canvas-pro and written
 * as one real page of a 108mm x 192mm PDF file using jsPDF.
 */

export interface PdfExportProgress {
  loaded: number;
  total: number;
}

const IMAGE_TIMEOUT_MS = 20_000;
const PAGE_WIDTH_MM = 108;
const PAGE_HEIGHT_MM = 192;
const RENDER_SCALE = 3;
const JPEG_QUALITY = 0.92;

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

/** Preloads every image URL so the export canvas can draw them instantly. */
export function preloadPdfImages(
  urls: string[],
  onProgress?: (progress: PdfExportProgress) => void
): Promise<void> {
  if (urls.length === 0) {
    onProgress?.({ loaded: 0, total: 0 });
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    let finished = false;
    let loadedCount = 0;
    const done = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timeoutId);
      resolve();
    };
    const timeoutId = window.setTimeout(done, IMAGE_TIMEOUT_MS);

    for (const url of urls) {
      const img = new Image();
      img.decoding = 'async';
      const onComplete = () => {
        loadedCount += 1;
        if (!finished) onProgress?.({ loaded: loadedCount, total: urls.length });
        if (loadedCount >= urls.length) done();
      };
      img.onload = onComplete;
      img.onerror = onComplete;
      img.src = url;
    }
  });
}

/** Waits until every <img> inside the export host has finished loading. */
export async function waitForElementImages(
  root: HTMLElement,
  timeoutMs = IMAGE_TIMEOUT_MS
): Promise<void> {
  const images = Array.from(root.querySelectorAll('img'));
  await Promise.all(
    images.map(
      (img) =>
        new Promise<void>((resolve) => {
          let timer: number | undefined;
          const finish = () => {
            img.removeEventListener('load', finish);
            img.removeEventListener('error', finish);
            if (timer !== undefined) window.clearTimeout(timer);
            const decoding = typeof img.decode === 'function' ? img.decode() : Promise.resolve();
            decoding.catch(() => undefined).finally(() => resolve());
          };
          if (img.complete) {
            finish();
            return;
          }
          timer = window.setTimeout(finish, timeoutMs);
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
  onProgress?: (progress: PdfExportProgress) => void
): Promise<number> {
  const pages = Array.from(host.querySelectorAll<HTMLElement>('.pdf-page'));
  if (pages.length === 0) {
    throw new Error('No PDF pages to render.');
  }

  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('html2canvas-pro'),
    import('jspdf'),
  ]);

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [PAGE_WIDTH_MM, PAGE_HEIGHT_MM],
    compress: true,
  });

  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i];
    onProgress?.({ loaded: i, total: pages.length });
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve());
    });

    const rect = page.getBoundingClientRect();
    const canvas = await html2canvas(page, {
      scale: RENDER_SCALE,
      backgroundColor: '#FFFFFF',
      useCORS: true,
      logging: false,
      imageTimeout: 15_000,
      imageSmoothing: true,
      imageSmoothingQuality: 'high',
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      windowWidth: Math.round(rect.width),
      windowHeight: Math.round(rect.height),
      scrollX: 0,
      scrollY: 0,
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

  pdf.save(filename);
  return pages.length;
}
