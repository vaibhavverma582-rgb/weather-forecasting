import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getSnapshot } from './api/_lib/ensemble.js';
import { applyApiCorsHeaders, fetchGridSubset } from './api/_lib/gridRelay.js';
import fieldHandler from './api/field.ts';
import pointHandler from './api/point.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();

  // Apply CORS & security headers on API and grid relay routes
  app.use(['/api', '/grids', '/snapshot.json'], (req, res, next) => {
    applyApiCorsHeaders(req, res);
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      status: 'ok',
      runtime: 'node',
      port: PORT,
      timestamp: new Date().toISOString(),
    });
  });

  // Live calibrated snapshot endpoint (+ legacy /snapshot.json alias)
  const handleSnapshot = async (req: Request, res: Response) => {
    try {
      const force = req.query.refresh === '1' || req.query.refresh === 'true';
      const data = await getSnapshot(force);
      res.setHeader(
        'Cache-Control',
        force ? 'no-store' : 'public, max-age=300'
      );
      res.json(data);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to fetch Open-Meteo ensemble forecast';
      res.setHeader('Cache-Control', 'no-store');
      res.status(502).json({ error: message });
    }
  };

  app.get('/api/snapshot', handleSnapshot);
  app.get('/snapshot.json', handleSnapshot);

  // Global gridded atmospheric & oceanographic layers (/api/field)
  app.get('/api/field', (req: Request, res: Response) => {
    void fieldHandler(req as never, res);
  });

  // Global point forecast & geocoding search (/api/point)
  app.get('/api/point', (req: Request, res: Response) => {
    void pointHandler(req as never, res);
  });

  // Same-origin UCAR GFS & HYCOM NetCDF grid relay (both /api/grids/:dataset and /grids/:dataset)
  const handleGridRelay = async (req: Request, res: Response) => {
    const rawDataset = req.params.dataset;
    const dataset = Array.isArray(rawDataset) ? rawDataset[0] : rawDataset;
    const queryIdx = req.originalUrl.indexOf('?');
    const rawQuery = queryIdx >= 0 ? req.originalUrl.slice(queryIdx + 1) : '';

    const result = await fetchGridSubset(dataset, rawQuery);
    if (!result.ok) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.status(200);
    res.setHeader('Content-Type', 'application/x-netcdf');
    res.setHeader('Content-Length', String(result.payload.length));
    res.setHeader('Cache-Control', 'public, max-age=900');
    res.end(result.payload);
  };

  app.get('/api/grids/:dataset', handleGridRelay);
  app.get('/grids/:dataset', handleGridRelay);

  // Return JSON 404 for unknown /api routes instead of falling through to SPA HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found' });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Mausam Atlas running at http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Mausam Atlas server:', err);
  process.exit(1);
});
