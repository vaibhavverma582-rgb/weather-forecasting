import type { IncomingMessage, ServerResponse } from 'node:http';
import { applyApiCorsHeaders } from './_lib/gridRelay.js';
import { getPointForecast, searchLocations } from './_lib/pointForecast.js';

interface VercelLikeRequest extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
}

function getParam(
  req: VercelLikeRequest,
  url: URL,
  key: string
): string | undefined {
  const v = req.query?.[key] ?? url.searchParams.get(key) ?? undefined;
  return Array.isArray(v) ? v[0] : v;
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

  const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
  const q = getParam(req, parsedUrl, 'q');

  if (q !== undefined) {
    try {
      const results = await searchLocations(q);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Cache-Control',
        'public, max-age=1800, s-maxage=1800, stale-while-revalidate=3600'
      );
      res.end(JSON.stringify({ results }));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Geocoding service unavailable';
      res.statusCode = 502;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: message }));
    }
    return;
  }

  const latStr = getParam(req, parsedUrl, 'lat');
  const lonStr = getParam(req, parsedUrl, 'lon');
  const name = getParam(req, parsedUrl, 'name') ?? '';

  const lat = Number(latStr);
  const lon = Number(lonStr);
  if (
    !latStr ||
    !lonStr ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        error: 'Provide valid lat [-90..90] and lon [-180..180], or q for search.',
      })
    );
    return;
  }

  try {
    const data = await getPointForecast(lat, lon, name.slice(0, 100));
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Cache-Control',
      'public, max-age=300, s-maxage=300, stale-while-revalidate=600'
    );
    res.end(JSON.stringify(data));
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to fetch location forecast';
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ error: message }));
  }
}
