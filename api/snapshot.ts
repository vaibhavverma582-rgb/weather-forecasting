import type { IncomingMessage, ServerResponse } from 'node:http';
import { getSnapshot } from './_lib/ensemble.js';
import { applyApiCorsHeaders } from './_lib/gridRelay.js';

interface VercelLikeRequest extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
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
  const refreshParam =
    req.query?.refresh ?? parsedUrl.searchParams.get('refresh') ?? undefined;
  const refreshVal = Array.isArray(refreshParam) ? refreshParam[0] : refreshParam;
  const forceRefresh = refreshVal === '1' || refreshVal === 'true';

  try {
    const data = await getSnapshot(forceRefresh);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Cache-Control',
      forceRefresh
        ? 'no-store'
        : 'public, max-age=300, s-maxage=300, stale-while-revalidate=600'
    );
    res.end(JSON.stringify(data));
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Unable to fetch Open-Meteo ensemble forecast';
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ error: message }));
  }
}
