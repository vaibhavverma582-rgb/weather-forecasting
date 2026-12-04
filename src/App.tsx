import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Cpu,
  Globe,
  Layers,
  Map as MapIcon,
  MapPin,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  Search,
  Sun,
  X,
} from 'lucide-react';
import type {
  AtlasSnapshot,
  CityId,
  GeocodingResult,
  GlobalFieldData,
  MetricKey,
  ModelName,
  PointForecastData,
  SelectedLocation,
  WeatherLayerId,
} from './types.ts';
import {
  METRICS,
  METRIC_BY_KEY,
  STATIONS,
  STATION_BY_ID,
  formatShortDate,
} from './data/stations.ts';
import { FORECAST_HOUR_STEPS } from './data/layers.ts';
import { GlobeViewport } from './components/GlobeViewport.tsx';
import { LayerSidebar } from './components/LayerSidebar.tsx';
import { TimelineBar } from './components/TimelineBar.tsx';
import { HourlyAnalyticsCharts } from './components/HourlyAnalyticsCharts.tsx';
import { ForecastChart } from './components/ForecastChart.tsx';
import { CalibrationPanel } from './components/CalibrationPanel.tsx';
import { GridRelayPanel } from './components/GridRelayPanel.tsx';

type RightTab = 'analytics' | 'ensemble' | 'calibration' | 'relay';

const MODELS: ModelName[] = ['ECMWF', 'GFS', 'ICON'];
const SPEEDS: (0.5 | 1 | 2)[] = [0.5, 1, 2];

function readStoredTheme(): 'dark' | 'light' {
  try {
    return localStorage.getItem('mausam-theme') === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function readStoredLowPerf(): boolean {
  try {
    return localStorage.getItem('mausam-lowperf') === '1';
  } catch {
    return false;
  }
}

export default function App() {
  // Persistent theme & performance preferences
  const [theme, setTheme] = useState<'dark' | 'light'>(readStoredTheme);
  const [lowPerf, setLowPerf] = useState<boolean>(readStoredLowPerf);

  // Viewport & panel controls
  const [projection, setProjection] = useState<'globe' | 'mercator'>('globe');
  const [leftOpen, setLeftOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [rightOpen, setRightOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false
  );
  const [rightTab, setRightTab] = useState<RightTab>('analytics');

  // Map layer & timeline state
  const [activeLayer, setActiveLayer] = useState<WeatherLayerId>('temp');
  const [opacity, setOpacity] = useState<number>(0.72);
  const [showParticles, setShowParticles] = useState<boolean>(true);
  const [showGraticule, setShowGraticule] = useState<boolean>(true);
  const [showBordersLabels, setShowBordersLabels] = useState<boolean>(true);
  const [autoRotate, setAutoRotate] = useState<boolean>(false);

  const [stepIndex, setStepIndex] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(false);
  const [speed, setSpeed] = useState<0.5 | 1 | 2>(1);

  // Global gridded field state + client-side cache
  const fieldCacheRef = useRef<Map<string, GlobalFieldData>>(new Map());
  const [fieldData, setFieldData] = useState<GlobalFieldData | null>(null);
  const [fieldLoading, setFieldLoading] = useState<boolean>(true);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [windVectorField, setWindVectorField] = useState<GlobalFieldData | null>(null);

  // Selected global location (defaults to New Delhi, India)
  const [selectedLocation, setSelectedLocation] = useState<SelectedLocation>({
    name: 'New Delhi',
    region: 'Indo-Gangetic Plain',
    lat: 28.58,
    lon: 77.2,
    synopticCityId: 'delhi',
  });
  const [flyToTrigger, setFlyToTrigger] = useState<{
    lat: number;
    lon: number;
    zoom?: number;
    ts: number;
  } | null>(null);

  // Calibrated 8-city India snapshot (preserved from /api/snapshot)
  const [snapshot, setSnapshot] = useState<AtlasSnapshot | null>(null);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);
  const [snapshotRefreshing, setSnapshotRefreshing] = useState<boolean>(false);
  const [ensembleMetric, setEnsembleMetric] = useState<MetricKey>('temp');
  const [ensembleDayIdx, setEnsembleDayIdx] = useState<number>(0);
  const [calibrationCity, setCalibrationCity] = useState<CityId>('delhi');

  // Live point forecast for ANY clicked/searched coordinate worldwide (/api/point)
  const [pointForecast, setPointForecast] = useState<PointForecastData | null>(null);
  const [pointLoading, setPointLoading] = useState<boolean>(true);
  const [pointError, setPointError] = useState<string | null>(null);

  // Global location search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodingResult[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  // Sync dark/light class to <html> and persist
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('mausam-theme', theme);
    } catch {
      // Ignore storage failures
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem('mausam-lowperf', lowPerf ? '1' : '0');
    } catch {
      // Ignore
    }
    if (lowPerf && autoRotate) {
      setAutoRotate(false);
    }
  }, [lowPerf, autoRotate]);

  // Fetch calibrated Indian synoptic ensemble snapshot
  const loadSnapshot = useCallback(async (force = false) => {
    setSnapshotRefreshing(true);
    setSnapshotError(null);
    try {
      const res = await fetch(force ? '/api/snapshot?refresh=1' : '/api/snapshot');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as AtlasSnapshot;
      setSnapshot(data);
    } catch (err) {
      setSnapshotError(
        err instanceof Error ? err.message : 'Unable to load calibrated ensemble'
      );
    } finally {
      setSnapshotRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadSnapshot(false);
  }, [loadSnapshot]);

  // Fetch global gridded field for active layer & timeline step (with client cache)
  const fetchField = useCallback(
    async (layer: WeatherLayerId, hourOffset: number): Promise<GlobalFieldData> => {
      const key = `${layer}:${hourOffset}`;
      const hit = fieldCacheRef.current.get(key);
      if (hit) return hit;

      const res = await fetch(
        `/api/field?layer=${encodeURIComponent(layer)}&hourOffset=${hourOffset}`
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Grid service HTTP ${res.status}`);
      }
      const data = (await res.json()) as GlobalFieldData;
      if (fieldCacheRef.current.size >= 36) {
        const firstKey = fieldCacheRef.current.keys().next().value;
        if (firstKey) fieldCacheRef.current.delete(firstKey);
      }
      fieldCacheRef.current.set(key, data);
      return data;
    },
    []
  );

  const hourOffset = FORECAST_HOUR_STEPS[stepIndex] ?? 0;

  useEffect(() => {
    let cancelled = false;
    setFieldLoading(true);
    setFieldError(null);

    fetchField(activeLayer, hourOffset)
      .then((data) => {
        if (cancelled) return;
        setFieldData(data);
        if (data.layer === 'wind') {
          setWindVectorField(data);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setFieldData(null);
        setFieldError(
          err instanceof Error ? err.message : 'Global model layer unavailable'
        );
      })
      .finally(() => {
        if (!cancelled) setFieldLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeLayer, hourOffset, fetchField]);

  // Lazily fetch real 10m wind vectors when particles are enabled on non-vector layers
  useEffect(() => {
    if (!showParticles || activeLayer === 'currents' || activeLayer === 'wind') {
      return;
    }
    let cancelled = false;
    fetchField('wind', hourOffset)
      .then((data) => {
        if (!cancelled) setWindVectorField(data);
      })
      .catch(() => {
        // Keep previous vector field or none if upstream fails; never fabricate
      });
    return () => {
      cancelled = true;
    };
  }, [showParticles, activeLayer, hourOffset, fetchField]);

  // Active vector field driving globe particles (HYCOM ocean currents when viewing currents, GFS 10m wind otherwise)
  const activeVectorField =
    activeLayer === 'currents'
      ? fieldData?.layer === 'currents'
        ? fieldData
        : null
      : activeLayer === 'wind'
        ? fieldData?.layer === 'wind'
          ? fieldData
          : windVectorField
        : windVectorField;

  // Timeline playback loop (pauses cleanly when tab is hidden)
  useEffect(() => {
    if (!playing) return;
    const intervalMs = Math.round(2400 / speed);
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setStepIndex((prev) => (prev + 1) % FORECAST_HOUR_STEPS.length);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [playing, speed]);

  // Fetch live atmospheric & marine point forecast whenever selectedLocation changes
  const loadPointForecast = useCallback(async (loc: SelectedLocation) => {
    setPointLoading(true);
    setPointError(null);
    try {
      const qs = new URLSearchParams({
        lat: String(loc.lat),
        lon: String(loc.lon),
        name: loc.name,
      });
      const res = await fetch(`/api/point?${qs.toString()}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as PointForecastData;
      setPointForecast(data);
    } catch (err) {
      setPointForecast(null);
      setPointError(
        err instanceof Error ? err.message : 'Unable to load location forecast'
      );
    } finally {
      setPointLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPointForecast(selectedLocation);
    if (selectedLocation.synopticCityId) {
      setCalibrationCity(selectedLocation.synopticCityId);
    }
  }, [selectedLocation, loadPointForecast]);

  // Debounced global geocoding search
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/point?q=${encodeURIComponent(trimmed)}`);
        if (!res.ok) throw new Error('Search failed');
        const payload = await res.json();
        if (!cancelled) {
          setSearchResults(Array.isArray(payload.results) ? payload.results : []);
        }
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  // Close search dropdown on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const handleSelectSearchLocation = (item: GeocodingResult) => {
    const nearSynoptic = STATIONS.find(
      (s) => Math.hypot(s.lat - item.lat, s.lon - item.lon) < 0.45
    );
    const region = [item.admin1, item.country].filter(Boolean).join(', ');
    setSelectedLocation({
      name: item.name,
      region,
      lat: item.lat,
      lon: item.lon,
      synopticCityId: nearSynoptic?.id,
    });
    setFlyToTrigger({ lat: item.lat, lon: item.lon, zoom: 5.2, ts: Date.now() });
    setSearchOpen(false);
    setSearchQuery('');
    setRightOpen(true);
  };

  const handleSelectSynopticStation = (cityId: CityId) => {
    const st = STATION_BY_ID[cityId];
    setSelectedLocation({
      name: st.name,
      region: st.region,
      lat: st.lat,
      lon: st.lon,
      synopticCityId: st.id,
    });
    setCalibrationCity(st.id);
    setFlyToTrigger({ lat: st.lat, lon: st.lon, zoom: 4.8, ts: Date.now() });
    setSearchOpen(false);
    setRightOpen(true);
  };

  const handleGlobeLocationPick = (loc: SelectedLocation) => {
    setSelectedLocation(loc);
    setRightOpen(true);
  };

  // Resolve 7-day multi-model days (prefer calibrated India snapshot if viewing one of the 8 stations)
  const synopticSnap = selectedLocation.synopticCityId
    ? snapshot?.[selectedLocation.synopticCityId] ?? null
    : null;
  const ensembleDays = synopticSnap?.days ?? pointForecast?.daily ?? [];
  const safeEnsembleDayIdx = Math.min(
    ensembleDayIdx,
    Math.max(0, ensembleDays.length - 1)
  );
  const metricMeta = METRIC_BY_KEY[ensembleMetric];

  const calibSnap = snapshot?.[calibrationCity] ?? null;
  const calibMeta = STATION_BY_ID[calibrationCity];

  return (
    <div className="h-dvh w-full flex flex-col overflow-hidden bg-[#F1F5F9] dark:bg-[#070D19] text-[#0F172A] dark:text-[#F8FAFC]">
      {/* Compact Top Navigation Bar */}
      <header className="h-12 shrink-0 bg-white dark:bg-[#0F172A] border-b border-slate-200 dark:border-[#243449] px-3 flex items-center justify-between gap-3 z-40">
        {/* Left: Sidebar Toggle & Brand */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setLeftOpen((v) => !v)}
            aria-label="Toggle weather layers sidebar"
            aria-pressed={leftOpen}
            className={`w-8 h-8 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
              leftOpen
                ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-700 dark:text-[#22D3EE]'
                : 'border-slate-200 dark:border-[#243449] text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]'
            }`}
          >
            <Layers className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() =>
              setFlyToTrigger({ lat: 21.5, lon: 79.0, zoom: 3.4, ts: Date.now() })
            }
            className="flex items-center gap-2 text-sm font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC] whitespace-nowrap cursor-pointer"
          >
            <Globe className="w-4 h-4 text-cyan-600 dark:text-[#22D3EE] shrink-0" />
            <span>Mausam Atlas</span>
          </button>
        </div>

        {/* Center: Global Location Search */}
        <div ref={searchBoxRef} className="relative flex-1 max-w-md min-w-[140px]">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-slate-400 dark:text-[#94A3B8] absolute left-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Search any city or ocean coordinates..."
              aria-label="Search global locations"
              className="w-full h-8 pl-8 pr-7 text-xs bg-slate-100 dark:bg-[#070D19] border border-slate-200 dark:border-[#243449] rounded-md text-slate-900 dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8] focus:outline-none focus:border-cyan-500 dark:focus:border-[#22D3EE]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchResults([]);
                }}
                aria-label="Clear search"
                className="absolute right-2 text-slate-400 hover:text-slate-600 dark:hover:text-[#F8FAFC] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {searchOpen && (
            <div className="absolute left-0 right-0 top-9 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-[#243449] rounded-lg shadow-xl overflow-hidden z-50">
              {searchQuery.trim().length >= 2 ? (
                <div className="max-h-72 overflow-y-auto atlas-scroll">
                  {searching ? (
                    <div className="px-3 py-3 text-xs text-slate-500 dark:text-[#94A3B8]">
                      Searching global places...
                    </div>
                  ) : searchResults.length > 0 ? (
                    searchResults.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectSearchLocation(item)}
                        className="w-full text-left px-3 py-2 hover:bg-slate-100 dark:hover:bg-[#111E30] flex items-center justify-between gap-2 border-b border-slate-100 dark:border-[#243449]/60 last:border-b-0 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-900 dark:text-[#F8FAFC] truncate">
                            {item.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] truncate">
                            {[item.admin1, item.country].filter(Boolean).join(', ')}
                          </div>
                        </div>
                        <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-[#94A3B8] shrink-0">
                          {item.lat.toFixed(2)}°, {item.lon.toFixed(2)}°
                        </span>
                      </button>
                    ))
                  ) : (
                    <div className="px-3 py-3 text-xs text-slate-500 dark:text-[#94A3B8]">
                      No matching locations found.
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-2.5 space-y-2">
                  <div className="text-[10px] font-semibold text-slate-500 dark:text-[#94A3B8] px-1">
                    India Calibrated Synoptic Stations
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {STATIONS.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => handleSelectSynopticStation(st.id)}
                        className="text-left px-2 py-1.5 rounded-sm text-xs text-slate-700 dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#111E30] flex items-center justify-between cursor-pointer"
                      >
                        <span className="truncate">{st.name}</span>
                        <span className="text-[10px] font-mono text-cyan-700 dark:text-[#22D3EE]">
                          {snapshot?.[st.id]?.days?.[0]?.temp !== null &&
                          snapshot?.[st.id]?.days?.[0]?.temp !== undefined
                            ? `${snapshot[st.id].days[0].temp!.toFixed(0)}°`
                            : '—'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Projection Toggle, Low-Perf Mode, Theme Toggle, Right Panel Toggle */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* 3D Globe / 2D Mercator Switch */}
          <div
            role="group"
            aria-label="Map projection"
            className="hidden sm:inline-flex items-center p-0.5 bg-slate-100 dark:bg-[#070D19] border border-slate-200 dark:border-[#243449] rounded-md"
          >
            <button
              type="button"
              onClick={() => setProjection('globe')}
              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-xs transition-colors whitespace-nowrap cursor-pointer ${
                projection === 'globe'
                  ? 'bg-white dark:bg-[#111E30] text-cyan-700 dark:text-[#22D3EE] shadow-2xs'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]'
              }`}
            >
              <Globe className="w-3 h-3" />
              3D Globe
            </button>
            <button
              type="button"
              onClick={() => setProjection('mercator')}
              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-xs transition-colors whitespace-nowrap cursor-pointer ${
                projection === 'mercator'
                  ? 'bg-white dark:bg-[#111E30] text-cyan-700 dark:text-[#22D3EE] shadow-2xs'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]'
              }`}
            >
              <MapIcon className="w-3 h-3" />
              2D Map
            </button>
          </div>

          {/* Mobile compact 2D/3D toggle */}
          <button
            type="button"
            onClick={() =>
              setProjection((p) => (p === 'globe' ? 'mercator' : 'globe'))
            }
            aria-label="Toggle 3D Globe or 2D Map"
            className="sm:hidden h-8 px-2 rounded-md border border-slate-200 dark:border-[#243449] text-[11px] font-mono text-cyan-700 dark:text-[#22D3EE] cursor-pointer"
          >
            {projection === 'globe' ? '3D' : '2D'}
          </button>

          {/* Low-Performance Mode Toggle */}
          <button
            type="button"
            onClick={() => setLowPerf((v) => !v)}
            aria-pressed={lowPerf}
            title="Low-performance mode (reduces particles & raster resolution for 8 GB RAM / integrated graphics)"
            className={`hidden md:inline-flex items-center gap-1 h-8 px-2 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
              lowPerf
                ? 'bg-teal-500/15 border-teal-500/40 text-teal-700 dark:text-[#14B8A6]'
                : 'border-slate-200 dark:border-[#243449] text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>{lowPerf ? 'Lite On' : 'Lite'}</span>
          </button>

          {/* Dark / Light Theme Toggle */}
          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="w-8 h-8 rounded-md border border-slate-200 dark:border-[#243449] flex items-center justify-center text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC] cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>

          {/* Right Panel Toggle */}
          <button
            type="button"
            onClick={() => setRightOpen((v) => !v)}
            aria-label="Toggle forecast analytics panel"
            aria-pressed={rightOpen}
            className={`w-8 h-8 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
              rightOpen
                ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-700 dark:text-[#22D3EE]'
                : 'border-slate-200 dark:border-[#243449] text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]'
            }`}
          >
            {rightOpen ? (
              <PanelRightClose className="w-4 h-4" />
            ) : (
              <PanelRightOpen className="w-4 h-4" />
            )}
          </button>
        </div>
      </header>

      {/* Main Intelligence Cockpit Body */}
      <div className="flex-1 flex min-h-0 relative overflow-hidden">
        {/* Left Collapsible Weather Layers Sidebar */}
        <LayerSidebar
          open={leftOpen}
          onClose={() => setLeftOpen(false)}
          activeLayer={activeLayer}
          onSelectLayer={(id) => {
            setActiveLayer(id);
            if (typeof window !== 'undefined' && window.innerWidth < 1024) {
              setLeftOpen(false);
            }
          }}
          opacity={opacity}
          onChangeOpacity={setOpacity}
          showParticles={showParticles}
          onToggleParticles={() => setShowParticles((v) => !v)}
          showGraticule={showGraticule}
          onToggleGraticule={() => setShowGraticule((v) => !v)}
          showBordersLabels={showBordersLabels}
          onToggleBordersLabels={() => setShowBordersLabels((v) => !v)}
        />

        {/* Central Interactive 3D Globe / 2D Map + Bottom Forecast Timeline */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 relative">
          <GlobeViewport
            projection={projection}
            theme={theme}
            activeLayer={activeLayer}
            fieldData={fieldData}
            fieldLoading={fieldLoading}
            fieldError={fieldError}
            vectorField={activeVectorField}
            opacity={opacity}
            showParticles={showParticles}
            showGraticule={showGraticule}
            showBordersLabels={showBordersLabels}
            autoRotate={autoRotate}
            onToggleAutoRotate={() => setAutoRotate((v) => !v)}
            lowPerf={lowPerf}
            selectedLocation={selectedLocation}
            onSelectLocation={handleGlobeLocationPick}
            snapshot={snapshot}
            flyToTrigger={flyToTrigger}
          />

          <TimelineBar
            stepIndex={stepIndex}
            onSelectStep={(idx) => {
              setPlaying(false);
              setStepIndex(idx);
            }}
            playing={playing}
            onTogglePlay={() => setPlaying((p) => !p)}
            speed={speed}
            onCycleSpeed={() =>
              setSpeed((s) => SPEEDS[(SPEEDS.indexOf(s) + 1) % SPEEDS.length])
            }
            validTimeIso={fieldData?.validTime ?? null}
            loading={fieldLoading}
          />
        </main>

        {/* Right Collapsible Forecast, Calibration & Grid Relay Panel */}
        {rightOpen && (
          <aside
            aria-label="Forecast analytics and scientific telemetry"
            className="fixed lg:relative inset-y-12 right-0 z-30 w-full sm:w-[395px] xl:w-[430px] shrink-0 bg-white dark:bg-[#0F172A] border-l border-slate-200 dark:border-[#243449] flex flex-col overflow-hidden shadow-xl lg:shadow-none"
          >
            {/* Location Summary Header */}
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#243449] space-y-2 shrink-0">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-cyan-600 dark:text-[#22D3EE] shrink-0" />
                    <h1 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC] truncate">
                      {selectedLocation.name}
                    </h1>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8] flex flex-wrap items-center gap-x-1.5">
                    {selectedLocation.region && (
                      <>
                        <span className="truncate max-w-[160px]">
                          {selectedLocation.region}
                        </span>
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    <span className="font-mono tabular-nums">
                      {Math.abs(selectedLocation.lat).toFixed(2)}°
                      {selectedLocation.lat >= 0 ? 'N' : 'S'},{' '}
                      {Math.abs(selectedLocation.lon).toFixed(2)}°
                      {selectedLocation.lon >= 0 ? 'E' : 'W'}
                    </span>
                    {pointForecast?.elevationM !== null &&
                      pointForecast?.elevationM !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {pointForecast.elevationM} m
                          </span>
                        </>
                      )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      loadPointForecast(selectedLocation);
                      loadSnapshot(true);
                    }}
                    disabled={pointLoading || snapshotRefreshing}
                    title="Refresh live weather data"
                    aria-label="Refresh live weather data"
                    className="w-7 h-7 rounded-md border border-slate-200 dark:border-[#243449] flex items-center justify-center text-slate-600 dark:text-[#94A3B8] hover:text-cyan-700 dark:hover:text-[#22D3EE] cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        pointLoading || snapshotRefreshing ? 'animate-spin' : ''
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightOpen(false)}
                    aria-label="Close forecast panel"
                    className="w-7 h-7 rounded-md border border-slate-200 dark:border-[#243449] flex items-center justify-center text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Tab Navigation */}
              <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 dark:bg-[#070D19] rounded-md border border-slate-200 dark:border-[#243449]">
                {[
                  { id: 'analytics', label: 'Analytics' },
                  { id: 'ensemble', label: 'Ensemble' },
                  { id: 'calibration', label: 'ERA5 Calib.' },
                  { id: 'relay', label: 'Grid Relay' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRightTab(tab.id as RightTab)}
                    className={`py-1.5 px-1 text-[11px] font-medium rounded-xs transition-colors whitespace-nowrap cursor-pointer ${
                      rightTab === tab.id
                        ? 'bg-white dark:bg-[#111E30] text-cyan-700 dark:text-[#22D3EE] shadow-2xs'
                        : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Scrollable Panel Content */}
            <div className="flex-1 overflow-y-auto atlas-scroll p-4 space-y-4">
              {rightTab === 'analytics' && (
                <>
                  {pointError && (
                    <div
                      role="alert"
                      className="p-3 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-md"
                    >
                      Live location forecast unavailable: {pointError}
                    </div>
                  )}
                  {pointLoading && !pointForecast ? (
                    <div className="py-16 text-center space-y-2">
                      <div className="inline-block w-5 h-5 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
                      <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                        Fetching atmospheric &amp; marine telemetry...
                      </p>
                    </div>
                  ) : pointForecast ? (
                    <HourlyAnalyticsCharts point={pointForecast} />
                  ) : null}
                </>
              )}

              {rightTab === 'ensemble' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                        7-Day Multi-Model Ensemble
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                        {synopticSnap
                          ? `${synopticSnap.method} · ERA5-weighted`
                          : 'ECMWF IFS · NOAA GFS · DWD ICON'}
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-[#070D19] rounded-md border border-slate-200 dark:border-[#243449]">
                      {METRICS.map((m) => (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() => setEnsembleMetric(m.key)}
                          className={`px-2 py-1 text-[10px] font-medium rounded-xs cursor-pointer whitespace-nowrap ${
                            ensembleMetric === m.key
                              ? 'bg-white dark:bg-[#111E30] text-cyan-700 dark:text-[#22D3EE]'
                              : 'text-slate-600 dark:text-[#94A3B8]'
                          }`}
                        >
                          {m.shortLabel.replace('Max ', '').replace('Min ', 'Low')}
                        </button>
                      ))}
                    </div>
                  </div>

                  {snapshotError && (
                    <div className="p-2.5 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-md">
                      Synoptic ensemble warning: {snapshotError}
                    </div>
                  )}

                  <div className="bg-slate-50 dark:bg-[#111E30] border border-slate-200 dark:border-[#243449] rounded-lg p-3">
                    <ForecastChart
                      days={ensembleDays}
                      metric={ensembleMetric}
                      selectedDayIndex={safeEnsembleDayIdx}
                      onSelectDay={setEnsembleDayIdx}
                    />
                  </div>

                  {ensembleDays.length > 0 && (
                    <div className="bg-slate-50 dark:bg-[#111E30] border border-slate-200 dark:border-[#243449] rounded-lg overflow-hidden">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-[#243449] text-[10px] font-semibold text-slate-500 dark:text-[#94A3B8]">
                            <th className="py-2 px-2.5">Date</th>
                            <th className="py-2 px-2 text-right text-cyan-700 dark:text-[#22D3EE]">
                              Blend
                            </th>
                            {MODELS.map((m) => (
                              <th key={m} className="py-2 px-2 text-right">
                                {m}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70 dark:divide-[#243449]/70 text-[11px] font-mono tabular-nums">
                          {ensembleDays.map((d, idx) => (
                            <tr
                              key={d.date}
                              onClick={() => setEnsembleDayIdx(idx)}
                              className={`cursor-pointer transition-colors ${
                                idx === safeEnsembleDayIdx
                                  ? 'bg-cyan-500/10'
                                  : 'hover:bg-slate-100/70 dark:hover:bg-[#0F172A]/60'
                              }`}
                            >
                              <td className="py-2 px-2.5 font-sans text-slate-800 dark:text-[#F8FAFC] whitespace-nowrap">
                                {formatShortDate(d.date)}
                              </td>
                              <td className="py-2 px-2 text-right font-semibold text-cyan-700 dark:text-[#22D3EE]">
                                {d[ensembleMetric] !== null
                                  ? `${d[ensembleMetric]!.toFixed(1)}`
                                  : '—'}
                              </td>
                              {MODELS.map((m) => (
                                <td
                                  key={m}
                                  className="py-2 px-2 text-right text-slate-600 dark:text-[#94A3B8]"
                                >
                                  {d.models[m]?.[ensembleMetric] !== null &&
                                  d.models[m]?.[ensembleMetric] !== undefined
                                    ? d.models[m][ensembleMetric]!.toFixed(1)
                                    : '—'}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <div className="px-2.5 py-1.5 text-[10px] font-mono text-slate-500 dark:text-[#94A3B8] border-t border-slate-200 dark:border-[#243449]">
                        Units: {metricMeta.unit} · Click a row to inspect spread
                      </div>
                    </div>
                  )}
                </div>
              )}

              {rightTab === 'calibration' && (
                <div className="space-y-3">
                  {/* Synoptic City Selector for ERA5 Calibration */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-700 dark:text-[#F8FAFC]">
                        India Synoptic Calibration Node
                      </span>
                      <span className="font-mono text-[10px] text-slate-500 dark:text-[#94A3B8]">
                        8 ERA5 Stations
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {STATIONS.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => handleSelectSynopticStation(st.id)}
                          className={`px-1.5 py-1.5 rounded-sm text-[10px] font-medium border truncate transition-colors cursor-pointer ${
                            calibrationCity === st.id
                              ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-800 dark:text-[#22D3EE]'
                              : 'bg-slate-50 dark:bg-[#111E30] border-slate-200 dark:border-[#243449] text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]'
                          }`}
                        >
                          {st.name.replace('New ', '')}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-4 gap-1 pt-1">
                      {METRICS.map((m) => (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() => setEnsembleMetric(m.key)}
                          className={`py-1 px-1.5 rounded-sm text-[10px] font-mono border cursor-pointer ${
                            ensembleMetric === m.key
                              ? 'bg-teal-500/15 border-teal-500/40 text-teal-800 dark:text-[#14B8A6]'
                              : 'bg-slate-50 dark:bg-[#111E30] border-slate-200 dark:border-[#243449] text-slate-600 dark:text-[#94A3B8]'
                          }`}
                        >
                          {m.shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <CalibrationPanel
                    cityName={calibMeta.name}
                    metric={ensembleMetric}
                    method={calibSnap?.method ?? 'Calibrated blend'}
                    evaluation={calibSnap?.evaluation?.[ensembleMetric] ?? null}
                  />
                </div>
              )}

              {rightTab === 'relay' && <GridRelayPanel />}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
