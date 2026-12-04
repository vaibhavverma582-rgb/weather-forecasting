import React, { useState } from 'react';
import type { ForecastDay, MetricKey, ModelName } from '../types.ts';
import { METRIC_BY_KEY, MODEL_STYLES, formatDayOnly, formatShortDate } from '../data/stations.ts';

interface ForecastChartProps {
  days: ForecastDay[];
  metric: MetricKey;
  selectedDayIndex: number;
  onSelectDay: (index: number) => void;
}

const MODELS: ModelName[] = ['ECMWF', 'GFS', 'ICON'];

export const ForecastChart: React.FC<ForecastChartProps> = ({
  days,
  metric,
  selectedDayIndex,
  onSelectDay,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const metricMeta = METRIC_BY_KEY[metric];

  if (!days || days.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-sm text-slate-500 border border-slate-200 rounded-lg bg-slate-50">
        No forecast data available.
      </div>
    );
  }

  const width = 640;
  const height = 240;
  const pad = { top: 20, right: 20, bottom: 32, left: 46 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const allValues: number[] = [];
  for (const d of days) {
    if (d[metric] !== null) allValues.push(d[metric]!);
    for (const m of MODELS) {
      const mv = d.models[m]?.[metric];
      if (mv !== null && mv !== undefined) allValues.push(mv);
    }
  }

  const rawMin = allValues.length ? Math.min(...allValues) : 0;
  const rawMax = allValues.length ? Math.max(...allValues) : 10;
  const padding = Math.max(1, (rawMax - rawMin) * 0.18);
  const yMin = metric === 'rain' || metric === 'wind' ? Math.max(0, Math.floor(rawMin - padding * 0.4)) : Math.floor(rawMin - padding);
  const yMax = Math.ceil(rawMax + padding);
  const ySpan = Math.max(1, yMax - yMin);

  const xPos = (i: number) =>
    days.length === 1 ? pad.left + plotW / 2 : pad.left + (i / (days.length - 1)) * plotW;
  const yPos = (val: number) => pad.top + ((yMax - val) / ySpan) * plotH;

  const buildPath = (getter: (d: ForecastDay) => number | null) => {
    const segs: string[] = [];
    let drawing = false;
    days.forEach((d, idx) => {
      const v = getter(d);
      if (v === null || !Number.isFinite(v)) {
        drawing = false;
        return;
      }
      const cmd = drawing ? 'L' : 'M';
      segs.push(`${cmd}${xPos(idx).toFixed(1)},${yPos(v).toFixed(1)}`);
      drawing = true;
    });
    return segs.join(' ');
  };

  const yTicks = 4;
  const ticks = Array.from({ length: yTicks + 1 }, (_, i) => yMin + (ySpan * i) / yTicks);

  const activeIdx = hoveredIdx !== null ? hoveredIdx : selectedDayIndex;
  const activeDay = days[Math.min(activeIdx, days.length - 1)];

  return (
    <div className="space-y-3">
      {/* Legend & active crosshair readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-slate-600">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-900">
            <span className="w-4 h-0.5 bg-blue-700 inline-block" />
            Calibrated Blend
          </span>
          {MODELS.map((m) => (
            <span key={m} className="inline-flex items-center gap-1.5">
              <span
                className="w-3.5 h-0 inline-block border-t-2 border-dashed"
                style={{ borderColor: MODEL_STYLES[m].color }}
              />
              {m}
            </span>
          ))}
        </div>
        {activeDay && (
          <div className="font-mono tabular-nums text-slate-600">
            <span className="font-medium text-slate-900">{formatShortDate(activeDay.date)}</span>
            <span className="mx-1.5 text-slate-300">·</span>
            <span className="text-blue-700 font-semibold">
              Blend {activeDay[metric]?.toFixed(1) ?? '—'} {metricMeta.unit}
            </span>
          </div>
        )}
      </div>

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label={`7-day ${metricMeta.label} multi-model comparison chart`}
        >
          {/* Horizontal gridlines & Y ticks */}
          {ticks.map((tick, i) => {
            const y = yPos(tick);
            return (
              <g key={i}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeWidth={1}
                />
                <text
                  x={pad.left - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-slate-500 text-[10px] font-mono tabular-nums"
                >
                  {tick.toFixed(0)}
                </text>
              </g>
            );
          })}

          {/* Vertical hairline on selected / hovered day */}
          <line
            x1={xPos(activeIdx)}
            y1={pad.top}
            x2={xPos(activeIdx)}
            y2={height - pad.bottom}
            stroke="#94A3B8"
            strokeWidth={1}
            strokeDasharray="3 3"
          />

          {/* Individual NWP model dashed series */}
          {MODELS.map((m) => (
            <path
              key={m}
              d={buildPath((d) => d.models[m]?.[metric] ?? null)}
              fill="none"
              stroke={MODEL_STYLES[m].color}
              strokeWidth={1.6}
              strokeDasharray={MODEL_STYLES[m].strokeDash}
              strokeOpacity={0.85}
            />
          ))}

          {/* Primary solid Calibrated Blend series */}
          <path
            d={buildPath((d) => d[metric])}
            fill="none"
            stroke="#1D4ED8"
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {/* Interactive data nodes & hit columns */}
          {days.map((d, idx) => {
            const x = xPos(idx);
            const v = d[metric];
            const isSelected = idx === selectedDayIndex;
            const isActive = idx === activeIdx;
            const colW = plotW / Math.max(1, days.length - 1);

            return (
              <g key={d.date}>
                {v !== null && (
                  <circle
                    cx={x}
                    cy={yPos(v)}
                    r={isSelected ? 4.5 : isActive ? 4 : 3}
                    fill={isSelected ? '#1D4ED8' : '#FFFFFF'}
                    stroke="#1D4ED8"
                    strokeWidth={2}
                  />
                )}
                <text
                  x={x}
                  y={height - 10}
                  textAnchor="middle"
                  className={`text-[10px] font-mono tabular-nums ${
                    isSelected ? 'fill-slate-900 font-semibold' : 'fill-slate-500'
                  }`}
                >
                  {formatDayOnly(d.date)}
                </text>
                <rect
                  x={Math.max(pad.left, x - colW / 2)}
                  y={pad.top}
                  width={colW}
                  height={plotH + pad.bottom}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onClick={() => onSelectDay(idx)}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
