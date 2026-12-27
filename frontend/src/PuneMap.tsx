/**
 * PuneMap.tsx — MapLibre GL JS Component for संजीवनी (SANJIVANI)
 *
 * Renderer: MapLibre GL JS with free, zero-API-key vector tiles:
 *  - Light: OpenFreeMap Liberty (https://tiles.openfreemap.org/styles/liberty)
 *  - Dark:  CARTO Dark Matter (https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json)
 *
 * Keeps the exact existing MapViewProps interface so all 4 portals
 * (Patient, Dispatcher, Driver, Hospital) and /share-location work seamlessly.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { PUNE_SERVICE_AREA_POLYGON } from './serviceArea';
import { computePuneHeatmapDemand, isInsidePuneBounds, PUNE_BOUNDS } from './puneHeatmapEngine';
import { reverseGeocodePune } from './placesService';
import { Maximize2, AlertTriangle } from 'lucide-react';
import { getHospitalBedSummary } from './hospitalData';
import type { TrafficSegment } from './trafficRoutingService';
import { useTheme } from './ThemeContext';

const STYLE_LIGHT: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    'carto-voyager': {
      type: 'raster',
      tiles: [
        'https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
        'https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
        'https://c.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
        'https://d.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
      ],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors © CARTO',
    },
  },
  layers: [
    {
      id: 'carto-voyager-layer',
      type: 'raster',
      source: 'carto-voyager',
      minzoom: 0,
      maxzoom: 20,
    },
  ],
};

const STYLE_DARK: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    'carto-dark': {
      type: 'raster',
      tiles: [
        'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
        'https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
        'https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
        'https://d.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
      ],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors © CARTO',
    },
  },
  layers: [
    {
      id: 'carto-dark-layer',
      type: 'raster',
      source: 'carto-dark',
      minzoom: 0,
      maxzoom: 20,
    },
  ],
};

/** Kept as a no-op export for compatibility with callers that pre-warm the map API. */
export function preloadMapsAPI(): void {
  // No external API key loader required for MapLibre + OpenFreeMap
}

// ---------------------------------------------------------------------------
// Prop types (identical interface + optional darkMode & greenCorridor)
// ---------------------------------------------------------------------------
export interface MapViewProps {
  center?: [number, number];
  zoom?: number;
  ambulances?: any[];
  hospitals?: any[];
  emergencies?: any[];
  routePath?: Array<{ id: string; name: string; lat: number; lng: number }>;
  roadGeometry?: [number, number][]; // [lat, lng] pairs — route geometry
  trafficSegments?: TrafficSegment[]; // Colored traffic overlays
  activeTransportRoutes?: Array<{
    id: string;
    coordinates: [number, number][];
    color: string;
    label: string;
  }>;
  selectedLocation?: [number, number] | null;
  selectedAmbulanceId?: string | null;
  onLocationSelect?: (lat: number, lng: number, resolvedAddress?: string) => void;
  onHospitalSelect?: (hospital: any) => void;
  onAmbulanceSelect?: (ambulance: any) => void;
  height?: string;
  isDraggableMarker?: boolean;
  showServiceBoundary?: boolean;
  autoFitRouteTrigger?: any;
  externalHeatmapEnabled?: boolean;
  externalHeatmapHour?: number;
  externalHeatmapData?: any[];
  heatmapMode?: 'shortage' | 'density';
  puneOnlyBounds?: boolean;
  minimalUI?: boolean;
  darkMode?: boolean;
  greenCorridor?: boolean;
}

// ---------------------------------------------------------------------------
// Detailed SVG Illustrations & Marker Icons
// ---------------------------------------------------------------------------
function getAmbulanceSvgIcon(type: string): string {
  const isNewborn = type === 'NEWBORN';
  const isAls = type === 'ALS' || type === 'MICU';
  const bgTop = isNewborn ? '#064e3b' : isAls ? '#450a0a' : '#0c2340';
  const bgBot = isNewborn ? '#022c22' : isAls ? '#1c0808' : '#071324';
  const accent = isNewborn ? '#10b981' : isAls ? '#ef4444' : '#0ea5e9';
  const accentDark = isNewborn ? '#047857' : isAls ? '#b91c1c' : '#0369a1';
  const sirenLeft = isNewborn ? '#34d399' : '#ef4444';
  const sirenRight = isNewborn ? '#fef08a' : '#38bdf8';
  const title = isNewborn ? 'NEWBORN NICU' : isAls ? 'ALS / MICU UNIT' : 'BLS AMBULANCE';
  const subtitle = isNewborn ? 'NEONATAL INCUBATOR & VENTILATOR' : isAls ? 'ADVANCED LIFE SUPPORT' : 'BASIC LIFE SUPPORT';
  const ecgLine = isAls
    ? `<polyline points="92,169 125,169 133,157 141,180 149,153 157,173 164,169 200,169" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linejoin="round" opacity="0.9"/>`
    : `<line x1="92" y1="169" x2="205" y2="169" stroke="#ffffff" stroke-width="2" stroke-dasharray="10,6" opacity="0.7"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 280" style="width:100%;height:108px;border-radius:10px;margin:6px 0;display:block;box-shadow:0 4px 14px rgba(0,0,0,0.28)">
    <defs>
      <linearGradient id="bg-${type}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${bgTop}"/>
        <stop offset="100%" stop-color="${bgBot}"/>
      </linearGradient>
      <linearGradient id="body-${type}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="78%" stop-color="#f1f5f9"/>
        <stop offset="100%" stop-color="#cbd5e1"/>
      </linearGradient>
    </defs>
    <rect width="500" height="280" rx="14" fill="url(#bg-${type})"/>
    <ellipse cx="250" cy="222" rx="195" ry="12" fill="rgba(0,0,0,0.45)"/>
    <line x1="36" y1="226" x2="464" y2="226" stroke="rgba(255,255,255,0.18)" stroke-width="2" stroke-dasharray="18,12"/>
    <rect x="275" y="72" width="26" height="14" rx="4" fill="${sirenLeft}"/>
    <rect x="301" y="72" width="22" height="14" rx="4" fill="${sirenRight}"/>
    <rect x="272" y="84" width="54" height="5" rx="2" fill="#334155"/>
    <rect x="82" y="83" width="16" height="9" rx="3" fill="${sirenLeft}"/>
    <path d="M 74 202 L 74 102 Q 74 88 90 88 L 314 88 Q 326 88 334 98 L 372 138 L 418 148 Q 434 152 434 170 L 434 198 Q 434 206 424 206 L 84 206 Q 74 206 74 202 Z" fill="url(#body-${type})"/>
    <rect x="74" y="156" width="360" height="26" fill="${accent}"/>
    <rect x="74" y="182" width="360" height="5" fill="${accentDark}"/>
    ${ecgLine}
    <path d="M 320 99 L 362 136 L 320 136 Z" fill="#0f172a"/>
    <path d="M 325 106 L 349 128 L 325 128 Z" fill="#38bdf8" opacity="0.32"/>
    <path d="M 304 102 L 315 102 L 315 136 L 304 136 Z" fill="#1e293b"/>
    <line x1="296" y1="88" x2="296" y2="205" stroke="#94a3b8" stroke-width="1.5"/>
    <rect x="303" y="144" width="14" height="3.5" rx="1.5" fill="#475569"/>
    <rect x="68" y="188" width="10" height="16" rx="3" fill="#475569"/>
    <rect x="74" y="160" width="7" height="16" rx="2" fill="#fb7185"/>
    <rect x="424" y="164" width="10" height="14" rx="3" fill="#fef08a"/>
    <polygon points="434,166 472,158 472,188 434,176" fill="#fef08a" opacity="0.16"/>
    <g transform="translate(118, 121)">
      <circle cx="0" cy="0" r="22" fill="#ffffff" stroke="${accent}" stroke-width="3"/>
      <rect x="-5" y="-13" width="10" height="26" rx="2" fill="${accent}"/>
      <rect x="-13" y="-5" width="26" height="10" rx="2" fill="${accent}"/>
    </g>
    <text x="152" y="128" font-family="sans-serif" font-size="18" font-weight="900" fill="${accentDark}" letter-spacing="0.8">${title}</text>
    <text x="218" y="174" font-family="sans-serif" font-size="11.5" font-weight="800" fill="#ffffff" letter-spacing="0.6">${subtitle}</text>
    <g transform="translate(148, 206)">
      <circle r="27" fill="#0f172a"/><circle r="15" fill="#e2e8f0"/><circle r="8" fill="#64748b"/><circle r="3" fill="#0f172a"/>
    </g>
    <g transform="translate(362, 206)">
      <circle r="27" fill="#0f172a"/><circle r="15" fill="#e2e8f0"/><circle r="8" fill="#64748b"/><circle r="3" fill="#0f172a"/>
    </g>
  </svg>`;
}

function ambulanceColor(amb: any, isSelected: boolean): string {
  if (isSelected) return '#06b6d4';
  if (amb.type === 'NEWBORN') return '#10b981';
  if (amb.type === 'ALS' || amb.type === 'MICU') return '#ef4444';
  if (amb.status === 'TRANSPORTING') return '#ec4899';
  if (amb.status === 'EN_ROUTE') return '#f59e0b';
  if (amb.status === 'AT_SCENE') return '#8b5cf6';
  if (amb.status === 'MAINTENANCE') return '#64748b';
  return '#0284c7';
}

function makeAmbulanceMarkerHtml(color: string, dim: number, pulse: boolean, isSelected: boolean): string {
  const c = dim / 2;
  const r = dim * 0.34;
  const pulseEl = pulse || isSelected
    ? `<circle cx="${c}" cy="${c}" r="${r + 2}" fill="${color}" opacity="0.4">
        <animate attributeName="r" from="${r + 1}" to="${dim * 0.49}" dur="1.5s" repeatCount="indefinite"/>
        <animate attributeName="opacity" from="0.55" to="0" dur="1.5s" repeatCount="indefinite"/>
       </circle>`
    : '';
  const ringStroke = isSelected ? '#e0f2fe' : '#ffffff';
  const ringWidth = isSelected ? 2.8 : 2;
  const scale = (r * 1.55) / 28;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${dim}" height="${dim}" viewBox="0 0 ${dim} ${dim}" style="display:block;cursor:pointer">
    ${pulseEl}
    <circle cx="${c}" cy="${c + 1}" r="${r + 0.5}" fill="rgba(0,0,0,0.42)"/>
    <circle cx="${c}" cy="${c}" r="${r}" fill="${color}" stroke="${ringStroke}" stroke-width="${ringWidth}"/>
    <g transform="translate(${c}, ${c + 0.5}) scale(${scale.toFixed(3)}) translate(-14, -14)">
      <rect x="13" y="4.5" width="4" height="2.4" rx="1" fill="#fef08a"/>
      <path d="M 3 19 L 3 9 Q 3 7.2 5 7.2 L 17.5 7.2 L 21.8 11.4 L 24.4 12.2 Q 25.5 12.7 25.5 14.3 L 25.5 19 Z" fill="#ffffff"/>
      <path d="M 18.2 8.9 L 21.2 11.8 L 18.2 11.8 Z" fill="#0f172a"/>
      <rect x="9.3" y="9.8" width="2.4" height="6.8" rx="0.6" fill="${color}"/>
      <rect x="7.1" y="12" width="6.8" height="2.4" rx="0.6" fill="${color}"/>
      <circle cx="8.2" cy="19.3" r="2.7" fill="#0f172a" stroke="#e2e8f0" stroke-width="0.9"/>
      <circle cx="20.4" cy="19.3" r="2.7" fill="#0f172a" stroke="#e2e8f0" stroke-width="0.9"/>
    </g>
  </svg>`;
}

function makeHospitalMarkerHtml(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28" style="display:block;cursor:pointer">
    <circle cx="14" cy="15" r="11" fill="rgba(0,0,0,0.35)"/>
    <rect x="3" y="3" width="22" height="22" rx="7" fill="#059669" stroke="#ffffff" stroke-width="2.2"/>
    <rect x="12" y="8" width="4" height="12" rx="1" fill="#ffffff"/>
    <rect x="8" y="12" width="12" height="4" rx="1" fill="#ffffff"/>
  </svg>`;
}

function makeEmergencyMarkerHtml(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" style="display:block;cursor:pointer">
    <circle cx="16" cy="16" r="10" fill="#ef4444" opacity="0.4">
      <animate attributeName="r" from="9" to="16" dur="1.5s" repeatCount="indefinite"/>
      <animate attributeName="opacity" from="0.55" to="0" dur="1.5s" repeatCount="indefinite"/>
    </circle>
    <circle cx="16" cy="16" r="9" fill="#dc2626" stroke="#ffffff" stroke-width="2.5"/>
    <text x="16" y="21" font-family="sans-serif" font-size="13" font-weight="900" fill="#ffffff" text-anchor="middle">!</text>
  </svg>`;
}

function makeSelectedLocationHtml(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30" style="display:block;cursor:pointer">
    <circle cx="15" cy="15" r="10" fill="#ef4444" opacity="0.38">
      <animate attributeName="r" from="8" to="15" dur="1.6s" repeatCount="indefinite"/>
      <animate attributeName="opacity" from="0.55" to="0" dur="1.6s" repeatCount="indefinite"/>
    </circle>
    <circle cx="15" cy="15" r="8" fill="#ef4444" stroke="#ffffff" stroke-width="2.5"/>
    <circle cx="15" cy="15" r="3" fill="#ffffff"/>
  </svg>`;
}

function buildAmbulanceInfoHtml(amb: any, isSelected: boolean, isDark = false): string {
  const statusStyle =
    amb.status === 'AVAILABLE' ? 'color:#10b981' :
    amb.status === 'TRANSPORTING' ? 'color:#f43f5e' :
    amb.status === 'EN_ROUTE' ? 'color:#f59e0b' : (isDark ? 'color:#94a3b8' : 'color:#475569');
  const textColor = isDark ? '#f1f5f9' : '#0f172a';
  const subtextColor = isDark ? '#cbd5e1' : '#374151';
  const borderCol = isDark ? '#334155' : '#e2e8f0';
  const badgeBg = isDark ? '#1e293b' : '#f1f5f9';

  return `<div style="font-family:system-ui,-apple-system,sans-serif;min-width:240px;max-width:280px;font-size:12px;color:${textColor};padding:2px">
    <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid ${borderCol};padding-bottom:6px;margin-bottom:6px">
      <strong style="${isSelected ? 'color:#06b6d4' : `color:${textColor}`};font-size:14px">${amb.ambulance_id}</strong>
      <span style="font-family:monospace;font-size:10px;font-weight:700;background:${badgeBg};color:${textColor};padding:2px 7px;border-radius:9999px;border:1px solid ${borderCol}">${amb.vehicle_number || 'MH-12'}</span>
    </div>
    ${getAmbulanceSvgIcon(amb.type)}
    ${isSelected ? `<div style="background:#0c4a6e;color:#7dd3fc;font-size:10px;font-weight:700;padding:3px 8px;border-radius:9999px;text-align:center;margin-bottom:6px">★ ACTIVE DISPATCH UNIT</div>` : ''}
    <div style="display:flex;justify-content:space-between;margin-bottom:6px;align-items:center;background:${badgeBg};padding:5px 8px;border-radius:8px;border:1px solid ${borderCol}">
      <span style="font-size:11px">Type: <strong>${amb.type === 'NEWBORN' ? 'NEWBORN NICU' : amb.type}</strong></span>
      <span style="${statusStyle};font-size:10px;font-weight:800;text-transform:uppercase">${amb.status}</span>
    </div>
    <div style="font-size:11px;color:${subtextColor}">Driver: <strong style="color:${textColor}">${amb.driver_name || 'Assigned Crew'}</strong></div>
  </div>`;
}

function buildHospitalInfoHtml(hosp: any, bedSummary: any, isDark = false): string {
  const textColor = isDark ? '#f1f5f9' : '#0f172a';
  const subtextColor = isDark ? '#94a3b8' : '#64748b';
  return `<div style="font-family:system-ui,sans-serif;min-width:200px;font-size:12px;color:${textColor}">
    <strong style="color:#10b981;font-size:13px;display:block">${hosp.name}</strong>
    <div style="font-size:10px;color:${subtextColor};margin-bottom:6px">${hosp.locality || hosp.address || ''}</div>
    <div style="font-size:11px;margin-bottom:2px">Available Beds: <strong>${bedSummary.availableBeds} / ${bedSummary.totalBeds}</strong></div>
    <div style="font-size:11px;margin-bottom:2px">ICU Available: <strong style="color:#0284c7">${bedSummary.icuAvailable} / ${bedSummary.icuTotal}</strong></div>
    <div style="font-size:11px">Helpline: <strong style="font-family:monospace">${hosp.phone || '108'}</strong></div>
  </div>`;
}

function buildEmergencyInfoHtml(emg: any, isDark = false): string {
  const textColor = isDark ? '#f1f5f9' : '#0f172a';
  return `<div style="font-family:system-ui,sans-serif;min-width:185px;font-size:12px;color:${textColor}">
    <strong style="color:#ef4444">${emg.emergency_id}</strong> (${emg.severity || 'CRITICAL'})
    <div>Patient: <strong>${emg.patient_name || 'Anonymous'}</strong></div>
    <div>Type: ${emg.emergency_type}</div>
    <div>Status: <strong>${emg.status}</strong></div>
  </div>`;
}

// Helper to convert [lat, lng] to MapLibre [lng, lat]
const toLngLat = (lat: number, lng: number): [number, number] => [lng, lat];

// ---------------------------------------------------------------------------
// Main PuneMap component (MapLibre GL JS + OpenFreeMap / CARTO)
// ---------------------------------------------------------------------------
export const PuneMap: React.FC<MapViewProps> = ({
  center = [18.5204, 73.8567],
  zoom = 12,
  ambulances = [],
  hospitals = [],
  emergencies = [],
  routePath = [],
  roadGeometry = [],
  trafficSegments = [],
  activeTransportRoutes = [],
  selectedLocation = null,
  selectedAmbulanceId = null,
  onLocationSelect,
  onHospitalSelect,
  onAmbulanceSelect,
  height = '420px',
  isDraggableMarker = false,
  showServiceBoundary = false,
  autoFitRouteTrigger,
  externalHeatmapEnabled,
  externalHeatmapHour,
  externalHeatmapData,
  heatmapMode = 'shortage',
  puneOnlyBounds = false,
  minimalUI = false,
  darkMode,
  greenCorridor = false,
}) => {
  const { theme } = useTheme();
  const isDark = darkMode !== undefined ? darkMode : theme === 'dark';

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [styleVersion, setStyleVersion] = useState(0);
  const [realtimeTrafficEnabled, setRealtimeTrafficEnabled] = useState(!minimalUI);

  const ambMarkersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const hospMarkersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const emgMarkersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const selMarkerRef = useRef<maplibregl.Marker | null>(null);
  const lastFitTriggerRef = useRef<any>(null);

  const heatmapEnabled = externalHeatmapEnabled ?? false;
  const heatmapHour = externalHeatmapHour ?? new Date().getHours();
  const [internalHeatmapData, setInternalHeatmapData] = useState<any[]>([]);
  const heatmapData =
    externalHeatmapData && externalHeatmapData.length > 0 ? externalHeatmapData : internalHeatmapData;

  const isSelectedInside =
    selectedLocation &&
    selectedLocation[0] >= PUNE_BOUNDS.south &&
    selectedLocation[0] <= PUNE_BOUNDS.north &&
    selectedLocation[1] >= PUNE_BOUNDS.west &&
    selectedLocation[1] <= PUNE_BOUNDS.east;

  // ---- 1. Initialize MapLibre GL map (once) --------------------------------
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: isDark ? STYLE_DARK : STYLE_LIGHT,
      center:
        Array.isArray(center) && Number.isFinite(center[0]) && Number.isFinite(center[1])
          ? toLngLat(center[0], center[1])
          : [73.8567, 18.5204],
      zoom,
      attributionControl: { compact: true },
      ...(puneOnlyBounds
        ? {
            minZoom: 10.5,
            maxZoom: 17,
            maxBounds: [
              [PUNE_BOUNDS.west - 0.06, PUNE_BOUNDS.south - 0.06],
              [PUNE_BOUNDS.east + 0.06, PUNE_BOUNDS.north + 0.06],
            ],
          }
        : {}),
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');

    popupRef.current = new maplibregl.Popup({ offset: 16, closeButton: true });

    map.on('error', (e) => {
      console.error('[PuneMap] MapLibre error:', e?.error || e);
    });

    map.on('load', () => {
      map.resize();
      setMapReady(true);
      setStyleVersion((v) => v + 1);
    });

    map.on('style.load', () => {
      map.resize();
      setStyleVersion((v) => v + 1);
    });

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && containerRef.current
        ? new ResizeObserver(() => map.resize())
        : null;
    if (resizeObserver && containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    map.on('click', async (e: maplibregl.MapMouseEvent) => {
      if (!onLocationSelect) return;
      const { lat, lng } = e.lngLat;
      onLocationSelect(lat, lng);
      try {
        const geo = await reverseGeocodePune(lat, lng);
        onLocationSelect(lat, lng, geo.address);
      } catch {
        // fallback already emitted
      }
    });

    mapRef.current = map;

    return () => {
      resizeObserver?.disconnect();
      ambMarkersRef.current.forEach((m) => m.remove());
      ambMarkersRef.current.clear();
      hospMarkersRef.current.forEach((m) => m.remove());
      hospMarkersRef.current.clear();
      emgMarkersRef.current.forEach((m) => m.remove());
      emgMarkersRef.current.clear();
      selMarkerRef.current?.remove();
      selMarkerRef.current = null;
      popupRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- 2. Switch light/dark basemap cleanly -------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    map.setStyle(isDark ? STYLE_DARK : STYLE_LIGHT);
  }, [isDark]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- 3. Compute heatmap fallback data when enabled ----------------------
  useEffect(() => {
    if (!heatmapEnabled || (externalHeatmapData && externalHeatmapData.length > 0)) return;
    setInternalHeatmapData(computePuneHeatmapDemand(ambulances, emergencies, heatmapHour).all_areas);
  }, [heatmapEnabled, heatmapHour, externalHeatmapData, ambulances, emergencies]);

  // ---- 4. Sync GeoJSON layers (boundary, heatmap, routes, traffic) --------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.isStyleLoaded()) return;

    const upsertGeoJsonLayer = (
      id: string,
      data: any,
      type: 'line' | 'fill' | 'circle',
      paint: Record<string, any>,
      layout: Record<string, any> = {}
    ) => {
      const src = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
      if (src) {
        src.setData(data);
        if (map.getLayer(id)) {
          Object.entries(paint).forEach(([k, v]) => map.setPaintProperty(id, k as any, v));
        }
      } else {
        map.addSource(id, { type: 'geojson', data });
        map.addLayer({ id, type, source: id, paint, layout } as any);
      }
    };

    // Pune Service Area boundary
    const boundaryCoords = showServiceBoundary || puneOnlyBounds
      ? [PUNE_SERVICE_AREA_POLYGON.map(([lat, lng]) => toLngLat(lat, lng))]
      : [];
    upsertGeoJsonLayer(
      'pune-boundary-line',
      {
        type: 'FeatureCollection',
        features: boundaryCoords.length
          ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: boundaryCoords } }]
          : [],
      },
      'line',
      { 'line-color': '#f97316', 'line-width': 2, 'line-opacity': 0.75, 'line-dasharray': [3, 2] }
    );

    // Heatmap circles (Pune-only)
    const heatFeatures: any[] = heatmapEnabled
      ? heatmapData
          .filter((pt: any) => Number.isFinite(pt.lat) && Number.isFinite(pt.lng) && isInsidePuneBounds(pt.lat, pt.lng))
          .map((pt: any) => {
            const val = Number(pt.shortage_score ?? pt.risk_score ?? pt.probability ?? 0.3);
            const color =
              heatmapMode === 'density'
                ? val > 0.65 ? '#10b981' : val > 0.35 ? '#0ea5e9' : '#f59e0b'
                : val > 0.65 ? '#ef4444' : val > 0.35 ? '#f59e0b' : '#22c55e';
            return {
              type: 'Feature',
              properties: { color, radius: 18 + Math.min(val, 1) * 26 },
              geometry: { type: 'Point', coordinates: toLngLat(pt.lat, pt.lng) },
            };
          })
      : [];
    upsertGeoJsonLayer(
      'pune-heatmap-circles',
      { type: 'FeatureCollection', features: heatFeatures },
      'circle',
      {
        'circle-color': ['get', 'color'],
        'circle-radius': ['get', 'radius'],
        'circle-opacity': 0.35,
        'circle-stroke-width': 1.5,
        'circle-stroke-color': ['get', 'color'],
        'circle-stroke-opacity': 0.7,
      }
    );

    // Main Route Line (Reverse Dijkstra / A*)
    const baseCoords =
      roadGeometry.length > 1
        ? roadGeometry.map(([lat, lng]) => toLngLat(lat, lng))
        : routePath.length > 1
        ? routePath.map((n) => toLngLat(n.lat, n.lng))
        : [];
    const routeGeoJson: any = {
      type: 'FeatureCollection',
      features:
        baseCoords.length > 1
          ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: baseCoords } }]
          : [],
    };
    upsertGeoJsonLayer(
      'dispatch-route-glow',
      routeGeoJson,
      'line',
      {
        'line-color': greenCorridor ? '#10b981' : '#38bdf8',
        'line-width': greenCorridor ? 12 : 8,
        'line-opacity': greenCorridor ? 0.35 : 0.22,
      },
      { 'line-cap': 'round', 'line-join': 'round' }
    );
    upsertGeoJsonLayer(
      'dispatch-route-line',
      routeGeoJson,
      'line',
      {
        'line-color': greenCorridor ? '#10b981' : '#2563eb',
        'line-width': greenCorridor ? 6 : 5,
        'line-opacity': 0.95,
        ...(greenCorridor ? { 'line-dasharray': [2, 1.2] } : {}),
      },
      { 'line-cap': 'round', 'line-join': 'round' }
    );

    // Traffic segments overlay
    const trafficFeatures: any[] =
      !minimalUI && realtimeTrafficEnabled && trafficSegments?.length
        ? trafficSegments
            .filter((s) => s.coordinates && s.coordinates.length > 1)
            .map((s) => ({
              type: 'Feature',
              properties: { color: s.color || '#22c55e' },
              geometry: {
                type: 'LineString',
                coordinates: s.coordinates.map(([lat, lng]) => toLngLat(lat, lng)),
              },
            }))
        : [];
    upsertGeoJsonLayer(
      'traffic-segments-line',
      { type: 'FeatureCollection', features: trafficFeatures },
      'line',
      {
        'line-color': ['get', 'color'],
        'line-width': 5,
        'line-opacity': 0.9,
      },
      { 'line-cap': 'round', 'line-join': 'round' }
    );

    // Active hospital transport legs
    const transportFeatures: any[] = (activeTransportRoutes || [])
      .filter((r) => r.coordinates && r.coordinates.length > 1)
      .map((r) => ({
        type: 'Feature',
        properties: { color: r.color || '#ec4899' },
        geometry: {
          type: 'LineString',
          coordinates: r.coordinates.map(([lat, lng]) => toLngLat(lat, lng)),
        },
      }));
    upsertGeoJsonLayer(
      'transport-routes-line',
      { type: 'FeatureCollection', features: transportFeatures },
      'line',
      {
        'line-color': ['get', 'color'],
        'line-width': 4,
        'line-opacity': 0.85,
        'line-dasharray': [1.5, 1],
      },
      { 'line-cap': 'round', 'line-join': 'round' }
    );
  }, [
    mapReady,
    styleVersion,
    roadGeometry,
    routePath,
    trafficSegments,
    activeTransportRoutes,
    showServiceBoundary,
    puneOnlyBounds,
    heatmapEnabled,
    heatmapData,
    heatmapMode,
    minimalUI,
    realtimeTrafficEnabled,
    greenCorridor,
  ]);

  // ---- 5. Sync Ambulance Markers (with smooth GPS transition) -------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const currentIds = new Set<string>();
    for (const amb of ambulances) {
      const id: string = String(amb.ambulance_id || amb.id || '');
      if (!id || !Number.isFinite(amb.current_lat) || !Number.isFinite(amb.current_lng)) continue;
      currentIds.add(id);

      const isSelected = id === selectedAmbulanceId;
      const color = ambulanceColor(amb, isSelected);
      const pulse = amb.status === 'TRANSPORTING' || amb.status === 'EN_ROUTE';
      const dim = isSelected ? 46 : pulse ? 42 : 34;
      const html = makeAmbulanceMarkerHtml(color, dim, pulse, isSelected);
      const lngLat = toLngLat(amb.current_lat, amb.current_lng);

      const existing = ambMarkersRef.current.get(id);
      if (existing) {
        existing.setLngLat(lngLat);
        existing.getElement().innerHTML = html;
      } else {
        const el = document.createElement('div');
        el.innerHTML = html;
        el.style.transition = 'transform 450ms ease-out';
        el.style.zIndex = isSelected ? '100' : '20';
        el.title = id;
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          popupRef.current
            ?.setLngLat(toLngLat(amb.current_lat, amb.current_lng))
            .setHTML(buildAmbulanceInfoHtml(amb, isSelected, isDark))
            .addTo(map);
          onAmbulanceSelect?.(amb);
        });
        const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat(lngLat)
          .addTo(map);
        ambMarkersRef.current.set(id, marker);
      }
    }

    for (const [id, marker] of ambMarkersRef.current) {
      if (!currentIds.has(id)) {
        marker.remove();
        ambMarkersRef.current.delete(id);
      }
    }
  }, [mapReady, ambulances, selectedAmbulanceId, isDark, onAmbulanceSelect]);

  // ---- 6. Sync Hospital Markers -------------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const currentIds = new Set<string>();
    for (const hosp of hospitals) {
      const id = String(hosp.hospital_id || hosp.id || '');
      if (!id || !Number.isFinite(hosp.latitude) || !Number.isFinite(hosp.longitude)) continue;
      currentIds.add(id);
      if (hospMarkersRef.current.has(id)) continue;

      const el = document.createElement('div');
      el.innerHTML = makeHospitalMarkerHtml();
      el.title = hosp.name || id;
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const bedSummary = getHospitalBedSummary(hosp);
        popupRef.current
          ?.setLngLat(toLngLat(hosp.latitude, hosp.longitude))
          .setHTML(buildHospitalInfoHtml(hosp, bedSummary, isDark))
          .addTo(map);
        onHospitalSelect?.(hosp);
      });
      const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat(toLngLat(hosp.latitude, hosp.longitude))
        .addTo(map);
      hospMarkersRef.current.set(id, marker);
    }

    for (const [id, marker] of hospMarkersRef.current) {
      if (!currentIds.has(id)) {
        marker.remove();
        hospMarkersRef.current.delete(id);
      }
    }
  }, [mapReady, hospitals, isDark, onHospitalSelect]);

  // ---- 7. Sync Emergency Markers ------------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const currentIds = new Set<string>();
    for (const emg of emergencies) {
      if (emg.status === 'COMPLETED' || emg.status === 'CANCELLED') continue;
      const id = String(emg.emergency_id || emg.id || '');
      if (!id || !Number.isFinite(emg.latitude) || !Number.isFinite(emg.longitude)) continue;
      currentIds.add(id);
      const lngLat = toLngLat(emg.latitude, emg.longitude);
      const existing = emgMarkersRef.current.get(id);
      if (existing) {
        existing.setLngLat(lngLat);
      } else {
        const el = document.createElement('div');
        el.innerHTML = makeEmergencyMarkerHtml();
        el.title = id;
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          popupRef.current
            ?.setLngLat(lngLat)
            .setHTML(buildEmergencyInfoHtml(emg, isDark))
            .addTo(map);
        });
        const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat(lngLat)
          .addTo(map);
        emgMarkersRef.current.set(id, marker);
      }
    }

    for (const [id, marker] of emgMarkersRef.current) {
      if (!currentIds.has(id)) {
        marker.remove();
        emgMarkersRef.current.delete(id);
      }
    }
  }, [mapReady, emergencies, isDark]);

  // ---- 8. Sync Selected Pickup Marker ------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    if (!selectedLocation || !Number.isFinite(selectedLocation[0]) || !Number.isFinite(selectedLocation[1])) {
      selMarkerRef.current?.remove();
      selMarkerRef.current = null;
      return;
    }

    const lngLat = toLngLat(selectedLocation[0], selectedLocation[1]);
    if (selMarkerRef.current) {
      selMarkerRef.current.setLngLat(lngLat);
    } else {
      const el = document.createElement('div');
      el.innerHTML = makeSelectedLocationHtml();
      const marker = new maplibregl.Marker({
        element: el,
        anchor: 'center',
        draggable: isDraggableMarker,
      })
        .setLngLat(lngLat)
        .addTo(map);

      if (isDraggableMarker) {
        marker.on('dragend', async () => {
          const p = marker.getLngLat();
          onLocationSelect?.(p.lat, p.lng);
          try {
            const geo = await reverseGeocodePune(p.lat, p.lng);
            onLocationSelect?.(p.lat, p.lng, geo.address);
          } catch {
            // ignore
          }
        });
      }
      selMarkerRef.current = marker;
    }
  }, [mapReady, selectedLocation, isDraggableMarker, onLocationSelect]);

  // ---- 9. Fit Route helper & auto-fit trigger -----------------------------
  const handleFitRoute = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const pts =
      roadGeometry.length > 1
        ? roadGeometry.map(([lat, lng]) => toLngLat(lat, lng))
        : routePath.length > 1
        ? routePath.map((n) => toLngLat(n.lat, n.lng))
        : [];
    if (pts.length < 2) return;
    const bounds = new maplibregl.LngLatBounds(pts[0], pts[0]);
    pts.forEach((p) => bounds.extend(p));
    map.fitBounds(bounds, { padding: 52, maxZoom: 15, duration: 650 });
  }, [roadGeometry, routePath]);

  useEffect(() => {
    if (!mapReady || autoFitRouteTrigger === undefined || autoFitRouteTrigger === lastFitTriggerRef.current) {
      return;
    }
    lastFitTriggerRef.current = autoFitRouteTrigger;
    handleFitRoute();
  }, [mapReady, autoFitRouteTrigger, handleFitRoute]);

  const explicitHeight = height && height !== '100%' ? height : '100%';
  const minHeight = height && height !== '100%' ? height : '360px';

  return (
    <div
      className="relative w-full overflow-hidden rounded-lg bg-slate-200 dark:bg-slate-900"
      style={{ height: explicitHeight, minHeight }}
    >
      <div
        ref={containerRef}
        className="w-full h-full"
        style={{ width: '100%', height: '100%', minHeight }}
      />

      {selectedLocation && isSelectedInside === false && (
        <div className="absolute top-2 left-1/2 -translate-x-1/2 z-[1000] bg-amber-950/90 border border-amber-500/60 text-amber-200 px-3 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1.5 shadow-lg">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
          <span>Selected point is outside Pune service area</span>
        </div>
      )}

      {/* Fit Route & Live Traffic Toggle (hidden on Patient minimalUI map) */}
      {mapReady && !minimalUI && (
        <div className="absolute top-2 right-2 z-[1000] flex flex-col gap-1.5 items-end">
          {(roadGeometry.length > 1 || routePath.length > 1) && (
            <button
              type="button"
              onClick={handleFitRoute}
              className="bg-slate-900/90 hover:bg-slate-800 text-white text-xs font-semibold tracking-wider uppercase px-3 py-1.5 rounded-full border border-slate-700 backdrop-blur-md flex items-center gap-1.5 cursor-pointer shadow-lg"
              title="Fit view to current route"
            >
              <Maximize2 className="w-3.5 h-3.5 text-cyan-400" />
              <span>Fit Route</span>
            </button>
          )}

          {greenCorridor && (
            <div className="bg-emerald-950/90 text-emerald-300 border border-emerald-400/70 text-[10px] font-bold uppercase tracking-wider px-3 py-1 rounded-full backdrop-blur-md flex items-center gap-1.5 shadow-lg">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span>Green Corridor Active</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setRealtimeTrafficEnabled((v) => !v)}
            className={`text-xs font-semibold tracking-wider uppercase px-3.5 py-1.5 rounded-full border backdrop-blur-md flex items-center gap-2 cursor-pointer shadow-lg transition-all ${
              realtimeTrafficEnabled
                ? 'bg-emerald-950/90 text-emerald-300 border-emerald-400/70 hover:bg-emerald-900'
                : 'bg-slate-900/90 text-slate-400 border-slate-700 hover:bg-slate-800'
            }`}
            title="Toggle Live Traffic Overlay"
          >
            <span className={`w-2 h-2 rounded-full ${realtimeTrafficEnabled ? 'bg-emerald-400 animate-ping' : 'bg-slate-500'}`} />
            <span>{realtimeTrafficEnabled ? 'Live Traffic: ON' : 'Live Traffic: OFF'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
