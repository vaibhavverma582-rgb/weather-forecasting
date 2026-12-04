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
      <div className="h-44 flex items-center justify-center text-xs text-slate-500 dark:text-[#94A3B8] border border-slate-200 dark:border-[#243449] rounded-md bg-slate-50 dark:bg-[#111E30]">
        No forecast data available.
      </div>
    );
  }

  const width = 420;
  const height = 190;
  const pad = { top: 16, right: 16, bottom: 26, left: 38 };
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
  const yMin =
    metric === 'rain' || metric === 'wind'
      ? Math.max(0, Math.floor(rawMin - padding * 0.4))
      : Math.floor(rawMin - padding);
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
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-[#94A3B8]">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-900 dark:text-[#F8FAFC]">
            <span className="w-3.5 h-0.5 bg-cyan-600 dark:bg-[#22D3EE] inline-block" />
            Blend
          </span>
          {MODELS.map((m) => (
            <span key={m} className="inline-flex items-center gap-1">
              <span
                className="w-3 h-0 inline-block border-t-2 border-dashed"
                style={{ borderColor: MODEL_STYLES[m].color }}
              />
              {m}
            </span>
          ))}
        </div>
        {activeDay && (
          <div className="font-mono tabular-nums text-slate-600 dark:text-[#94A3B8]">
            <span>{formatShortDate(activeDay.date)}</span>
            <span className="mx-1 text-slate-400">·</span>
            <span className="text-cyan-700 dark:text-[#22D3EE] font-semibold">
              {activeDay[metric]?.toFixed(1) ?? '—'} {metricMeta.unit}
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
          {ticks.map((tick, i) => {
            const y = yPos(tick);
            return (
              <g key={i}>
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
                  {tick.toFixed(0)}
                </text>
              </g>
            );
          })}

          <line
            x1={xPos(activeIdx)}
            y1={pad.top}
            x2={xPos(activeIdx)}
            y2={height - pad.bottom}
            className="stroke-slate-400 dark:stroke-[#94A3B8]"
            strokeOpacity={0.5}
            strokeWidth={1}
            strokeDasharray="3 3"
          />

          {MODELS.map((m) => (
            <path
              key={m}
              d={buildPath((d) => d.models[m]?.[metric] ?? null)}
              fill="none"
              stroke={MODEL_STYLES[m].color}
              strokeWidth={1.5}
              strokeDasharray={MODEL_STYLES[m].strokeDash}
              strokeOpacity={0.85}
            />
          ))}

          <path
            d={buildPath((d) => d[metric])}
            fill="none"
            className="stroke-cyan-600 dark:stroke-[#22D3EE]"
            strokeWidth={2.2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />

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
                    r={isSelected ? 4 : isActive ? 3.5 : 2.5}
                    className={
                      isSelected
                        ? 'fill-cyan-600 dark:fill-[#22D3EE] stroke-white dark:stroke-[#070D19]'
                        : 'fill-white dark:fill-[#111E30] stroke-cyan-600 dark:stroke-[#22D3EE]'
                    }
                    strokeWidth={1.8}
                  />
                )}
                <text
                  x={x}
                  y={height - 8}
                  textAnchor="middle"
                  className={`text-[9px] font-mono tabular-nums ${
                    isSelected
                      ? 'fill-slate-900 dark:fill-[#F8FAFC] font-semibold'
                      : 'fill-slate-500 dark:fill-[#94A3B8]'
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
