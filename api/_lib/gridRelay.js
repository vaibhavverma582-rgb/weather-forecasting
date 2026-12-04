// Shared UCAR THREDDS & HYCOM NetCDF grid relay logic with strict host/parameter allowlisting.
// Used by both Vercel Serverless Functions (/api/grids/[dataset].ts) and Express (server.ts).

const DATASET_BASES = {
  gfs25: 'https://thredds.ucar.edu/thredds/ncss/grid/grib/NCEP/GFS/Global_0p25deg/Best',
  gfs50: 'https://thredds.ucar.edu/thredds/ncss/grid/grib/NCEP/GFS/Global_0p5deg/Best',
  hycom: 'https://ncss.hycom.org/thredds/ncss/grid/FMRC_ESPC-D-V02_ice/FMRC_ESPC-D-V02_ice_best.ncd',
};

const ALLOWED_UPSTREAM_HOSTS = new Set(['thredds.ucar.edu', 'ncss.hycom.org']);

const ALLOWED_QUERY_KEYS = new Set([
  'var',
  'north',
  'south',
  'west',
  'east',
  'horizStride',
  'vertStride',
  'time',
  'time_start',
  'time_end',
  'accept',
  'addLatLon',
  'disableLLSubset',
  'disableProjSubset',
]);

const NUMERIC_BOUNDS = {
  north: [-90, 90],
  south: [-90, 90],
  west: [-180, 360],
  east: [-180, 360],
  horizStride: [1, 50],
  vertStride: [1, 50],
};

const MAX_QUERY_LEN = 2500;
const MAX_GRID_BYTES = 4_000_000;

export function applyApiCorsHeaders(req, res) {
  const configuredOrigin = process.env.ALLOWED_ORIGIN?.trim();
  const reqOrigin = req.headers?.origin;

  if (configuredOrigin) {
    if (reqOrigin === configuredOrigin) {
      res.setHeader('Access-Control-Allow-Origin', configuredOrigin);
      res.setHeader('Vary', 'Origin');
    }
  } else if (reqOrigin === 'null') {
    res.setHeader('Access-Control-Allow-Origin', 'null');
  } else {
    // Public, unauthenticated read-only meteorological data
    res.setHeader('Access-Control-Allow-Origin', '*');
  }

  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

export function buildValidatedGridUrl(dataset, rawQuery) {
  if (
    typeof dataset !== 'string' ||
    !Object.prototype.hasOwnProperty.call(DATASET_BASES, dataset)
  ) {
    return { ok: false, status: 400, error: 'Unsupported grid dataset. Allowed: gfs25, gfs50, hycom.' };
  }

  if (typeof rawQuery !== 'string' || rawQuery.length > MAX_QUERY_LEN) {
    return { ok: false, status: 400, error: 'Grid query string exceeds 2500 character limit.' };
  }

  const incoming = new URLSearchParams(rawQuery);
  const sanitized = new URLSearchParams();

  for (const [key, value] of incoming.entries()) {
    if (!ALLOWED_QUERY_KEYS.has(key)) continue;
    if (value.length > 160) {
      return { ok: false, status: 400, error: `Invalid query value for parameter "${key}".` };
    }
    if (Object.prototype.hasOwnProperty.call(NUMERIC_BOUNDS, key)) {
      const num = Number(value);
      const [min, max] = NUMERIC_BOUNDS[key];
      if (!Number.isFinite(num) || num < min || num > max) {
        return {
          ok: false,
          status: 400,
          error: `Parameter "${key}" must be a number between ${min} and ${max}.`,
        };
      }
      sanitized.append(key, String(num));
    } else {
      // Allow safe meteorological identifier/timestamp tokens only
      if (!/^[A-Za-z0-9_.,:+T\- ]+$/.test(value)) {
        return { ok: false, status: 400, error: `Invalid characters in parameter "${key}".` };
      }
      sanitized.append(key, value);
    }
  }

  if (!sanitized.has('var')) {
    return { ok: false, status: 400, error: 'Missing required NetCDF "var" parameter.' };
  }

  const targetUrl = new URL(DATASET_BASES[dataset]);
  targetUrl.search = sanitized.toString();

  if (targetUrl.protocol !== 'https:' || !ALLOWED_UPSTREAM_HOSTS.has(targetUrl.hostname)) {
    return { ok: false, status: 400, error: 'Blocked upstream grid host.' };
  }

  return { ok: true, url: targetUrl.toString() };
}

export async function fetchGridSubset(dataset, rawQuery) {
  const validated = buildValidatedGridUrl(dataset, rawQuery);
  if (!validated.ok) {
    return validated;
  }

  try {
    const upstream = await fetch(validated.url, {
      signal: AbortSignal.timeout(20_000),
      redirect: 'error',
    });

    if (!upstream.ok) {
      return {
        ok: false,
        status: 502,
        error: `Upstream grid service returned HTTP ${upstream.status}`,
      };
    }

    const reader = upstream.body?.getReader();
    if (!reader) {
      return { ok: false, status: 502, error: 'Empty upstream grid stream' };
    }

    const chunks = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > MAX_GRID_BYTES) {
          await reader.cancel();
          return {
            ok: false,
            status: 502,
            error: 'Invalid grid subset (exceeds 4 MB transfer limit)',
          };
        }
        chunks.push(value);
      }
    }

    const payload = Buffer.concat(chunks, totalBytes);
    if (
      payload.length < 4 ||
      payload[0] !== 0x43 ||
      payload[1] !== 0x44 ||
      payload[2] !== 0x46
    ) {
      return {
        ok: false,
        status: 502,
        error: 'Invalid grid subset (missing CDF NetCDF header)',
      };
    }

    return { ok: true, payload };
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'TimeoutError'
        ? 'Upstream forecast grid service timed out'
        : 'Forecast grid service unavailable';
    return { ok: false, status: 502, error: msg };
  }
}
