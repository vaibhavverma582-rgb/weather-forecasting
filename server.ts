import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  AtlasSnapshot,
  CityId,
  CitySnapshot,
  ForecastDay,
  MetricEvaluation,
  MetricKey,
  ModelName,
  ModelValues,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';

// Exact dataset mapping from serve_atlas.py & vercel.json
const GFS_DATASETS: Record<string, string> = {
  gfs25: 'Global_0p25deg',
  gfs50: 'Global_0p5deg',
};

const MAX_QUERY_LEN = 2500;
const MAX_GRID_BYTES = 4_000_000;

// Exact city coordinates & model configs from build_snapshot.py
const CITIES: Record<CityId, [number, number]> = {
  delhi: [28.58, 77.2],
  mumbai: [19.08, 72.88],
  chennai: [13.08, 80.27],
  kolkata: [22.57, 88.36],
  bengaluru: [12.97, 77.59],
  hyderabad: [17.39, 78.49],
  ahmedabad: [23.02, 72.57],
  guwahati: [26.14, 91.74],
};

const CITY_KEYS = Object.keys(CITIES) as CityId[];

const MODELS: Record<ModelName, string> = {
  GFS: 'gfs_global',
  ECMWF: 'ecmwf_ifs025',
  ICON: 'icon_global',
};

const MODEL_NAMES = Object.keys(MODELS) as ModelName[];

const DAILY_FIELDS: Record<MetricKey, string> = {
  temp: 'temperature_2m_max',
  low: 'temperature_2m_min',
  rain: 'precipitation_sum',
  wind: 'wind_speed_10m_max',
};

const HOURLY_FIELDS: Record<MetricKey, string> = {
  temp: 'temperature_2m',
  low: 'temperature_2m',
  rain: 'precipitation',
  wind: 'wind_speed_10m',
};

const METRIC_KEYS = Object.keys(DAILY_FIELDS) as MetricKey[];

function formatISODateIST(offsetDays: number): string {
  // Asia/Kolkata is fixed UTC+05:30
  const nowIstMs = Date.now() + (5 * 60 + 30) * 60 * 1000 + offsetDays * 86_400_000;
  const d = new Date(nowIstMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

async function fetchOpenMeteo(
  host: string,
  endpoint: string,
  params: Record<string, string | number>,
  timeoutMs = 25_000
): Promise<Record<CityId, Record<string, unknown>>> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    qs.set(k, String(v));
  }
  qs.set('latitude', CITY_KEYS.map((c) => CITIES[c][0]).join(','));
  qs.set('longitude', CITY_KEYS.map((c) => CITIES[c][1]).join(','));
  qs.set('timezone', 'Asia/Kolkata');

  const url = `https://${host}.open-meteo.com/v1/${endpoint}?${qs.toString()}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) {
    throw new Error(`Open-Meteo ${host}/${endpoint} responded with HTTP ${res.status}`);
  }
  const rows = (await res.json()) as Record<string, unknown>[];
  if (!Array.isArray(rows) || rows.length !== CITY_KEYS.length) {
    throw new Error(`Unexpected Open-Meteo response shape from ${host}/${endpoint}`);
  }
  const result = {} as Record<CityId, Record<string, unknown>>;
  CITY_KEYS.forEach((city, idx) => {
    result[city] = rows[idx];
  });
  return result;
}

function dailyValues(
  cube: Record<string, unknown> | undefined,
  key: string,
  metric: MetricKey
): Record<string, number> {
  if (!cube) return {};
  const times = cube.time as string[] | undefined;
  const series = cube[key] as (number | null)[] | undefined;
  if (!Array.isArray(times) || !Array.isArray(series) || times.length !== series.length) {
    return {};
  }
  const grouped = new Map<string, (number | null)[]>();
  for (let i = 0; i < times.length; i++) {
    const day = times[i].slice(0, 10);
    const list = grouped.get(day);
    if (list) list.push(series[i]);
    else grouped.set(day, [series[i]]);
  }
  const out: Record<string, number> = {};
  for (const [day, values] of grouped.entries()) {
    if (values.length !== 24) continue;
    let valid = true;
    for (const v of values) {
      if (v === null || typeof v !== 'number' || !Number.isFinite(v)) {
        valid = false;
        break;
      }
    }
    if (!valid) continue;
    const nums = values as number[];
    if (metric === 'rain') {
      out[day] = nums.reduce((a, b) => a + b, 0);
    } else if (metric === 'low') {
      out[day] = Math.min(...nums);
    } else {
      out[day] = Math.max(...nums);
    }
  }
  return out;
}

// Precompute simplex weight candidates identical to build_snapshot.py
const SIMPLEX_CANDIDATES: [number, number, number][] = [];
for (let a = 0; a <= 20; a++) {
  for (let b = 0; b <= 20 - a; b++) {
    SIMPLEX_CANDIDATES.push([a / 20, b / 20, (20 - a - b) / 20]);
  }
}
SIMPLEX_CANDIDATES.push([1 / 3, 1 / 3, 1 / 3]);

function mean(arr: number[]): number {
  if (arr.length === 0) return 0;
  let sum = 0;
  for (const v of arr) sum += v;
  return sum / arr.length;
}

function roundTo(val: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(val * f) / f;
}

function fitWeights(
  metric: MetricKey,
  archiveHourly: Record<string, unknown> | undefined,
  priorHourly: Record<string, unknown> | undefined
): MetricEvaluation | null {
  if (!archiveHourly || !priorHourly) return null;
  const field = HOURLY_FIELDS[metric];
  const reference = dailyValues(archiveHourly, field, metric);
  const series = MODEL_NAMES.map((name) =>
    dailyValues(priorHourly, `${field}_previous_day1_${MODELS[name]}`, metric)
  );
  const dates = Object.keys(reference)
    .filter((d) => series.every((s) => Object.prototype.hasOwnProperty.call(s, d)))
    .sort();

  if (dates.length < 14) return null;

  const rows: [[number, number, number], number][] = dates.map((d) => [
    [series[0][d], series[1][d], series[2][d]],
    reference[d],
  ]);

  const split = Math.floor((rows.length * 3) / 4);
  const train = rows.slice(0, split);
  const test = rows.slice(split);

  let bestWeights: [number, number, number] = [1 / 3, 1 / 3, 1 / 3];
  let bestMse = Infinity;
  let bestPenalty = Infinity;

  for (const w of SIMPLEX_CANDIDATES) {
    let mseSum = 0;
    for (const [v, y] of train) {
      const est = v[0] * w[0] + v[1] * w[1] + v[2] * w[2];
      const diff = est - y;
      mseSum += diff * diff;
    }
    const mse = mseSum / train.length;
    const penalty =
      (w[0] - 1 / 3) ** 2 + (w[1] - 1 / 3) ** 2 + (w[2] - 1 / 3) ** 2;

    if (mse < bestMse - 1e-12 || (Math.abs(mse - bestMse) <= 1e-12 && penalty < bestPenalty)) {
      bestMse = mse;
      bestPenalty = penalty;
      bestWeights = w;
    }
  }

  const modelMae = {} as Record<ModelName, number>;
  MODEL_NAMES.forEach((name, idx) => {
    modelMae[name] = roundTo(
      mean(test.map(([v, y]) => Math.abs(v[idx] - y))),
      3
    );
  });

  const mae = roundTo(
    mean(
      test.map(([v, y]) =>
        Math.abs(v[0] * bestWeights[0] + v[1] * bestWeights[1] + v[2] * bestWeights[2] - y)
      )
    ),
    3
  );

  const baselineMae = roundTo(
    mean(test.map(([v, y]) => Math.abs((v[0] + v[1] + v[2]) / 3 - y))),
    3
  );

  return {
    mae,
    baselineMae,
    n: test.length,
    trainN: train.length,
    weights: {
      GFS: roundTo(bestWeights[0], 4),
      ECMWF: roundTo(bestWeights[1], 4),
      ICON: roundTo(bestWeights[2], 4),
    },
    modelMae,
    trainStart: dates[0],
    trainEnd: dates[split - 1],
    testStart: dates[split],
    testEnd: dates[dates.length - 1],
    reference: 'ERA5 reanalysis',
    leadHours: 24,
  };
}

let cachedSnapshot: { data: AtlasSnapshot; expiresAt: number } | null = null;
let inflightSnapshot: Promise<AtlasSnapshot> | null = null;

async function buildLiveSnapshot(): Promise<AtlasSnapshot> {
  const startDate = formatISODateIST(-36);
  const endDate = formatISODateIST(-9);
  const uniqueHourly = Array.from(new Set(Object.values(HOURLY_FIELDS)));

  const [forecastRes, archiveRes, priorRes] = await Promise.allSettled([
    fetchOpenMeteo('api', 'forecast', {
      daily: Object.values(DAILY_FIELDS).join(','),
      models: Object.values(MODELS).join(','),
      forecast_days: 7,
    }),
    fetchOpenMeteo('archive-api', 'archive', {
      hourly: uniqueHourly.join(','),
      models: 'era5',
      start_date: startDate,
      end_date: endDate,
    }),
    fetchOpenMeteo('previous-runs-api', 'forecast', {
      hourly: uniqueHourly.map((v) => `${v}_previous_day1`).join(','),
      models: Object.values(MODELS).join(','),
      start_date: startDate,
      end_date: endDate,
    }),
  ]);

  if (forecastRes.status !== 'fulfilled') {
    throw forecastRes.reason;
  }

  const forecasts = forecastRes.value;
  const references = archiveRes.status === 'fulfilled' ? archiveRes.value : null;
  const priors = priorRes.status === 'fulfilled' ? priorRes.value : null;

  const updatedIso = new Date().toISOString();
  const snapshot = {} as AtlasSnapshot;

  for (const city of CITY_KEYS) {
    const refHourly = references?.[city]?.hourly as Record<string, unknown> | undefined;
    const priorHourly = priors?.[city]?.hourly as Record<string, unknown> | undefined;

    const evaluation = {} as Record<MetricKey, MetricEvaluation | null>;
    for (const key of METRIC_KEYS) {
      evaluation[key] = fitWeights(key, refHourly, priorHourly);
    }

    const daily = forecasts[city].daily as Record<string, (string | number | null)[]>;
    const times = (daily.time ?? []) as string[];
    const days: ForecastDay[] = [];

    for (let i = 0; i < times.length; i++) {
      const models = {} as Record<ModelName, ModelValues>;
      for (const name of MODEL_NAMES) {
        const modelSlug = MODELS[name];
        const mv = {} as ModelValues;
        for (const key of METRIC_KEYS) {
          const raw = daily[`${DAILY_FIELDS[key]}_${modelSlug}`]?.[i];
          mv[key] = typeof raw === 'number' && Number.isFinite(raw) ? roundTo(raw, 1) : null;
        }
        models[name] = mv;
      }

      const totals = {} as ModelValues;
      for (const key of METRIC_KEYS) {
        const wMap = evaluation[key]?.weights;
        const pairs: [number, number][] = [];
        for (const name of MODEL_NAMES) {
          const v = models[name][key];
          if (v !== null) {
            pairs.push([v, wMap ? wMap[name] : 1]);
          }
        }
        const weightSum = pairs.reduce((acc, [, w]) => acc + w, 0);
        if (pairs.length === 0) {
          totals[key] = null;
        } else if (weightSum > 0) {
          const blended = pairs.reduce((acc, [v, w]) => acc + v * w, 0) / weightSum;
          totals[key] = roundTo(blended, 1);
        } else {
          totals[key] = roundTo(mean(pairs.map(([v]) => v)), 1);
        }
      }

      days.push({
        date: times[i],
        ...totals,
        models,
      });
    }

    const hasCalibration = Object.values(evaluation).some(Boolean);
    const citySnap: CitySnapshot = {
      days,
      method: hasCalibration ? 'Calibrated blend' : 'Equal-weight blend',
      evaluation,
      source: 'Live Open-Meteo ensemble',
      updated: updatedIso,
      provider: 'Open-Meteo',
      imd: 'Global NWP ensemble (GFS · ECMWF · ICON)',
    };
    snapshot[city] = citySnap;
  }

  return snapshot;
}

async function getSnapshot(forceRefresh = false): Promise<AtlasSnapshot> {
  if (!forceRefresh && cachedSnapshot && Date.now() < cachedSnapshot.expiresAt) {
    return cachedSnapshot.data;
  }
  if (!inflightSnapshot) {
    inflightSnapshot = buildLiveSnapshot()
      .then((data) => {
        cachedSnapshot = { data, expiresAt: Date.now() + 15 * 60 * 1000 };
        return data;
      })
      .finally(() => {
        inflightSnapshot = null;
      });
  }
  return inflightSnapshot;
}

async function startServer() {
  const app = express();

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', port: PORT });
  });

  // Live calibrated snapshot endpoint (+ legacy /snapshot.json alias)
  const handleSnapshot = async (req: Request, res: Response) => {
    try {
      const force = req.query.refresh === '1' || req.query.refresh === 'true';
      const data = await getSnapshot(force);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to fetch Open-Meteo ensemble';
      res.status(502).json({ error: message });
    }
  };

  app.get('/api/snapshot', handleSnapshot);
  app.get('/snapshot.json', handleSnapshot);

  // Same-origin UCAR GFS & HYCOM NetCDF grid relay (ported from serve_atlas.py)
  app.get('/grids/:dataset', async (req: Request, res: Response) => {
    const rawDataset = req.params.dataset;
    const dataset = Array.isArray(rawDataset) ? rawDataset[0] : rawDataset;
    const queryIdx = req.originalUrl.indexOf('?');
    const rawQuery = queryIdx >= 0 ? req.originalUrl.slice(queryIdx + 1) : '';

    const gfsProduct = GFS_DATASETS[dataset];
    if ((!gfsProduct && dataset !== 'hycom') || rawQuery.length > MAX_QUERY_LEN) {
      res.status(400).send('Invalid grid dataset or query too long');
      return;
    }

    const target =
      dataset === 'hycom'
        ? `https://ncss.hycom.org/thredds/ncss/grid/FMRC_ESPC-D-V02_ice/FMRC_ESPC-D-V02_ice_best.ncd?${rawQuery}`
        : `https://thredds.ucar.edu/thredds/ncss/grid/grib/NCEP/GFS/${gfsProduct}/Best?${rawQuery}`;

    try {
      const upstream = await fetch(target, { signal: AbortSignal.timeout(30_000) });
      if (!upstream.ok) {
        res.status(502).send(`Upstream grid service returned HTTP ${upstream.status}`);
        return;
      }

      const reader = upstream.body?.getReader();
      if (!reader) {
        res.status(502).send('Empty upstream grid stream');
        return;
      }

      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_GRID_BYTES) {
            await reader.cancel();
            res.status(502).send('Invalid grid subset (exceeds 4 MB limit)');
            return;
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
        res.status(502).send('Invalid grid subset (missing CDF NetCDF header)');
        return;
      }

      res.status(200);
      res.setHeader('Content-Type', 'application/x-netcdf');
      res.setHeader('Content-Length', String(payload.length));
      res.setHeader('Cache-Control', 'public, max-age=900');
      if (req.headers.origin === 'null') {
        res.setHeader('Access-Control-Allow-Origin', 'null');
      }
      res.end(payload);
    } catch {
      res.status(502).send('Forecast grid service unavailable');
    }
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
