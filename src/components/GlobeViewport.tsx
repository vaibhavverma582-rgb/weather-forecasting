import React, { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import {
  Compass,
  Crosshair,
  LocateFixed,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCw,
} from 'lucide-react';
import type {
  AtlasSnapshot,
  CityId,
  GlobalFieldData,
  SelectedLocation,
  WeatherLayerId,
} from '../types.ts';
import { STATIONS } from '../data/stations.ts';
import {
  LAYER_BY_ID,
  buildLegendGradientCSS,
  renderFieldToMercatorDataURL,
  sampleFieldAtLatLon,
} from '../data/layers.ts';

interface GlobeViewportProps {
  projection: 'globe' | 'mercator';
  theme: 'dark' | 'light';
  activeLayer: WeatherLayerId;
  fieldData: GlobalFieldData | null;
  fieldLoading: boolean;
  fieldError: string | null;
  vectorField: GlobalFieldData | null;
  opacity: number;
  showParticles: boolean;
  showGraticule: boolean;
  showBordersLabels: boolean;
  autoRotate: boolean;
  onToggleAutoRotate: () => void;
  lowPerf: boolean;
  selectedLocation: SelectedLocation;
  onSelectLocation: (loc: SelectedLocation) => void;
  snapshot: AtlasSnapshot | null;
  flyToTrigger: { lat: number; lon: number; zoom?: number; ts: number } | null;
}

const INDIA_DEFAULT = { center: [79.0, 21.5] as [number, number], zoom: 3.4 };

const EMPTY_PIXEL_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

interface GeoJsonFeature {
  type: 'Feature';
  properties: Record<string, string>;
  geometry:
    | { type: 'Point'; coordinates: [number, number] }
    | { type: 'LineString'; coordinates: [number, number][] };
}

interface GeoJsonCollection {
  type: 'FeatureCollection';
  features: GeoJsonFeature[];
}

const OCEAN_LABELS_GEOJSON: GeoJsonCollection = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { name: 'INDIAN OCEAN' }, geometry: { type: 'Point', coordinates: [78, -14] } },
    { type: 'Feature', properties: { name: 'ARABIAN SEA' }, geometry: { type: 'Point', coordinates: [64.5, 14.5] } },
    { type: 'Feature', properties: { name: 'BAY OF BENGAL' }, geometry: { type: 'Point', coordinates: [88.5, 13.5] } },
    { type: 'Feature', properties: { name: 'NORTH PACIFIC OCEAN' }, geometry: { type: 'Point', coordinates: [-155, 26] } },
    { type: 'Feature', properties: { name: 'SOUTH PACIFIC OCEAN' }, geometry: { type: 'Point', coordinates: [-130, -24] } },
    { type: 'Feature', properties: { name: 'NORTH ATLANTIC OCEAN' }, geometry: { type: 'Point', coordinates: [-40, 32] } },
    { type: 'Feature', properties: { name: 'SOUTH ATLANTIC OCEAN' }, geometry: { type: 'Point', coordinates: [-18, -24] } },
    { type: 'Feature', properties: { name: 'SOUTHERN OCEAN' }, geometry: { type: 'Point', coordinates: [20, -61] } },
    { type: 'Feature', properties: { name: 'ARCTIC OCEAN' }, geometry: { type: 'Point', coordinates: [0, 81] } },
    { type: 'Feature', properties: { name: 'SOUTH CHINA SEA' }, geometry: { type: 'Point', coordinates: [114, 13] } },
    { type: 'Feature', properties: { name: 'MEDITERRANEAN SEA' }, geometry: { type: 'Point', coordinates: [18, 35.5] } },
  ],
};

function buildGraticuleGeoJSON(): GeoJsonCollection {
  const features: GeoJsonFeature[] = [];
  // Parallels every 15° from -75° to +75°
  for (let lat = -75; lat <= 75; lat += 15) {
    const coords: [number, number][] = [];
    for (let lon = -180; lon <= 180; lon += 5) {
      coords.push([lon, lat]);
    }
    features.push({
      type: 'Feature',
      properties: { kind: lat === 0 ? 'equator' : 'parallel' },
      geometry: { type: 'LineString', coordinates: coords },
    });
  }
  // Meridians every 20° from -180° to +160°
  for (let lon = -180; lon < 180; lon += 20) {
    const coords: [number, number][] = [];
    for (let lat = -84; lat <= 84; lat += 4) {
      coords.push([lon, lat]);
    }
    features.push({
      type: 'Feature',
      properties: { kind: lon === 0 || lon === -180 ? 'prime' : 'meridian' },
      geometry: { type: 'LineString', coordinates: coords },
    });
  }
  return { type: 'FeatureCollection', features };
}

const GRATICULE_GEOJSON = buildGraticuleGeoJSON();

interface Particle {
  lat: number;
  lon: number;
  age: number;
  maxAge: number;
}

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export const GlobeViewport: React.FC<GlobeViewportProps> = ({
  projection,
  theme,
  activeLayer,
  fieldData,
  fieldLoading,
  fieldError,
  vectorField,
  opacity,
  showParticles,
  showGraticule,
  showBordersLabels,
  autoRotate,
  onToggleAutoRotate,
  lowPerf,
  selectedLocation,
  onSelectLocation,
  snapshot,
  flyToTrigger,
}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const particleCanvasRef = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const stationMarkersRef = useRef<maplibregl.Marker[]>([]);
  const selectedMarkerRef = useRef<maplibregl.Marker | null>(null);
  const mapReadyRef = useRef(false);
  const userInteractingRef = useRef(false);

  // Refs synced for animation loop without restarting MapLibre
  const vectorFieldRef = useRef<GlobalFieldData | null>(vectorField);
  const fieldDataRef = useRef<GlobalFieldData | null>(fieldData);
  const projectionRef = useRef(projection);
  const showParticlesRef = useRef(showParticles);
  const autoRotateRef = useRef(autoRotate);
  const lowPerfRef = useRef(lowPerf);
  const themeRef = useRef(theme);
  const onSelectRef = useRef(onSelectLocation);

  useEffect(() => { vectorFieldRef.current = vectorField; }, [vectorField]);
  useEffect(() => { fieldDataRef.current = fieldData; }, [fieldData]);
  useEffect(() => { projectionRef.current = projection; }, [projection]);
  useEffect(() => { showParticlesRef.current = showParticles; }, [showParticles]);
  useEffect(() => { autoRotateRef.current = autoRotate; }, [autoRotate]);
  useEffect(() => { lowPerfRef.current = lowPerf; }, [lowPerf]);
  useEffect(() => { themeRef.current = theme; }, [theme]);
  useEffect(() => { onSelectRef.current = onSelectLocation; }, [onSelectLocation]);

  const [webglError, setWebglError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [probe, setProbe] = useState<{
    lat: number;
    lon: number;
    value: number | null;
    windSpeed: number | null;
    windDir: number | null;
  } | null>(null);

  const layerDef = LAYER_BY_ID[activeLayer];

  // Initialize MapLibre GL JS v5 once
  useEffect(() => {
    if (!mapContainerRef.current) return;

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: mapContainerRef.current,
        center: INDIA_DEFAULT.center,
        zoom: INDIA_DEFAULT.zoom,
        minZoom: 1.15,
        maxZoom: 12,
        attributionControl: { compact: true },
        style: {
          version: 8,
          glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
          sources: {
            'earth-imagery': {
              type: 'raster',
              tiles: [
                'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
              ],
              tileSize: 256,
              maxzoom: 17,
              attribution: 'Esri, Maxar, Earthstar Geographics',
            },
            'weather-raster': {
              type: 'image',
              url: EMPTY_PIXEL_PNG,
              coordinates: [
                [-180, 85.051129],
                [180, 85.051129],
                [180, -85.051129],
                [-180, -85.051129],
              ],
            },
            'carto-labels-dark': {
              type: 'raster',
              tiles: [
                'https://a.basemaps.cartocdn.com/dark_only_labels/{z}/{x}/{y}@2x.png',
                'https://b.basemaps.cartocdn.com/dark_only_labels/{z}/{x}/{y}@2x.png',
              ],
              tileSize: 256,
              attribution: '© CARTO · © OpenStreetMap',
            },
            'carto-labels-light': {
              type: 'raster',
              tiles: [
                'https://a.basemaps.cartocdn.com/light_only_labels/{z}/{x}/{y}@2x.png',
                'https://b.basemaps.cartocdn.com/light_only_labels/{z}/{x}/{y}@2x.png',
              ],
              tileSize: 256,
            },
            graticule: {
              type: 'geojson',
              data: GRATICULE_GEOJSON,
            },
            'ocean-labels': {
              type: 'geojson',
              data: OCEAN_LABELS_GEOJSON,
            },
          },
          layers: [
            {
              id: 'earth-imagery-layer',
              type: 'raster',
              source: 'earth-imagery',
              paint: {
                'raster-brightness-max': themeRef.current === 'dark' ? 0.76 : 0.96,
                'raster-contrast': themeRef.current === 'dark' ? 0.14 : 0.04,
                'raster-saturation': themeRef.current === 'dark' ? -0.18 : -0.05,
              },
            },
            {
              id: 'weather-raster-layer',
              type: 'raster',
              source: 'weather-raster',
              paint: {
                'raster-opacity': opacity,
                'raster-resampling': 'linear',
                'raster-fade-duration': 200,
              },
            },
            {
              id: 'graticule-layer',
              type: 'line',
              source: 'graticule',
              layout: {
                visibility: showGraticule ? 'visible' : 'none',
              },
              paint: {
                'line-color': '#22D3EE',
                'line-opacity': ['case', ['==', ['get', 'kind'], 'equator'], 0.35, 0.16],
                'line-width': ['case', ['==', ['get', 'kind'], 'equator'], 1.1, 0.65],
                'line-dasharray': [3, 3],
              },
            },
            {
              id: 'carto-labels-dark-layer',
              type: 'raster',
              source: 'carto-labels-dark',
              layout: {
                visibility:
                  showBordersLabels && themeRef.current === 'dark' ? 'visible' : 'none',
              },
              paint: { 'raster-opacity': 0.9 },
            },
            {
              id: 'carto-labels-light-layer',
              type: 'raster',
              source: 'carto-labels-light',
              layout: {
                visibility:
                  showBordersLabels && themeRef.current === 'light' ? 'visible' : 'none',
              },
              paint: { 'raster-opacity': 0.9 },
            },
            {
              id: 'ocean-labels-layer',
              type: 'symbol',
              source: 'ocean-labels',
              layout: {
                visibility: showBordersLabels ? 'visible' : 'none',
                'text-field': ['get', 'name'],
                'text-size': 10,
                'text-letter-spacing': 0.18,
                'text-font': ['Noto Sans Regular'],
              },
              paint: {
                'text-color': '#94A3B8',
                'text-halo-color': 'rgba(7, 13, 25, 0.85)',
                'text-halo-width': 1.2,
              },
            },
          ],
        },
      });
    } catch (err) {
      setWebglError(
        err instanceof Error
          ? err.message
          : 'WebGL rendering context unavailable in this browser.'
      );
      return;
    }

    mapRef.current = map;

    map.on('style.load', () => {
      mapReadyRef.current = true;
      try {
        map.setProjection({ type: projectionRef.current });
        map.setSky({
          'sky-color': themeRef.current === 'dark' ? '#071326' : '#8CC5E8',
          'horizon-color': themeRef.current === 'dark' ? '#164E63' : '#CFE6F7',
          'sky-horizon-blend': 0.55,
          'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.85, 5, 0.45, 7, 0],
        });
      } catch {
        // Ignore if projection/sky unsupported in older WebGL fallback
      }
    });

    const onInteractStart = () => {
      userInteractingRef.current = true;
    };
    const onInteractEnd = () => {
      userInteractingRef.current = false;
    };
    map.on('mousedown', onInteractStart);
    map.on('touchstart', onInteractStart);
    map.on('mouseup', onInteractEnd);
    map.on('touchend', onInteractEnd);
    map.on('dragend', onInteractEnd);

    map.on('mousemove', (e: maplibregl.MapMouseEvent) => {
      const lat = Math.max(-90, Math.min(90, e.lngLat.lat));
      const lon = ((((e.lngLat.lng + 180) % 360) + 360) % 360) - 180;
      const fd = fieldDataRef.current;
      const vf = vectorFieldRef.current;
      const val = fd ? sampleFieldAtLatLon(fd, lat, lon).value : null;
      let windSpeed: number | null = null;
      let windDir: number | null = null;
      if (vf && vf.u && vf.v) {
        const ws = sampleFieldAtLatLon(vf, lat, lon);
        if (ws.u !== null && ws.v !== null) {
          windSpeed = Math.hypot(ws.u, ws.v) * (vf.layer === 'currents' ? 1 : 3.6);
          windDir = ((Math.atan2(ws.u, ws.v) * 180) / Math.PI + 360) % 360;
        }
      }
      setProbe({ lat, lon, value: val, windSpeed, windDir });
    });

    map.on('mouseout', () => setProbe(null));

    map.on('click', (e: maplibregl.MapMouseEvent) => {
      const lat = Math.max(-85, Math.min(85, e.lngLat.lat));
      const lon = ((((e.lngLat.lng + 180) % 360) + 360) % 360) - 180;
      // Snap to nearest calibrated Indian station if clicked within ~0.6°
      const near = STATIONS.find(
        (s) => Math.hypot(s.lat - lat, s.lon - lon) < 0.65
      );
      if (near) {
        onSelectRef.current({
          name: near.name,
          region: near.region,
          lat: near.lat,
          lon: near.lon,
          synopticCityId: near.id,
        });
      } else {
        onSelectRef.current({
          name: `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`,
          lat: Number(lat.toFixed(4)),
          lon: Number(lon.toFixed(4)),
        });
      }
    });

    const resizeObserver = new ResizeObserver(() => {
      map.resize();
      const canvas = particleCanvasRef.current;
      if (canvas && mapContainerRef.current) {
        const rect = mapContainerRef.current.getBoundingClientRect();
        canvas.width = Math.max(1, Math.floor(rect.width));
        canvas.height = Math.max(1, Math.floor(rect.height));
      }
    });
    resizeObserver.observe(mapContainerRef.current);

    return () => {
      resizeObserver.disconnect();
      stationMarkersRef.current.forEach((m) => m.remove());
      stationMarkersRef.current = [];
      selectedMarkerRef.current?.remove();
      selectedMarkerRef.current = null;
      mapReadyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Switch between 3D Globe and 2D Mercator projection live
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    try {
      map.setProjection({ type: projection });
    } catch {
      // Ignore if still loading
    }
  }, [projection]);

  // Sync theme styling on Earth basemap, labels, and atmospheric sky glow
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    try {
      map.setPaintProperty(
        'earth-imagery-layer',
        'raster-brightness-max',
        theme === 'dark' ? 0.76 : 0.96
      );
      map.setPaintProperty(
        'earth-imagery-layer',
        'raster-contrast',
        theme === 'dark' ? 0.14 : 0.04
      );
      map.setPaintProperty(
        'earth-imagery-layer',
        'raster-saturation',
        theme === 'dark' ? -0.18 : -0.05
      );
      map.setLayoutProperty(
        'carto-labels-dark-layer',
        'visibility',
        showBordersLabels && theme === 'dark' ? 'visible' : 'none'
      );
      map.setLayoutProperty(
        'carto-labels-light-layer',
        'visibility',
        showBordersLabels && theme === 'light' ? 'visible' : 'none'
      );
      map.setPaintProperty(
        'ocean-labels-layer',
        'text-color',
        theme === 'dark' ? '#94A3B8' : '#1E293B'
      );
      map.setPaintProperty(
        'ocean-labels-layer',
        'text-halo-color',
        theme === 'dark' ? 'rgba(7, 13, 25, 0.85)' : 'rgba(241, 245, 249, 0.88)'
      );
      map.setSky({
        'sky-color': theme === 'dark' ? '#071326' : '#8CC5E8',
        'horizon-color': theme === 'dark' ? '#164E63' : '#CFE6F7',
        'sky-horizon-blend': 0.55,
        'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.85, 5, 0.45, 7, 0],
      });
    } catch {
      // Ignore transient style load states
    }
  }, [theme, showBordersLabels]);

  // Sync Graticule, Borders/Labels, and Layer Opacity
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    try {
      map.setLayoutProperty(
        'graticule-layer',
        'visibility',
        showGraticule ? 'visible' : 'none'
      );
      map.setLayoutProperty(
        'ocean-labels-layer',
        'visibility',
        showBordersLabels ? 'visible' : 'none'
      );
      map.setPaintProperty('weather-raster-layer', 'raster-opacity', opacity);
    } catch {
      // Ignore while loading
    }
  }, [showGraticule, showBordersLabels, opacity]);

  // Project live GlobalFieldData into GPU-accelerated Mercator image source on the globe
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    const src = map.getSource('weather-raster') as maplibregl.ImageSource | undefined;
    if (!src) return;

    if (!fieldData) {
      src.updateImage({ url: EMPTY_PIXEL_PNG });
      return;
    }

    const dataUrl = renderFieldToMercatorDataURL(fieldData, lowPerf);
    if (dataUrl) {
      src.updateImage({
        url: dataUrl,
        coordinates: [
          [-180, 85.051129],
          [180, 85.051129],
          [180, -85.051129],
          [-180, -85.051129],
        ],
      });
    }
  }, [fieldData, lowPerf]);

  // Fly camera to searched/reset locations
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyToTrigger) return;
    map.flyTo({
      center: [flyToTrigger.lon, flyToTrigger.lat],
      zoom: flyToTrigger.zoom ?? Math.max(map.getZoom(), 4.5),
      duration: lowPerf ? 400 : 1050,
      essential: true,
    });
  }, [flyToTrigger, lowPerf]);

  // Render clickable calibrated Indian synoptic station markers on the globe
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    stationMarkersRef.current.forEach((m) => m.remove());
    stationMarkersRef.current = [];

    for (const st of STATIONS) {
      const isSelected = selectedLocation.synopticCityId === st.id;
      const day0 = snapshot?.[st.id as CityId]?.days?.[0];
      const tempVal = day0?.temp;

      const el = document.createElement('button');
      el.type = 'button';
      el.className = `flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono tabular-nums cursor-pointer transition-transform hover:scale-105 ${
        isSelected
          ? 'bg-[#22D3EE] text-[#070D19] border-[#22D3EE] font-semibold shadow-md'
          : 'bg-[#0F172A]/90 text-[#F8FAFC] border-[#243449] hover:border-[#22D3EE]'
      }`;
      el.setAttribute('aria-label', `Select ${st.name}`);

      const dot = document.createElement('span');
      dot.className = `w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-[#070D19]' : 'bg-[#22D3EE]'}`;
      const nameSpan = document.createElement('span');
      nameSpan.className = 'font-sans font-medium';
      nameSpan.textContent = st.name.replace('New ', '');
      el.appendChild(dot);
      el.appendChild(nameSpan);

      if (tempVal !== null && tempVal !== undefined) {
        const valSpan = document.createElement('span');
        valSpan.className = isSelected ? 'text-[#070D19]' : 'text-[#22D3EE]';
        valSpan.textContent = `${tempVal.toFixed(0)}°`;
        el.appendChild(valSpan);
      }

      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onSelectRef.current({
          name: st.name,
          region: st.region,
          lat: st.lat,
          lon: st.lon,
          synopticCityId: st.id,
        });
      });

      const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([st.lon, st.lat])
        .addTo(map);
      stationMarkersRef.current.push(marker);
    }
  }, [snapshot, selectedLocation.synopticCityId]);

  // Render active custom coordinate reticle pin when viewing a non-synoptic global location
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    selectedMarkerRef.current?.remove();
    selectedMarkerRef.current = null;

    if (selectedLocation.synopticCityId) return;

    const el = document.createElement('div');
    el.className =
      'w-5 h-5 rounded-full border-2 border-[#22D3EE] bg-[#22D3EE]/25 flex items-center justify-center pointer-events-none shadow-md';
    const inner = document.createElement('div');
    inner.className = 'w-1.5 h-1.5 rounded-full bg-[#F8FAFC]';
    el.appendChild(inner);

    selectedMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'center' })
      .setLngLat([selectedLocation.lon, selectedLocation.lat])
      .addTo(map);
  }, [selectedLocation]);

  // GPU-synced Animated Wind / Ocean Current Particle Engine + Optional Auto-Rotation
  useEffect(() => {
    let rafId = 0;
    let isHidden = document.hidden;
    let particles: Particle[] = [];

    const onVisChange = () => {
      isHidden = document.hidden;
    };
    document.addEventListener('visibilitychange', onVisChange);

    const getTargetCount = () => {
      if (lowPerfRef.current) return 240;
      const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
      return isMobile ? 420 : 1100;
    };

    const spawnParticle = (centerLat: number, centerLon: number, zoom: number): Particle => {
      // Distribute globally at low zoom, or bias toward visible hemisphere/viewport when zoomed in
      let lat: number;
      let lon: number;
      if (zoom > 3.2) {
        const spanLat = Math.min(80, 150 / zoom);
        const spanLon = Math.min(175, 240 / zoom);
        lat = Math.max(-80, Math.min(80, centerLat + (Math.random() - 0.5) * 2 * spanLat));
        lon = centerLon + (Math.random() - 0.5) * 2 * spanLon;
      } else {
        // Uniform-ish spherical sampling avoiding extreme poles
        lat = (Math.asin(Math.random() * 1.94 - 0.97) * 180) / Math.PI;
        lon = Math.random() * 360 - 180;
      }
      lon = ((((lon + 180) % 360) + 360) % 360) - 180;
      return {
        lat,
        lon,
        age: Math.floor(Math.random() * 55),
        maxAge: 50 + Math.floor(Math.random() * 45),
      };
    };

    const clearCanvas = () => {
      const canvas = particleCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    };

    let lastFrameTime = performance.now();

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if (isHidden) return;

      const dt = Math.min(50, now - lastFrameTime);
      // Throttle to ~30fps in low-performance mode
      if (lowPerfRef.current && dt < 32) return;
      lastFrameTime = now;

      const map = mapRef.current;
      const canvas = particleCanvasRef.current;
      if (!map || !canvas || !mapReadyRef.current) return;

      // Optional smooth globe auto-rotation
      if (
        autoRotateRef.current &&
        !lowPerfRef.current &&
        !userInteractingRef.current &&
        projectionRef.current === 'globe' &&
        map.getZoom() < 5
      ) {
        const c = map.getCenter();
        map.jumpTo({ center: [c.lng + 0.055, c.lat] });
      }

      const vf = vectorFieldRef.current;
      if (!showParticlesRef.current || !vf || !vf.u || !vf.v) {
        clearCanvas();
        return;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const targetCount = getTargetCount();
      const center = map.getCenter();
      const zoom = map.getZoom();

      if (particles.length !== targetCount) {
        particles = Array.from({ length: targetCount }, () =>
          spawnParticle(center.lat, center.lng, zoom)
        );
      }

      // Fade previous trails smoothly (or hard clear in low-performance mode)
      if (lowPerfRef.current) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      } else {
        ctx.globalCompositeOperation = 'destination-in';
        ctx.fillStyle = 'rgba(0, 0, 0, 0.86)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.globalCompositeOperation = 'source-over';
      }

      const isGlobe = projectionRef.current === 'globe';
      const cLatRad = degToRad(center.lat);
      const cLonRad = degToRad(center.lng);
      const isOceanCurrent = vf.layer === 'currents';

      // Step size tuned to zoom level and physical velocity scale (m/s)
      const speedScale = isOceanCurrent
        ? 0.65 / Math.max(0.7, zoom * 0.45)
        : 0.042 / Math.max(0.7, zoom * 0.45);

      ctx.lineWidth = isOceanCurrent ? 1.55 : 1.15;
      ctx.lineCap = 'round';

      const w = canvas.width;
      const h = canvas.height;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.age++;
        if (p.age >= p.maxAge) {
          particles[i] = spawnParticle(center.lat, center.lng, zoom);
          continue;
        }

        // Front-hemisphere visibility culling in 3D globe mode
        if (isGlobe) {
          const pLatRad = degToRad(p.lat);
          const pLonRad = degToRad(p.lon);
          const dot =
            Math.sin(pLatRad) * Math.sin(cLatRad) +
            Math.cos(pLatRad) * Math.cos(cLatRad) * Math.cos(pLonRad - cLonRad);
          if (dot < 0.08) {
            // Respawn particle on visible hemisphere more quickly
            if (Math.random() < 0.12) {
              particles[i] = spawnParticle(center.lat, center.lng, zoom);
            }
            continue;
          }
        }

        const sample = sampleFieldAtLatLon(vf, p.lat, p.lon);
        if (sample.u === null || sample.v === null) {
          particles[i] = spawnParticle(center.lat, center.lng, zoom);
          continue;
        }

        const speed = Math.hypot(sample.u, sample.v);
        if (speed < (isOceanCurrent ? 0.02 : 0.4)) {
          particles[i] = spawnParticle(center.lat, center.lng, zoom);
          continue;
        }

        const pt0 = map.project([p.lon, p.lat]);
        if (pt0.x < -20 || pt0.x > w + 20 || pt0.y < -20 || pt0.y > h + 20) {
          particles[i] = spawnParticle(center.lat, center.lng, zoom);
          continue;
        }

        // Advect in geographic coordinates with polar cos(lat) correction and date-line wrap
        const cosLat = Math.max(0.22, Math.cos(degToRad(p.lat)));
        const nextLat = Math.max(-83, Math.min(83, p.lat + sample.v * speedScale));
        let nextLon = p.lon + (sample.u * speedScale) / cosLat;
        nextLon = ((((nextLon + 180) % 360) + 360) % 360) - 180;

        const pt1 = map.project([nextLon, nextLat]);
        const segDist = Math.hypot(pt1.x - pt0.x, pt1.y - pt0.y);

        // Guard against date-line or globe-limb jumps
        if (segDist > 0.3 && segDist < 42) {
          const lifeRatio = Math.sin((p.age / p.maxAge) * Math.PI);
          const intensity = Math.min(1, speed / (isOceanCurrent ? 0.9 : 18));
          const alpha = (0.28 + intensity * 0.62) * lifeRatio;
          if (isOceanCurrent) {
            ctx.strokeStyle =
              intensity > 0.65
                ? `rgba(250, 204, 21, ${alpha.toFixed(2)})`
                : `rgba(34, 211, 238, ${alpha.toFixed(2)})`;
          } else {
            ctx.strokeStyle =
              intensity > 0.72
                ? `rgba(34, 211, 238, ${alpha.toFixed(2)})`
                : `rgba(248, 250, 252, ${alpha.toFixed(2)})`;
          }
          ctx.beginPath();
          ctx.moveTo(pt0.x, pt0.y);
          ctx.lineTo(pt1.x, pt1.y);
          ctx.stroke();
        }

        p.lat = nextLat;
        p.lon = nextLon;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, []);

  // Fullscreen listener
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const handleToggleFullscreen = () => {
    if (!wrapperRef.current) return;
    if (!document.fullscreenElement) {
      wrapperRef.current.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleResetView = () => {
    mapRef.current?.flyTo({
      center: INDIA_DEFAULT.center,
      zoom: INDIA_DEFAULT.zoom,
      pitch: 0,
      bearing: 0,
      duration: lowPerf ? 350 : 950,
    });
  };

  const handleLocateMe = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lon = Number(pos.coords.longitude.toFixed(4));
        onSelectLocation({
          name: 'Current Location',
          lat,
          lon,
        });
        mapRef.current?.flyTo({
          center: [lon, lat],
          zoom: 5.5,
          duration: lowPerf ? 350 : 950,
        });
      },
      () => setLocating(false),
      { timeout: 8000 }
    );
  };

  return (
    <div
      ref={wrapperRef}
      className={`relative flex-1 w-full h-full overflow-hidden select-none ${
        theme === 'dark' ? 'space-backdrop-dark' : 'space-backdrop-light'
      }`}
    >
      {/* MapLibre WebGL Canvas */}
      <div
        ref={mapContainerRef}
        className="absolute inset-0 w-full h-full cursor-crosshair"
      />

      {/* GPU-synced Wind / Ocean Current Particle Overlay Canvas */}
      <canvas
        ref={particleCanvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none z-10"
      />

      {/* WebGL fallback notice if GPU context is blocked */}
      {webglError && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#070D19]/90 p-6">
          <div className="max-w-md bg-[#111E30] border border-[#243449] rounded-lg p-5 text-sm text-[#F8FAFC] space-y-2">
            <h3 className="font-semibold text-[#22D3EE]">WebGL Context Unavailable</h3>
            <p className="text-xs text-[#94A3B8]">{webglError}</p>
          </div>
        </div>
      )}

      {/* Top-Left Scientific Provenance & Dataset Scope HUD */}
      <div className="absolute top-3 left-3 z-20 max-w-sm pointer-events-auto">
        <div className="bg-white/92 dark:bg-[#0F172A]/88 backdrop-blur-md border border-slate-300 dark:border-[#243449] rounded-lg px-3.5 py-2.5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
              {layerDef.label}
            </span>
            <span className="text-[10px] font-mono text-cyan-700 dark:text-[#22D3EE] whitespace-nowrap">
              Global Gridded
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 dark:text-[#94A3B8]">
            <span>{fieldData?.model ?? layerDef.model}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {fieldLoading
                ? 'Fetching live grid...'
                : fieldData
                  ? `${fieldData.rows}×${fieldData.cols} grid`
                  : layerDef.unit}
            </span>
            {layerDef.landMasked && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-teal-700 dark:text-[#14B8A6]">Land Masked</span>
              </>
            )}
          </div>
          {fieldError && (
            <div className="mt-1.5 text-[11px] text-rose-600 dark:text-rose-400">
              Dataset unavailable: {fieldError}
            </div>
          )}
        </div>
      </div>

      {/* Top-Right Compact Map Navigation Controls */}
      <div className="absolute top-3 right-3 z-20 flex flex-col gap-1.5">
        <div className="flex flex-col bg-white/92 dark:bg-[#0F172A]/88 backdrop-blur-md border border-slate-300 dark:border-[#243449] rounded-lg overflow-hidden shadow-sm">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn({ duration: 220 })}
            title="Zoom in"
            aria-label="Zoom in"
            className="w-8 h-8 flex items-center justify-center text-slate-700 dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#111E30] border-b border-slate-200 dark:border-[#243449] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut({ duration: 220 })}
            title="Zoom out"
            aria-label="Zoom out"
            className="w-8 h-8 flex items-center justify-center text-slate-700 dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#111E30] cursor-pointer"
          >
            <Minus className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-col bg-white/92 dark:bg-[#0F172A]/88 backdrop-blur-md border border-slate-300 dark:border-[#243449] rounded-lg overflow-hidden shadow-sm">
          <button
            type="button"
            onClick={handleResetView}
            title="Reset view to India"
            aria-label="Reset view to India"
            className="w-8 h-8 flex items-center justify-center text-slate-700 dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#111E30] border-b border-slate-200 dark:border-[#243449] cursor-pointer"
          >
            <Compass className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleLocateMe}
            disabled={locating}
            title="Use my location"
            aria-label="Use my location"
            className="w-8 h-8 flex items-center justify-center text-slate-700 dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#111E30] border-b border-slate-200 dark:border-[#243449] disabled:opacity-50 cursor-pointer"
          >
            <LocateFixed className={`w-4 h-4 ${locating ? 'animate-pulse text-[#22D3EE]' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onToggleAutoRotate}
            title={autoRotate ? 'Stop globe rotation' : 'Auto-rotate 3D globe'}
            aria-label={autoRotate ? 'Stop globe rotation' : 'Auto-rotate 3D globe'}
            aria-pressed={autoRotate}
            className={`w-8 h-8 flex items-center justify-center border-b border-slate-200 dark:border-[#243449] cursor-pointer transition-colors ${
              autoRotate
                ? 'bg-cyan-600/20 text-cyan-700 dark:text-[#22D3EE]'
                : 'text-slate-700 dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#111E30]'
            }`}
          >
            <RotateCw className={`w-4 h-4 ${autoRotate ? 'animate-spin' : ''}`} style={{ animationDuration: '6s' }} />
          </button>
          <button
            type="button"
            onClick={handleToggleFullscreen}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen globe'}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen globe'}
            className="w-8 h-8 flex items-center justify-center text-slate-700 dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#111E30] cursor-pointer"
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Bottom-Left Dynamic Color Legend & Live Cursor Probe */}
      <div className="absolute bottom-3 left-3 z-20 flex flex-col gap-2 max-w-[290px] sm:max-w-xs pointer-events-none">
        {probe && (
          <div className="self-start bg-white/92 dark:bg-[#0F172A]/88 backdrop-blur-md border border-slate-300 dark:border-[#243449] rounded-md px-2.5 py-1.5 text-[11px] font-mono tabular-nums text-slate-800 dark:text-[#F8FAFC] shadow-sm">
            <div className="flex items-center gap-2">
              <Crosshair className="w-3 h-3 text-cyan-600 dark:text-[#22D3EE] shrink-0" />
              <span>
                {Math.abs(probe.lat).toFixed(2)}°{probe.lat >= 0 ? 'N' : 'S'},{' '}
                {Math.abs(probe.lon).toFixed(2)}°{probe.lon >= 0 ? 'E' : 'W'}
              </span>
            </div>
            <div className="mt-0.5 text-[10px] text-slate-600 dark:text-[#94A3B8] flex items-center gap-2">
              <span>
                {layerDef.shortLabel}:{' '}
                <strong className="text-cyan-700 dark:text-[#22D3EE]">
                  {probe.value !== null
                    ? `${probe.value.toFixed(1)} ${layerDef.unit}`
                    : layerDef.landMasked
                      ? 'Masked (Land)'
                      : 'No data'}
                </strong>
              </span>
              {probe.windSpeed !== null && (
                <span>
                  · Flow {probe.windSpeed.toFixed(1)}{' '}
                  {vectorField?.layer === 'currents' ? 'm/s' : 'km/h'}
                </span>
              )}
            </div>
          </div>
        )}

        <div className="bg-white/92 dark:bg-[#0F172A]/88 backdrop-blur-md border border-slate-300 dark:border-[#243449] rounded-lg px-3 py-2 shadow-sm pointer-events-auto">
          <div className="flex items-baseline justify-between gap-3 text-[11px]">
            <span className="font-medium text-slate-800 dark:text-[#F8FAFC]">
              {layerDef.shortLabel}
            </span>
            <span className="font-mono text-[10px] text-slate-500 dark:text-[#94A3B8]">
              {layerDef.unit}
            </span>
          </div>
          <div
            className="mt-1.5 h-2 w-56 sm:w-64 rounded-xs"
            style={{ background: buildLegendGradientCSS(layerDef.stops) }}
          />
          <div className="mt-1 flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-600 dark:text-[#94A3B8]">
            {layerDef.legendTicks.map((tick) => (
              <span key={tick}>{tick}</span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
