/**
 * PuneMap.tsx — Google Maps Component for ResQGrid Emergency Dispatch System
 *
 * Renderer: Google Maps JavaScript API (AdvancedMarkerElement)
 * Requires: VITE_GOOGLE_MAPS_API_KEY and VITE_GOOGLE_MAPS_MAP_ID in .env
 *
 * Architecture notes:
 *  - Map instance created ONCE — never re-initialised on prop changes.
 *  - All markers stored in refs (Map<id, AdvancedMarkerElement>) and mutated in-place.
 *    Position updates call marker.position = pos — no DOM recreation, no zoom reset.
 *  - Route polylines stored as refs, mutated via setPath() / setOptions().
 *  - fitBounds called ONLY when autoFitRouteTrigger changes (new patient/route selection).
 *  - Cleanup runs on unmount: all markers removed, listeners cleared.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { importLibrary, setOptions } from '@googlemaps/js-api-loader';
import { isPointInPuneServiceArea, PUNE_SERVICE_AREA_POLYGON } from './serviceArea';
import { computePuneHeatmapDemand, isInsidePuneBounds, PUNE_BOUNDS } from './puneHeatmapEngine';
import { reverseGeocodePune } from './placesService';
import { api } from './api';
import { Maximize2, Layers, AlertTriangle } from 'lucide-react';
import { getHospitalBedSummary } from './hospitalData';
import type { TrafficSegment } from './trafficRoutingService';
import { useTheme } from './ThemeContext';

// ---------------------------------------------------------------------------
// Environment
// ---------------------------------------------------------------------------
const GM_API_KEY = (import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
const GM_MAP_ID  = (import.meta as any).env?.VITE_GOOGLE_MAPS_MAP_ID  as string | undefined;

// If user provided a real Map ID (not DEMO / DEMO_MAP_ID), use it (styles are set in Cloud Console).
// Otherwise fall back to inline styles — mutually exclusive with mapId.
const hasMapId = !!(
  GM_MAP_ID &&
  GM_MAP_ID.trim() !== '' &&
  GM_MAP_ID !== 'DEMO' &&
  GM_MAP_ID !== 'DEMO_MAP_ID'
);

const hasValidKey = !!(GM_API_KEY && GM_API_KEY.trim() !== '' && GM_API_KEY !== 'YOUR_GOOGLE_MAPS_API_KEY');

// Singleton loader — uses new functional API (importLibrary / setOptions)
let mapsInitialised = false;
let mapsReadyPromise: Promise<void> | null = null;

function loadMapsAPI(): Promise<void> {
  if (mapsReadyPromise) return mapsReadyPromise;
  mapsReadyPromise = (async () => {
    if (!mapsInitialised) {
      setOptions({ key: GM_API_KEY!, v: 'weekly', libraries: ['places', 'visualization'] });
      mapsInitialised = true;
    }
    await importLibrary('maps');
    await importLibrary('places');
    await importLibrary('visualization');
  })();
  return mapsReadyPromise;
}

// ---------------------------------------------------------------------------
// Prop types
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
}

// ---------------------------------------------------------------------------
// Color helpers
// ---------------------------------------------------------------------------
function getAmbulanceSvgIcon(type: string): string {
  if (type === 'NEWBORN') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 300" style="width:100%;height:100px;border-radius:6px;margin:6px 0;background:#064e3b;display:block">
      <rect width="500" height="300" rx="16" fill="#064e3b"/>
      <path d="M 75 200 L 75 105 Q 75 90 95 90 L 310 90 L 360 135 L 415 145 Q 430 150 430 170 L 430 210 L 75 210 Z" fill="#ffffff"/>
      <path d="M 315 105 L 360 138 L 315 138 Z" fill="#0f172a"/>
      <path d="M 368 140 L 410 146 L 410 168 L 368 168 Z" fill="#1e293b"/>
      <path d="M 75 158 L 430 158 L 430 182 L 75 182 Z" fill="#10b981"/>
      <circle cx="145" cy="210" r="30" fill="#0f172a" stroke="#cbd5e1" stroke-width="4"/>
      <circle cx="365" cy="210" r="30" fill="#0f172a" stroke="#cbd5e1" stroke-width="4"/>
      <text x="210" y="135" font-family="monospace" font-size="28" font-weight="900" fill="#064e3b">NEWBORN NICU</text>
      <text x="180" y="176" font-family="sans-serif" font-size="16" font-weight="bold" fill="#ffffff">NEONATAL INCUBATOR</text>
    </svg>`;
  }
  if (type === 'ALS' || type === 'MICU') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 300" style="width:100%;height:100px;border-radius:6px;margin:6px 0;background:#2d1515;display:block">
      <rect width="500" height="300" rx="16" fill="#2d1515"/>
      <path d="M 70 200 L 70 95 Q 70 85 85 85 L 290 85 L 300 115 L 370 135 L 420 145 Q 435 150 435 170 L 435 210 L 70 210 Z" fill="#ffffff"/>
      <path d="M 305 118 L 365 138 L 305 138 Z" fill="#0f172a"/>
      <path d="M 372 140 L 415 146 L 415 168 L 372 168 Z" fill="#1e293b"/>
      <path d="M 70 155 L 435 155 L 435 180 L 70 180 Z" fill="#dc2626"/>
      <circle cx="145" cy="210" r="30" fill="#0f172a" stroke="#cbd5e1" stroke-width="4"/>
      <circle cx="365" cy="210" r="30" fill="#0f172a" stroke="#cbd5e1" stroke-width="4"/>
      <text x="230" y="135" font-family="monospace" font-size="30" font-weight="900" fill="#dc2626">ALS UNIT</text>
      <text x="175" y="174" font-family="sans-serif" font-size="16" font-weight="bold" fill="#ffffff">ADVANCED LIFE SUPPORT</text>
    </svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 300" style="width:100%;height:100px;border-radius:6px;margin:6px 0;background:#1e293b;display:block">
    <rect width="500" height="300" rx="16" fill="#1e293b"/>
    <path d="M 80 200 L 80 120 Q 80 100 100 100 L 320 100 L 370 140 L 410 145 Q 425 150 425 170 L 425 210 L 80 210 Z" fill="#ffffff"/>
    <path d="M 325 110 L 365 142 L 325 142 Z" fill="#0f172a"/>
    <path d="M 372 144 L 405 147 L 405 168 L 372 168 Z" fill="#1e293b"/>
    <path d="M 80 160 L 425 160 L 425 180 L 80 180 Z" fill="#0284c7"/>
    <circle cx="150" cy="210" r="30" fill="#0f172a" stroke="#cbd5e1" stroke-width="4"/>
    <circle cx="360" cy="210" r="30" fill="#0f172a" stroke="#cbd5e1" stroke-width="4"/>
    <text x="220" y="140" font-family="monospace" font-size="30" font-weight="900" fill="#0284c7">BLS UNIT</text>
    <text x="210" y="174" font-family="sans-serif" font-size="16" font-weight="bold" fill="#ffffff">BASIC LIFE SUPPORT</text>
  </svg>`;
}

function ambulanceColor(amb: any, isSelected: boolean): string {
  if (isSelected) return '#06b6d4';
  if (amb.type === 'NEWBORN') return '#10b981'; // Emerald for Newborn
  if (amb.type === 'ALS' || amb.type === 'MICU') return '#ef4444'; // Red for ALS
  if (amb.status === 'TRANSPORTING') return '#ec4899';
  if (amb.status === 'EN_ROUTE')     return '#f59e0b';
  if (amb.status === 'AT_SCENE')     return '#8b5cf6';
  if (amb.status === 'MAINTENANCE')  return '#64748b';
  return '#0284c7'; // Sky Blue for BLS
}

function ambulanceSize(amb: any, isSelected: boolean): number {
  if (isSelected) return 10;
  if (amb.status === 'TRANSPORTING' || amb.status === 'EN_ROUTE') return 8;
  return 7;
}

// ---------------------------------------------------------------------------
// SVG helpers for marker content
// ---------------------------------------------------------------------------
function makeCircleSvg(color: string, size: number, pulse: boolean): string {
  const outerR = size;
  const dim = outerR * 2 + 6;
  const cx = dim / 2;
  const pulseEl = pulse
    ? `<circle cx="${cx}" cy="${cx}" r="${outerR + 1}" fill="${color}" opacity="0.35">
        <animate attributeName="r" from="${outerR}" to="${outerR + 6}" dur="1.8s" repeatCount="indefinite"/>
        <animate attributeName="opacity" from="0.45" to="0" dur="1.8s" repeatCount="indefinite"/>
       </circle>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${dim}" height="${dim}">
    ${pulseEl}
    <circle cx="${cx}" cy="${cx}" r="${outerR}" fill="${color}" stroke="#ffffff" stroke-width="2"/>
    <circle cx="${cx}" cy="${cx}" r="${outerR * 0.38}" fill="rgba(255,255,255,0.55)"/>
  </svg>`;
}

function makeHospitalSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22">
    <rect x="1" y="1" width="20" height="20" rx="5" fill="#059669" stroke="#ffffff" stroke-width="2"/>
    <text x="11" y="16" font-family="sans-serif" font-size="14" font-weight="900" fill="#ffffff" text-anchor="middle">+</text>
  </svg>`;
}

function makeEmergencySvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24">
    <circle cx="12" cy="12" r="9" fill="#ef4444" opacity="0.35">
      <animate attributeName="r" from="8" to="14" dur="1.8s" repeatCount="indefinite"/>
      <animate attributeName="opacity" from="0.5" to="0" dur="1.8s" repeatCount="indefinite"/>
    </circle>
    <circle cx="12" cy="12" r="7" fill="#ef4444" stroke="#ffffff" stroke-width="2"/>
    <text x="12" y="17" font-family="sans-serif" font-size="12" font-weight="900" fill="#ffffff" text-anchor="middle">!</text>
  </svg>`;
}

function makeSelectedLocationSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26">
    <circle cx="13" cy="13" r="10" fill="#ef4444" opacity="0.35">
      <animate attributeName="r" from="8" to="15" dur="1.8s" repeatCount="indefinite"/>
      <animate attributeName="opacity" from="0.5" to="0" dur="1.8s" repeatCount="indefinite"/>
    </circle>
    <circle cx="13" cy="13" r="8" fill="#ef4444" stroke="#ffffff" stroke-width="2.5"/>
    <circle cx="13" cy="13" r="3" fill="#ffffff"/>
  </svg>`;
}

/** Creates a Google Maps SVG icon that works without requiring a Cloud Map ID */
function svgIcon(svgString: string, sizePx: number): google.maps.Icon {
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svgString)}`,
    scaledSize: new google.maps.Size(sizePx, sizePx),
    anchor: new google.maps.Point(sizePx / 2, sizePx / 2),
  };
}

// ---------------------------------------------------------------------------
// InfoWindow HTML builders
// ---------------------------------------------------------------------------
function buildAmbulanceInfoHtml(amb: any, isSelected: boolean, isDark = false): string {
  const statusStyle = amb.status === 'AVAILABLE' ? 'color:#10b981' :
    amb.status === 'TRANSPORTING' ? 'color:#f43f5e' :
    amb.status === 'EN_ROUTE' ? 'color:#f59e0b' : (isDark ? 'color:#94a3b8' : 'color:#475569');

  const extraBg = isDark ? '#2a121d' : '#fdf2f8';
  const extraBorder = isDark ? '#4c1d32' : '#fbcfe8';
  const extraTitle = isDark ? '#f472b6' : '#831843';

  const extra = amb.status === 'TRANSPORTING'
    ? `<div style="background:${extraBg};border:1px solid ${extraBorder};border-radius:6px;padding:6px;font-size:10px;margin-top:4px">
        <div style="font-weight:700;color:${extraTitle}">Patient Transport Mission</div>
        <div>From: <strong>${amb.origin_name || 'Hospital Bay'}</strong></div>
        <div>To: <strong>${amb.destination_name || 'Receiving Hospital'}</strong></div>
        <div style="font-family:monospace;font-size:10px;color:${isDark ? '#fb7185' : '#9d174d'};margin-top:4px">
          Speed: ${amb.current_speed_kmh || 30} km/h &nbsp;|&nbsp; ETA: ~${amb.eta_minutes || 5}m
        </div>
      </div>`
    : `<div style="font-size:11px;color:${isDark ? '#94a3b8' : '#475569'}">Standby: <strong>${amb.station_name || 'Hospital Standby'}</strong></div>`;

  const textColor = isDark ? '#f1f5f9' : '#0f172a';
  const subtextColor = isDark ? '#cbd5e1' : '#374151';
  const borderCol = isDark ? '#334155' : '#e2e8f0';
  const badgeBg = isDark ? '#1e293b' : '#f1f5f9';

  return `<div style="font-family:sans-serif;min-width:240px;max-width:280px;font-size:12px;color:${textColor}">
    <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid ${borderCol};padding-bottom:4px;margin-bottom:4px">
      <strong style="${isSelected ? 'color:#38bdf8' : `color:${textColor}`};font-size:14px">${amb.ambulance_id}</strong>
      <span style="font-family:monospace;font-size:10px;background:${badgeBg};color:${textColor};padding:2px 6px;border-radius:4px">${amb.vehicle_number || 'MH-12'}</span>
    </div>
    ${getAmbulanceSvgIcon(amb.type)}
    ${isSelected ? `<div style="background:${isDark ? '#0c4a6e' : '#cffafe'};color:${isDark ? '#7dd3fc' : '#164e63'};font-size:10px;font-weight:700;padding:2px 6px;border-radius:4px;text-align:center;margin-bottom:4px">Active Dispatch Selection</div>` : ''}
    <div style="display:flex;justify-content:space-between;margin-bottom:4px;align-items:center">
      <span style="color:${isDark ? '#94a3b8' : '#475569'}">Unit: <strong style="color:${amb.type === 'NEWBORN' ? '#10b981' : amb.type === 'ALS' ? '#ef4444' : '#0284c7'}">${amb.type === 'NEWBORN' ? 'NEWBORN (NICU)' : amb.type}</strong></span>
      <span style="${statusStyle};font-size:10px;font-weight:700;text-transform:uppercase">${amb.status === 'TRANSPORTING' ? 'Transporting Patient' : amb.status}</span>
    </div>
    <div style="font-size:11px;color:${subtextColor}">Driver: <strong>${amb.driver_name || 'Assigned Crew'}</strong></div>
    ${extra}
  </div>`;
}

function buildHospitalInfoHtml(hosp: any, bedSummary: any, isDark = false): string {
  const textColor = isDark ? '#f1f5f9' : '#0f172a';
  const hospNameColor = isDark ? '#34d399' : '#065f46';
  const subtextColor = isDark ? '#94a3b8' : '#6b7280';
  const cardBg = isDark ? '#064e3b33' : '#ecfdf5';
  const cardBorder = isDark ? '#065f46' : '#a7f3d0';
  const cardInnerBg = isDark ? '#1e293b' : '#ffffff';
  const cardInnerBorder = isDark ? '#334155' : '#d1fae5';

  return `<div style="font-family:sans-serif;min-width:200px;font-size:12px;color:${textColor}">
    <div style="border-bottom:1px solid ${isDark ? '#334155' : '#d1fae5'};padding-bottom:6px;margin-bottom:6px">
      <strong style="color:${hospNameColor};font-size:13px;display:block">${hosp.name}</strong>
      <span style="font-size:10px;color:${subtextColor}">${hosp.locality || hosp.address}</span>
    </div>
    <div style="background:${cardBg};border:1px solid ${cardBorder};border-radius:6px;padding:6px;margin-bottom:6px">
      <div style="font-weight:700;color:${isDark ? '#6ee7b7' : '#064e3b'};font-size:11px;margin-bottom:4px">Emergency Bed Status</div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;text-align:center;font-family:monospace;font-size:11px">
        <div style="background:${cardInnerBg};border:1px solid ${cardInnerBorder};border-radius:4px;padding:4px">
          <div style="color:${subtextColor};font-size:9px">Total</div><strong style="color:${textColor}">${bedSummary.totalBeds}</strong>
        </div>
        <div style="background:${cardInnerBg};border:1px solid ${cardInnerBorder};border-radius:4px;padding:4px">
          <div style="color:${subtextColor};font-size:9px">Occupied</div><strong style="color:#f59e0b">${bedSummary.occupiedBeds}</strong>
        </div>
        <div style="background:${isDark ? '#064e3b' : '#d1fae5'};border:1px solid ${isDark ? '#059669' : '#6ee7b7'};border-radius:4px;padding:4px">
          <div style="color:${isDark ? '#a7f3d0' : '#065f46'};font-size:9px;font-weight:700">Available</div><strong style="color:${isDark ? '#a7f3d0' : '#065f46'}">${bedSummary.availableBeds}</strong>
        </div>
      </div>
      <div style="margin-top:6px;font-size:10px;color:${textColor}">ICU Available: <strong style="color:#38bdf8;font-family:monospace">${bedSummary.icuAvailable} / ${bedSummary.icuTotal}</strong></div>
    </div>
    <div style="font-size:11px;color:${textColor}">Helpline: <strong style="font-family:monospace">${hosp.phone}</strong></div>
    <div style="font-size:9px;color:${subtextColor};margin-top:4px;font-style:italic">* Demo data — not connected to hospital live systems</div>
  </div>`;
}

function buildEmergencyInfoHtml(emg: any, isDark = false): string {
  const textColor = isDark ? '#f1f5f9' : '#0f172a';
  const subtextColor = isDark ? '#94a3b8' : '#6b7280';
  const headerBorder = isDark ? '#450a0a' : '#fee2e2';
  const badgeBg = isDark ? '#7f1d1d' : '#fee2e2';
  const badgeText = isDark ? '#fecaca' : '#991b1b';

  return `<div style="font-family:sans-serif;min-width:185px;font-size:12px;color:${textColor}">
    <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid ${headerBorder};padding-bottom:4px;margin-bottom:4px;font-weight:700;color:#ef4444">
      <span>${emg.emergency_id}</span>
      <span style="font-size:10px;background:${badgeBg};color:${badgeText};padding:2px 6px;border-radius:4px;text-transform:uppercase">${emg.severity || 'CRITICAL'}</span>
    </div>
    <div>Patient: <strong>${emg.patient_name || 'Anonymous'}</strong></div>
    <div>Condition: ${emg.emergency_type}</div>
    <div>Status: <strong>${emg.status}</strong></div>
    <div style="font-size:10px;color:${subtextColor};margin-top:4px">${emg.address || ''}</div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Dark map style
// ---------------------------------------------------------------------------
const DARK_MAP_STYLE: google.maps.MapTypeStyle[] = [
  { elementType: 'geometry', stylers: [{ color: '#0a1628' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0a1628' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8899aa' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#162035' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#0d1a2e' }] },
  { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#9ca3af' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#1e3a5f' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#1e2d4a' }] },
  { featureType: 'road.highway', elementType: 'labels.text.fill', stylers: [{ color: '#f3f4f6' }] },
  { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#142240' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0c1f35' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#4f88c0' }] },
  { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#0d1f35' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#0b1e2e' }] },
  { featureType: 'poi.park', elementType: 'labels.text.fill', stylers: [{ color: '#2d6a4f' }] },
  { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#101c30' }] },
  { featureType: 'administrative', elementType: 'geometry', stylers: [{ color: '#2d4a6e' }] },
  { featureType: 'administrative.locality', elementType: 'labels.text.fill', stylers: [{ color: '#d1d5db' }] },
  { featureType: 'administrative.neighborhood', elementType: 'labels.text.fill', stylers: [{ color: '#6b7280' }] },
];

const LIGHT_MAP_STYLE: google.maps.MapTypeStyle[] = [
  { elementType: 'geometry', stylers: [{ color: '#f8fafc' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#ffffff' }, { weight: 3 }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#334155' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#e2e8f0' }] },
  { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#64748b' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#fef3c7' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#fde68a' }] },
  { featureType: 'road.highway', elementType: 'labels.text.fill', stylers: [{ color: '#78350f' }] },
  { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#c7d2fe' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#4338ca' }] },
  { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#f1f5f9' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#dcfce7' }] },
  { featureType: 'poi.park', elementType: 'labels.text.fill', stylers: [{ color: '#166534' }] },
  { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#e2e8f0' }] },
  { featureType: 'administrative', elementType: 'geometry', stylers: [{ color: '#cbd5e1' }] },
  { featureType: 'administrative.locality', elementType: 'labels.text.fill', stylers: [{ color: '#1e293b' }] },
  { featureType: 'administrative.neighborhood', elementType: 'labels.text.fill', stylers: [{ color: '#475569' }] },
];

// ---------------------------------------------------------------------------
// Main PuneMap component (Google Maps only)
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
  activeTransportRoutes: _activeTransportRoutes = [],
  selectedLocation = null,
  selectedAmbulanceId = null,
  onLocationSelect,
  onHospitalSelect,
  onAmbulanceSelect,
  height = '420px',
  isDraggableMarker = false,
  autoFitRouteTrigger,
  externalHeatmapEnabled,
  externalHeatmapHour,
  externalHeatmapData,
  heatmapMode = 'shortage',
  puneOnlyBounds = false,
  minimalUI = false,
}) => {
  const [mapReady, setMapReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { theme } = useTheme();

  // DOM container
  const containerRef = useRef<HTMLDivElement>(null);

  // Core Google Maps objects
  const mapRef = useRef<google.maps.Map | null>(null);
  const infoWindowRef = useRef<google.maps.InfoWindow | null>(null);

  // Marker registries (classic google.maps.Marker works reliably with or without a Map ID)
  const ambMarkersRef  = useRef<Map<string, google.maps.Marker>>(new Map());
  const hospMarkersRef = useRef<Map<string, google.maps.Marker>>(new Map());
  const emgMarkersRef  = useRef<Map<string, google.maps.Marker>>(new Map());
  const selMarkerRef   = useRef<google.maps.Marker | null>(null);

  // Polyline refs
  const baseRouteRef    = useRef<google.maps.Polyline | null>(null);
  const trafficLinesRef = useRef<google.maps.Polyline[]>([]);
  const trafficLayerRef = useRef<google.maps.TrafficLayer | null>(null);
  const [realtimeTrafficEnabled, setRealtimeTrafficEnabled] = useState(true);

  // Predictive Heatmap state
  const [internalHeatmapEnabled, setInternalHeatmapEnabled] = useState(false);
  const [internalHeatmapHour, setInternalHeatmapHour] = useState<number>(new Date().getHours());
  const [internalHeatmapData, setInternalHeatmapData] = useState<Array<{ node_id: string; name: string; lat: number; lng: number; probability: number }>>([]);
  
  const heatmapEnabled = externalHeatmapEnabled !== undefined ? externalHeatmapEnabled : internalHeatmapEnabled;
  const setHeatmapEnabled = setInternalHeatmapEnabled;
  const heatmapHour = externalHeatmapHour !== undefined ? externalHeatmapHour : internalHeatmapHour;
  const setHeatmapHour = setInternalHeatmapHour;
  const heatmapData = externalHeatmapData !== undefined && externalHeatmapData.length > 0 ? externalHeatmapData : internalHeatmapData;
  // const setHeatmapData = setInternalHeatmapData;

  const heatmapCirclesRef = useRef<google.maps.Circle[]>([]);
  const heatmapLayerRef = useRef<any>(null);
  const puneBoundaryRef = useRef<google.maps.Polygon | null>(null);

  // Misc refs
  const lastFitTriggerRef = useRef<any>(null);

  const isSelectedInside = selectedLocation
    ? isPointInPuneServiceArea(selectedLocation[0], selectedLocation[1])
    : true;

  // ---- Step 1: Load Google Maps API -----------------------------------------
  useEffect(() => {
    if (!hasValidKey) {
      setLoadError('NO_KEY');
      return;
    }
    loadMapsAPI()
      .then(() => setMapReady(true))
      .catch((err) => {
        console.error('[PuneMap] Google Maps load error:', err);
        setLoadError('LOAD_FAILED');
      });
  }, []);

  // ---- Step 2: Initialise map (once) ----------------------------------------
  useEffect(() => {
    if (!mapReady || !containerRef.current || mapRef.current) return;

    const mapOptions: google.maps.MapOptions = {
      center: { lat: center[0], lng: center[1] },
      zoom,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
      zoomControl: true,
      backgroundColor: '#0a1628',
      gestureHandling: 'greedy',
      clickableIcons: false,
      ...(puneOnlyBounds
        ? {
            minZoom: 11,
            maxZoom: 16,
            restriction: {
              latLngBounds: PUNE_BOUNDS,
              strictBounds: false,
            },
          }
        : {}),
    };

    // mapId and styles are mutually exclusive — only set one
    if (hasMapId) {
      mapOptions.mapId = GM_MAP_ID!.trim();
    } else {
      mapOptions.styles = theme === 'dark' ? DARK_MAP_STYLE : LIGHT_MAP_STYLE;
    }

    const map = new google.maps.Map(containerRef.current, mapOptions);

    mapRef.current = map;
    infoWindowRef.current = new google.maps.InfoWindow();

    // Enable Google Real-Time Traffic Layer
    const trafficLayer = new google.maps.TrafficLayer();
    trafficLayer.setMap(map);
    trafficLayerRef.current = trafficLayer;

    // Draw Pune Service Area boundary polygon when scoped to Pune
    if (puneOnlyBounds) {
      puneBoundaryRef.current = new google.maps.Polygon({
        paths: PUNE_SERVICE_AREA_POLYGON.map(([lat, lng]) => ({ lat, lng })),
        strokeColor: '#f97316',
        strokeOpacity: 0.7,
        strokeWeight: 2,
        fillColor: '#f97316',
        fillOpacity: 0.03,
        clickable: false,
        map,
      });
    }

    // Click on map blank area → location picker
    map.addListener('click', async (e: google.maps.MapMouseEvent) => {
      if (!onLocationSelect || !e.latLng) return;
      const lat = e.latLng.lat();
      const lng = e.latLng.lng();
      onLocationSelect(lat, lng);
      try {
        const geo = await reverseGeocodePune(lat, lng);
        onLocationSelect(lat, lng, geo.address);
      } catch (_) {}
    });
  }, [mapReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // Dynamically toggle real-time traffic layer
  useEffect(() => {
    if (!trafficLayerRef.current) return;
    trafficLayerRef.current.setMap(realtimeTrafficEnabled && mapRef.current ? mapRef.current : null);
  }, [realtimeTrafficEnabled]);

  // ---- Heatmap: fetch data from backend -------------------------------------
  useEffect(() => {
    if (!heatmapEnabled) {
      heatmapCirclesRef.current.forEach((c) => c.setMap(null));
      heatmapCirclesRef.current = [];
      return;
    }
    if (externalHeatmapData && externalHeatmapData.length > 0) return;

    const token = localStorage.getItem('resqgrid_token') || '';
    api.getHeatmap(token, heatmapHour)
      .then((res: any) => {
        const list = res?.data || (Array.isArray(res) ? res : []);
        if (list && list.length > 0) {
          setInternalHeatmapData(list);
        } else {
          setInternalHeatmapData(computePuneHeatmapDemand(ambulances, emergencies, heatmapHour).all_areas);
        }
      })
      .catch(() => {
        // Fallback to real-time Pune sector calculation when using C++ backend
        setInternalHeatmapData(computePuneHeatmapDemand(ambulances, emergencies, heatmapHour).all_areas);
      });
  }, [heatmapEnabled, heatmapHour, externalHeatmapData, ambulances, emergencies]);

  // ---- Heatmap: render/clear native Google HeatmapLayer + Pune sector circles --
  useEffect(() => {
    // Clear existing circles & heatmap layer
    heatmapCirclesRef.current.forEach((c) => c.setMap(null));
    heatmapCirclesRef.current = [];
    if (heatmapLayerRef.current) {
      heatmapLayerRef.current.setMap(null);
      heatmapLayerRef.current = null;
    }

    if (!heatmapEnabled || !mapRef.current) return;

    // Strictly restrict heatmap data to Pune Metropolitan Area
    const puneSectors = heatmapData.filter((e) => isInsidePuneBounds(Number(e.lat), Number(e.lng)));
    const puneAmbs = ambulances.filter((a) =>
      isInsidePuneBounds(Number(a.current_lat), Number(a.current_lng))
    );

    if (puneSectors.length === 0 && puneAmbs.length === 0) return;

    // 1. Native Google Maps HeatmapLayer directly on the map
    const HeatmapLayerCtor = (google.maps.visualization as any)?.HeatmapLayer;
    if (HeatmapLayerCtor) {
      const heatPoints: any[] = [];

      if (heatmapMode === 'density') {
        // Show where ambulances are MORE concentrated (Green/Cyan/Yellow hotspots)
        for (const amb of puneAmbs) {
          const weight = amb.status === 'AVAILABLE' ? 3.5 : 1.5;
          heatPoints.push({
            location: new google.maps.LatLng(Number(amb.current_lat), Number(amb.current_lng)),
            weight,
          });
        }
      } else {
        // 'shortage' mode: Highlight Pune areas where ambulances are LOW / NEEDED
        for (const sec of puneSectors) {
          const deficit = Number(sec.deficit_count ?? 0);
          const risk = Number(sec.probability ?? sec.incident_risk ?? 0.5);
          const weight = deficit > 0 ? 2.5 + deficit * 2.5 : Math.max(0.4, risk * 1.5);
          heatPoints.push({
            location: new google.maps.LatLng(sec.lat, sec.lng),
            weight,
          });
        }
      }

      if (heatPoints.length > 0) {
        const gradient =
          heatmapMode === 'density'
            ? [
                'rgba(0, 255, 170, 0)',
                'rgba(16, 185, 129, 0.55)',
                'rgba(6, 182, 212, 0.75)',
                'rgba(56, 189, 248, 0.9)',
                'rgba(250, 204, 21, 1)',
              ]
            : [
                'rgba(16, 185, 129, 0)',
                'rgba(16, 185, 129, 0.45)',
                'rgba(245, 158, 11, 0.7)',
                'rgba(249, 115, 22, 0.85)',
                'rgba(239, 68, 68, 1)',
              ];

        heatmapLayerRef.current = new HeatmapLayerCtor({
          data: heatPoints,
          map: mapRef.current,
          radius: heatmapMode === 'density' ? 42 : 55,
          opacity: 0.78,
          dissipating: true,
          gradient,
        });
      }
    }

    // 2. Interactive Pune sector rings (clickable for exact ambulance count & shortage)
    puneSectors.forEach((entry) => {
      const avail = entry.available_ambulances ?? 0;
      const req = entry.required_ambulances ?? 2;
      const deficit = entry.deficit_count ?? Math.max(0, req - avail);
      const prob = entry.probability || entry.incident_risk || 0.5;

      let fillColor = '#10b981'; // Green = Adequate / More ambulances
      let strokeColor = '#059669';
      let radius = 950;
      let fillOpacity = 0.18;

      if (heatmapMode === 'density') {
        if (avail >= 4) {
          fillColor = '#10b981'; // High fleet density
          strokeColor = '#34d399';
          radius = 1200;
          fillOpacity = 0.28;
        } else if (avail >= 2) {
          fillColor = '#06b6d4'; // Moderate fleet density
          strokeColor = '#22d3ee';
          radius = 1000;
          fillOpacity = 0.2;
        } else {
          fillColor = '#ef4444'; // Low ambulance count!
          strokeColor = '#f87171';
          radius = 1350;
          fillOpacity = 0.3;
        }
      } else {
        if (deficit > 0) {
          fillColor = '#ef4444'; // Red = Low Ambulances / Shortage
          strokeColor = '#f87171';
          radius = 1400;
          fillOpacity = 0.26;
        } else if (avail <= req) {
          fillColor = '#f59e0b'; // Amber = Low Buffer
          strokeColor = '#fbbf24';
          radius = 1100;
          fillOpacity = 0.2;
        } else {
          fillColor = '#10b981'; // Green = High Coverage (More ambulances)
          strokeColor = '#34d399';
          radius = 950;
          fillOpacity = 0.16;
        }
      }

      const circle = new google.maps.Circle({
        map: mapRef.current!,
        center: { lat: entry.lat, lng: entry.lng },
        radius,
        fillColor,
        fillOpacity,
        strokeColor,
        strokeOpacity: 0.85,
        strokeWeight: 2,
        clickable: true,
        zIndex: 2,
      });

      circle.addListener('click', () => {
        if (!infoWindowRef.current) infoWindowRef.current = new google.maps.InfoWindow();
        const statusLabel =
          deficit > 0
            ? `LOW AMBULANCES — ${deficit} NEEDED`
            : avail > req
            ? `HIGH COVERAGE (+${avail - req} surplus)`
            : 'BALANCED BUFFER';
        const statusColor = deficit > 0 ? '#dc2626' : avail > req ? '#059669' : '#d97706';

        const contentStr = `
          <div style="font-family: monospace; padding: 6px; color: #0f172a; min-width: 210px;">
            <div style="font-weight: bold; font-size: 12px; color: ${statusColor}; text-transform: uppercase;">${entry.name} (${entry.node_id})</div>
            <div style="font-size: 11px; margin-top: 4px;">Available Nearby: <strong style="color:${avail === 0 ? '#dc2626' : '#059669'}">${avail} units</strong></div>
            <div style="font-size: 11px;">Required for Hour: <strong>${req} units</strong></div>
            <div style="font-size: 11px;">Incident Risk: <strong>${Math.round(prob * 100)}%</strong></div>
            <div style="font-size: 11px; margin-top: 4px; color: ${statusColor}; font-weight: bold;">${statusLabel}</div>
          </div>
        `;
        infoWindowRef.current.setContent(contentStr);
        infoWindowRef.current.setPosition({ lat: entry.lat, lng: entry.lng });
        infoWindowRef.current.open(mapRef.current);
      });

      heatmapCirclesRef.current.push(circle);
    });

    return () => {
      heatmapCirclesRef.current.forEach((c) => c.setMap(null));
      heatmapCirclesRef.current = [];
      if (heatmapLayerRef.current) {
        heatmapLayerRef.current.setMap(null);
        heatmapLayerRef.current = null;
      }
    };
  }, [heatmapEnabled, heatmapData, heatmapMode, ambulances]);

  // Dynamically update map style when theme changes
  useEffect(() => {

    if (!mapRef.current || hasMapId) return;
    mapRef.current.setOptions({
      styles: theme === 'dark' ? DARK_MAP_STYLE : LIGHT_MAP_STYLE,
      backgroundColor: theme === 'dark' ? '#0a1628' : '#f8fafc',
    });
  }, [theme]);

  // ---- Step 3: Ambulance markers --------------------------------------------
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const map = mapRef.current;
    const infoWindow = infoWindowRef.current!;

    const currentIds = new Set<string>();

    for (const amb of ambulances) {
      const id: string = amb.ambulance_id || amb.id;
      if (!id || !Number.isFinite(amb.current_lat) || !Number.isFinite(amb.current_lng)) continue;
      currentIds.add(id);

      const isSelected = id === selectedAmbulanceId;
      const color = ambulanceColor(amb, isSelected);
      const size  = ambulanceSize(amb, isSelected);
      const pulse = amb.status === 'TRANSPORTING' || amb.status === 'EN_ROUTE';
      const pos   = { lat: amb.current_lat, lng: amb.current_lng };
      const dim   = size * 2 + 6;
      const icon  = svgIcon(makeCircleSvg(color, size, pulse), dim);

      if (ambMarkersRef.current.has(id)) {
        // Update in-place
        const m = ambMarkersRef.current.get(id)!;
        m.setPosition(pos);
        m.setIcon(icon);
        m.setZIndex(isSelected ? 1000 : amb.status === 'TRANSPORTING' ? 500 : 100);
      } else {
        // Create new marker
        const m = new google.maps.Marker({
          position: pos,
          map,
          icon,
          title: id,
          zIndex: isSelected ? 1000 : amb.status === 'TRANSPORTING' ? 500 : 100,
        });

        m.addListener('click', () => {
          infoWindow.setContent(buildAmbulanceInfoHtml(amb, isSelected, theme === 'dark'));
          infoWindow.open(map, m);
          if (onAmbulanceSelect) onAmbulanceSelect(amb);
        });

        ambMarkersRef.current.set(id, m);
      }
    }

    // Remove stale markers
    for (const [id, m] of ambMarkersRef.current) {
      if (!currentIds.has(id)) {
        m.setMap(null);
        ambMarkersRef.current.delete(id);
      }
    }

    // Refresh click listeners with fresh amb data
    for (const amb of ambulances) {
      const id: string = amb.ambulance_id || amb.id;
      const m = ambMarkersRef.current.get(id);
      if (!m) continue;
      const isSelected = id === selectedAmbulanceId;
      google.maps.event.clearListeners(m, 'click');
      m.addListener('click', () => {
        infoWindow.setContent(buildAmbulanceInfoHtml(amb, isSelected, theme === 'dark'));
        infoWindow.open(map, m);
        if (onAmbulanceSelect) onAmbulanceSelect(amb);
      });
    }
  }, [mapReady, ambulances, selectedAmbulanceId, onAmbulanceSelect]);

  // ---- Step 4: Hospital markers (static) ------------------------------------
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const map = mapRef.current;
    const infoWindow = infoWindowRef.current!;

    const currentIds = new Set<string>();

    for (const hosp of hospitals) {
      const id: string = hosp.hospital_id || hosp.id;
      currentIds.add(id);
      if (hospMarkersRef.current.has(id)) continue;

      if (!Number.isFinite(hosp.latitude) || !Number.isFinite(hosp.longitude)) continue;

      const m = new google.maps.Marker({
        position: { lat: hosp.latitude, lng: hosp.longitude },
        map,
        icon: svgIcon(makeHospitalSvg(), 22),
        title: hosp.name,
        zIndex: 200,
      });

      m.addListener('click', () => {
        const bedSummary = getHospitalBedSummary(hosp);
        infoWindow.setContent(buildHospitalInfoHtml(hosp, bedSummary, theme === 'dark'));
        infoWindow.open(map, m);
        if (onHospitalSelect) onHospitalSelect(hosp);
      });

      hospMarkersRef.current.set(id, m);
    }

    for (const [id, m] of hospMarkersRef.current) {
      if (!currentIds.has(id)) {
        m.setMap(null);
        hospMarkersRef.current.delete(id);
      }
    }
  }, [mapReady, hospitals, onHospitalSelect]);

  // ---- Step 5: Emergency markers -------------------------------------------
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const map = mapRef.current;
    const infoWindow = infoWindowRef.current!;

    const currentIds = new Set<string>();

    for (const emg of emergencies) {
      const id: string = emg.emergency_id || emg.id;
      if (!id || !Number.isFinite(emg.latitude) || !Number.isFinite(emg.longitude)) continue;
      currentIds.add(id);

      if (emgMarkersRef.current.has(id)) {
        emgMarkersRef.current.get(id)!.setPosition({ lat: emg.latitude, lng: emg.longitude });
        continue;
      }

      const m = new google.maps.Marker({
        position: { lat: emg.latitude, lng: emg.longitude },
        map,
        icon: svgIcon(makeEmergencySvg(), 24),
        title: id,
        zIndex: 800,
      });

      m.addListener('click', () => {
        infoWindow.setContent(buildEmergencyInfoHtml(emg, theme === 'dark'));
        infoWindow.open(map, m);
      });

      emgMarkersRef.current.set(id, m);
    }

    for (const [id, m] of emgMarkersRef.current) {
      if (!currentIds.has(id)) {
        m.setMap(null);
        emgMarkersRef.current.delete(id);
      }
    }
  }, [mapReady, emergencies]);

  // ---- Step 6: Selected pickup marker --------------------------------------
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const map = mapRef.current;
    const infoWindow = infoWindowRef.current!;

    if (!selectedLocation) {
      if (selMarkerRef.current) {
        selMarkerRef.current.setMap(null);
        selMarkerRef.current = null;
      }
      return;
    }

    const pos = { lat: selectedLocation[0], lng: selectedLocation[1] };

    if (selMarkerRef.current) {
      selMarkerRef.current.setPosition(pos);
    } else {
      const m = new google.maps.Marker({
        position: pos,
        map,
        icon: svgIcon(makeSelectedLocationSvg(), 26),
        title: 'Patient Pickup',
        zIndex: 900,
        draggable: isDraggableMarker,
      });

      m.addListener('click', () => {
        const isDark = theme === 'dark';
        const html = `<div style="font-family:sans-serif;font-size:12px;color:${isDark ? '#f1f5f9' : '#0f172a'}">
          <strong style="color:#dc2626;font-size:13px;display:block;margin-bottom:4px">Pickup Location Pin</strong>
          <div style="color:${isDark ? '#94a3b8' : '#475569'}">${isDraggableMarker ? 'Drag marker to adjust exact pickup gate.' : 'Current incident location.'}</div>
          <div style="font-family:monospace;font-size:11px;color:${isDark ? '#cbd5e1' : '#6b7280'};margin-top:4px">${selectedLocation[0].toFixed(5)}, ${selectedLocation[1].toFixed(5)}</div>
          <div style="font-weight:700;margin-top:4px;color:#10b981">✓ Verified Dispatch Location</div>
        </div>`;
        infoWindow.setContent(html);
        infoWindow.open(map, m);
      });

      if (isDraggableMarker) {
        m.addListener('dragend', async () => {
          const newPos = m.getPosition();
          if (!newPos || !onLocationSelect) return;
          const lat = newPos.lat();
          const lng = newPos.lng();
          onLocationSelect(lat, lng);
          try {
            const geo = await reverseGeocodePune(lat, lng);
            onLocationSelect(lat, lng, geo.address);
          } catch (_) {}
        });
      }

      selMarkerRef.current = m;
    }
  }, [mapReady, selectedLocation, isDraggableMarker, isSelectedInside, onLocationSelect]);

  // ---- Step 7: Route polylines ---------------------------------------------
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const map = mapRef.current;

    const basePath = roadGeometry.map(([lat, lng]) => ({ lat, lng }));
    const hasBase    = basePath.length > 1;
    const hasTraffic = trafficSegments && trafficSegments.length > 0;

    if (hasBase) {
      if (!baseRouteRef.current) {
        baseRouteRef.current = new google.maps.Polyline({
          map,
          geodesic: true,
          strokeColor: '#3b82f6',
          strokeOpacity: hasTraffic ? 0.35 : 0.92,
          strokeWeight: 5,
          zIndex: 10,
        });
      }
      baseRouteRef.current.setPath(basePath);
      baseRouteRef.current.setOptions({ strokeOpacity: hasTraffic ? 0.35 : 0.92, map });
    } else if (baseRouteRef.current) {
      baseRouteRef.current.setMap(null);
      baseRouteRef.current = null;
    }

    // Traffic overlay segments
    while (trafficLinesRef.current.length > (hasTraffic ? trafficSegments.length : 0)) {
      trafficLinesRef.current.pop()?.setMap(null);
    }

    if (hasTraffic) {
      trafficSegments.forEach((seg, i) => {
        const segPath = seg.coordinates.map(([lat, lng]) => ({ lat, lng }));
        if (trafficLinesRef.current[i]) {
          trafficLinesRef.current[i].setPath(segPath);
          trafficLinesRef.current[i].setOptions({ strokeColor: seg.color, map });
        } else {
          trafficLinesRef.current.push(new google.maps.Polyline({
            map,
            path: segPath,
            geodesic: true,
            strokeColor: seg.color,
            strokeOpacity: 0.95,
            strokeWeight: 6,
            zIndex: 11,
          }));
        }
      });
    }

    // Dijkstra fallback lines (from routePath) when no road geometry
    if (routePath.length > 1 && !hasBase) {
      const fallbackPath = routePath.map(n => ({ lat: n.lat, lng: n.lng }));
      if (!baseRouteRef.current) {
        baseRouteRef.current = new google.maps.Polyline({
          map,
          path: fallbackPath,
          geodesic: true,
          strokeColor: '#dc2626',
          strokeOpacity: 0.7,
          strokeWeight: 3,
          zIndex: 9,
        });
      } else {
        baseRouteRef.current.setPath(fallbackPath);
        baseRouteRef.current.setOptions({ strokeColor: '#dc2626', strokeOpacity: 0.7, strokeWeight: 3, map });
      }
    }
  }, [mapReady, roadGeometry, trafficSegments, routePath]);

  // ---- Step 8: Auto-fit bounds on route trigger ----------------------------
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    if (autoFitRouteTrigger === undefined || autoFitRouteTrigger === lastFitTriggerRef.current) return;
    lastFitTriggerRef.current = autoFitRouteTrigger;

    const points = roadGeometry.length > 1 ? roadGeometry : null;
    if (!points) return;

    const bounds = new google.maps.LatLngBounds();
    points.forEach(([lat, lng]) => bounds.extend({ lat, lng }));
    mapRef.current.fitBounds(bounds, 60);
  }, [mapReady, autoFitRouteTrigger, roadGeometry]);

  // ---- Cleanup on unmount --------------------------------------------------
  useEffect(() => {
    return () => {
      for (const m of ambMarkersRef.current.values())  m.setMap(null);
      for (const m of hospMarkersRef.current.values()) m.setMap(null);
      for (const m of emgMarkersRef.current.values())  m.setMap(null);
      if (selMarkerRef.current) selMarkerRef.current.setMap(null);
      heatmapLayerRef.current?.setMap(null);
      puneBoundaryRef.current?.setMap(null);
      baseRouteRef.current?.setMap(null);
      trafficLinesRef.current.forEach(l => l.setMap(null));
      ambMarkersRef.current.clear();
      hospMarkersRef.current.clear();
      emgMarkersRef.current.clear();
    };
  }, []);

  // ---- Fit route button handler --------------------------------------------
  const handleFitRoute = useCallback(() => {
    if (!mapRef.current || roadGeometry.length < 2) return;
    const bounds = new google.maps.LatLngBounds();
    roadGeometry.forEach(([lat, lng]) => bounds.extend({ lat, lng }));
    mapRef.current.fitBounds(bounds, 60);
  }, [roadGeometry]);

  // ---- No-key error state --------------------------------------------------
  if (loadError === 'NO_KEY') {
    return (
      <div
        style={{ height, width: '100%' }}
        className="bg-resq-950 border border-resq-700 flex flex-col items-center justify-center gap-4 text-center px-6"
      >
        <AlertTriangle className="w-10 h-10 text-ops-amber" />
        <div>
          <p className="text-ops-amber font-display font-bold text-sm tracking-widest uppercase mb-1">Google Maps API Key Required</p>
          <p className="text-resq-400 text-xs max-w-sm">
            Add your key to <code className="text-ops-cyan bg-resq-800 px-1 py-0.5 rounded text-[11px]">frontend/.env</code>:
          </p>
          <pre className="mt-2 text-[11px] font-mono text-ops-cyan bg-resq-900 border border-resq-700 px-3 py-2 rounded text-left">
            VITE_GOOGLE_MAPS_API_KEY=your_key_here{'\n'}
            VITE_GOOGLE_MAPS_MAP_ID=your_map_id_here
          </pre>
          <p className="text-resq-500 text-[11px] mt-2">
            Enable: Maps JS API · Places API · Geocoding API · Directions API<br/>
            Create a Map ID at: console.cloud.google.com → Maps &amp; Earth
          </p>
        </div>
      </div>
    );
  }

  if (loadError === 'LOAD_FAILED') {
    return (
      <div style={{ height, width: '100%' }} className="bg-resq-950 flex items-center justify-center">
        <div className="text-center">
          <AlertTriangle className="w-8 h-8 text-ops-red mx-auto mb-2" />
          <p className="text-ops-red text-sm font-semibold">Failed to load Google Maps</p>
          <p className="text-resq-400 text-xs mt-1">Check API key, billing, and network connection.</p>
        </div>
      </div>
    );
  }

  // ---- Render --------------------------------------------------------------
  return (
    <div
      style={{ height, width: '100%', overflow: 'hidden' }}
      className="rg-map-shell relative bg-resq-950 flex flex-col"
    >
      {/* Map container */}
      <div
        ref={containerRef}
        style={{
          height: '100%',
          width: '100%',
          display: mapReady ? 'block' : 'none',
        }}
      />

      {/* Loading state */}
      {!mapReady && !loadError && (
        <div className="flex-1 flex items-center justify-center text-slate-400 text-sm gap-3">
          <svg className="animate-spin w-5 h-5 text-ops-cyan" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"/>
          </svg>
          <span className="font-display tracking-widest uppercase text-xs text-resq-400">Loading Google Maps…</span>
        </div>
      )}

      {/* Engine badge */}
      {mapReady && !minimalUI && (
        <div className="absolute top-2 right-2 z-[1000] pointer-events-none">
          <div className="bg-resq-900/95 px-2.5 py-1 border border-resq-650 text-[10px] flex items-center gap-1.5 font-display tracking-widest uppercase">
            <span className="w-2 h-2 bg-ops-cyan" />
            <span className="font-semibold text-white">Google Maps API</span>
          </div>
        </div>
      )}

      {/* Fit Route & Real-Time Traffic Toggle */}
      {mapReady && !minimalUI && (
        <div className="absolute top-10 right-2 z-[1000] flex flex-col gap-1.5 items-end">
          {roadGeometry.length > 1 && (
            <button
              onClick={handleFitRoute}
              className="bg-resq-900 hover:bg-resq-800 text-white text-xs font-display tracking-widest uppercase px-3 py-1.5 border border-resq-650 flex items-center gap-1.5 cursor-pointer shadow-lg"
              title="Fit view to current road route"
            >
              <Maximize2 className="w-3.5 h-3.5 text-ops-cyan" />
              <span>Fit Route</span>
            </button>
          )}

          <button
            onClick={() => setRealtimeTrafficEnabled(!realtimeTrafficEnabled)}
            className={`text-xs font-display tracking-widest uppercase px-3 py-1.5 border flex items-center gap-1.5 cursor-pointer shadow-lg transition-colors ${
              realtimeTrafficEnabled
                ? 'bg-emerald-950/90 text-emerald-300 border-emerald-500/60 hover:bg-emerald-900'
                : 'bg-resq-900/90 text-resq-400 border-resq-700 hover:bg-resq-800'
            }`}
            title="Toggle Live Google Real-Time Traffic Overlay"
          >
            <span className={`w-2 h-2 rounded-full ${realtimeTrafficEnabled ? 'bg-emerald-400 animate-pulse' : 'bg-resq-500'}`} />
            <span>{realtimeTrafficEnabled ? 'Live Traffic: ON' : 'Live Traffic: OFF'}</span>
          </button>

          {/* Predictive Heatmap Toggle */}
          <button
            onClick={() => setHeatmapEnabled(!heatmapEnabled)}
            className={`text-xs font-display tracking-widest uppercase px-3 py-1.5 border flex items-center gap-1.5 cursor-pointer shadow-lg transition-colors ${
              heatmapEnabled
                ? 'bg-orange-950/90 text-orange-300 border-orange-500/60 hover:bg-orange-900'
                : 'bg-resq-900/90 text-resq-400 border-resq-700 hover:bg-resq-800'
            }`}
            title="Toggle Predictive Incident Heatmap"
          >
            <span className={`w-2 h-2 rounded-full ${heatmapEnabled ? 'bg-orange-400 animate-pulse' : 'bg-resq-500'}`} />
            <span>{heatmapEnabled ? 'Heatmap: ON' : 'Heatmap: OFF'}</span>
          </button>
          {heatmapEnabled && (
            <div className="flex items-center gap-1.5 bg-resq-900/90 border border-orange-500/40 px-2 py-1 shadow-lg">
              <span className="text-[9px] text-orange-300 font-display uppercase tracking-widest">Hour</span>
              <input
                type="range" min={0} max={23} value={heatmapHour}
                onChange={(e) => setHeatmapHour(Number(e.target.value))}
                className="w-20 accent-orange-400"
                title={`Heatmap hour: ${heatmapHour}:00`}
              />
              <span className="text-[9px] text-orange-200 font-mono w-8">{String(heatmapHour).padStart(2,'0')}:00</span>
            </div>
          )}
        </div>
      )}

      {/* Fleet & Traffic Legend */}
      {mapReady && !minimalUI && (
        <div className="absolute bottom-2 left-2 bg-resq-900/95 p-2.5 border border-resq-650 text-[10px] z-[1000] space-y-1.5 max-w-xs">
          <div className="font-display tracking-widest uppercase font-semibold text-resq-200 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-ops-cyan" />
              <span>Fleet &amp; traffic legend</span>
            </div>
            <span className="text-[9px] text-resq-400 font-mono">70+ Fleet</span>
          </div>
          <div className="grid grid-cols-2 gap-1 py-1 border-y border-resq-750 text-[10px]">
            <div className="flex items-center gap-1.5 text-resq-300"><span className="w-2.5 h-2.5 bg-sky-500" /><span className="text-sky-300 font-semibold text-[9px]">BLS Unit</span></div>
            <div className="flex items-center gap-1.5 text-resq-300"><span className="w-2.5 h-2.5 bg-red-500" /><span className="text-red-300 font-semibold text-[9px]">ALS Unit</span></div>
            <div className="flex items-center gap-1.5 text-resq-300"><span className="w-2.5 h-2.5 bg-emerald-500" /><span className="text-emerald-300 font-semibold text-[9px]">Newborn NICU</span></div>
            <div className="flex items-center gap-1.5 text-resq-300"><span className="w-2.5 h-2.5 bg-cyan-400" /><span className="text-cyan-300 font-semibold text-[9px]">Selected Unit</span></div>
          </div>
          {heatmapEnabled && (
            <div className="pt-1 border-t border-resq-750 mt-1">
              <div className="text-[9px] text-orange-300 font-display uppercase tracking-widest mb-1">Incident Risk ({String(heatmapHour).padStart(2,'0')}:00)</div>
              <div className="flex items-center gap-2 text-[9px]">
                <span className="flex items-center gap-1 text-green-400"><span className="w-2 h-2 bg-green-600 rounded-full" /> Low</span>
                <span className="flex items-center gap-1 text-amber-400"><span className="w-2 h-2 bg-amber-500 rounded-full" /> Med</span>
                <span className="flex items-center gap-1 text-red-400"><span className="w-2 h-2 bg-red-600 rounded-full" /> High</span>
              </div>
            </div>
          )}
          <div className="flex items-center justify-between pt-0.5 text-[9px]">
            <span className="text-resq-400">Traffic:</span>
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1 text-emerald-400 font-semibold"><span className="w-2 h-2 bg-emerald-500" /> Low</span>
              <span className="flex items-center gap-1 text-amber-400 font-semibold"><span className="w-2 h-2 bg-amber-500" /> Mod</span>
              <span className="flex items-center gap-1 text-rose-400 font-semibold"><span className="w-2 h-2 bg-rose-500" /> Heavy</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
