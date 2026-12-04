import React, { useEffect, useRef, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { GRID_DATASETS, sampleScientificColor } from '../data/stations.ts';
import { parseNetCDF3, type ParsedNetCDFGrid } from '../lib/netcdf.ts';

interface DecodedGridResult {
  grid: ParsedNetCDFGrid;
  unit: string;
  label: string;
  datasetId: 'gfs25' | 'gfs50' | 'hycom';
  convert?: (v: number) => number;
}

export const GridRelayPanel: React.FC = () => {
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
  const [result, setResult] = useState<DecodedGridResult | null>(null);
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
      setResult({
        grid: parsed,
        unit: activeVar.unit,
        label: `${dataset.label} · ${activeVar.label}`,
        datasetId,
        convert: activeVar.convert,
      });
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

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !result) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { grid, convert } = result;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#070D19';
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
    <div className="space-y-4">
      <div className="bg-slate-50 dark:bg-[#111E30] border border-slate-200 dark:border-[#243449] rounded-lg p-3.5 space-y-3.5">
        <div className="flex items-baseline justify-between gap-2 border-b border-slate-200 dark:border-[#243449] pb-2">
          <div>
            <h3 className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Same-Origin NetCDF Grid Relay
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
              Direct binary CDF-3 subset inspector
            </p>
          </div>
          <span className="text-[10px] font-mono text-cyan-700 dark:text-[#22D3EE]">
            /api/grids/{datasetId}
          </span>
        </div>

        {/* Dataset selector */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 dark:bg-[#070D19] rounded-md border border-slate-200 dark:border-[#243449]">
          {GRID_DATASETS.map((ds) => (
            <button
              key={ds.id}
              type="button"
              onClick={() => handleDatasetChange(ds.id)}
              className={`px-2 py-1.5 text-[11px] font-medium rounded-xs transition-colors whitespace-nowrap cursor-pointer ${
                datasetId === ds.id
                  ? 'bg-white dark:bg-[#111E30] text-cyan-700 dark:text-[#22D3EE] shadow-2xs'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]'
              }`}
            >
              {ds.id.toUpperCase()}
            </button>
          ))}
        </div>

        <div className="text-[10px] font-mono text-slate-500 dark:text-[#94A3B8] truncate">
          {dataset.upstream}
        </div>

        {/* Variable & Stride */}
        <div className="grid grid-cols-1 gap-2.5">
          <div>
            <label
              htmlFor="grid-variable"
              className="block text-[11px] font-medium text-slate-700 dark:text-[#94A3B8] mb-1"
            >
              Field Variable
            </label>
            <select
              id="grid-variable"
              value={activeVar.id}
              onChange={(e) => setVarId(e.target.value)}
              className="w-full h-8 px-2 text-xs bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-[#243449] rounded-md text-slate-900 dark:text-[#F8FAFC]"
            >
              {dataset.variables.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label} ({v.unit})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-5 gap-1.5">
            {[
              { id: 'bbox-n', label: 'N°', value: north, setter: setNorth },
              { id: 'bbox-s', label: 'S°', value: south, setter: setSouth },
              { id: 'bbox-w', label: 'W°', value: west, setter: setWest },
              { id: 'bbox-e', label: 'E°', value: east, setter: setEast },
              { id: 'bbox-st', label: 'Stride', value: stride, setter: setStride },
            ].map((field) => (
              <div key={field.id}>
                <label
                  htmlFor={field.id}
                  className="block text-[10px] font-mono text-slate-500 dark:text-[#94A3B8] mb-0.5"
                >
                  {field.label}
                </label>
                <input
                  id={field.id}
                  type="number"
                  value={field.value}
                  onChange={(e) => field.setter(e.target.value)}
                  className="w-full h-8 px-1.5 text-xs font-mono tabular-nums bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-[#243449] rounded-md text-slate-900 dark:text-[#F8FAFC]"
                />
              </div>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={fetchGridSubset}
          disabled={loading}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white dark:text-[#070D19] bg-cyan-600 dark:bg-[#22D3EE] hover:opacity-90 disabled:opacity-60 rounded-md transition-opacity cursor-pointer"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Download className="w-3.5 h-3.5" />
          )}
          {loading ? 'Fetching NetCDF-3 Subset...' : 'Fetch Live NetCDF Subset'}
        </button>

        {error && (
          <div
            role="alert"
            className="p-2.5 text-[11px] text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-md"
          >
            {error}
          </div>
        )}

        {lastUrl && !error && (
          <div className="text-[10px] font-mono text-slate-500 dark:text-[#94A3B8] break-all">
            GET {lastUrl}
          </div>
        )}
      </div>

      {/* Decoded Matrix Preview */}
      <div className="bg-slate-50 dark:bg-[#111E30] border border-slate-200 dark:border-[#243449] rounded-lg p-3.5 space-y-2.5">
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Decoded NetCDF Matrix
          </span>
          {result && (
            <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-[#94A3B8]">
              {result.grid.rows}×{result.grid.cols} · {(result.grid.byteLength / 1024).toFixed(1)} KB
            </span>
          )}
        </div>

        {result ? (
          <>
            <div className="border border-slate-200 dark:border-[#243449] rounded-xs overflow-hidden">
              <canvas
                ref={previewCanvasRef}
                width={340}
                height={180}
                className="w-full h-36 block"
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
                <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-600 dark:text-[#94A3B8]">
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

            <div className="text-[10px] font-mono text-slate-500 dark:text-[#94A3B8] pt-1 border-t border-slate-200 dark:border-[#243449] flex flex-wrap gap-x-3 gap-y-0.5">
              <span>CDF-{result.grid.version}</span>
              <span>{result.grid.targetVariable}</span>
              <span>{result.grid.validCount} cells</span>
            </div>
          </>
        ) : (
          <div className="h-32 flex items-center justify-center text-center px-4 border border-dashed border-slate-300 dark:border-[#243449] rounded-md text-[11px] text-slate-500 dark:text-[#94A3B8]">
            Query any bounding box through /api/grids/gfs25, gfs50, or hycom to decode the raw NetCDF-3 payload.
          </div>
        )}
      </div>
    </div>
  );
};
