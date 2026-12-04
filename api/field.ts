import type { IncomingMessage, ServerResponse } from 'node:http';
import { FIELD_LAYER_SPECS, getGlobalField } from './_lib/fieldCatalog.js';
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
  const rawLayer =
    req.query?.layer ?? parsedUrl.searchParams.get('layer') ?? 'temp';
  const layer = Array.isArray(rawLayer) ? rawLayer[0] : rawLayer;

  const rawHour =
    req.query?.hourOffset ?? parsedUrl.searchParams.get('hourOffset') ?? '0';
  const hourOffset = Number(Array.isArray(rawHour) ? rawHour[0] : rawHour);

  if (!layer || !Object.prototype.hasOwnProperty.call(FIELD_LAYER_SPECS, layer)) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        error: `Unsupported layer "${layer}".`,
        allowed: Object.keys(FIELD_LAYER_SPECS),
      })
    );
    return;
  }

  if (!Number.isFinite(hourOffset) || hourOffset < 0 || hourOffset > 72) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'hourOffset must be between 0 and 72.' }));
    return;
  }

  try {
    const field = await getGlobalField(layer, hourOffset);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Cache-Control',
      'public, max-age=600, s-maxage=900, stale-while-revalidate=900'
    );
    res.end(JSON.stringify(field));
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Upstream global gridded dataset unavailable';
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ error: message }));
  }
}
