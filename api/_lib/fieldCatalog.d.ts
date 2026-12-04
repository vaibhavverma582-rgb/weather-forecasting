export interface GlobalFieldPayload {
  layer: string;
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

export declare const FIELD_LAYER_SPECS: Record<string, { id: string; label: string }>;
export declare function getGlobalField(
  layerId: string,
  hourOffset?: number
): Promise<GlobalFieldPayload>;
