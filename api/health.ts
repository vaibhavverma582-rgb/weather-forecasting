import type { IncomingMessage, ServerResponse } from 'node:http';
import { applyApiCorsHeaders } from './_lib/gridRelay.js';

export default function handler(req: IncomingMessage, res: ServerResponse) {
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

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(
    JSON.stringify({
      status: 'ok',
      runtime: process.env.VERCEL ? 'vercel-serverless' : 'node',
      timestamp: new Date().toISOString(),
    })
  );
}
