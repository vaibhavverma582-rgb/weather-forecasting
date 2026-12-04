import type { IncomingMessage, ServerResponse } from 'node:http';
import { applyApiCorsHeaders, fetchGridSubset } from '../_lib/gridRelay.js';

interface VercelLikeRequest extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
}

function extractDataset(req: VercelLikeRequest): string {
  const fromQuery = req.query?.dataset;
  if (typeof fromQuery === 'string' && fromQuery) return fromQuery;
  if (Array.isArray(fromQuery) && fromQuery[0]) return fromQuery[0];

  const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
  const segments = pathname.split('/').filter(Boolean);
  return segments[segments.length - 1] ?? '';
}

export default async function handler(
  req: VercelLikeRequest,
  res: ServerResponse
) {
  applyApiCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  const dataset = extractDataset(req);
  const rawUrl = req.url ?? '';
  const qIdx = rawUrl.indexOf('?');
  const rawQuery = qIdx >= 0 ? rawUrl.slice(qIdx + 1) : '';

  const result = await fetchGridSubset(dataset, rawQuery);
  if (!result.ok) {
    res.statusCode = result.status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ error: result.error }));
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/x-netcdf');
  res.setHeader('Content-Length', String(result.payload.length));
  res.setHeader(
    'Cache-Control',
    'public, max-age=900, s-maxage=900, stale-while-revalidate=900'
  );
  res.end(result.payload);
}
