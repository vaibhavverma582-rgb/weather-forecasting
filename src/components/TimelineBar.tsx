import React from 'react';
import { Pause, Play } from 'lucide-react';
import { FORECAST_HOUR_STEPS } from '../data/layers.ts';

interface TimelineBarProps {
  stepIndex: number;
  onSelectStep: (idx: number) => void;
  playing: boolean;
  onTogglePlay: () => void;
  speed: 0.5 | 1 | 2;
  onCycleSpeed: () => void;
  validTimeIso: string | null;
  loading: boolean;
}

function formatUtcAndLocal(iso: string | null): { utc: string; local: string } {
  if (!iso) return { utc: 'Syncing...', local: '—' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { utc: iso, local: '—' };
  const utc =
    d.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
      hour12: false,
    }) + ' UTC';
  const local = d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZoneName: 'short',
  });
  return { utc, local };
}

export const TimelineBar: React.FC<TimelineBarProps> = ({
  stepIndex,
  onSelectStep,
  playing,
  onTogglePlay,
  speed,
  onCycleSpeed,
  validTimeIso,
  loading,
}) => {
  const { utc, local } = formatUtcAndLocal(validTimeIso);
  const activeHour = FORECAST_HOUR_STEPS[stepIndex] ?? 0;

  return (
    <div className="shrink-0 bg-white dark:bg-[#0F172A] border-t border-slate-200 dark:border-[#243449] px-3 sm:px-4 py-2 flex flex-wrap items-center gap-3 z-20">
      {/* Play / Pause & Speed Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={playing ? 'Pause forecast timeline' : 'Play forecast timeline'}
          className="w-8 h-8 rounded-md bg-cyan-600 dark:bg-[#22D3EE] text-white dark:text-[#070D19] hover:opacity-90 flex items-center justify-center transition-opacity cursor-pointer"
        >
          {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
        </button>

        <button
          type="button"
          onClick={onCycleSpeed}
          title="Playback speed"
          className="h-8 px-2 rounded-md border border-slate-300 dark:border-[#243449] bg-slate-50 dark:bg-[#111E30] text-[11px] font-mono tabular-nums text-slate-700 dark:text-[#F8FAFC] hover:border-cyan-500 cursor-pointer whitespace-nowrap"
        >
          {speed}×
        </button>
      </div>

      {/* Forecast Lead-Time Scrubber */}
      <div className="flex-1 min-w-[200px] flex items-center gap-1">
        {FORECAST_HOUR_STEPS.map((h, idx) => {
          const isActive = idx === stepIndex;
          return (
            <button
              key={h}
              type="button"
              onClick={() => onSelectStep(idx)}
              className={`flex-1 py-1.5 px-1 rounded-sm text-[11px] font-mono tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-cyan-600/15 dark:bg-[#22D3EE]/20 text-cyan-800 dark:text-[#22D3EE] border border-cyan-500/50 font-semibold'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:bg-slate-100 dark:hover:bg-[#111E30] border border-transparent'
              }`}
            >
              {h === 0 ? 'Now' : `+${h}h`}
            </button>
          );
        })}
      </div>

      {/* Valid Time UTC & Local Readout */}
      <div className="hidden sm:flex flex-col items-end text-right shrink-0 font-mono tabular-nums leading-tight">
        <span className="text-[11px] font-medium text-slate-900 dark:text-[#F8FAFC]">
          {loading ? `Loading +${activeHour}h...` : utc}
        </span>
        <span className="text-[10px] text-slate-500 dark:text-[#94A3B8]">
          {local}
        </span>
      </div>
    </div>
  );
};
