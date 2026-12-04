import type { ForecastDay } from '../../src/types.ts';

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

export interface PointForecastPayload {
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

export declare function searchLocations(query: string): Promise<GeocodingResult[]>;
export declare function getPointForecast(
  lat: number,
  lon: number,
  label?: string
): Promise<PointForecastPayload>;
