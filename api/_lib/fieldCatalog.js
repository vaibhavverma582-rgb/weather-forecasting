// Real global gridded atmospheric & oceanographic layer fetcher (UCAR NCEP GFS 0.5°, HYCOM ESPC, NCEP WW3).
// Never synthesizes artificial circulation patterns or dummy fields.

import { decodeNetCDF3 } from './netcdfServer.js';

const GFS_BASE =
  'https://thredds.ucar.edu/thredds/ncss/grid/grib/NCEP/GFS/Global_0p5deg/Best';
const HYCOM_BASE =
  'https://ncss.hycom.org/thredds/ncss/grid/FMRC_ESPC-D-V02_ice/FMRC_ESPC-D-V02_ice_best.ncd';
const WW3_BASE =
  'https://thredds.ucar.edu/thredds/ncss/grid/grib/NCEP/WW3/Global/Best';

const ALLOWED_HOSTS = new Set(['thredds.ucar.edu', 'ncss.hycom.org']);

export const FIELD_LAYER_SPECS = {
  temp: {
    id: 'temp',
    label: 'Air Temperature (2m)',
    category: 'atmosphere',
    unit: '°C',
    model: 'NCEP GFS 0.50° Global',
    source: 'UCAR THREDDS / NCEP',
    resolution: '2.5° global display grid (0.50° native)',
    scope: 'global-gridded',
    landMasked: false,
    base: GFS_BASE,
    vars: ['Temperature_height_above_ground'],
    vertCoord: '2',
    horizStride: 5,
    decimals: 1,
    transform: (v) => v - 273.15,
  },
  precip: {
    id: 'precip',
    label: 'Precipitation Rate',
    category: 'atmosphere',
    unit: 'mm/h',
    model: 'NCEP GFS 0.50° Global',
    source: 'UCAR THREDDS / NCEP',
    resolution: '2.5° global display grid (0.50° native)',
    scope: 'global-gridded',
    landMasked: false,
    base: GFS_BASE,
    vars: ['Precipitation_rate_surface'],
    horizStride: 5,
    decimals: 2,
    transform: (v) => Math.max(0, v * 3600),
  },
  wind: {
    id: 'wind',
    label: 'Wind Speed & Direction (10m)',
    category: 'atmosphere',
    unit: 'km/h',
    model: 'NCEP GFS 0.50° Global',
    source: 'UCAR THREDDS / NCEP',
    resolution: '2.5° global vector grid (0.50° native)',
    scope: 'global-gridded',
    landMasked: false,
    isVector: true,
    base: GFS_BASE,
    vars: [
      'u-component_of_wind_height_above_ground',
      'v-component_of_wind_height_above_ground',
    ],
    vertCoord: '10',
    horizStride: 5,
    decimals: 1,
    vectorUnitScale: 3.6, // m/s -> km/h for scalar magnitude
  },
  gust: {
    id: 'gust',
    label: 'Surface Wind Gusts',
    category: 'atmosphere',
    unit: 'km/h',
    model: 'NCEP GFS 0.50° Global',
    source: 'UCAR THREDDS / NCEP',
    resolution: '2.5° global display grid (0.50° native)',
    scope: 'global-gridded',
    landMasked: false,
    base: GFS_BASE,
    vars: ['Wind_speed_gust_surface'],
    horizStride: 5,
    decimals: 1,
    transform: (v) => Math.max(0, v * 3.6),
  },
  cloud: {
    id: 'cloud',
    label: 'Total Cloud Coverage',
    category: 'atmosphere',
    unit: '%',
    model: 'NCEP GFS 0.50° Global',
    source: 'UCAR THREDDS / NCEP',
    resolution: '2.5° global display grid (0.50° native)',
    scope: 'global-gridded',
    landMasked: false,
    base: GFS_BASE,
    vars: ['Total_cloud_cover_entire_atmosphere'],
    horizStride: 5,
    decimals: 0,
    transform: (v) => Math.max(0, Math.min(100, v)),
  },
  mslp: {
    id: 'mslp',
    label: 'Mean Sea Level Pressure',
    category: 'atmosphere',
    unit: 'hPa',
    model: 'NCEP GFS 0.50° Global',
    source: 'UCAR THREDDS / NCEP',
    resolution: '2.5° global display grid (0.50° native)',
    scope: 'global-gridded',
    landMasked: false,
    base: GFS_BASE,
    vars: ['Pressure_reduced_to_MSL_msl'],
    horizStride: 5,
    decimals: 1,
    transform: (v) => v / 100,
  },
  rh: {
    id: 'rh',
    label: 'Relative Humidity (2m)',
    category: 'atmosphere',
    unit: '%',
    model: 'NCEP GFS 0.50° Global',
    source: 'UCAR THREDDS / NCEP',
    resolution: '2.5° global display grid (0.50° native)',
    scope: 'global-gridded',
    landMasked: false,
    base: GFS_BASE,
    vars: ['Relative_humidity_height_above_ground'],
    vertCoord: '2',
    horizStride: 5,
    decimals: 0,
    transform: (v) => Math.max(0, Math.min(100, v)),
  },
  geopotential: {
    id: 'geopotential',
    label: '500 hPa Geopotential Height',
    category: 'atmosphere',
    unit: 'dam',
    model: 'NCEP GFS 0.50° Global',
    source: 'UCAR THREDDS / NCEP',
    resolution: '2.5° global isobaric grid (0.50° native)',
    scope: 'global-gridded',
    landMasked: false,
    base: GFS_BASE,
    vars: ['Geopotential_height_isobaric'],
    vertCoord: '50000',
    horizStride: 5,
    decimals: 1,
    transform: (v) => v / 10,
  },
  cape: {
    id: 'cape',
    label: 'Surface CAPE',
    category: 'atmosphere',
    unit: 'J/kg',
    model: 'NCEP GFS 0.50° Global',
    source: 'UCAR THREDDS / NCEP',
    resolution: '2.5° global display grid (0.50° native)',
    scope: 'global-gridded',
    landMasked: false,
    base: GFS_BASE,
    vars: ['Convective_available_potential_energy_surface'],
    horizStride: 5,
    decimals: 0,
    transform: (v) => Math.max(0, v),
  },
  snow_ice: {
    id: 'snow_ice',
    label: 'Snow Depth & Sea Ice Cover',
    category: 'atmosphere',
    unit: 'index',
    model: 'NCEP GFS 0.50° Global',
    source: 'UCAR THREDDS / NCEP',
    resolution: '2.5° global cryosphere grid (0.50° native)',
    scope: 'global-gridded',
    landMasked: false,
    isSnowIce: true,
    base: GFS_BASE,
    vars: ['Snow_depth_surface', 'Ice_cover_surface'],
    horizStride: 5,
    decimals: 1,
  },
  sst: {
    id: 'sst',
    label: 'Sea Surface Temperature',
    category: 'ocean',
    unit: '°C',
    model: 'HYCOM ESPC-D-V02 Global',
    source: 'HYCOM / Naval Research Lab',
    resolution: '~2.8° global ocean stride (0.08° native)',
    scope: 'global-gridded',
    landMasked: true,
    base: HYCOM_BASE,
    vars: ['sst'],
    horizStride: 35,
    decimals: 1,
    transform: (v) => v,
  },
  currents: {
    id: 'currents',
    label: 'Ocean Surface Currents',
    category: 'ocean',
    unit: 'm/s',
    model: 'HYCOM ESPC-D-V02 Global',
    source: 'HYCOM / Naval Research Lab',
    resolution: '~2.8° global vector stride (0.08° native)',
    scope: 'global-gridded',
    landMasked: true,
    isVector: true,
    base: HYCOM_BASE,
    vars: ['ssu', 'ssv'],
    horizStride: 35,
    decimals: 2,
    vectorUnitScale: 1, // m/s
  },
  waves: {
    id: 'waves',
    label: 'Significant Wave Height',
    category: 'ocean',
    unit: 'm',
    model: 'NCEP WaveWatch III Global',
    source: 'UCAR THREDDS / NCEP WW3',
    resolution: '2.5° global ocean stride (0.50° native)',
    scope: 'global-gridded',
    landMasked: true,
    base: WW3_BASE,
    vars: ['Significant_height_of_combined_wind_waves_and_swell_surface'],
    horizStride: 5,
    decimals: 2,
    transform: (v) => Math.max(0, v),
  },
  salinity: {
    id: 'salinity',
    label: 'Sea Surface Salinity',
    category: 'ocean',
    unit: 'PSU',
    model: 'HYCOM ESPC-D-V02 Global',
    source: 'HYCOM / Naval Research Lab',
    resolution: '~2.8° global ocean stride (0.08° native)',
    scope: 'global-gridded',
    landMasked: true,
    base: HYCOM_BASE,
    vars: ['sss'],
    horizStride: 35,
    decimals: 2,
    transform: (v) => v,
  },
};

const MAX_BYTES = 2_500_000;
const fieldCache = new Map(); // cacheKey -> { data, expiresAt }
const inflightMap = new Map();

function roundVal(v, decimals) {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

function computeTargetTimeISO(hourOffset) {
  if (!hourOffset || hourOffset <= 0) return 'present';
  const clamped = Math.min(72, Math.max(0, Math.round(hourOffset / 3) * 3));
  const now = new Date();
  now.setUTCMinutes(0, 0, 0);
  // Snap to nearest 3-hour synoptic cycle
  const snappedHour = Math.floor(now.getUTCHours() / 3) * 3;
  now.setUTCHours(snappedHour + clamped);
  return now.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

async function fetchNetCDF(url, timeoutMs = 15_000) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || !ALLOWED_HOSTS.has(parsed.hostname)) {
    throw new Error('Blocked upstream grid host');
  }
  const res = await fetch(parsed.toString(), {
    signal: AbortSignal.timeout(timeoutMs),
    redirect: 'error',
  });
  if (!res.ok) {
    throw new Error(`Upstream model server returned HTTP ${res.status}`);
  }
  const reader = res.body?.getReader();
  if (!reader) throw new Error('Empty NetCDF stream');

  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > MAX_BYTES) {
        await reader.cancel();
        throw new Error('Global grid subset exceeded size guard');
      }
      chunks.push(value);
    }
  }
  return Buffer.concat(chunks, total);
}

async function buildGlobalField(layerId, hourOffset) {
  const spec = FIELD_LAYER_SPECS[layerId];
  if (!spec) {
    throw new Error(`Unknown meteorological layer "${layerId}"`);
  }

  const timeParam = computeTargetTimeISO(hourOffset);
  const qs = new URLSearchParams();
  for (const v of spec.vars) {
    qs.append('var', v);
  }
  if (spec.vertCoord) {
    qs.set('vertCoord', spec.vertCoord);
  }
  qs.set('horizStride', String(spec.horizStride));
  qs.set('time', timeParam);
  qs.set('accept', 'netcdf');

  let rawBuffer;
  try {
    rawBuffer = await fetchNetCDF(`${spec.base}?${qs.toString()}`);
  } catch (err) {
    // If a future synoptic timestamp wasn't available on HYCOM/WW3, retry 'present' once
    if (timeParam !== 'present') {
      qs.set('time', 'present');
      rawBuffer = await fetchNetCDF(`${spec.base}?${qs.toString()}`);
    } else {
      throw err;
    }
  }

  const decoded = decodeNetCDF3(rawBuffer, spec.vars);
  const rows = decoded.rows;
  const cols = decoded.cols;
  const totalCells = rows * cols;

  if (rows < 2 || cols < 2) {
    throw new Error(`Decoded empty grid for ${layerId}`);
  }

  const values = new Array(totalCells);
  let uOut = null;
  let vOut = null;
  let min = Infinity;
  let max = -Infinity;
  let validCount = 0;

  if (spec.isVector) {
    const rawU = decoded.vars[spec.vars[0]] ?? [];
    const rawV = decoded.vars[spec.vars[1]] ?? [];
    uOut = new Array(totalCells);
    vOut = new Array(totalCells);
    const scale = spec.vectorUnitScale ?? 1;

    for (let i = 0; i < totalCells; i++) {
      const u = rawU[i];
      const v = rawV[i];
      if (u === null || v === null || !Number.isFinite(u) || !Number.isFinite(v)) {
        values[i] = null;
        uOut[i] = null;
        vOut[i] = null;
      } else {
        const mag = Math.hypot(u, v) * scale;
        const rMag = roundVal(mag, spec.decimals);
        values[i] = rMag;
        uOut[i] = roundVal(u, 2);
        vOut[i] = roundVal(v, 2);
        if (rMag < min) min = rMag;
        if (rMag > max) max = rMag;
        validCount++;
      }
    }
  } else if (spec.isSnowIce) {
    const rawSnow = decoded.vars.Snow_depth_surface ?? [];
    const rawIce = decoded.vars.Ice_cover_surface ?? [];
    for (let i = 0; i < totalCells; i++) {
      const snowM = rawSnow[i];
      const iceFrac = rawIce[i];
      const snowCm =
        snowM !== null && Number.isFinite(snowM) && snowM > 0.005 ? snowM * 100 : 0;
      const icePct =
        iceFrac !== null && Number.isFinite(iceFrac) && iceFrac > 0.02
          ? Math.min(100, iceFrac * 100)
          : 0;
      // Encode combined cryosphere coverage: positive values show snow depth (cm) or sea ice % (0-100 scale)
      const combined = Math.max(Math.min(100, snowCm), icePct);
      if (combined <= 0.5) {
        values[i] = null; // Mask snow/ice-free areas cleanly
      } else {
        const val = roundVal(combined, 1);
        values[i] = val;
        if (val < min) min = val;
        if (val > max) max = val;
        validCount++;
      }
    }
  } else {
    const raw = decoded.vars[spec.vars[0]] ?? [];
    for (let i = 0; i < totalCells; i++) {
      const cell = raw[i];
      if (cell === null || !Number.isFinite(cell)) {
        values[i] = null;
      } else {
        const val = roundVal(spec.transform(cell), spec.decimals);
        // Mask near-zero precipitation (< 0.05 mm/h) and near-zero CAPE (< 25 J/kg) for clean meteorological readability
        if (
          (layerId === 'precip' && val < 0.05) ||
          (layerId === 'cape' && val < 25)
        ) {
          values[i] = null;
        } else {
          values[i] = val;
          if (val < min) min = val;
          if (val > max) max = val;
          validCount++;
        }
      }
    }
  }

  return {
    layer: spec.id,
    label: spec.label,
    category: spec.category,
    unit: spec.unit,
    model: spec.model,
    source: spec.source,
    resolution: spec.resolution,
    scope: spec.scope,
    landMasked: spec.landMasked,
    isVector: Boolean(spec.isVector),
    hourOffset: Math.max(0, Math.min(72, Math.round(hourOffset || 0))),
    initTime: decoded.initTime ?? new Date().toISOString(),
    validTime: decoded.validTime ?? new Date().toISOString(),
    rows,
    cols,
    lats: decoded.lats.map((v) => roundVal(v, 3)),
    lons: decoded.lons.map((v) => roundVal(v, 3)),
    values,
    ...(uOut && vOut ? { u: uOut, v: vOut } : {}),
    min: Number.isFinite(min) ? min : 0,
    max: Number.isFinite(max) ? max : 0,
    validCount,
  };
}

export async function getGlobalField(layerId, hourOffset = 0) {
  const snappedOffset = Math.max(0, Math.min(72, Math.round(Number(hourOffset) || 0)));
  const cacheKey = `${layerId}:${snappedOffset}`;
  const cached = fieldCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }

  if (!inflightMap.has(cacheKey)) {
    const promise = buildGlobalField(layerId, snappedOffset)
      .then((data) => {
        // Cap in-memory LRU cache at 24 slices to stay well within serverless RAM limits
        if (fieldCache.size >= 24) {
          const oldestKey = fieldCache.keys().next().value;
          if (oldestKey) fieldCache.delete(oldestKey);
        }
        fieldCache.set(cacheKey, { data, expiresAt: Date.now() + 15 * 60 * 1000 });
        return data;
      })
      .finally(() => {
        inflightMap.delete(cacheKey);
      });
    inflightMap.set(cacheKey, promise);
  }

  return inflightMap.get(cacheKey);
}
