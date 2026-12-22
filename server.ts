import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { parseCatalogCsv, splitCatalogByImage } from './src/lib/csv.ts';
import { getCatalogWithRevalidation } from './src/server/catalogService.ts';
import { getSheetId } from './src/server/env.ts';
import {
  handleAdminLogout,
  handleAdminSaveSheet,
  handleAdminTestSheet,
  handleAdminVerify,
  handleAuthLogout,
  handleAuthVerify,
  handleCatalog,
  handleCatalogLookup,
  handleConfig,
  handleHealth,
  handleImage,
} from './src/server/handlers.ts';
import { applySecurityHeaders } from './src/server/http.ts';

const PORT = Number(process.env.PORT || 3000);
const LOGO_SVG_PATH = path.resolve(process.cwd(), 'public/logo.svg');
const hasBrandLogo = () => fs.existsSync(LOGO_SVG_PATH);

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  // Global security & noindex headers
  app.use((req: Request, res: Response, next: NextFunction) => {
    applySecurityHeaders(req, res);
    next();
  });

  // Never serve raw uploaded spreadsheet assets over HTTP; block /dev/* in production
  app.use((req: Request, res: Response, next: NextFunction) => {
    let decodedPath = req.path;
    try {
      decodedPath = decodeURIComponent(req.path);
    } catch {
      decodedPath = req.path;
    }
    const normalized = path.posix.normalize(decodedPath).toLowerCase();
    if (normalized.startsWith('/assets/aistudio')) {
      res.status(404).end();
      return;
    }
    if (
      process.env.NODE_ENV === 'production' &&
      (normalized === '/dev' ||
        normalized.startsWith('/dev/') ||
        normalized.startsWith('/api/dev/'))
    ) {
      res.status(404).end();
      return;
    }
    next();
  });

  // Prevent browser 404 errors on /favicon.ico
  app.get('/favicon.ico', (_req: Request, res: Response) => {
    const iconPath = path.resolve(process.cwd(), 'public/logo.png');
    if (fs.existsSync(iconPath)) {
      res.type('image/png');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(iconPath);
      return;
    }
    res.status(204).end();
  });

  // Shared API routes (identical handlers deployed as Vercel Serverless Functions under /api/*)
  app.get('/api/config', (req: Request, res: Response) => {
    handleConfig(req, res, hasBrandLogo());
  });
  app.get('/api/health', async (req: Request, res: Response) => {
    await handleHealth(req, res);
  });
  app.post('/api/auth/verify', async (req: Request, res: Response) => {
    await handleAuthVerify(req, res);
  });
  app.post('/api/auth/logout', (req: Request, res: Response) => {
    handleAuthLogout(req, res);
  });
  app.get('/api/catalog', async (req: Request, res: Response) => {
    await handleCatalog(req, res);
  });
  app.get('/api/catalog/lookup', async (req: Request, res: Response) => {
    await handleCatalogLookup(req, res);
  });
  app.get('/api/image', async (req: Request, res: Response) => {
    await handleImage(req, res);
  });
  app.post('/api/admin/verify', async (req: Request, res: Response) => {
    await handleAdminVerify(req, res);
  });
  app.post('/api/admin/logout', (req: Request, res: Response) => {
    handleAdminLogout(req, res);
  });
  app.post('/api/admin/test', async (req: Request, res: Response) => {
    await handleAdminTestSheet(req, res);
  });
  app.post('/api/admin/sheet', async (req: Request, res: Response) => {
    await handleAdminSaveSheet(req, res);
  });

  // Dev-only endpoint for /dev/images visual crop audit (strictly blocked in production).
  app.get('/api/dev/images', async (_req: Request, res: Response) => {
    if (process.env.NODE_ENV === 'production') {
      res.status(404).end();
      return;
    }
    try {
      if (getSheetId()) {
        const { cache } = await getCatalogWithRevalidation(false);
        res.setHeader('Cache-Control', 'no-store');
        res.json({ products: cache.products });
        return;
      }
      const devCsvPath = path.resolve(
        process.cwd(),
        'public/assets/aistudio/____________________1fcad097'
      );
      if (fs.existsSync(devCsvPath)) {
        const csvText = await fs.promises.readFile(devCsvPath, 'utf8');
        const allProducts = parseCatalogCsv(csvText, 'text/csv');
        const { visible } = splitCatalogByImage(allProducts);
        res.setHeader('Cache-Control', 'no-store');
        res.json({ products: visible });
        return;
      }
      res.json({ products: [] });
    } catch {
      res.status(500).json({ error: 'تعذر قراءة الصور في وضع التطوير.' });
    }
  });

  // Ensure service worker is never cached aggressively by browsers
  app.get('/sw.js', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    next();
  });

  // Dev vs Production frontend serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Catalog server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
