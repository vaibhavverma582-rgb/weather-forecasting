// Global point atmospheric + marine forecast & geocoding via free Open-Meteo APIs.
// Strictly validates inputs, handles land masking for marine data, never returns fake data.

const pointCache = new Map();
const geoCache = new Map();

function roundNum(val, dec = 1) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  const f = 10 ** dec;
  return Math.round(val * f) / f;
}

export async function searchLocations(query) {
  const cleaned = String(query ?? '').trim();
  if (cleaned.length < 2 || cleaned.length > 80) {
    return [];
  }
  const cacheKey = cleaned.toLowerCase();
  const cached = geoCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }

  const qs = new URLSearchParams({
    name: cleaned,
    count: '8',
    language: 'en',
    format: 'json',
  });
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${qs.toString()}`, {
    signal: AbortSignal.timeout(7_000),
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Geocoding service returned HTTP ${res.status}`);
  }
  const payload = await res.json();
  const results = Array.isArray(payload.results)
    ? payload.results.map((r) => ({
        id: String(r.id ?? `${r.latitude}_${r.longitude}`),
        name: String(r.name ?? ''),
        admin1: r.admin1 ? String(r.admin1) : '',
        country: r.country ? String(r.country) : '',
        countryCode: r.country_code ? String(r.country_code) : '',
        lat: Number(r.latitude),
        lon: Number(r.longitude),
        elevation: typeof r.elevation === 'number' ? Math.round(r.elevation) : null,
        timezone: r.timezone ? String(r.timezone) : 'UTC',
      }))
    : [];

  if (geoCache.size >= 60) {
    const oldest = geoCache.keys().next().value;
    if (oldest) geoCache.delete(oldest);
  }
  geoCache.set(cacheKey, { data: results, expiresAt: Date.now() + 30 * 60 * 1000 });
  return results;
}

export async function getPointForecast(lat, lon, label = '') {
  const numLat = Number(lat);
  const numLon = Number(lon);
  if (
    !Number.isFinite(numLat) ||
    !Number.isFinite(numLon) ||
    numLat < -90 ||
    numLat > 90 ||
    numLon < -180 ||
    numLon > 180
  ) {
    throw new Error('Latitude must be in [-90, 90] and longitude in [-180, 180].');
  }

  const key = `${numLat.toFixed(2)},${numLon.toFixed(2)}`;
  const cached = pointCache.get(key);
  if (cached && Date.now() < cached.expiresAt) {
    return label ? { ...cached.data, locationName: label } : cached.data;
  }

  const atmosParams = new URLSearchParams({
    latitude: numLat.toFixed(4),
    longitude: numLon.toFixed(4),
    timezone: 'auto',
    forecast_days: '7',
    hourly: [
      'temperature_2m',
      'relative_humidity_2m',
      'precipitation',
      'pressure_msl',
      'cloud_cover',
      'wind_speed_10m',
      'wind_direction_10m',
      'wind_gusts_10m',
      'cape',
      'snow_depth',
    ].join(','),
    daily: [
      'temperature_2m_max',
      'temperature_2m_min',
      'precipitation_sum',
      'wind_speed_10m_max',
    ].join(','),
    current: [
      'temperature_2m',
      'relative_humidity_2m',
      'precipitation',
      'pressure_msl',
      'cloud_cover',
      'wind_speed_10m',
      'wind_direction_10m',
      'wind_gusts_10m',
    ].join(','),
  });

  const multiModelParams = new URLSearchParams({
    latitude: numLat.toFixed(4),
    longitude: numLon.toFixed(4),
    timezone: 'auto',
    forecast_days: '7',
    models: 'gfs_global,ecmwf_ifs025,icon_global',
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max',
  });

  const marineParams = new URLSearchParams({
    latitude: numLat.toFixed(4),
    longitude: numLon.toFixed(4),
    timezone: 'auto',
    forecast_days: '3',
    hourly: [
      'wave_height',
      'wave_direction',
      'wave_period',
      'sea_surface_temperature',
      'ocean_current_velocity',
      'ocean_current_direction',
    ].join(','),
    current: [
      'wave_height',
      'wave_direction',
      'wave_period',
      'sea_surface_temperature',
      'ocean_current_velocity',
      'ocean_current_direction',
    ].join(','),
  });

  const [atmosRes, mmRes, marineRes] = await Promise.allSettled([
    fetch(`https://api.open-meteo.com/v1/forecast?${atmosParams.toString()}`, {
      signal: AbortSignal.timeout(8_000),
      headers: { Accept: 'application/json' },
    }).then((r) => {
      if (!r.ok) throw new Error(`Open-Meteo forecast HTTP ${r.status}`);
      return r.json();
    }),
    fetch(`https://api.open-meteo.com/v1/forecast?${multiModelParams.toString()}`, {
      signal: AbortSignal.timeout(7_500),
      headers: { Accept: 'application/json' },
    }).then((r) => {
      if (!r.ok) throw new Error(`Open-Meteo multi-model HTTP ${r.status}`);
      return r.json();
    }),
    fetch(`https://marine-api.open-meteo.com/v1/marine?${marineParams.toString()}`, {
      signal: AbortSignal.timeout(6_500),
      headers: { Accept: 'application/json' },
    }).then((r) => (r.ok ? r.json() : null)),
  ]);

  if (atmosRes.status !== 'fulfilled') {
    throw atmosRes.reason instanceof Error
      ? atmosRes.reason
      : new Error('Unable to fetch point atmospheric forecast');
  }

  const atmos = atmosRes.value;
  const mm = mmRes.status === 'fulfilled' ? mmRes.value : null;
  const marine = marineRes.status === 'fulfilled' ? marineRes.value : null;

  const h = atmos.hourly ?? {};
  const hTimes = Array.isArray(h.time) ? h.time.slice(0, 72) : [];
  const hourly = hTimes.map((time, i) => ({
    time,
    temp: roundNum(h.temperature_2m?.[i], 1),
    rh: roundNum(h.relative_humidity_2m?.[i], 0),
    precip: roundNum(h.precipitation?.[i], 2),
    mslp: roundNum(h.pressure_msl?.[i], 1),
    cloud: roundNum(h.cloud_cover?.[i], 0),
    wind: roundNum(h.wind_speed_10m?.[i], 1),
    windDir: roundNum(h.wind_direction_10m?.[i], 0),
    gust: roundNum(h.wind_gusts_10m?.[i], 1),
    cape: roundNum(h.cape?.[i], 0),
    snowDepth: roundNum(h.snow_depth?.[i], 2),
  }));

  const mCur = marine?.current ?? null;
  const hasMarineData = Boolean(
    mCur &&
      (Number.isFinite(mCur.sea_surface_temperature) ||
        Number.isFinite(mCur.wave_height) ||
        Number.isFinite(mCur.ocean_current_velocity))
  );

  // Build 7-day multi-model breakdown
  const dailyTimes = Array.isArray(atmos.daily?.time) ? atmos.daily.time : [];
  const mmDaily = mm?.daily ?? {};
  const daily = dailyTimes.map((date, i) => {
    const models = {
      GFS: {
        temp: roundNum(mmDaily.temperature_2m_max_gfs_global?.[i], 1),
        low: roundNum(mmDaily.temperature_2m_min_gfs_global?.[i], 1),
        rain: roundNum(mmDaily.precipitation_sum_gfs_global?.[i], 1),
        wind: roundNum(mmDaily.wind_speed_10m_max_gfs_global?.[i], 1),
      },
      ECMWF: {
        temp: roundNum(mmDaily.temperature_2m_max_ecmwf_ifs025?.[i], 1),
        low: roundNum(mmDaily.temperature_2m_min_ecmwf_ifs025?.[i], 1),
        rain: roundNum(mmDaily.precipitation_sum_ecmwf_ifs025?.[i], 1),
        wind: roundNum(mmDaily.wind_speed_10m_max_ecmwf_ifs025?.[i], 1),
      },
      ICON: {
        temp: roundNum(mmDaily.temperature_2m_max_icon_global?.[i], 1),
        low: roundNum(mmDaily.temperature_2m_min_icon_global?.[i], 1),
        rain: roundNum(mmDaily.precipitation_sum_icon_global?.[i], 1),
        wind: roundNum(mmDaily.wind_speed_10m_max_icon_global?.[i], 1),
      },
    };
    return {
      date,
      temp: roundNum(atmos.daily.temperature_2m_max?.[i], 1),
      low: roundNum(atmos.daily.temperature_2m_min?.[i], 1),
      rain: roundNum(atmos.daily.precipitation_sum?.[i], 1),
      wind: roundNum(atmos.daily.wind_speed_10m_max?.[i], 1),
      models,
    };
  });

  const payload = {
    locationName:
      label ||
      `${Math.abs(numLat).toFixed(2)}°${numLat >= 0 ? 'N' : 'S'}, ${Math.abs(numLon).toFixed(2)}°${numLon >= 0 ? 'E' : 'W'}`,
    lat: roundNum(atmos.latitude ?? numLat, 4),
    lon: roundNum(atmos.longitude ?? numLon, 4),
    elevationM: typeof atmos.elevation === 'number' ? Math.round(atmos.elevation) : null,
    timezone: atmos.timezone ?? 'UTC',
    timezoneAbbr: atmos.timezone_abbreviation ?? 'UTC',
    utcOffsetSeconds: atmos.utc_offset_seconds ?? 0,
    scope: 'point-interpolated',
    model: 'Open-Meteo Best Match (ECMWF IFS · GFS · ICON)',
    source: 'Open-Meteo Atmospheric & Marine APIs',
    resolution: 'Point downscaled (~9–25 km native)',
    initTime: new Date().toISOString(),
    validTime: atmos.current?.time ?? new Date().toISOString(),
    current: {
      time: atmos.current?.time ?? null,
      temp: roundNum(atmos.current?.temperature_2m, 1),
      rh: roundNum(atmos.current?.relative_humidity_2m, 0),
      precip: roundNum(atmos.current?.precipitation, 2),
      mslp: roundNum(atmos.current?.pressure_msl, 1),
      cloud: roundNum(atmos.current?.cloud_cover, 0),
      wind: roundNum(atmos.current?.wind_speed_10m, 1),
      windDir: roundNum(atmos.current?.wind_direction_10m, 0),
      gust: roundNum(atmos.current?.wind_gusts_10m, 1),
    },
    marine: hasMarineData
      ? {
          available: true,
          sst: roundNum(mCur.sea_surface_temperature, 1),
          waveHeight: roundNum(mCur.wave_height, 2),
          waveDirection: roundNum(mCur.wave_direction, 0),
          wavePeriod: roundNum(mCur.wave_period, 1),
          currentVelocity: roundNum(mCur.ocean_current_velocity, 2),
          currentDirection: roundNum(mCur.ocean_current_direction, 0),
        }
      : {
          available: false,
          sst: null,
          waveHeight: null,
          waveDirection: null,
          wavePeriod: null,
          currentVelocity: null,
          currentDirection: null,
        },
    hourly,
    daily,
  };

  if (pointCache.size >= 40) {
    const oldest = pointCache.keys().next().value;
    if (oldest) pointCache.delete(oldest);
  }
  pointCache.set(key, { data: payload, expiresAt: Date.now() + 10 * 60 * 1000 });
  return payload;
}
