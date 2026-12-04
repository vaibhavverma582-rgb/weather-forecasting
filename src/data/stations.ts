import type { CityId, CityMeta, GridDatasetOption, MetricKey, ModelName } from '../types.ts';

export const STATIONS: CityMeta[] = [
  { id: 'delhi', name: 'New Delhi', region: 'Indo-Gangetic Plain', lat: 28.58, lon: 77.2, elevationM: 216 },
  { id: 'mumbai', name: 'Mumbai', region: 'Konkan Coast', lat: 19.08, lon: 72.88, elevationM: 14 },
  { id: 'chennai', name: 'Chennai', region: 'Coromandel Coast', lat: 13.08, lon: 80.27, elevationM: 6 },
  { id: 'kolkata', name: 'Kolkata', region: 'Bengal Delta', lat: 22.57, lon: 88.36, elevationM: 9 },
  { id: 'bengaluru', name: 'Bengaluru', region: 'Mysore Plateau', lat: 12.97, lon: 77.59, elevationM: 920 },
  { id: 'hyderabad', name: 'Hyderabad', region: 'Deccan Plateau', lat: 17.39, lon: 78.49, elevationM: 542 },
  { id: 'ahmedabad', name: 'Ahmedabad', region: 'Gujarat Plains', lat: 23.02, lon: 72.57, elevationM: 53 },
  { id: 'guwahati', name: 'Guwahati', region: 'Brahmaputra Valley', lat: 26.14, lon: 91.74, elevationM: 55 },
];

export const STATION_BY_ID: Record<CityId, CityMeta> = STATIONS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<CityId, CityMeta>
);

export interface MetricMeta {
  key: MetricKey;
  label: string;
  shortLabel: string;
  unit: string;
  description: string;
  decimals: number;
}

export const METRICS: MetricMeta[] = [
  {
    key: 'temp',
    label: 'Daily Max Temperature',
    shortLabel: 'Max Temp',
    unit: '°C',
    description: '2m afternoon peak temperature',
    decimals: 1,
  },
  {
    key: 'low',
    label: 'Daily Min Temperature',
    shortLabel: 'Min Temp',
    unit: '°C',
    description: '2m overnight minimum temperature',
    decimals: 1,
  },
  {
    key: 'rain',
    label: '24h Precipitation',
    shortLabel: 'Rainfall',
    unit: 'mm',
    description: 'Daily accumulated rainfall',
    decimals: 1,
  },
  {
    key: 'wind',
    label: 'Max 10m Wind Speed',
    shortLabel: 'Max Wind',
    unit: 'km/h',
    description: 'Peak surface wind speed',
    decimals: 1,
  },
];

export const METRIC_BY_KEY: Record<MetricKey, MetricMeta> = METRICS.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<MetricKey, MetricMeta>
);

export const MODEL_STYLES: Record<
  ModelName,
  { color: string; strokeDash: string; label: string; agency: string }
> = {
  ECMWF: {
    color: '#0891B2',
    strokeDash: '6 3',
    label: 'ECMWF IFS 0.25°',
    agency: 'European Centre',
  },
  GFS: {
    color: '#D97706',
    strokeDash: '3 3',
    label: 'NOAA GFS Global',
    agency: 'NCEP',
  },
  ICON: {
    color: '#64748B',
    strokeDash: '8 3 2 3',
    label: 'DWD ICON Global',
    agency: 'Deutscher Wetterdienst',
  },
};

export const GRID_DATASETS: GridDatasetOption[] = [
  {
    id: 'gfs25',
    label: 'GFS 0.25° Global',
    resolution: '0.25° (~27 km)',
    upstream: 'thredds.ucar.edu · NCEP/GFS/Global_0p25deg/Best',
    variables: [
      {
        id: 'Temperature_surface',
        label: 'Surface Temperature',
        unit: '°C',
        convert: (k: number) => k - 273.15,
      },
      {
        id: 'Pressure_reduced_to_MSL_msl',
        label: 'Mean Sea-Level Pressure',
        unit: 'hPa',
        convert: (pa: number) => pa / 100,
      },
      {
        id: 'Wind_speed_gust_surface',
        label: 'Surface Wind Gust',
        unit: 'km/h',
        convert: (ms: number) => ms * 3.6,
      },
      {
        id: 'Precipitable_water_entire_atmosphere_single_layer',
        label: 'Precipitable Water',
        unit: 'kg/m²',
      },
    ],
  },
  {
    id: 'gfs50',
    label: 'GFS 0.50° Global',
    resolution: '0.50° (~55 km)',
    upstream: 'thredds.ucar.edu · NCEP/GFS/Global_0p5deg/Best',
    variables: [
      {
        id: 'Temperature_surface',
        label: 'Surface Temperature',
        unit: '°C',
        convert: (k: number) => k - 273.15,
      },
      {
        id: 'Pressure_reduced_to_MSL_msl',
        label: 'Mean Sea-Level Pressure',
        unit: 'hPa',
        convert: (pa: number) => pa / 100,
      },
      {
        id: 'Precipitable_water_entire_atmosphere_single_layer',
        label: 'Precipitable Water',
        unit: 'kg/m²',
      },
    ],
  },
  {
    id: 'hycom',
    label: 'HYCOM ESPC Ocean',
    resolution: '0.08° Ocean Grid',
    upstream: 'ncss.hycom.org · FMRC_ESPC-D-V02_ice_best',
    variables: [
      {
        id: 'surf_temp',
        label: 'Sea Surface Temperature',
        unit: '°C',
      },
      {
        id: 'sic',
        label: 'Surface Concentration Field',
        unit: 'frac',
      },
    ],
  },
];

// Projection aligned to the cropped inner frame of india_terrain relief map
export function geoToMapPercent(lat: number, lon: number): { x: number; y: number } {
  const rawX = 31.8 + (lon - 72.88) * 2.565;
  const rawY = 58.2 - (lat - 19.08) * 2.818;
  return {
    x: ((rawX - 3.6) / 0.928),
    y: ((rawY - 3.6) / 0.928),
  };
}

export function mapPercentToGeo(xPct: number, yPct: number): { lat: number; lon: number } {
  const rawX = xPct * 0.928 + 3.6;
  const rawY = yPct * 0.928 + 3.6;
  return {
    lon: 72.88 + (rawX - 31.8) / 2.565,
    lat: 19.08 - (rawY - 58.2) / 2.818,
  };
}

export function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3) return isoDate;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

export function formatDayOnly(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3) return isoDate;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Calibrated scientific color ramp (deep slate-blue -> cyan -> pale amber -> burnt orange)
 */
export function sampleScientificColor(t: number): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, t));
  const stops: [number, [number, number, number]][] = [
    [0.0, [14, 116, 144]],   // cyan-700
    [0.33, [56, 189, 248]],  // sky-400
    [0.66, [251, 191, 36]],  // amber-400
    [1.0, [194, 65, 12]],    // orange-700
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (clamped >= t0 && clamped <= t1) {
      const f = (clamped - t0) / (t1 - t0);
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * f),
        Math.round(c0[1] + (c1[1] - c0[1]) * f),
        Math.round(c0[2] + (c1[2] - c0[2]) * f),
      ];
    }
  }
  return stops[stops.length - 1][1];
}
