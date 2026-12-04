import React, { useEffect, useRef, useState } from 'react';
import indiaTerrainImg from '../assets/images/india_terrain_1796354940634.jpg';
import type { AtlasSnapshot, CityId, MetricKey } from '../types.ts';
import type { ParsedNetCDFGrid } from '../lib/netcdf.ts';
import {
  METRIC_BY_KEY,
  STATIONS,
  geoToMapPercent,
  mapPercentToGeo,
  sampleScientificColor,
} from '../data/stations.ts';

interface GridOverlayData {
  grid: ParsedNetCDFGrid;
  unit: string;
  label: string;
  convert?: (v: number) => number;
}

interface IndiaAtlasMapProps {
  snapshot: AtlasSnapshot | null;
  selectedCity: CityId;
  onSelectCity: (city: CityId) => void;
  metric: MetricKey;
  dayIndex: number;
  gridOverlay: GridOverlayData | null;
  showGridOverlay: boolean;
  onToggleGridOverlay: () => void;
}

const LAT_LINES = [10, 15, 20, 25, 30, 35];
const LON_LINES = [70, 75, 80, 85, 90, 95];

export const IndiaAtlasMap: React.FC<IndiaAtlasMapProps> = ({
  snapshot,
  selectedCity,
  onSelectCity,
  metric,
  dayIndex,
  gridOverlay,
  showGridOverlay,
  onToggleGridOverlay,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [probe, setProbe] = useState<{
    lat: number;
    lon: number;
    gridValue: number | null;
  } | null>(null);

  const metricMeta = METRIC_BY_KEY[metric];

  // Render decoded NetCDF grid directly into map coordinates when overlay is enabled
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    if (!gridOverlay || !showGridOverlay) return;
    const { grid, convert } = gridOverlay;
    if (grid.lats.length < 2 || grid.lons.length < 2) return;

    let minVal = Infinity;
    let maxVal = -Infinity;
    for (let i = 0; i < grid.values.length; i++) {
      const raw = grid.values[i];
      if (!Number.isFinite(raw)) continue;
      const v = convert ? convert(raw) : raw;
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
    if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) return;
    const span = maxVal - minVal || 1;

    const dLat = Math.abs(grid.lats[1] - grid.lats[0]);
    const dLon = Math.abs(grid.lons[1] - grid.lons[0]);

    for (let r = 0; r < grid.rows; r++) {
      const lat = grid.lats[r];
      for (let c = 0; c < grid.cols; c++) {
        const raw = grid.values[r * grid.cols + c];
        if (!Number.isFinite(raw)) continue;
        const val = convert ? convert(raw) : raw;
        let lon = grid.lons[c];
        if (lon > 180) lon -= 360;

        const topLeft = geoToMapPercent(lat + dLat / 2, lon - dLon / 2);
        const botRight = geoToMapPercent(lat - dLat / 2, lon + dLon / 2);
        const px = (topLeft.x / 100) * width;
        const py = (topLeft.y / 100) * height;
        const pw = Math.max(2, ((botRight.x - topLeft.x) / 100) * width + 0.8);
        const ph = Math.max(2, ((botRight.y - topLeft.y) / 100) * height + 0.8);

        const [red, green, blue] = sampleScientificColor((val - minVal) / span);
        ctx.fillStyle = `rgba(${red}, ${green}, ${blue}, 0.56)`;
        ctx.fillRect(px, py, pw, ph);
      }
    }
  }, [gridOverlay, showGridOverlay]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const xPct = ((e.clientX - rect.left) / rect.width) * 100;
    const yPct = ((e.clientY - rect.top) / rect.height) * 100;
    const { lat, lon } = mapPercentToGeo(xPct, yPct);

    let gridValue: number | null = null;
    if (gridOverlay && showGridOverlay && gridOverlay.grid.lats.length > 0 && gridOverlay.grid.lons.length > 0) {
      const { grid, convert } = gridOverlay;
      let bestR = -1;
      let bestLatDist = Infinity;
      for (let r = 0; r < grid.lats.length; r++) {
        const d = Math.abs(grid.lats[r] - lat);
        if (d < bestLatDist) {
          bestLatDist = d;
          bestR = r;
        }
      }
      let bestC = -1;
      let bestLonDist = Infinity;
      for (let c = 0; c < grid.lons.length; c++) {
        let gLon = grid.lons[c];
        if (gLon > 180) gLon -= 360;
        const d = Math.abs(gLon - lon);
        if (d < bestLonDist) {
          bestLonDist = d;
          bestC = c;
        }
      }
      if (bestR >= 0 && bestC >= 0 && bestLatDist < 1.2 && bestLonDist < 1.2) {
        const raw = grid.values[bestR * grid.cols + bestC];
        if (Number.isFinite(raw)) {
          gridValue = convert ? convert(raw) : raw;
        }
      }
    }

    setProbe({ lat, lon, gridValue });
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900">
            Subcontinent Station Atlas
          </h2>
          <p className="text-xs text-slate-500">
            {metricMeta.label} ({metricMeta.unit}) · 8 calibrated synoptic nodes
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {gridOverlay && (
            <button
              type="button"
              onClick={onToggleGridOverlay}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showGridOverlay
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              {showGridOverlay ? 'Hide NetCDF Layer' : 'Show NetCDF Layer'}
            </button>
          )}
          <span className="text-xs font-mono tabular-nums text-slate-500">
            6°N–37°N · 68°E–98°E
          </span>
        </div>
      </div>

      <div
        ref={containerRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setProbe(null)}
        className="relative w-full aspect-square bg-[#a9bcd0] overflow-hidden cursor-crosshair select-none"
      >
        {/* Topographic shaded relief backdrop */}
        {!imgFailed ? (
          <img
            src={indiaTerrainImg}
            alt="Shaded topographic relief map of the Indian subcontinent"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
            style={{ transform: 'scale(1.0776)' }}
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-200 via-slate-100 to-sky-100 pointer-events-none" />
        )}

        {/* Live NetCDF grid canvas overlay */}
        <canvas
          ref={canvasRef}
          width={640}
          height={640}
          className="absolute inset-0 w-full h-full pointer-events-none"
        />

        {/* Crisp SVG lat/lon graticule overlay */}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          {LAT_LINES.map((lat) => {
            const { y } = geoToMapPercent(lat, 78);
            if (y < 2 || y > 98) return null;
            return (
              <g key={`lat-${lat}`}>
                <line
                  x1={0}
                  y1={y}
                  x2={100}
                  y2={y}
                  stroke="#334155"
                  strokeOpacity={0.16}
                  strokeWidth={0.22}
                  strokeDasharray="1.2 1.2"
                />
              </g>
            );
          })}
          {LON_LINES.map((lon) => {
            const { x } = geoToMapPercent(20, lon);
            if (x < 2 || x > 98) return null;
            return (
              <g key={`lon-${lon}`}>
                <line
                  x1={x}
                  y1={0}
                  x2={x}
                  y2={100}
                  stroke="#334155"
                  strokeOpacity={0.16}
                  strokeWidth={0.22}
                  strokeDasharray="1.2 1.2"
                />
              </g>
            );
          })}
        </svg>

        {/* Coordinate axis tick labels */}
        <div className="absolute inset-y-0 left-1.5 pointer-events-none">
          {LAT_LINES.map((lat) => {
            const { y } = geoToMapPercent(lat, 78);
            if (y < 4 || y > 95) return null;
            return (
              <span
                key={`lat-lbl-${lat}`}
                style={{ top: `${y}%` }}
                className="absolute -translate-y-1/2 text-[10px] font-mono tabular-nums text-slate-700/80 bg-white/65 px-1 rounded-xs"
              >
                {lat}°N
              </span>
            );
          })}
        </div>
        <div className="absolute inset-x-0 bottom-1.5 pointer-events-none">
          {LON_LINES.map((lon) => {
            const { x } = geoToMapPercent(20, lon);
            if (x < 8 || x > 94) return null;
            return (
              <span
                key={`lon-lbl-${lon}`}
                style={{ left: `${x}%` }}
                className="absolute -translate-x-1/2 text-[10px] font-mono tabular-nums text-slate-700/80 bg-white/65 px-1 rounded-xs"
              >
                {lon}°E
              </span>
            );
          })}
        </div>

        {/* Clickable meteorological station nodes */}
        {STATIONS.map((station) => {
          const { x, y } = geoToMapPercent(station.lat, station.lon);
          const isSelected = station.id === selectedCity;
          const day = snapshot?.[station.id]?.days?.[dayIndex];
          const val = day ? day[metric] : null;
          const displayVal =
            val !== null && Number.isFinite(val)
              ? val.toFixed(metricMeta.decimals)
              : '—';

          // Place labels on left for eastern/coastal stations that could clip right edge
          const labelOnLeft = station.id === 'guwahati' || station.id === 'chennai';

          return (
            <button
              key={station.id}
              type="button"
              onClick={() => onSelectCity(station.id)}
              style={{ left: `${x}%`, top: `${y}%` }}
              aria-label={`Select ${station.name}: ${displayVal} ${metricMeta.unit}`}
              aria-pressed={isSelected}
              className={`group absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 transition-transform duration-150 ${
                isSelected ? 'z-20 scale-105' : 'z-10 hover:z-20 hover:scale-105'
              }`}
            >
              <div
                className={`flex items-center gap-1.5 px-2 py-1 rounded-md border shadow-xs transition-colors ${
                  isSelected
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white/95 text-slate-900 border-slate-300/90 group-hover:border-blue-600'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isSelected ? 'bg-cyan-400' : 'bg-blue-700'
                  }`}
                />
                <span
                  className={`text-[11px] font-medium whitespace-nowrap ${
                    labelOnLeft ? 'order-first' : ''
                  }`}
                >
                  {station.name.replace('New ', '')}
                </span>
                <span
                  className={`text-xs font-mono font-semibold tabular-nums whitespace-nowrap ${
                    isSelected ? 'text-cyan-300' : 'text-blue-700'
                  }`}
                >
                  {displayVal}
                  <span className="text-[10px] font-normal ml-0.5 opacity-80">
                    {metricMeta.unit}
                  </span>
                </span>
              </div>
            </button>
          );
        })}

        {/* Crosshair telemetry HUD */}
        <div className="absolute top-3 right-3 pointer-events-none bg-white/92 border border-slate-300/80 rounded-md px-2.5 py-1.5 text-[11px] font-mono tabular-nums text-slate-800">
          {probe ? (
            <div className="flex flex-col items-end gap-0.5">
              <span>
                {probe.lat.toFixed(2)}°N · {probe.lon.toFixed(2)}°E
              </span>
              {probe.gridValue !== null && gridOverlay && (
                <span className="text-blue-700 font-medium">
                  Grid: {probe.gridValue.toFixed(1)} {gridOverlay.unit}
                </span>
              )}
            </div>
          ) : (
            <span className="text-slate-500">Hover map to probe coordinates</span>
          )}
        </div>
      </div>
    </div>
  );
};
