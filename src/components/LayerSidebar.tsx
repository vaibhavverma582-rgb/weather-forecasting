import React from 'react';
import {
  Cloud,
  CloudRain,
  Compass,
  Droplets,
  Gauge,
  Grid3X3,
  Layers,
  Map as MapIcon,
  Snowflake,
  Thermometer,
  Waves,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import type { WeatherLayerId } from '../types.ts';
import { SCIENTIFIC_LAYERS } from '../data/layers.ts';

interface LayerSidebarProps {
  open: boolean;
  onClose: () => void;
  activeLayer: WeatherLayerId;
  onSelectLayer: (id: WeatherLayerId) => void;
  opacity: number;
  onChangeOpacity: (v: number) => void;
  showParticles: boolean;
  onToggleParticles: () => void;
  showGraticule: boolean;
  onToggleGraticule: () => void;
  showBordersLabels: boolean;
  onToggleBordersLabels: () => void;
}

const LAYER_ICONS: Record<WeatherLayerId, React.ReactNode> = {
  temp: <Thermometer className="w-3.5 h-3.5" />,
  precip: <CloudRain className="w-3.5 h-3.5" />,
  wind: <Wind className="w-3.5 h-3.5" />,
  gust: <Wind className="w-3.5 h-3.5" />,
  cloud: <Cloud className="w-3.5 h-3.5" />,
  mslp: <Gauge className="w-3.5 h-3.5" />,
  rh: <Droplets className="w-3.5 h-3.5" />,
  geopotential: <Layers className="w-3.5 h-3.5" />,
  cape: <Zap className="w-3.5 h-3.5" />,
  snow_ice: <Snowflake className="w-3.5 h-3.5" />,
  sst: <Thermometer className="w-3.5 h-3.5" />,
  currents: <Compass className="w-3.5 h-3.5" />,
  waves: <Waves className="w-3.5 h-3.5" />,
  salinity: <Droplets className="w-3.5 h-3.5" />,
};

export const LayerSidebar: React.FC<LayerSidebarProps> = ({
  open,
  onClose,
  activeLayer,
  onSelectLayer,
  opacity,
  onChangeOpacity,
  showParticles,
  onToggleParticles,
  showGraticule,
  onToggleGraticule,
  showBordersLabels,
  onToggleBordersLabels,
}) => {
  const atmosLayers = SCIENTIFIC_LAYERS.filter((l) => l.category === 'atmosphere');
  const oceanLayers = SCIENTIFIC_LAYERS.filter((l) => l.category === 'ocean');

  if (!open) return null;

  return (
    <aside
      aria-label="Scientific weather layers"
      className="fixed lg:relative inset-y-12 left-0 z-30 w-68 lg:w-64 xl:w-72 shrink-0 bg-white dark:bg-[#0F172A] border-r border-slate-200 dark:border-[#243449] flex flex-col overflow-hidden shadow-lg lg:shadow-none"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-[#243449]">
        <div>
          <h2 className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Global Model Layers
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
            NCEP GFS · HYCOM · WW3
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close layers sidebar"
          className="p-1.5 rounded-md text-slate-500 dark:text-[#94A3B8] hover:bg-slate-100 dark:hover:bg-[#111E30] hover:text-slate-900 dark:hover:text-[#F8FAFC] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto atlas-scroll p-3 space-y-5">
        {/* Atmospheric Layers */}
        <div className="space-y-1.5">
          <div className="px-2 flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-[#94A3B8]">
            <span>Atmospheric (10)</span>
            <span className="font-mono text-[10px]">GFS 0.5°</span>
          </div>
          <div className="space-y-0.5">
            {atmosLayers.map((layer) => {
              const isActive = activeLayer === layer.id;
              return (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => onSelectLayer(layer.id)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-xs transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-cyan-500/15 text-cyan-800 dark:text-[#22D3EE] border border-cyan-500/40 font-medium'
                      : 'text-slate-700 dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#111E30] border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className={
                        isActive
                          ? 'text-cyan-700 dark:text-[#22D3EE] shrink-0'
                          : 'text-slate-400 dark:text-[#94A3B8] shrink-0'
                      }
                    >
                      {LAYER_ICONS[layer.id]}
                    </span>
                    <span className="truncate">{layer.shortLabel}</span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-500 dark:text-[#94A3B8] shrink-0">
                    {layer.unit}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Oceanographic Layers */}
        <div className="space-y-1.5">
          <div className="px-2 flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-[#94A3B8]">
            <span>Oceanographic (4)</span>
            <span className="font-mono text-[10px]">HYCOM · WW3</span>
          </div>
          <div className="space-y-0.5">
            {oceanLayers.map((layer) => {
              const isActive = activeLayer === layer.id;
              return (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => onSelectLayer(layer.id)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-xs transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-teal-500/15 text-teal-800 dark:text-[#14B8A6] border border-teal-500/40 font-medium'
                      : 'text-slate-700 dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#111E30] border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className={
                        isActive
                          ? 'text-teal-700 dark:text-[#14B8A6] shrink-0'
                          : 'text-slate-400 dark:text-[#94A3B8] shrink-0'
                      }
                    >
                      {LAYER_ICONS[layer.id]}
                    </span>
                    <span className="truncate">{layer.shortLabel}</span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-500 dark:text-[#94A3B8] shrink-0">
                    {layer.unit}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Display & Overlay Controls */}
        <div className="pt-3 border-t border-slate-200 dark:border-[#243449] space-y-3 px-1">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <label
                htmlFor="layer-opacity"
                className="font-medium text-slate-700 dark:text-[#F8FAFC]"
              >
                Layer Opacity
              </label>
              <span className="font-mono tabular-nums text-slate-500 dark:text-[#94A3B8]">
                {Math.round(opacity * 100)}%
              </span>
            </div>
            <input
              id="layer-opacity"
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={opacity}
              onChange={(e) => onChangeOpacity(Number(e.target.value))}
              className="w-full accent-cyan-500 cursor-pointer"
            />
          </div>

          <div className="space-y-1.5">
            {[
              {
                label: 'Flow Particles (U/V)',
                active: showParticles,
                onClick: onToggleParticles,
                icon: <Wind className="w-3.5 h-3.5" />,
              },
              {
                label: 'Lat / Lon Graticule',
                active: showGraticule,
                onClick: onToggleGraticule,
                icon: <Grid3X3 className="w-3.5 h-3.5" />,
              },
              {
                label: 'Borders & Ocean Labels',
                active: showBordersLabels,
                onClick: onToggleBordersLabels,
                icon: <MapIcon className="w-3.5 h-3.5" />,
              },
            ].map((toggle) => (
              <button
                key={toggle.label}
                type="button"
                onClick={toggle.onClick}
                aria-pressed={toggle.active}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-xs text-slate-700 dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#111E30] transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <span className="text-slate-400 dark:text-[#94A3B8]">{toggle.icon}</span>
                  <span>{toggle.label}</span>
                </span>
                <span
                  className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                    toggle.active
                      ? 'bg-cyan-600 dark:bg-[#22D3EE] justify-end'
                      : 'bg-slate-300 dark:bg-[#243449] justify-start'
                  }`}
                >
                  <span className="w-3 h-3 rounded-full bg-white dark:bg-[#070D19]" />
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
};
