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
      <section
        id="calibration"
        className="bg-white border border-slate-200 rounded-lg p-5 space-y-2"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            ERA5 Ensemble Verification — {cityName}
          </h2>
          <span className="text-xs font-mono text-slate-500">{method}</span>
        </div>
        <p className="text-sm text-slate-600">
          Historical ERA5 reanalysis or 24-hour lead previous-run records were insufficient for simplex fitting on {metricMeta.label.toLowerCase()}. Active forecast uses an equal-weight 3-model blend (33.3% ECMWF · 33.3% GFS · 33.3% ICON).
        </p>
      </section>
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
    <section
      id="calibration"
      className="bg-white border border-slate-200 rounded-lg p-5 space-y-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            ERA5 Ensemble Verification — {cityName}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {metricMeta.label} · {evaluation.reference} · {evaluation.leadHours}h lead ·{' '}
            {evaluation.trainN} train days ({evaluation.trainStart} to {evaluation.trainEnd}) ·{' '}
            {evaluation.n} held-out test days ({evaluation.testStart} to {evaluation.testEnd})
          </p>
        </div>
        <span className="text-xs font-mono text-slate-600 whitespace-nowrap">
          {method}
        </span>
      </div>

      {/* Primary Verification Readouts */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-slate-50 border border-slate-200 rounded-md p-4">
          <div className="text-xs font-medium text-slate-500">
            Calibrated Blend MAE
          </div>
          <div className="mt-1 flex items-baseline">
            <span className="text-2xl font-mono font-semibold tabular-nums text-slate-900">
              {evaluation.mae.toFixed(3)}
            </span>
            <span className="text-xs font-mono text-slate-500 ml-1.5">
              {metricMeta.unit}
            </span>
          </div>
          <div className="mt-1 text-xs font-mono text-slate-500">
            Out-of-sample (n = {evaluation.n})
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-md p-4">
          <div className="text-xs font-medium text-slate-500">
            Equal-Weight Baseline MAE
          </div>
          <div className="mt-1 flex items-baseline">
            <span className="text-2xl font-mono font-semibold tabular-nums text-slate-900">
              {evaluation.baselineMae.toFixed(3)}
            </span>
            <span className="text-xs font-mono text-slate-500 ml-1.5">
              {metricMeta.unit}
            </span>
          </div>
          <div className="mt-1 text-xs font-mono text-slate-500">
            Uniform 1/3 · 1/3 · 1/3
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-md p-4">
          <div className="text-xs font-medium text-slate-500">
            Skill Delta vs Equal-Weight
          </div>
          <div className="mt-1 flex items-baseline">
            <span
              className={`text-2xl font-mono font-semibold tabular-nums ${
                delta >= 0 ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {delta >= 0 ? '−' : '+'}
              {Math.abs(delta).toFixed(3)}
            </span>
            <span className="text-xs font-mono text-slate-500 ml-1.5">
              {metricMeta.unit}
            </span>
          </div>
          <div className="mt-1 text-xs font-mono text-slate-600">
            {delta >= 0
              ? `● ${pctImprove.toFixed(1)}% lower error`
              : `▲ ${Math.abs(pctImprove).toFixed(1)}% higher error`}
          </div>
        </div>
      </div>

      {/* Simplex Weight Allocation & Individual Model MAE */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-1">
        <div className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h3 className="text-xs font-semibold text-slate-700">
              Fitted Simplex Weights (0.05 step MSE optimum)
            </h3>
            <span className="text-xs font-mono text-slate-500">Sum = 100%</span>
          </div>

          <div className="h-3 w-full rounded-sm overflow-hidden flex bg-slate-100 border border-slate-200">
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

          <div className="grid grid-cols-3 gap-3 pt-1">
            {MODELS.map((m) => {
              const w = evaluation.weights[m] ?? 0;
              return (
                <div key={m} className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs text-slate-600">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: MODEL_STYLES[m].color }}
                    />
                    <span className="font-medium text-slate-800">{m}</span>
                  </div>
                  <div className="text-sm font-mono font-semibold tabular-nums text-slate-900">
                    {(w * 100).toFixed(1)}%
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {MODEL_STYLES[m].agency}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-baseline justify-between">
            <h3 className="text-xs font-semibold text-slate-700">
              Held-Out Test MAE Comparison
            </h3>
            <span className="text-xs font-mono text-slate-500">
              Lower is better ({metricMeta.unit})
            </span>
          </div>

          <div className="space-y-2">
            {[
              { label: 'Calibrated Blend', val: evaluation.mae, color: '#1D4ED8' },
              { label: 'Equal-Weight', val: evaluation.baselineMae, color: '#94A3B8' },
              ...MODELS.map((m) => ({
                label: MODEL_STYLES[m].label,
                val: evaluation.modelMae[m],
                color: MODEL_STYLES[m].color,
              })),
            ].map((row) => (
              <div key={row.label} className="grid grid-cols-[130px_1fr_64px] items-center gap-3 text-xs">
                <span className="text-slate-700 truncate">{row.label}</span>
                <div className="h-2 bg-slate-100 rounded-xs overflow-hidden">
                  <div
                    className="h-full rounded-xs"
                    style={{
                      width: `${Math.max(3, (row.val / maxMae) * 100).toFixed(1)}%`,
                      backgroundColor: row.color,
                    }}
                  />
                </div>
                <span className="font-mono tabular-nums text-right text-slate-800">
                  {row.val.toFixed(3)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
