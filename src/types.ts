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
