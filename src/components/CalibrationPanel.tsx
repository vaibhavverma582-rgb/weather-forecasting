import React from 'react';
import type { MetricEvaluation, MetricKey, ModelName } from '../types.ts';
import { METRIC_BY_KEY, MODEL_STYLES } from '../data/stations.ts';

interface CalibrationPanelProps {
  cityName: string;
  metric: MetricKey;
  method: string;
  evaluation: MetricEvaluation | null;
}

const MODELS: ModelName[] = ['ECMWF', 'GFS', 'ICON'];

export const CalibrationPanel: React.FC<CalibrationPanelProps> = ({
  cityName,
  metric,
  method,
  evaluation,
}) => {
  const metricMeta = METRIC_BY_KEY[metric];

  if (!evaluation) {
    return (
      <div className="bg-slate-50 dark:bg-[#111E30] border border-slate-200 dark:border-[#243449] rounded-lg p-4 space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
            ERA5 Verification — {cityName}
          </h3>
          <span className="text-[11px] font-mono text-slate-500 dark:text-[#94A3B8]">
            {method}
          </span>
        </div>
        <p className="text-xs text-slate-600 dark:text-[#94A3B8] leading-relaxed">
          Historical ERA5 reanalysis or 24h-lead previous-run records were insufficient for simplex fitting on {metricMeta.label.toLowerCase()}. Active forecast uses an equal-weight 3-model blend (33.3% ECMWF · 33.3% GFS · 33.3% ICON).
        </p>
      </div>
    );
  }

  const delta = evaluation.baselineMae - evaluation.mae;
  const pctImprove =
    evaluation.baselineMae > 0 ? (delta / evaluation.baselineMae) * 100 : 0;

  const maxMae = Math.max(
    evaluation.mae,
    evaluation.baselineMae,
    ...MODELS.map((m) => evaluation.modelMae[m] ?? 0),
    0.1
  );

  return (
    <div className="space-y-4">
      <div className="bg-slate-50 dark:bg-[#111E30] border border-slate-200 dark:border-[#243449] rounded-lg p-3.5 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 dark:border-[#243449] pb-2.5">
          <div>
            <h3 className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
              ERA5 Verification — {cityName}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-0.5">
              {metricMeta.label} · {evaluation.reference} · {evaluation.leadHours}h lead
            </p>
          </div>
          <span className="text-[10px] font-mono text-cyan-700 dark:text-[#22D3EE]">
            {method}
          </span>
        </div>

        {/* MAE Readouts */}
        <div className="grid grid-cols-3 gap-2">
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-[#243449] rounded-md p-2.5">
            <div className="text-[10px] text-slate-500 dark:text-[#94A3B8]">
              Calibrated MAE
            </div>
            <div className="mt-1 flex items-baseline">
              <span className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
                {evaluation.mae.toFixed(3)}
              </span>
              <span className="text-[10px] font-mono text-slate-500 dark:text-[#94A3B8] ml-1">
                {metricMeta.unit}
              </span>
            </div>
          </div>

          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-[#243449] rounded-md p-2.5">
            <div className="text-[10px] text-slate-500 dark:text-[#94A3B8]">
              Baseline MAE
            </div>
            <div className="mt-1 flex items-baseline">
              <span className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
                {evaluation.baselineMae.toFixed(3)}
              </span>
              <span className="text-[10px] font-mono text-slate-500 dark:text-[#94A3B8] ml-1">
                {metricMeta.unit}
              </span>
            </div>
          </div>

          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-[#243449] rounded-md p-2.5">
            <div className="text-[10px] text-slate-500 dark:text-[#94A3B8]">
              Skill Delta
            </div>
            <div className="mt-1 flex items-baseline">
              <span
                className={`text-base font-mono font-semibold tabular-nums ${
                  delta >= 0
                    ? 'text-teal-700 dark:text-[#14B8A6]'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {delta >= 0 ? '−' : '+'}
                {Math.abs(pctImprove).toFixed(1)}%
              </span>
            </div>
          </div>
        </div>

        {/* Simplex Weights */}
        <div className="space-y-2 pt-1">
          <div className="flex items-baseline justify-between text-[11px]">
            <span className="font-medium text-slate-700 dark:text-[#F8FAFC]">
              Fitted Simplex Weights
            </span>
            <span className="font-mono text-[10px] text-slate-500 dark:text-[#94A3B8]">
              0.05 grid MSE optimum
            </span>
          </div>

          <div className="h-2.5 w-full rounded-xs overflow-hidden flex bg-slate-200 dark:bg-[#070D19] border border-slate-300 dark:border-[#243449]">
            {MODELS.map((m) => {
              const w = evaluation.weights[m] ?? 0;
              if (w <= 0) return null;
              return (
                <div
                  key={m}
                  style={{
                    width: `${(w * 100).toFixed(1)}%`,
                    backgroundColor: MODEL_STYLES[m].color,
                  }}
                  title={`${m}: ${(w * 100).toFixed(1)}%`}
                />
              );
            })}
          </div>

          <div className="grid grid-cols-3 gap-2">
            {MODELS.map((m) => (
              <div key={m} className="flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1 text-slate-600 dark:text-[#94A3B8]">
                  <span
                    className="w-2 h-2 rounded-xs shrink-0"
                    style={{ backgroundColor: MODEL_STYLES[m].color }}
                  />
                  {m}
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  {((evaluation.weights[m] ?? 0) * 100).toFixed(0)}%
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Individual Model MAE Comparison */}
        <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-[#243449]">
          <div className="flex items-baseline justify-between text-[11px]">
            <span className="font-medium text-slate-700 dark:text-[#F8FAFC]">
              Held-Out Test MAE (n = {evaluation.n})
            </span>
            <span className="font-mono text-[10px] text-slate-500 dark:text-[#94A3B8]">
              {metricMeta.unit}
            </span>
          </div>
          {[
            { label: 'Calibrated Blend', val: evaluation.mae, color: '#22D3EE' },
            { label: 'Equal-Weight', val: evaluation.baselineMae, color: '#64748B' },
            ...MODELS.map((m) => ({
              label: MODEL_STYLES[m].label,
              val: evaluation.modelMae[m],
              color: MODEL_STYLES[m].color,
            })),
          ].map((row) => (
            <div
              key={row.label}
              className="grid grid-cols-[118px_1fr_48px] items-center gap-2 text-[11px]"
            >
              <span className="text-slate-700 dark:text-[#94A3B8] truncate">
                {row.label}
              </span>
              <div className="h-1.5 bg-slate-200 dark:bg-[#070D19] rounded-xs overflow-hidden">
                <div
                  className="h-full rounded-xs"
                  style={{
                    width: `${Math.max(4, (row.val / maxMae) * 100).toFixed(1)}%`,
                    backgroundColor: row.color,
                  }}
                />
              </div>
              <span className="font-mono tabular-nums text-right text-slate-900 dark:text-[#F8FAFC]">
                {row.val.toFixed(3)}
              </span>
            </div>
          ))}
        </div>

        {/* Validation Date Range Footer */}
        <div className="pt-2 border-t border-slate-200 dark:border-[#243449] text-[10px] font-mono text-slate-500 dark:text-[#94A3B8] space-y-0.5">
          <div>
            Train ({evaluation.trainN}d): {evaluation.trainStart} → {evaluation.trainEnd}
          </div>
          <div>
            Test ({evaluation.n}d): {evaluation.testStart} → {evaluation.testEnd}
          </div>
        </div>
      </div>
    </div>
  );
};
