import React, { useEffect, useRef, useState } from 'react';
import { Download, Layers, Loader2 } from 'lucide-react';
import { GRID_DATASETS, sampleScientificColor } from '../data/stations.ts';
import { parseNetCDF3, type ParsedNetCDFGrid } from '../lib/netcdf.ts';

export interface ActiveGridOverlay {
  grid: ParsedNetCDFGrid;
  unit: string;
  label: string;
  datasetId: 'gfs25' | 'gfs50' | 'hycom';
  convert?: (v: number) => number;
}

interface GridRelayPanelProps {
  onGridLoaded: (overlay: ActiveGridOverlay) => void;
  showOnMap: boolean;
  onToggleShowOnMap: () => void;
  hasOverlay: boolean;
}

export const GridRelayPanel: React.FC<GridRelayPanelProps> = ({
  onGridLoaded,
  showOnMap,
  onToggleShowOnMap,
  hasOverlay,
}) => {
  const [datasetId, setDatasetId] = useState<'gfs25' | 'gfs50' | 'hycom'>('gfs50');
  const dataset = GRID_DATASETS.find((d) => d.id === datasetId) ?? GRID_DATASETS[0];
  const [varId, setVarId] = useState<string>(dataset.variables[0].id);

  // Default India bounding box
  const [north, setNorth] = useState('36');
  const [south, setSouth] = useState('6');
  const [west, setWest] = useState('68');
  const [east, setEast] = useState('98');
  const [stride, setStride] = useState('2');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ActiveGridOverlay | null>(null);
  const [lastUrl, setLastUrl] = useState<string | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  const activeVar =
    dataset.variables.find((v) => v.id === varId) ?? dataset.variables[0];

  const handleDatasetChange = (nextId: 'gfs25' | 'gfs50' | 'hycom') => {
    setDatasetId(nextId);
    const nextDs = GRID_DATASETS.find((d) => d.id === nextId) ?? GRID_DATASETS[0];
    setVarId(nextDs.variables[0].id);
    if (nextId === 'hycom') {
      setNorth('25');
      setSouth('5');
      setWest('65');
      setEast('95');
      setStride('4');
    } else {
      setNorth('36');
      setSouth('6');
      setWest('68');
      setEast('98');
      setStride(nextId === 'gfs25' ? '3' : '2');
    }
  };

  const fetchGridSubset = async () => {
    setLoading(true);
    setError(null);

    const qs = new URLSearchParams({
      var: activeVar.id,
      north,
      south,
      west,
      east,
      horizStride: stride,
      time: 'present',
      accept: 'netcdf',
    });

    const endpoint = `/api/grids/${datasetId}?${qs.toString()}`;
    setLastUrl(endpoint);

    try {
      const response = await fetch(endpoint);
      if (!response.ok) {
        const contentType = response.headers.get('content-type') ?? '';
        let msg = `Relay returned HTTP ${response.status}`;
        if (contentType.includes('application/json')) {
          const payload = await response.json().catch(() => null);
          if (payload && typeof payload.error === 'string') {
            msg = payload.error;
          }
        } else {
          const text = await response.text().catch(() => '');
          if (text) msg = text;
        }
        throw new Error(msg);
      }
      const buffer = await response.arrayBuffer();
      const parsed = parseNetCDF3(buffer, activeVar.id);
      const overlay: ActiveGridOverlay = {
        grid: parsed,
        unit: activeVar.unit,
        label: `${dataset.label} · ${activeVar.label}`,
        datasetId,
        convert: activeVar.convert,
      };
      setResult(overlay);
      onGridLoaded(overlay);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to fetch NetCDF grid subset from upstream relay'
      );
    } finally {
      setLoading(false);
    }
  };

  // Draw preview canvas whenever result changes
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !result) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { grid, convert } = result;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(0, 0, w, h);

    if (grid.rows <= 0 || grid.cols <= 0) return;

    let minV = Infinity;
    let maxV = -Infinity;
    for (let i = 0; i < grid.values.length; i++) {
      const raw = grid.values[i];
      if (!Number.isFinite(raw)) continue;
      const v = convert ? convert(raw) : raw;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const span = maxV - minV || 1;
    const cellW = w / grid.cols;
    const cellH = h / grid.rows;

    // Determine if latitude axis is ascending (south->north) so north renders at top
    const latAscending =
      grid.lats.length >= 2 && grid.lats[grid.lats.length - 1] > grid.lats[0];

    for (let r = 0; r < grid.rows; r++) {
      const drawRow = latAscending ? grid.rows - 1 - r : r;
      for (let c = 0; c < grid.cols; c++) {
        const raw = grid.values[r * grid.cols + c];
        if (!Number.isFinite(raw)) continue;
        const val = convert ? convert(raw) : raw;
        const [red, green, blue] = sampleScientificColor((val - minV) / span);
        ctx.fillStyle = `rgb(${red}, ${green}, ${blue})`;
        ctx.fillRect(c * cellW, drawRow * cellH, Math.ceil(cellW), Math.ceil(cellH));
      }
    }
  }, [result]);

  const convertedStats = result
    ? (() => {
        let minV = Infinity;
        let maxV = -Infinity;
        for (let i = 0; i < result.grid.values.length; i++) {
          const raw = result.grid.values[i];
          if (!Number.isFinite(raw)) continue;
          const v = result.convert ? result.convert(raw) : raw;
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
        return Number.isFinite(minV) && Number.isFinite(maxV)
          ? { min: minV, mid: (minV + maxV) / 2, max: maxV }
          : null;
      })()
    : null;

  return (
    <section
      id="grid-relay"
      className="bg-white border border-slate-200 rounded-lg p-5 space-y-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Same-Origin NetCDF Grid Relay
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Direct Express proxy to UCAR THREDDS GFS &amp; HYCOM NCSS endpoints with CDF header validation and 4 MB transfer cap
          </p>
        </div>
        <span className="text-xs font-mono text-slate-500">
          /api/grids/{datasetId}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Controls */}
        <div className="lg:col-span-7 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Upstream Grid Service
            </label>
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md border border-slate-200">
              {GRID_DATASETS.map((ds) => (
                <button
                  key={ds.id}
                  type="button"
                  onClick={() => handleDatasetChange(ds.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    datasetId === ds.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {ds.label}
                </button>
              ))}
            </div>
            <div className="text-[11px] font-mono text-slate-500">
              {dataset.upstream} · {dataset.resolution}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="grid-variable"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Atmospheric / Ocean Field
              </label>
              <select
                id="grid-variable"
                value={activeVar.id}
                onChange={(e) => setVarId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-2 focus:outline-blue-700"
              >
                {dataset.variables.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} ({v.unit})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="grid-stride"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Horizontal Stride
              </label>
              <select
                id="grid-stride"
                value={stride}
                onChange={(e) => setStride(e.target.value)}
                className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-2 focus:outline-blue-700"
              >
                <option value="1">1 (Native resolution)</option>
                <option value="2">2 (Every 2nd point)</option>
                <option value="3">3 (Every 3rd point)</option>
                <option value="4">4 (Coarse fast preview)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { id: 'bbox-n', label: 'North (°N)', value: north, setter: setNorth },
              { id: 'bbox-s', label: 'South (°N)', value: south, setter: setSouth },
              { id: 'bbox-w', label: 'West (°E)', value: west, setter: setWest },
              { id: 'bbox-e', label: 'East (°E)', value: east, setter: setEast },
            ].map((field) => (
              <div key={field.id}>
                <label
                  htmlFor={field.id}
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  {field.label}
                </label>
                <input
                  id={field.id}
                  type="number"
                  step="1"
                  value={field.value}
                  onChange={(e) => field.setter(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-2 focus:outline-blue-700"
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={fetchGridSubset}
              disabled={loading}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              {loading ? 'Fetching NetCDF...' : 'Fetch Live NetCDF Subset'}
            </button>

            {hasOverlay && (
              <button
                type="button"
                onClick={onToggleShowOnMap}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" />
                {showOnMap ? 'Remove Map Overlay' : 'Overlay on Atlas Map'}
              </button>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-md"
            >
              <span className="font-semibold">Relay Error:</span> {error}
            </div>
          )}

          {lastUrl && !error && (
            <div className="text-[11px] font-mono text-slate-500 break-all">
              GET {lastUrl}
            </div>
          )}
        </div>

        {/* Decoded NetCDF Heatmap Preview */}
        <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-md p-4 space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">
              Decoded NetCDF-3 Matrix
            </span>
            {result && (
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                {result.grid.rows}×{result.grid.cols} · {(result.grid.byteLength / 1024).toFixed(1)} KB
              </span>
            )}
          </div>

          {result ? (
            <>
              <div className="border border-slate-200 rounded-xs overflow-hidden bg-white">
                <canvas
                  ref={previewCanvasRef}
                  width={360}
                  height={220}
                  className="w-full h-44 block"
                />
              </div>

              {convertedStats && (
                <div className="space-y-1">
                  <div
                    className="h-2 w-full rounded-xs"
                    style={{
                      background:
                        'linear-gradient(90deg, rgb(14,116,144) 0%, rgb(56,189,248) 33%, rgb(251,191,36) 66%, rgb(194,65,12) 100%)',
                    }}
                  />
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600">
                    <span>
                      Min {convertedStats.min.toFixed(1)} {result.unit}
                    </span>
                    <span>
                      Mid {convertedStats.mid.toFixed(1)} {result.unit}
                    </span>
                    <span>
                      Max {convertedStats.max.toFixed(1)} {result.unit}
                    </span>
                  </div>
                </div>
              )}

              <div className="text-[11px] font-mono text-slate-500 pt-1 border-t border-slate-200 flex flex-wrap gap-x-3 gap-y-1">
                <span>Format: CDF-{result.grid.version}</span>
                <span>Variable: {result.grid.targetVariable}</span>
                <span>Valid cells: {result.grid.validCount}</span>
              </div>
            </>
          ) : (
            <div className="h-44 flex flex-col items-center justify-center text-center px-4 border border-dashed border-slate-300 rounded-sm bg-white/70">
              <p className="text-xs font-medium text-slate-700">
                No grid subset loaded yet
              </p>
              <p className="text-[11px] text-slate-500 mt-1 max-w-xs">
                Fetch a live GFS or HYCOM NetCDF-3 subset via the Express relay to decode the binary grid and project it onto the India relief map.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
