import React, { useState } from 'react';
import type { HourlyPoint, PointForecastData } from '../types.ts';

type ChannelKey = 'temp' | 'precip' | 'rh' | 'wind' | 'mslp';

interface ChannelDef {
  key: ChannelKey;
  label: string;
  shortLabel: string;
  unit: string;
  color: string;
  bar?: boolean;
  decimals: number;
}

const CHANNELS: ChannelDef[] = [
  { key: 'temp', label: 'Air Temperature (2m)', shortLabel: 'Temp', unit: '°C', color: '#22D3EE', decimals: 1 },
  { key: 'precip', label: 'Hourly Precipitation', shortLabel: 'Precip', unit: 'mm', color: '#38BDF8', bar: true, decimals: 2 },
  { key: 'rh', label: 'Relative Humidity', shortLabel: 'Humidity', unit: '%', color: '#14B8A6', decimals: 0 },
  { key: 'wind', label: '10m Wind Speed', shortLabel: 'Wind', unit: 'km/h', color: '#F59E0B', decimals: 1 },
  { key: 'mslp', label: 'Mean Sea Level Pressure', shortLabel: 'Pressure', unit: 'hPa', color: '#A78BFA', decimals: 1 },
];

interface HourlyAnalyticsChartsProps {
  point: PointForecastData;
}

function formatHourLabel(isoLocal: string): string {
  const parts = isoLocal.split('T');
  if (parts.length !== 2) return isoLocal;
  const [, time] = parts;
  const [, month, day] = parts[0].split('-');
  return `${day}/${month} ${time.slice(0, 5)}`;
}

function formatCompass(deg: number | null): string {
  if (deg === null || !Number.isFinite(deg)) return '—';
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return `${dirs[Math.round(((deg % 360) / 45)) % 8]} (${Math.round(deg)}°)`;
}

export const HourlyAnalyticsCharts: React.FC<HourlyAnalyticsChartsProps> = ({
  point,
}) => {
  const [channel, setChannel] = useState<ChannelKey>('temp');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const series: HourlyPoint[] = point.hourly.slice(0, 72);
  const activeDef = CHANNELS.find((c) => c.key === channel) ?? CHANNELS[0];

  const values = series
    .map((pt) => pt[channel])
    .filter((v): v is number => v !== null && Number.isFinite(v));

  const rawMin = values.length ? Math.min(...values) : 0;
  const rawMax = values.length ? Math.max(...values) : 10;
  const avgVal = values.length
    ? values.reduce((a, b) => a + b, 0) / values.length
    : null;

  const padRange = Math.max(activeDef.bar ? 0.5 : 1, (rawMax - rawMin) * 0.16);
  const yMin =
    channel === 'precip' || channel === 'wind' || channel === 'rh'
      ? Math.max(0, Math.floor(rawMin - padRange * 0.25))
      : Math.floor(rawMin - padRange);
  const yMax =
    channel === 'rh'
      ? Math.min(100, Math.ceil(rawMax + padRange * 0.4))
      : Math.ceil(rawMax + padRange);
  const ySpan = Math.max(0.5, yMax - yMin);

  const width = 380;
  const height = 165;
  const pad = { top: 14, right: 12, bottom: 26, left: 40 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const xPos = (i: number) =>
    series.length <= 1 ? pad.left : pad.left + (i / (series.length - 1)) * plotW;
  const yPos = (val: number) => pad.top + ((yMax - val) / ySpan) * plotH;

  const linePath = (() => {
    const segs: string[] = [];
    let drawing = false;
    series.forEach((pt, idx) => {
      const v = pt[channel];
      if (v === null || !Number.isFinite(v)) {
        drawing = false;
        return;
      }
      segs.push(`${drawing ? 'L' : 'M'}${xPos(idx).toFixed(1)},${yPos(v).toFixed(1)}`);
      drawing = true;
    });
    return segs.join(' ');
  })();

  const activeIdx = hoverIdx !== null ? hoverIdx : 0;
  const activePt = series[activeIdx];
  const activeVal = activePt ? activePt[channel] : null;

  const yTicks = [yMin, yMin + ySpan / 2, yMax];

  return (
    <div className="space-y-4">
      {/* Live Current Conditions Grid */}
      <div className="grid grid-cols-2 gap-2">
        {[
          {
            label: 'Air Temp',
            value: point.current.temp !== null ? point.current.temp.toFixed(1) : '—',
            unit: '°C',
            sub: `RH ${point.current.rh ?? '—'}% · Cloud ${point.current.cloud ?? '—'}%`,
          },
          {
            label: '10m Wind',
            value: point.current.wind !== null ? point.current.wind.toFixed(1) : '—',
            unit: 'km/h',
            sub: `${formatCompass(point.current.windDir)} · Gust ${point.current.gust?.toFixed(0) ?? '—'}`,
          },
          {
            label: 'Sea Level Press.',
            value: point.current.mslp !== null ? point.current.mslp.toFixed(1) : '—',
            unit: 'hPa',
            sub: `Precip ${point.current.precip?.toFixed(2) ?? '0.00'} mm/h`,
          },
          {
            label: point.marine.available ? 'Sea Surface Temp' : 'Marine Telemetry',
            value: point.marine.available
              ? point.marine.sst !== null
                ? point.marine.sst.toFixed(1)
                : '—'
              : 'Masked',
            unit: point.marine.available ? '°C' : '',
            sub: point.marine.available
              ? `Wave ${point.marine.waveHeight?.toFixed(2) ?? '—'} m · Curr ${point.marine.currentVelocity?.toFixed(2) ?? '—'} m/s`
              : 'Land coordinate (no ocean grid)',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-slate-50 dark:bg-[#111E30] border border-slate-200 dark:border-[#243449] rounded-md px-3 py-2.5"
          >
            <div className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
              {kpi.label}
            </div>
            <div className="mt-0.5 flex items-baseline">
              <span className="text-lg font-mono font-semibold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
                {kpi.value}
              </span>
              {kpi.unit && (
                <span className="text-[11px] font-mono text-slate-500 dark:text-[#94A3B8] ml-1">
                  {kpi.unit}
                </span>
              )}
            </div>
            <div className="mt-0.5 text-[10px] font-mono text-slate-500 dark:text-[#94A3B8] truncate">
              {kpi.sub}
            </div>
          </div>
        ))}
      </div>

      {/* 72-Hour Interactive Scientific Chart */}
      <div className="bg-slate-50 dark:bg-[#111E30] border border-slate-200 dark:border-[#243449] rounded-lg p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
            72-Hour Meteogram
          </span>
          <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-200/80 dark:bg-[#070D19] rounded-md border border-slate-200 dark:border-[#243449]">
            {CHANNELS.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => setChannel(c.key)}
                className={`px-2 py-1 text-[10px] font-medium rounded-xs transition-colors whitespace-nowrap cursor-pointer ${
                  channel === c.key
                    ? 'bg-white dark:bg-[#111E30] text-cyan-700 dark:text-[#22D3EE] shadow-2xs'
                    : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]'
                }`}
              >
                {c.shortLabel}
              </button>
            ))}
          </div>
        </div>

        {/* Active Hover Readout */}
        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 dark:text-[#94A3B8]">
          <span>
            {activePt ? formatHourLabel(activePt.time) : '—'} ({point.timezoneAbbr})
          </span>
          <span className="font-semibold" style={{ color: activeDef.color }}>
            {activeVal !== null && activeVal !== undefined
              ? `${activeVal.toFixed(activeDef.decimals)} ${activeDef.unit}`
              : '—'}
          </span>
        </div>

        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label={`72-hour ${activeDef.label} forecast chart`}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Horizontal gridlines */}
          {yTicks.map((t, idx) => {
            const y = yPos(t);
            return (
              <g key={idx}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  className="stroke-slate-200 dark:stroke-[#243449]"
                  strokeWidth={1}
                />
                <text
                  x={pad.left - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-500 dark:fill-[#94A3B8] text-[9px] font-mono tabular-nums"
                >
                  {t.toFixed(activeDef.bar ? 1 : 0)}
                </text>
              </g>
            );
          })}

          {/* Crosshair vertical line */}
          {series.length > 0 && (
            <line
              x1={xPos(activeIdx)}
              y1={pad.top}
              x2={xPos(activeIdx)}
              y2={height - pad.bottom}
              className="stroke-slate-400 dark:stroke-[#94A3B8]"
              strokeOpacity={0.5}
              strokeWidth={1}
              strokeDasharray="2 2"
            />
          )}

          {/* Bars for precipitation or smooth line for continuous fields */}
          {activeDef.bar ? (
            series.map((pt, idx) => {
              const v = pt[channel];
              if (v === null || v <= 0) return null;
              const barW = Math.max(2.5, plotW / series.length - 1);
              const y = yPos(v);
              const barH = Math.max(1, height - pad.bottom - y);
              return (
                <rect
                  key={pt.time}
                  x={xPos(idx) - barW / 2}
                  y={y}
                  width={barW}
                  height={barH}
                  fill={activeDef.color}
                  fillOpacity={idx === activeIdx ? 1 : 0.78}
                  rx={1}
                />
              );
            })
          ) : (
            <>
              <path
                d={linePath}
                fill="none"
                stroke={activeDef.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {activeVal !== null && activeVal !== undefined && (
                <circle
                  cx={xPos(activeIdx)}
                  cy={yPos(activeVal)}
                  r={3.5}
                  fill={activeDef.color}
                  className="stroke-white dark:stroke-[#070D19]"
                  strokeWidth={1.5}
                />
              )}
            </>
          )}

          {/* X-axis 24h markers */}
          {[0, 24, 48, Math.max(0, series.length - 1)].map((idx) => {
            const pt = series[idx];
            if (!pt) return null;
            return (
              <text
                key={idx}
                x={xPos(idx)}
                y={height - 8}
                textAnchor={idx === 0 ? 'start' : idx === series.length - 1 ? 'end' : 'middle'}
                className="fill-slate-500 dark:fill-[#94A3B8] text-[9px] font-mono tabular-nums"
              >
                {pt.time.slice(5, 10)}
              </text>
            );
          })}

          {/* Interactive hover columns */}
          {series.map((pt, idx) => {
            const stepW = plotW / Math.max(1, series.length - 1);
            return (
              <rect
                key={`hit-${pt.time}`}
                x={Math.max(pad.left, xPos(idx) - stepW / 2)}
                y={pad.top}
                width={Math.max(3, stepW)}
                height={plotH}
                fill="transparent"
                className="cursor-crosshair"
                onMouseEnter={() => setHoverIdx(idx)}
              />
            );
          })}
        </svg>

        {/* Summary stats row */}
        <div className="pt-2 border-t border-slate-200 dark:border-[#243449] flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-600 dark:text-[#94A3B8]">
          <span>
            Min {rawMin.toFixed(activeDef.decimals)} {activeDef.unit}
          </span>
          <span>
            Mean {avgVal !== null ? avgVal.toFixed(activeDef.decimals) : '—'} {activeDef.unit}
          </span>
          <span>
            Max {rawMax.toFixed(activeDef.decimals)} {activeDef.unit}
          </span>
        </div>
      </div>

      {/* Oceanographic & Atmospheric Provenance Metadata */}
      <div className="bg-slate-50 dark:bg-[#111E30] border border-slate-200 dark:border-[#243449] rounded-md p-3 space-y-1.5 text-[11px]">
        <div className="flex items-center justify-between text-slate-500 dark:text-[#94A3B8]">
          <span>Data Scope</span>
          <span className="font-mono text-teal-700 dark:text-[#14B8A6]">
            Point Interpolated
          </span>
        </div>
        <div className="flex items-center justify-between text-slate-500 dark:text-[#94A3B8]">
          <span>Model</span>
          <span className="font-mono text-slate-800 dark:text-[#F8FAFC] truncate max-w-[230px]">
            {point.model}
          </span>
        </div>
        <div className="flex items-center justify-between text-slate-500 dark:text-[#94A3B8]">
          <span>Resolution</span>
          <span className="font-mono text-slate-800 dark:text-[#F8FAFC]">
            {point.resolution}
          </span>
        </div>
        <div className="flex items-center justify-between text-slate-500 dark:text-[#94A3B8]">
          <span>Valid (Local)</span>
          <span className="font-mono tabular-nums text-slate-800 dark:text-[#F8FAFC]">
            {point.validTime.replace('T', ' ')} {point.timezoneAbbr}
          </span>
        </div>
        <div className="flex items-center justify-between text-slate-500 dark:text-[#94A3B8]">
          <span>Init (UTC)</span>
          <span className="font-mono tabular-nums text-slate-800 dark:text-[#F8FAFC]">
            {point.initTime.slice(0, 16).replace('T', ' ')} UTC
          </span>
        </div>
      </div>
    </div>
  );
};
