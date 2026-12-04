export type CityId =
  | 'delhi'
  | 'mumbai'
  | 'chennai'
  | 'kolkata'
  | 'bengaluru'
  | 'hyderabad'
  | 'ahmedabad'
  | 'guwahati';

export type MetricKey = 'temp' | 'low' | 'rain' | 'wind';
export type ModelName = 'GFS' | 'ECMWF' | 'ICON';

export type WeatherLayerId =
  | 'temp'
  | 'precip'
  | 'wind'
  | 'gust'
  | 'cloud'
  | 'mslp'
  | 'rh'
  | 'sst'
  | 'currents'
  | 'waves'
  | 'salinity'
  | 'geopotential'
  | 'cape'
  | 'snow_ice';

export interface CityMeta {
  id: CityId;
  name: string;
  region: string;
  lat: number;
  lon: number;
  elevationM: number;
}

export interface ModelValues {
  temp: number | null;
  low: number | null;
  rain: number | null;
  wind: number | null;
}

export interface ForecastDay {
  date: string;
  temp: number | null;
  low: number | null;
  rain: number | null;
  wind: number | null;
  models: Record<ModelName, ModelValues>;
}

export interface MetricEvaluation {
  mae: number;
  baselineMae: number;
  n: number;
  trainN: number;
  weights: Record<ModelName, number>;
  modelMae: Record<ModelName, number>;
  trainStart: string;
  trainEnd: string;
  testStart: string;
  testEnd: string;
  reference: string;
  leadHours: number;
}

export interface CitySnapshot {
  days: ForecastDay[];
  method: string;
  evaluation: Record<MetricKey, MetricEvaluation | null>;
  source: string;
  updated: string;
  provider: string;
  imd: string;
}

export type AtlasSnapshot = Record<CityId, CitySnapshot>;

export interface GridDatasetOption {
  id: 'gfs25' | 'gfs50' | 'hycom';
  label: string;
  resolution: string;
  upstream: string;
  variables: { id: string; label: string; unit: string; convert?: (v: number) => number }[];
}

export interface GlobalFieldData {
  layer: WeatherLayerId;
  label: string;
  category: 'atmosphere' | 'ocean';
  unit: string;
  model: string;
  source: string;
  resolution: string;
  scope: 'global-gridded';
  landMasked: boolean;
  isVector: boolean;
  hourOffset: number;
  initTime: string;
  validTime: string;
  rows: number;
  cols: number;
  lats: number[];
  lons: number[];
  values: (number | null)[];
  u?: (number | null)[];
  v?: (number | null)[];
  min: number;
  max: number;
  validCount: number;
}

export interface GeocodingResult {
  id: string;
  name: string;
  admin1: string;
  country: string;
  countryCode: string;
  lat: number;
  lon: number;
  elevation: number | null;
  timezone: string;
}

export interface HourlyPoint {
  time: string;
  temp: number | null;
  rh: number | null;
  precip: number | null;
  mslp: number | null;
  cloud: number | null;
  wind: number | null;
  windDir: number | null;
  gust: number | null;
  cape: number | null;
  snowDepth: number | null;
}

export interface PointForecastData {
  locationName: string;
  lat: number;
  lon: number;
  elevationM: number | null;
  timezone: string;
  timezoneAbbr: string;
  utcOffsetSeconds: number;
  scope: 'point-interpolated';
  model: string;
  source: string;
  resolution: string;
  initTime: string;
  validTime: string;
  current: {
    time: string | null;
    temp: number | null;
    rh: number | null;
    precip: number | null;
    mslp: number | null;
    cloud: number | null;
    wind: number | null;
    windDir: number | null;
    gust: number | null;
  };
  marine: {
    available: boolean;
    sst: number | null;
    waveHeight: number | null;
    waveDirection: number | null;
    wavePeriod: number | null;
    currentVelocity: number | null;
    currentDirection: number | null;
  };
  hourly: HourlyPoint[];
  daily: ForecastDay[];
}

export interface SelectedLocation {
  name: string;
  region?: string;
  lat: number;
  lon: number;
  synopticCityId?: CityId;
}
