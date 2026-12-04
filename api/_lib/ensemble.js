// Shared Open-Meteo multi-model ensemble + ERA5 simplex calibration engine.
// Used by both Vercel Serverless Functions (/api/snapshot.ts) and Express (server.ts).

export const CITIES = {
  delhi: [28.58, 77.2],
  mumbai: [19.08, 72.88],
  chennai: [13.08, 80.27],
  kolkata: [22.57, 88.36],
  bengaluru: [12.97, 77.59],
  hyderabad: [17.39, 78.49],
  ahmedabad: [23.02, 72.57],
  guwahati: [26.14, 91.74],
};

export const CITY_KEYS = Object.keys(CITIES);

export const MODELS = {
  GFS: 'gfs_global',
  ECMWF: 'ecmwf_ifs025',
  ICON: 'icon_global',
};

export const MODEL_NAMES = Object.keys(MODELS);

export const DAILY_FIELDS = {
  temp: 'temperature_2m_max',
  low: 'temperature_2m_min',
  rain: 'precipitation_sum',
  wind: 'wind_speed_10m_max',
};

export const HOURLY_FIELDS = {
  temp: 'temperature_2m',
  low: 'temperature_2m',
  rain: 'precipitation',
  wind: 'wind_speed_10m',
};

export const METRIC_KEYS = Object.keys(DAILY_FIELDS);

function formatISODateIST(offsetDays) {
  // Asia/Kolkata is fixed UTC+05:30
  const nowIstMs = Date.now() + (5 * 60 + 30) * 60 * 1000 + offsetDays * 86_400_000;
  const d = new Date(nowIstMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

async function fetchOpenMeteo(host, endpoint, params, timeoutMs) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    qs.set(k, String(v));
  }
  qs.set('latitude', CITY_KEYS.map((c) => CITIES[c][0]).join(','));
  qs.set('longitude', CITY_KEYS.map((c) => CITIES[c][1]).join(','));
  qs.set('timezone', 'Asia/Kolkata');

  const url = `https://${host}.open-meteo.com/v1/${endpoint}?${qs.toString()}`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Open-Meteo ${host}/${endpoint} responded with HTTP ${res.status}`);
  }
  const rows = await res.json();
  if (!Array.isArray(rows) || rows.length !== CITY_KEYS.length) {
    throw new Error(`Unexpected Open-Meteo response shape from ${host}/${endpoint}`);
  }
  const result = {};
  CITY_KEYS.forEach((city, idx) => {
    result[city] = rows[idx];
  });
  return result;
}

function dailyValues(cube, key, metric) {
  if (!cube) return {};
  const times = cube.time;
  const series = cube[key];
  if (!Array.isArray(times) || !Array.isArray(series) || times.length !== series.length) {
    return {};
  }
  const grouped = new Map();
  for (let i = 0; i < times.length; i++) {
    const day = String(times[i]).slice(0, 10);
    const list = grouped.get(day);
    if (list) list.push(series[i]);
    else grouped.set(day, [series[i]]);
  }
  const out = {};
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
    if (metric === 'rain') {
      out[day] = values.reduce((a, b) => a + b, 0);
    } else if (metric === 'low') {
      out[day] = Math.min(...values);
    } else {
      out[day] = Math.max(...values);
    }
  }
  return out;
}

// Precompute 232 simplex weight candidates (0.05 grid + uniform 1/3)
const SIMPLEX_CANDIDATES = [];
for (let a = 0; a <= 20; a++) {
  for (let b = 0; b <= 20 - a; b++) {
    SIMPLEX_CANDIDATES.push([a / 20, b / 20, (20 - a - b) / 20]);
  }
}
SIMPLEX_CANDIDATES.push([1 / 3, 1 / 3, 1 / 3]);

function mean(arr) {
  if (arr.length === 0) return 0;
  let sum = 0;
  for (const v of arr) sum += v;
  return sum / arr.length;
}

function roundTo(val, decimals) {
  const f = 10 ** decimals;
  return Math.round(val * f) / f;
}

function fitWeights(metric, archiveHourly, priorHourly) {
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

  const rows = dates.map((d) => [
    [series[0][d], series[1][d], series[2][d]],
    reference[d],
  ]);

  const split = Math.floor((rows.length * 3) / 4);
  const train = rows.slice(0, split);
  const test = rows.slice(split);

  let bestWeights = [1 / 3, 1 / 3, 1 / 3];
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

    if (
      mse < bestMse - 1e-12 ||
      (Math.abs(mse - bestMse) <= 1e-12 && penalty < bestPenalty)
    ) {
      bestMse = mse;
      bestPenalty = penalty;
      bestWeights = w;
    }
  }

  const modelMae = {};
  MODEL_NAMES.forEach((name, idx) => {
    modelMae[name] = roundTo(
      mean(test.map(([v, y]) => Math.abs(v[idx] - y))),
      3
    );
  });

  const mae = roundTo(
    mean(
      test.map(([v, y]) =>
        Math.abs(
          v[0] * bestWeights[0] +
            v[1] * bestWeights[1] +
            v[2] * bestWeights[2] -
            y
        )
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

let cachedSnapshot = null;
let inflightSnapshot = null;

export async function buildLiveSnapshot() {
  const startDate = formatISODateIST(-36);
  const endDate = formatISODateIST(-9);
  const uniqueHourly = Array.from(new Set(Object.values(HOURLY_FIELDS)));

  // Parallel fetches tuned for Vercel Hobby serverless latency limits while
  // never falling back to dummy data if live forecasts are unreachable.
  const [forecastRes, archiveRes, priorRes] = await Promise.allSettled([
    fetchOpenMeteo(
      'api',
      'forecast',
      {
        daily: Object.values(DAILY_FIELDS).join(','),
        models: Object.values(MODELS).join(','),
        forecast_days: 7,
      },
      8_500
    ),
    fetchOpenMeteo(
      'archive-api',
      'archive',
      {
        hourly: uniqueHourly.join(','),
        models: 'era5',
        start_date: startDate,
        end_date: endDate,
      },
      7_500
    ),
    fetchOpenMeteo(
      'previous-runs-api',
      'forecast',
      {
        hourly: uniqueHourly.map((v) => `${v}_previous_day1`).join(','),
        models: Object.values(MODELS).join(','),
        start_date: startDate,
        end_date: endDate,
      },
      7_500
    ),
  ]);

  if (forecastRes.status !== 'fulfilled') {
    throw forecastRes.reason instanceof Error
      ? forecastRes.reason
      : new Error('Unable to fetch Open-Meteo multi-model forecast');
  }

  const forecasts = forecastRes.value;
  const references = archiveRes.status === 'fulfilled' ? archiveRes.value : null;
  const priors = priorRes.status === 'fulfilled' ? priorRes.value : null;

  const updatedIso = new Date().toISOString();
  const snapshot = {};

  for (const city of CITY_KEYS) {
    const refHourly = references?.[city]?.hourly;
    const priorHourly = priors?.[city]?.hourly;

    const evaluation = {};
    for (const key of METRIC_KEYS) {
      evaluation[key] = fitWeights(key, refHourly, priorHourly);
    }

    const daily = forecasts[city].daily;
    const times = daily.time ?? [];
    const days = [];

    for (let i = 0; i < times.length; i++) {
      const models = {};
      for (const name of MODEL_NAMES) {
        const modelSlug = MODELS[name];
        const mv = {};
        for (const key of METRIC_KEYS) {
          const raw = daily[`${DAILY_FIELDS[key]}_${modelSlug}`]?.[i];
          mv[key] =
            typeof raw === 'number' && Number.isFinite(raw) ? roundTo(raw, 1) : null;
        }
        models[name] = mv;
      }

      const totals = {};
      for (const key of METRIC_KEYS) {
        const wMap = evaluation[key]?.weights;
        const pairs = [];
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
          const blended =
            pairs.reduce((acc, [v, w]) => acc + v * w, 0) / weightSum;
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
    snapshot[city] = {
      days,
      method: hasCalibration ? 'Calibrated blend' : 'Equal-weight blend',
      evaluation,
      source: 'Live Open-Meteo ensemble',
      updated: updatedIso,
      provider: 'Open-Meteo',
      imd: 'Global NWP ensemble (GFS · ECMWF · ICON)',
    };
  }

  return snapshot;
}

export async function getSnapshot(forceRefresh = false) {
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
