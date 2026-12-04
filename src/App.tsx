import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { AtlasSnapshot, CityId, MetricKey, ModelName } from './types.ts';
import {
  METRICS,
  METRIC_BY_KEY,
  MODEL_STYLES,
  STATIONS,
  STATION_BY_ID,
  formatShortDate,
} from './data/stations.ts';
import { IndiaAtlasMap } from './components/IndiaAtlasMap.tsx';
import { ForecastChart } from './components/ForecastChart.tsx';
import { CalibrationPanel } from './components/CalibrationPanel.tsx';
import {
  GridRelayPanel,
  type ActiveGridOverlay,
} from './components/GridRelayPanel.tsx';

const MODELS: ModelName[] = ['ECMWF', 'GFS', 'ICON'];

export default function App() {
  const [snapshot, setSnapshot] = useState<AtlasSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedCity, setSelectedCity] = useState<CityId>('delhi');
  const [metric, setMetric] = useState<MetricKey>('temp');
  const [dayIndex, setDayIndex] = useState<number>(0);

  const [gridOverlay, setGridOverlay] = useState<ActiveGridOverlay | null>(null);
  const [showGridOverlay, setShowGridOverlay] = useState<boolean>(true);

  const loadSnapshot = useCallback(async (force = false) => {
    if (force) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const url = force ? '/api/snapshot?refresh=1' : '/api/snapshot';
      const res = await fetch(url);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Server responded with HTTP ${res.status}`);
      }
      const data = (await res.json()) as AtlasSnapshot;
      setSnapshot(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load calibrated forecast snapshot'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadSnapshot(false);
  }, [loadSnapshot]);

  const station = STATION_BY_ID[selectedCity];
  const cityData = snapshot?.[selectedCity] ?? null;
  const days = cityData?.days ?? [];
  const safeDayIdx = Math.min(dayIndex, Math.max(0, days.length - 1));
  const activeDay = days[safeDayIdx] ?? null;
  const metricMeta = METRIC_BY_KEY[metric];
  const activeEvaluation = cityData?.evaluation?.[metric] ?? null;

  const formattedUpdated = cityData?.updated
    ? new Date(cityData.updated).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        timeZoneName: 'short',
      })
    : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar — strict 3-zone contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <a
            href="#atlas"
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Mausam Atlas
          </a>

          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            <a
              href="#atlas"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Atlas
            </a>
            <a
              href="#forecast"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              7-Day Forecast
            </a>
            <a
              href="#calibration"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Calibration
            </a>
            <a
              href="#grid-relay"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Grid Relay
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => loadSnapshot(true)}
              disabled={refreshing || loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
              />
              {refreshing ? 'Refreshing...' : 'Refresh Data'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Workspace Toolbar: Variable Selector + Day Selector + Metadata */}
        <div
          id="atlas"
          className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-2 border-b border-slate-200"
        >
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 [text-wrap:balance]">
              Indian Synoptic Ensemble Forecast
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>GFS · ECMWF IFS · DWD ICON</span>
              <span aria-hidden="true">/</span>
              <span>ERA5 24h-lead simplex calibration</span>
              {formattedUpdated && (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="font-mono tabular-nums">
                    Updated {formattedUpdated}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Interactive Variable Segmented Control */}
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Forecast variable"
              className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-md"
            >
              {METRICS.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setMetric(m.key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    metric === m.key
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.shortLabel}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Error state */}
        {error && (
          <div
            role="alert"
            className="bg-rose-50 border border-rose-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4"
          >
            <div className="text-sm text-rose-900">
              <span className="font-semibold">Unable to fetch live ensemble:</span>{' '}
              {error}
            </div>
            <button
              type="button"
              onClick={() => loadSnapshot(true)}
              className="px-3 py-1.5 text-xs font-medium text-white bg-rose-700 hover:bg-rose-800 rounded-md cursor-pointer"
            >
              Retry Fetch
            </button>
          </div>
        )}

        {/* Asymmetric Split Console: Left India Atlas Stage | Right City Telemetry & 7-Day Curve */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: India Relief Atlas + Station Strip */}
          <div className="lg:col-span-5 space-y-4">
            <IndiaAtlasMap
              snapshot={snapshot}
              selectedCity={selectedCity}
              onSelectCity={setSelectedCity}
              metric={metric}
              dayIndex={safeDayIdx}
              gridOverlay={gridOverlay}
              showGridOverlay={showGridOverlay}
              onToggleGridOverlay={() => setShowGridOverlay((v) => !v)}
            />

            {/* Compact 8-City Quick Selector */}
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-semibold text-slate-700">
                  Synoptic Stations
                </h3>
                <span className="text-[11px] font-mono text-slate-500">
                  {activeDay ? formatShortDate(activeDay.date) : 'Loading...'}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-1.5">
                {STATIONS.map((st) => {
                  const isActive = st.id === selectedCity;
                  const val = snapshot?.[st.id]?.days?.[safeDayIdx]?.[metric];
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setSelectedCity(st.id)}
                      className={`flex items-center justify-between px-3 py-2 rounded-md text-xs border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span className="font-medium truncate">{st.name}</span>
                      <span
                        className={`font-mono tabular-nums font-semibold ml-2 shrink-0 ${
                          isActive ? 'text-cyan-300' : 'text-slate-900'
                        }`}
                      >
                        {val !== null && val !== undefined
                          ? `${val.toFixed(1)}`
                          : '—'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Column: Selected City Ensemble Summary + 7-Day Chart + Daily Table */}
          <div id="forecast" className="lg:col-span-7 space-y-6">
            {/* Selected Station Summary & Active Day Metrics */}
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    {station.name}
                  </h2>
                  <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                    <span>{station.region}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {station.lat.toFixed(2)}°N, {station.lon.toFixed(2)}°E
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Elev {station.elevationM} m
                    </span>
                  </div>
                </div>

                {/* Day Selector Strip */}
                {days.length > 0 && (
                  <div
                    role="group"
                    aria-label="Forecast day"
                    className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md border border-slate-200 overflow-x-auto max-w-full"
                  >
                    {days.map((d, i) => (
                      <button
                        key={d.date}
                        type="button"
                        onClick={() => setDayIndex(i)}
                        className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          safeDayIdx === i
                            ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        D+{i}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {loading && !snapshot ? (
                <div className="py-16 text-center space-y-2">
                  <div className="inline-block w-5 h-5 border-2 border-blue-700 border-t-transparent rounded-full animate-spin" />
                  <p className="text-sm text-slate-600">
                    Fetching 7-day multi-model forecasts &amp; fitting ERA5 ensemble weights...
                  </p>
                </div>
              ) : activeDay ? (
                <>
                  {/* 4 KPI Strip for the Selected Day */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {METRICS.map((m) => {
                      const val = activeDay[m.key];
                      const isCurrent = m.key === metric;
                      return (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() => setMetric(m.key)}
                          className={`text-left p-3.5 rounded-md border transition-colors cursor-pointer ${
                            isCurrent
                              ? 'bg-blue-50/70 border-blue-300'
                              : 'bg-slate-50 border-slate-200 hover:bg-slate-100/80'
                          }`}
                        >
                          <div className="text-[11px] font-medium text-slate-500">
                            {m.shortLabel}
                          </div>
                          <div className="mt-1 flex items-baseline">
                            <span className="text-2xl font-mono font-semibold tabular-nums text-slate-900">
                              {val !== null ? val.toFixed(1) : '—'}
                            </span>
                            <span className="text-xs font-mono text-slate-500 ml-1">
                              {m.unit}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* 7-Day Multi-Model SVG Chart */}
                  <div className="pt-2">
                    <ForecastChart
                      days={days}
                      metric={metric}
                      selectedDayIndex={safeDayIdx}
                      onSelectDay={setDayIndex}
                    />
                  </div>
                </>
              ) : null}
            </div>

            {/* 7-Day Tabular Multi-Model Matrix */}
            {days.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 py-3.5 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">
                    7-Day Model Breakdown — {metricMeta.label} ({metricMeta.unit})
                  </h3>
                  <span className="text-xs text-slate-500">
                    Click a row to inspect that forecast day on the atlas
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                        <th className="py-2.5 px-4">Date (IST)</th>
                        <th className="py-2.5 px-4 text-right text-blue-800">
                          Calibrated Blend
                        </th>
                        {MODELS.map((m) => (
                          <th key={m} className="py-2.5 px-4 text-right">
                            {m}
                          </th>
                        ))}
                        <th className="py-2.5 px-4 text-right">Spread</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs font-mono tabular-nums">
                      {days.map((d, idx) => {
                        const modelVals = MODELS.map((m) => d.models[m]?.[metric]).filter(
                          (v): v is number => v !== null && v !== undefined
                        );
                        const spread =
                          modelVals.length >= 2
                            ? Math.max(...modelVals) - Math.min(...modelVals)
                            : null;
                        const isSelected = idx === safeDayIdx;

                        return (
                          <tr
                            key={d.date}
                            onClick={() => setDayIndex(idx)}
                            className={`cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-blue-50/70 font-medium'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="py-2.5 px-4 font-sans text-slate-800 whitespace-nowrap">
                              {formatShortDate(d.date)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-semibold text-blue-800">
                              {d[metric] !== null ? d[metric]!.toFixed(1) : '—'}
                            </td>
                            {MODELS.map((m) => {
                              const mv = d.models[m]?.[metric];
                              return (
                                <td
                                  key={m}
                                  className="py-2.5 px-4 text-right text-slate-700"
                                >
                                  {mv !== null && mv !== undefined
                                    ? mv.toFixed(1)
                                    : '—'}
                                </td>
                              );
                            })}
                            <td className="py-2.5 px-4 text-right text-slate-500">
                              {spread !== null ? `±${(spread / 2).toFixed(1)}` : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Weight footnote */}
                {activeEvaluation && (
                  <div className="px-5 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-slate-500">
                    <span>Active weights:</span>
                    {MODELS.map((m) => (
                      <span key={m} style={{ color: MODEL_STYLES[m].color }}>
                        {m} {(activeEvaluation.weights[m] * 100).toFixed(0)}%
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Full-Width Section: ERA5 Calibration & Skill Verification */}
        <CalibrationPanel
          cityName={station.name}
          metric={metric}
          method={cityData?.method ?? 'Calibrated blend'}
          evaluation={activeEvaluation}
        />

        {/* Full-Width Section: Same-Origin UCAR / HYCOM NetCDF Grid Relay */}
        <GridRelayPanel
          onGridLoaded={(overlay) => {
            setGridOverlay(overlay);
            setShowGridOverlay(true);
          }}
          showOnMap={showGridOverlay}
          onToggleShowOnMap={() => setShowGridOverlay((v) => !v)}
          hasOverlay={gridOverlay !== null}
        />
      </main>

      <footer className="border-t border-slate-200 bg-white mt-8">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>
            Mausam Atlas · Open-Meteo Global Ensembles (GFS · ECMWF IFS · ICON) &amp; ERA5 Reanalysis
          </span>
          <span className="font-mono">
            Grid endpoints: /api/grids/gfs25 · /api/grids/gfs50 · /api/grids/hycom
          </span>
        </div>
      </footer>
    </div>
  );
}
