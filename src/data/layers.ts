import type { GlobalFieldData, WeatherLayerId } from '../types.ts';

export interface ColorStop {
  value: number;
  rgb: [number, number, number];
  alpha?: number;
}

export interface ScientificLayerDef {
  id: WeatherLayerId;
  label: string;
  shortLabel: string;
  category: 'atmosphere' | 'ocean';
  unit: string;
  description: string;
  model: string;
  landMasked: boolean;
  isVector?: boolean;
  legendTicks: number[];
  stops: ColorStop[];
}

export const FORECAST_HOUR_STEPS = [0, 6, 12, 24, 36, 48, 72] as const;

export const SCIENTIFIC_LAYERS: ScientificLayerDef[] = [
  // Atmospheric (10 layers — NCEP GFS 0.50° Global)
  {
    id: 'temp',
    label: 'Air Temperature (2m)',
    shortLabel: 'Air Temp',
    category: 'atmosphere',
    unit: '°C',
    description: '2m surface air temperature from NCEP GFS global analysis & forecast',
    model: 'NCEP GFS 0.50°',
    landMasked: false,
    legendTicks: [-30, -10, 0, 15, 30, 45],
    stops: [
      { value: -35, rgb: [49, 46, 129] },
      { value: -15, rgb: [37, 99, 235] },
      { value: 0, rgb: [34, 211, 238] },
      { value: 12, rgb: [20, 184, 166] },
      { value: 22, rgb: [250, 204, 21] },
      { value: 32, rgb: [249, 115, 22] },
      { value: 45, rgb: [185, 28, 28] },
    ],
  },
  {
    id: 'precip',
    label: 'Precipitation Rate',
    shortLabel: 'Precipitation',
    category: 'atmosphere',
    unit: 'mm/h',
    description: 'Instantaneous surface rainfall & convective precipitation rate',
    model: 'NCEP GFS 0.50°',
    landMasked: false,
    legendTicks: [0.1, 1, 4, 10, 25],
    stops: [
      { value: 0.05, rgb: [56, 189, 248], alpha: 110 },
      { value: 0.5, rgb: [14, 165, 233], alpha: 190 },
      { value: 2, rgb: [20, 184, 166], alpha: 220 },
      { value: 6, rgb: [234, 179, 8], alpha: 235 },
      { value: 15, rgb: [249, 115, 22], alpha: 245 },
      { value: 30, rgb: [220, 38, 38], alpha: 255 },
    ],
  },
  {
    id: 'wind',
    label: 'Wind Speed & Direction',
    shortLabel: 'Wind (10m)',
    category: 'atmosphere',
    unit: 'km/h',
    description: '10m sustained wind velocity with live U/V streamline particles',
    model: 'NCEP GFS 0.50°',
    landMasked: false,
    isVector: true,
    legendTicks: [0, 15, 30, 50, 80, 110],
    stops: [
      { value: 0, rgb: [15, 23, 42], alpha: 130 },
      { value: 12, rgb: [14, 116, 144], alpha: 185 },
      { value: 25, rgb: [20, 184, 166], alpha: 215 },
      { value: 45, rgb: [34, 211, 238], alpha: 230 },
      { value: 70, rgb: [250, 204, 21], alpha: 245 },
      { value: 100, rgb: [239, 68, 68], alpha: 255 },
    ],
  },
  {
    id: 'gust',
    label: 'Surface Wind Gusts',
    shortLabel: 'Wind Gusts',
    category: 'atmosphere',
    unit: 'km/h',
    description: 'Peak turbulent surface wind gust speed',
    model: 'NCEP GFS 0.50°',
    landMasked: false,
    legendTicks: [0, 20, 45, 70, 100, 130],
    stops: [
      { value: 0, rgb: [15, 23, 42], alpha: 120 },
      { value: 20, rgb: [2, 132, 199], alpha: 185 },
      { value: 45, rgb: [20, 184, 166], alpha: 215 },
      { value: 70, rgb: [245, 158, 11], alpha: 235 },
      { value: 100, rgb: [239, 68, 68], alpha: 250 },
      { value: 130, rgb: [168, 85, 247], alpha: 255 },
    ],
  },
  {
    id: 'cloud',
    label: 'Cloud Coverage',
    shortLabel: 'Cloud Cover',
    category: 'atmosphere',
    unit: '%',
    description: 'Total atmospheric column cloud fraction',
    model: 'NCEP GFS 0.50°',
    landMasked: false,
    legendTicks: [0, 25, 50, 75, 100],
    stops: [
      { value: 0, rgb: [15, 23, 42], alpha: 0 },
      { value: 20, rgb: [148, 163, 184], alpha: 70 },
      { value: 50, rgb: [203, 213, 225], alpha: 145 },
      { value: 80, rgb: [226, 232, 240], alpha: 205 },
      { value: 100, rgb: [248, 250, 252], alpha: 240 },
    ],
  },
  {
    id: 'mslp',
    label: 'Mean Sea Level Pressure',
    shortLabel: 'Sea Level Press.',
    category: 'atmosphere',
    unit: 'hPa',
    description: 'Synoptic pressure reduced to mean sea level',
    model: 'NCEP GFS 0.50°',
    landMasked: false,
    legendTicks: [970, 990, 1005, 1015, 1025, 1040],
    stops: [
      { value: 965, rgb: [126, 34, 206] },
      { value: 990, rgb: [37, 99, 235] },
      { value: 1005, rgb: [34, 211, 238] },
      { value: 1015, rgb: [20, 184, 166] },
      { value: 1025, rgb: [245, 158, 11] },
      { value: 1042, rgb: [220, 38, 38] },
    ],
  },
  {
    id: 'rh',
    label: 'Relative Humidity (2m)',
    shortLabel: 'Humidity',
    category: 'atmosphere',
    unit: '%',
    description: 'Near-surface 2m relative atmospheric moisture',
    model: 'NCEP GFS 0.50°',
    landMasked: false,
    legendTicks: [0, 25, 50, 75, 100],
    stops: [
      { value: 5, rgb: [180, 83, 9] },
      { value: 30, rgb: [217, 119, 6] },
      { value: 55, rgb: [20, 184, 166] },
      { value: 75, rgb: [14, 165, 233] },
      { value: 100, rgb: [30, 64, 175] },
    ],
  },
  {
    id: 'geopotential',
    label: '500 hPa Geopotential Height',
    shortLabel: '500 hPa Height',
    category: 'atmosphere',
    unit: 'dam',
    description: 'Mid-tropospheric Rossby wave ridges & troughs at 500 hPa',
    model: 'NCEP GFS 0.50°',
    landMasked: false,
    legendTicks: [500, 525, 550, 570, 590],
    stops: [
      { value: 495, rgb: [49, 46, 129] },
      { value: 525, rgb: [29, 78, 216] },
      { value: 550, rgb: [14, 165, 233] },
      { value: 570, rgb: [20, 184, 166] },
      { value: 585, rgb: [245, 158, 11] },
      { value: 598, rgb: [220, 38, 38] },
    ],
  },
  {
    id: 'cape',
    label: 'Convective Energy (CAPE)',
    shortLabel: 'CAPE',
    category: 'atmosphere',
    unit: 'J/kg',
    description: 'Surface-based convective available potential energy for storms',
    model: 'NCEP GFS 0.50°',
    landMasked: false,
    legendTicks: [50, 500, 1200, 2500, 4000],
    stops: [
      { value: 25, rgb: [20, 184, 166], alpha: 120 },
      { value: 400, rgb: [34, 211, 238], alpha: 185 },
      { value: 1200, rgb: [250, 204, 21], alpha: 225 },
      { value: 2500, rgb: [249, 115, 22], alpha: 245 },
      { value: 4000, rgb: [220, 38, 38], alpha: 255 },
    ],
  },
  {
    id: 'snow_ice',
    label: 'Snow & Sea Ice Cover',
    shortLabel: 'Snow & Sea Ice',
    category: 'atmosphere',
    unit: 'index',
    description: 'Continental snow depth (cm) and polar sea-ice cover (%)',
    model: 'NCEP GFS 0.50°',
    landMasked: false,
    legendTicks: [1, 20, 50, 80, 100],
    stops: [
      { value: 1, rgb: [125, 211, 252], alpha: 145 },
      { value: 25, rgb: [186, 230, 253], alpha: 195 },
      { value: 60, rgb: [224, 242, 254], alpha: 225 },
      { value: 100, rgb: [248, 250, 252], alpha: 245 },
    ],
  },

  // Oceanographic (4 layers — HYCOM ESPC-D-V02 & NCEP WaveWatch III — strictly land-masked)
  {
    id: 'sst',
    label: 'Sea Surface Temperature',
    shortLabel: 'Sea Surface Temp',
    category: 'ocean',
    unit: '°C',
    description: 'Global ocean skin temperature (land masked)',
    model: 'HYCOM ESPC-D-V02',
    landMasked: true,
    legendTicks: [-2, 6, 14, 22, 28, 32],
    stops: [
      { value: -2, rgb: [30, 58, 138] },
      { value: 6, rgb: [2, 132, 199] },
      { value: 14, rgb: [20, 184, 166] },
      { value: 22, rgb: [250, 204, 21] },
      { value: 28, rgb: [249, 115, 22] },
      { value: 33, rgb: [185, 28, 28] },
    ],
  },
  {
    id: 'currents',
    label: 'Ocean Currents',
    shortLabel: 'Ocean Currents',
    category: 'ocean',
    unit: 'm/s',
    description: 'Surface geostrophic & Ekman ocean current speed & drift vectors (land masked)',
    model: 'HYCOM ESPC-D-V02',
    landMasked: true,
    isVector: true,
    legendTicks: [0, 0.25, 0.5, 0.85, 1.3],
    stops: [
      { value: 0, rgb: [12, 74, 110], alpha: 155 },
      { value: 0.25, rgb: [8, 145, 178], alpha: 200 },
      { value: 0.55, rgb: [20, 184, 166], alpha: 225 },
      { value: 0.9, rgb: [34, 211, 238], alpha: 245 },
      { value: 1.4, rgb: [250, 204, 21], alpha: 255 },
    ],
  },
  {
    id: 'waves',
    label: 'Significant Wave Height',
    shortLabel: 'Wave Height',
    category: 'ocean',
    unit: 'm',
    description: 'Combined wind-wave and ocean swell significant height (land masked)',
    model: 'NCEP WaveWatch III',
    landMasked: true,
    legendTicks: [0, 1, 2.5, 4.5, 7, 10],
    stops: [
      { value: 0, rgb: [15, 23, 42], alpha: 150 },
      { value: 1, rgb: [3, 105, 161], alpha: 195 },
      { value: 2.5, rgb: [20, 184, 166], alpha: 220 },
      { value: 4.5, rgb: [250, 204, 21], alpha: 235 },
      { value: 7, rgb: [249, 115, 22], alpha: 245 },
      { value: 10, rgb: [219, 39, 119], alpha: 255 },
    ],
  },
  {
    id: 'salinity',
    label: 'Sea Surface Salinity',
    shortLabel: 'Sea Salinity',
    category: 'ocean',
    unit: 'PSU',
    description: 'Practical salinity units across global basins (land masked)',
    model: 'HYCOM ESPC-D-V02',
    landMasked: true,
    legendTicks: [30, 32, 34, 35.5, 37, 39],
    stops: [
      { value: 29, rgb: [30, 64, 175] },
      { value: 32, rgb: [14, 165, 233] },
      { value: 34, rgb: [20, 184, 166] },
      { value: 35.5, rgb: [163, 230, 53] },
      { value: 37, rgb: [245, 158, 11] },
      { value: 39.5, rgb: [194, 65, 12] },
    ],
  },
];

export const LAYER_BY_ID: Record<WeatherLayerId, ScientificLayerDef> =
  SCIENTIFIC_LAYERS.reduce(
    (acc, layer) => {
      acc[layer.id] = layer;
      return acc;
    },
    {} as Record<WeatherLayerId, ScientificLayerDef>
  );

export function evaluateColorRamp(
  val: number,
  stops: ColorStop[]
): [number, number, number, number] {
  if (val <= stops[0].value) {
    return [...stops[0].rgb, stops[0].alpha ?? 225];
  }
  const last = stops[stops.length - 1];
  if (val >= last.value) {
    return [...last.rgb, last.alpha ?? 225];
  }
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (val >= a.value && val <= b.value) {
      const t = (val - a.value) / (b.value - a.value || 1);
      const alphaA = a.alpha ?? 225;
      const alphaB = b.alpha ?? 225;
      return [
        Math.round(a.rgb[0] + (b.rgb[0] - a.rgb[0]) * t),
        Math.round(a.rgb[1] + (b.rgb[1] - a.rgb[1]) * t),
        Math.round(a.rgb[2] + (b.rgb[2] - a.rgb[2]) * t),
        Math.round(alphaA + (alphaB - alphaA) * t),
      ];
    }
  }
  return [...last.rgb, last.alpha ?? 225];
}

export function buildLegendGradientCSS(stops: ColorStop[]): string {
  const min = stops[0].value;
  const max = stops[stops.length - 1].value;
  const span = max - min || 1;
  const parts = stops.map((s) => {
    const pct = (((s.value - min) / span) * 100).toFixed(1);
    return `rgb(${s.rgb[0]},${s.rgb[1]},${s.rgb[2]}) ${pct}%`;
  });
  return `linear-gradient(90deg, ${parts.join(', ')})`;
}

/**
 * Normalize query longitude to match a gridded dataset's longitude convention
 * (handles 0..360 GFS/HYCOM/WW3 grids and -180..+180 grids seamlessly across the date line).
 */
function normalizeLonToGrid(lon: number, lons: number[]): number {
  const first = lons[0];
  const last = lons[lons.length - 1];
  const maxLon = Math.max(first, last);
  if (maxLon > 180) {
    return ((lon % 360) + 360) % 360;
  }
  let wrapped = ((lon + 180) % 360 + 360) % 360 - 180;
  if (wrapped < -180) wrapped += 360;
  return wrapped;
}

/**
 * Exact bilinear sampler for global gridded scalar & vector fields.
 * Strictly returns null if surrounding grid points are masked (e.g. land on ocean layers).
 */
export function sampleFieldAtLatLon(
  field: GlobalFieldData,
  lat: number,
  lon: number
): { value: number | null; u: number | null; v: number | null } {
  const { lats, lons, rows, cols, values, u, v } = field;
  if (rows < 2 || cols < 2) return { value: null, u: null, v: null };

  const lat0 = lats[0];
  const lat1 = lats[rows - 1];
  const minLat = Math.min(lat0, lat1);
  const maxLat = Math.max(lat0, lat1);
  if (lat < minLat || lat > maxLat) {
    return { value: null, u: null, v: null };
  }

  const fRow = ((lat - lat0) / (lat1 - lat0)) * (rows - 1);
  const r0 = Math.max(0, Math.min(rows - 2, Math.floor(fRow)));
  const r1 = r0 + 1;
  const wy = Math.max(0, Math.min(1, fRow - r0));

  const targetLon = normalizeLonToGrid(lon, lons);
  const lon0 = lons[0];
  const lonSpan = lons[cols - 1] - lon0;
  if (lonSpan === 0) return { value: null, u: null, v: null };

  // Global wrap-aware column index
  const dLon = lonSpan / (cols - 1);
  const isGlobalLon = Math.abs(lonSpan) >= 350;
  let fCol = (targetLon - lon0) / dLon;
  let c0: number;
  let c1: number;
  let wx: number;

  if (isGlobalLon) {
    const wrapped = ((fCol % cols) + cols) % cols;
    c0 = Math.floor(wrapped);
    c1 = (c0 + 1) % cols;
    wx = wrapped - c0;
  } else {
    if (fCol < 0 || fCol > cols - 1) return { value: null, u: null, v: null };
    c0 = Math.max(0, Math.min(cols - 2, Math.floor(fCol)));
    c1 = c0 + 1;
    wx = Math.max(0, Math.min(1, fCol - c0));
  }

  const i00 = r0 * cols + c0;
  const i10 = r0 * cols + c1;
  const i01 = r1 * cols + c0;
  const i11 = r1 * cols + c1;

  const interp = (arr: (number | null)[] | undefined): number | null => {
    if (!arr) return null;
    const v00 = arr[i00];
    const v10 = arr[i10];
    const v01 = arr[i01];
    const v11 = arr[i11];
    // For land-masked ocean datasets, require valid neighbors so coastal land stays sharply masked
    if (field.landMasked) {
      if (v00 === null || v10 === null || v01 === null || v11 === null) {
        return null;
      }
      return (
        v00 * (1 - wx) * (1 - wy) +
        v10 * wx * (1 - wy) +
        v01 * (1 - wx) * wy +
        v11 * wx * wy
      );
    }
    // For sparse atmospheric masks (precip, cape, snow_ice), interpolate across valid corners
    let sum = 0;
    let wSum = 0;
    const weights = [
      (1 - wx) * (1 - wy),
      wx * (1 - wy),
      (1 - wx) * wy,
      wx * wy,
    ];
    const corners = [v00, v10, v01, v11];
    for (let k = 0; k < 4; k++) {
      const cVal = corners[k];
      if (cVal !== null && Number.isFinite(cVal)) {
        sum += cVal * weights[k];
        wSum += weights[k];
      }
    }
    if (wSum < 0.45) return null;
    return sum / wSum;
  };

  return {
    value: interp(values),
    u: interp(u),
    v: interp(v),
  };
}

const MAX_MERCATOR_LAT = 85.051129;
const MAX_MERCATOR_Y = Math.log(Math.tan(Math.PI / 4 + (MAX_MERCATOR_LAT * Math.PI) / 360));

/**
 * Reproject a real lat/lon GlobalFieldData grid into a Web Mercator raster PNG data URL
 * for native GPU-accelerated rendering onto MapLibre GL JS's 3D Globe and 2D Mercator map.
 */
export function renderFieldToMercatorDataURL(
  field: GlobalFieldData,
  lowPerf: boolean
): string {
  const width = lowPerf ? 512 : 960;
  const height = lowPerf ? 256 : 480;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(width, height);
  const data = img.data;
  const layerDef = LAYER_BY_ID[field.layer];
  const stops = layerDef.stops;

  for (let py = 0; py < height; py++) {
    // Inverse Web Mercator y -> exact geographic latitude (-85.0511° .. +85.0511°)
    const mercY = MAX_MERCATOR_Y * (1 - (2 * (py + 0.5)) / height);
    const lat = (Math.atan(Math.sinh(mercY)) * 180) / Math.PI;

    for (let px = 0; px < width; px++) {
      const lon = -180 + ((px + 0.5) / width) * 360;
      const sample = sampleFieldAtLatLon(field, lat, lon);
      const idx = (py * width + px) * 4;
      if (sample.value === null || !Number.isFinite(sample.value)) {
        data[idx + 3] = 0;
      } else {
        const [r, g, b, a] = evaluateColorRamp(sample.value, stops);
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = a;
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}
