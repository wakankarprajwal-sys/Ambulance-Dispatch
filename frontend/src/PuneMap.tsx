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
import { Maximize2, AlertTriangle } from 'lucide-react';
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

export function preloadMapsAPI(): void {
  if (!hasValidKey) return;
  void loadMapsAPI().catch(() => {});
}

function loadMapsAPI(): Promise<void> {
  if (mapsReadyPromise) return mapsReadyPromise;
  mapsReadyPromise = (async () => {
    if (!mapsInitialised) {
      setOptions({ key: GM_API_KEY!, v: 'weekly', libraries: ['places'] });
      mapsInitialised = true;
    }
    await importLibrary('maps');
    // Load places in background so it never blocks map display
    void importLibrary('places').catch(() => {});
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

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 280" style="width:100%;height:112px;border-radius:10px;margin:6px 0;display:block;box-shadow:0 4px 14px rgba(0,0,0,0.28)">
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
    <!-- Subtle horizon glow & road -->
    <ellipse cx="250" cy="222" rx="195" ry="12" fill="rgba(0,0,0,0.45)"/>
    <line x1="36" y1="226" x2="464" y2="226" stroke="rgba(255,255,255,0.18)" stroke-width="2" stroke-dasharray="18,12"/>
    <!-- Roof lightbar -->
    <rect x="275" y="72" width="26" height="14" rx="4" fill="${sirenLeft}"/>
    <rect x="301" y="72" width="22" height="14" rx="4" fill="${sirenRight}"/>
    <rect x="272" y="84" width="54" height="5" rx="2" fill="#334155"/>
    <circle cx="288" cy="76" r="14" fill="${sirenLeft}" opacity="0.22"/>
    <circle cx="312" cy="76" r="14" fill="${sirenRight}" opacity="0.22"/>
    <!-- Rear beacon -->
    <rect x="82" y="83" width="16" height="9" rx="3" fill="${sirenLeft}"/>
    <!-- Main body & cab -->
    <path d="M 74 202 L 74 102 Q 74 88 90 88 L 314 88 Q 326 88 334 98 L 372 138 L 418 148 Q 434 152 434 170 L 434 198 Q 434 206 424 206 L 84 206 Q 74 206 74 202 Z" fill="url(#body-${type})"/>
    <!-- Accent side stripe -->
    <rect x="74" y="156" width="360" height="26" fill="${accent}"/>
    <rect x="74" y="182" width="360" height="5" fill="${accentDark}"/>
    ${ecgLine}
    <!-- Cab windshield & window -->
    <path d="M 320 99 L 362 136 L 320 136 Z" fill="#0f172a"/>
    <path d="M 325 106 L 349 128 L 325 128 Z" fill="#38bdf8" opacity="0.32"/>
    <path d="M 304 102 L 315 102 L 315 136 L 304 136 Z" fill="#1e293b"/>
    <!-- Side mirror & door seam -->
    <line x1="296" y1="88" x2="296" y2="205" stroke="#94a3b8" stroke-width="1.5"/>
    <rect x="303" y="144" width="14" height="3.5" rx="1.5" fill="#475569"/>
    <!-- Rear bumper, headlight & taillight -->
    <rect x="68" y="188" width="10" height="16" rx="3" fill="#475569"/>
    <rect x="74" y="160" width="7" height="16" rx="2" fill="#fb7185"/>
    <rect x="424" y="164" width="10" height="14" rx="3" fill="#fef08a"/>
    <polygon points="434,166 472,158 472,188 434,176" fill="#fef08a" opacity="0.16"/>
    <!-- Medical Cross Emblem -->
    <g transform="translate(118, 121)">
      <circle cx="0" cy="0" r="22" fill="#ffffff" stroke="${accent}" stroke-width="3"/>
      <rect x="-5" y="-13" width="10" height="26" rx="2" fill="${accent}"/>
      <rect x="-13" y="-5" width="26" height="10" rx="2" fill="${accent}"/>
    </g>
    <!-- Labels -->
    <text x="152" y="128" font-family="sans-serif" font-size="18" font-weight="900" fill="${accentDark}" letter-spacing="0.8">${title}</text>
    <text x="218" y="174" font-family="sans-serif" font-size="11.5" font-weight="800" fill="#ffffff" letter-spacing="0.6">${subtitle}</text>
    <!-- Wheels -->
    <g transform="translate(148, 206)">
      <circle r="27" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <circle r="15" fill="#e2e8f0"/>
      <circle r="8" fill="#64748b"/>
      <circle r="3" fill="#0f172a"/>
    </g>
    <g transform="translate(362, 206)">
      <circle r="27" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <circle r="15" fill="#e2e8f0"/>
      <circle r="8" fill="#64748b"/>
      <circle r="3" fill="#0f172a"/>
    </g>
    <!-- Wheel arch highlights -->
    <path d="M 118 206 A 30 30 0 0 1 178 206" fill="none" stroke="#334155" stroke-width="3"/>
    <path d="M 332 206 A 30 30 0 0 1 392 206" fill="none" stroke="#334155" stroke-width="3"/>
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

// ---------------------------------------------------------------------------
// SVG helpers for marker content
// ---------------------------------------------------------------------------
function makeAmbulanceMarkerSvg(color: string, dim: number, pulse: boolean, isSelected: boolean): string {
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
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${dim}" height="${dim}" viewBox="0 0 ${dim} ${dim}">
    ${pulseEl}
    <circle cx="${c}" cy="${c + 1}" r="${r + 0.5}" fill="rgba(0,0,0,0.42)"/>
    <circle cx="${c}" cy="${c}" r="${r}" fill="${color}" stroke="${ringStroke}" stroke-width="${ringWidth}"/>
    <g transform="translate(${c}, ${c + 0.5}) scale(${scale.toFixed(3)}) translate(-14, -14)">
      <!-- Roof siren -->
      <rect x="13" y="4.5" width="4" height="2.4" rx="1" fill="#fef08a"/>
      <!-- Ambulance van body -->
      <path d="M 3 19 L 3 9 Q 3 7.2 5 7.2 L 17.5 7.2 L 21.8 11.4 L 24.4 12.2 Q 25.5 12.7 25.5 14.3 L 25.5 19 Z" fill="#ffffff"/>
      <!-- Windshield -->
      <path d="M 18.2 8.9 L 21.2 11.8 L 18.2 11.8 Z" fill="#0f172a"/>
      <!-- Medical cross -->
      <rect x="9.3" y="9.8" width="2.4" height="6.8" rx="0.6" fill="${color}"/>
      <rect x="7.1" y="12" width="6.8" height="2.4" rx="0.6" fill="${color}"/>
      <!-- Wheels -->
      <circle cx="8.2" cy="19.3" r="2.7" fill="#0f172a" stroke="#e2e8f0" stroke-width="0.9"/>
      <circle cx="20.4" cy="19.3" r="2.7" fill="#0f172a" stroke="#e2e8f0" stroke-width="0.9"/>
    </g>
  </svg>`;
}

function makeHospitalSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28">
    <circle cx="14" cy="15" r="11" fill="rgba(0,0,0,0.35)"/>
    <rect x="3" y="3" width="22" height="22" rx="7" fill="#059669" stroke="#ffffff" stroke-width="2.2"/>
    <rect x="12" y="8" width="4" height="12" rx="1" fill="#ffffff"/>
    <rect x="8" y="12" width="12" height="4" rx="1" fill="#ffffff"/>
  </svg>`;
}

function makeEmergencySvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <circle cx="16" cy="16" r="10" fill="#ef4444" opacity="0.4">
      <animate attributeName="r" from="9" to="16" dur="1.5s" repeatCount="indefinite"/>
      <animate attributeName="opacity" from="0.55" to="0" dur="1.5s" repeatCount="indefinite"/>
    </circle>
    <circle cx="16" cy="16" r="9" fill="#dc2626" stroke="#ffffff" stroke-width="2.5"/>
    <text x="16" y="21" font-family="sans-serif" font-size="13" font-weight="900" fill="#ffffff" text-anchor="middle">!</text>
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

  return `<div style="font-family:system-ui,-apple-system,sans-serif;min-width:252px;max-width:296px;font-size:12px;color:${textColor};padding:2px">
    <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid ${borderCol};padding-bottom:6px;margin-bottom:6px">
      <div style="display:flex;align-items:center;gap:6px">
        <span style="width:8px;height:8px;border-radius:9999px;background:${amb.type === 'NEWBORN' ? '#10b981' : amb.type === 'ALS' || amb.type === 'MICU' ? '#ef4444' : '#0284c7'};display:inline-block"></span>
        <strong style="${isSelected ? 'color:#38bdf8' : `color:${textColor}`};font-size:14px;letter-spacing:0.2px">${amb.ambulance_id}</strong>
      </div>
      <span style="font-family:monospace;font-size:10px;font-weight:700;background:${badgeBg};color:${textColor};padding:2px 7px;border-radius:9999px;border:1px solid ${borderCol}">${amb.vehicle_number || 'MH-12'}</span>
    </div>
    ${getAmbulanceSvgIcon(amb.type)}
    ${isSelected ? `<div style="background:${isDark ? '#0c4a6e' : '#e0f2fe'};color:${isDark ? '#7dd3fc' : '#0369a1'};border:1px solid ${isDark ? '#0284c7' : '#7dd3fc'};font-size:10px;font-weight:700;padding:3px 8px;border-radius:9999px;text-align:center;margin-bottom:6px;letter-spacing:0.4px">★ ACTIVE DISPATCH UNIT</div>` : ''}
    <div style="display:flex;justify-content:space-between;margin-bottom:6px;align-items:center;background:${badgeBg};padding:5px 8px;border-radius:8px;border:1px solid ${borderCol}">
      <span style="color:${isDark ? '#94a3b8' : '#475569'};font-size:11px">Type: <strong style="color:${amb.type === 'NEWBORN' ? '#10b981' : amb.type === 'ALS' || amb.type === 'MICU' ? '#ef4444' : '#0284c7'}">${amb.type === 'NEWBORN' ? 'NEWBORN NICU' : amb.type}</strong></span>
      <span style="${statusStyle};font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.3px">${amb.status === 'TRANSPORTING' ? 'Transporting' : amb.status}</span>
    </div>
    <div style="font-size:11px;color:${subtextColor};margin-bottom:2px">Driver: <strong style="color:${textColor}">${amb.driver_name || 'Assigned Crew'}</strong></div>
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
  const [realtimeTrafficEnabled, setRealtimeTrafficEnabled] = useState(!minimalUI);

  // Predictive Heatmap state
  const [internalHeatmapEnabled] = useState(false);
  const [internalHeatmapHour] = useState<number>(new Date().getHours());
  const [internalHeatmapData, setInternalHeatmapData] = useState<Array<{ node_id: string; name: string; lat: number; lng: number; probability: number }>>([]);
  
  const heatmapEnabled = externalHeatmapEnabled !== undefined ? externalHeatmapEnabled : internalHeatmapEnabled;
  const heatmapHour = externalHeatmapHour !== undefined ? externalHeatmapHour : internalHeatmapHour;
  const heatmapData = externalHeatmapData !== undefined && externalHeatmapData.length > 0 ? externalHeatmapData : internalHeatmapData;
  // const setHeatmapData = setInternalHeatmapData;

  const heatmapCirclesRef = useRef<google.maps.Circle[]>([]);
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

    // Enable Google Real-Time Traffic Layer (disabled on Patient minimalUI map)
    const trafficLayer = new google.maps.TrafficLayer();
    if (!minimalUI && realtimeTrafficEnabled) {
      trafficLayer.setMap(map);
    }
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
    if (!trafficLayerRef.current || !mapRef.current) return;
    trafficLayerRef.current.setMap(!minimalUI && realtimeTrafficEnabled ? mapRef.current : null);
  }, [mapReady, minimalUI, realtimeTrafficEnabled]);

  // ---- Heatmap: compute live Pune data when enabled ------------------------
  useEffect(() => {
    if (!heatmapEnabled) {
      heatmapCirclesRef.current.forEach((c) => c.setMap(null));
      heatmapCirclesRef.current = [];
      return;
    }
    if (externalHeatmapData && externalHeatmapData.length > 0) return;
    setInternalHeatmapData(computePuneHeatmapDemand(ambulances, emergencies, heatmapHour).all_areas);
  }, [heatmapEnabled, heatmapHour, externalHeatmapData, ambulances, emergencies]);

  // ---- Heatmap: render/clear thermal radial circles on Pune map -------------
  useEffect(() => {
    // Clear existing circles
    heatmapCirclesRef.current.forEach((c) => c.setMap(null));
    heatmapCirclesRef.current = [];

    if (!heatmapEnabled || !mapRef.current) return;

    // Strictly restrict heatmap data to Pune Metropolitan Area
    const puneSectors = heatmapData.filter((e) => isInsidePuneBounds(Number(e.lat), Number(e.lng)));
    if (puneSectors.length === 0) return;

    // Render smooth concentric thermal halos + clickable sector core
    puneSectors.forEach((entry) => {
      const avail = entry.available_ambulances ?? 0;
      const req = entry.required_ambulances ?? 2;
      const deficit = entry.deficit_count ?? Math.max(0, req - avail);
      const prob = entry.probability || entry.incident_risk || 0.5;

      let fillColor = '#10b981'; // Green = Adequate / More ambulances
      let strokeColor = '#34d399';
      let baseRadius = 1100;
      let coreOpacity = 0.28;

      if (heatmapMode === 'density') {
        if (avail >= 4) {
          fillColor = '#10b981'; // Emerald = High fleet density (More ambulances)
          strokeColor = '#34d399';
          baseRadius = 1500;
          coreOpacity = 0.36;
        } else if (avail >= 2) {
          fillColor = '#06b6d4'; // Cyan = Moderate fleet density
          strokeColor = '#22d3ee';
          baseRadius = 1150;
          coreOpacity = 0.28;
        } else {
          fillColor = '#ef4444'; // Red = Very few / 0-1 ambulances
          strokeColor = '#f87171';
          baseRadius = 1350;
          coreOpacity = 0.32;
        }
      } else {
        if (deficit > 0) {
          fillColor = '#ef4444'; // Red = Low Ambulances / Shortage
          strokeColor = '#f87171';
          baseRadius = 1500 + Math.min(deficit, 3) * 200;
          coreOpacity = 0.36;
        } else if (avail <= req) {
          fillColor = '#f59e0b'; // Amber = Low Buffer
          strokeColor = '#fbbf24';
          baseRadius = 1150;
          coreOpacity = 0.26;
        } else {
          fillColor = '#10b981'; // Green = High Coverage (More ambulances)
          strokeColor = '#34d399';
          baseRadius = 1000;
          coreOpacity = 0.22;
        }
      }

      // Outer thermal aura (soft gradient halo)
      const outerHalo = new google.maps.Circle({
        map: mapRef.current!,
        center: { lat: entry.lat, lng: entry.lng },
        radius: baseRadius * 1.45,
        fillColor,
        fillOpacity: coreOpacity * 0.32,
        strokeOpacity: 0,
        clickable: false,
        zIndex: 1,
      });

      // Mid thermal glow
      const midHalo = new google.maps.Circle({
        map: mapRef.current!,
        center: { lat: entry.lat, lng: entry.lng },
        radius: baseRadius * 1.15,
        fillColor,
        fillOpacity: coreOpacity * 0.55,
        strokeOpacity: 0,
        clickable: false,
        zIndex: 2,
      });

      // Inner clickable sector core
      const coreCircle = new google.maps.Circle({
        map: mapRef.current!,
        center: { lat: entry.lat, lng: entry.lng },
        radius: baseRadius * 0.78,
        fillColor,
        fillOpacity: coreOpacity,
        strokeColor,
        strokeOpacity: 0.85,
        strokeWeight: 2,
        clickable: true,
        zIndex: 3,
      });

      coreCircle.addListener('click', () => {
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

      heatmapCirclesRef.current.push(outerHalo, midHalo, coreCircle);
    });

    return () => {
      heatmapCirclesRef.current.forEach((c) => c.setMap(null));
      heatmapCirclesRef.current = [];
    };
  }, [heatmapEnabled, heatmapData, heatmapMode]);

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
      const pulse = amb.status === 'TRANSPORTING' || amb.status === 'EN_ROUTE';
      const pos   = { lat: amb.current_lat, lng: amb.current_lng };
      const dim   = isSelected ? 46 : pulse ? 42 : 34;
      const icon  = svgIcon(makeAmbulanceMarkerSvg(color, dim, pulse, isSelected), dim);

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
        icon: svgIcon(makeHospitalSvg(), 28),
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
        icon: svgIcon(makeEmergencySvg(), 32),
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
      const flowIcons: google.maps.IconSequence[] = realtimeTrafficEnabled
        ? [
            {
              icon: {
                path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
                scale: 3,
                strokeColor: '#ffffff',
                fillColor: '#38bdf8',
                fillOpacity: 1,
                strokeWeight: 1,
              },
              offset: '0%',
              repeat: '70px',
            },
          ]
        : [];
      if (!baseRouteRef.current) {
        baseRouteRef.current = new google.maps.Polyline({
          map,
          geodesic: true,
          strokeColor: '#38bdf8',
          strokeOpacity: hasTraffic ? 0.55 : 0.95,
          strokeWeight: 6,
          icons: flowIcons,
          zIndex: 10,
        });
      }
      baseRouteRef.current.setPath(basePath);
      baseRouteRef.current.setOptions({
        strokeColor: '#38bdf8',
        strokeOpacity: hasTraffic ? 0.55 : 0.95,
        strokeWeight: 6,
        icons: flowIcons,
        map,
      });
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
  }, [mapReady, roadGeometry, trafficSegments, routePath, realtimeTrafficEnabled]);

  // Animate directional live traffic pulse along active route
  useEffect(() => {
    if (!mapReady || !realtimeTrafficEnabled || roadGeometry.length < 2) return;
    let offset = 0;
    const timer = window.setInterval(() => {
      if (!baseRouteRef.current) return;
      offset = (offset + 2) % 100;
      const icons = baseRouteRef.current.get('icons') as google.maps.IconSequence[] | undefined;
      if (icons && icons.length > 0) {
        icons[0].offset = `${offset}%`;
        baseRouteRef.current.set('icons', [...icons]);
      }
    }, 80);
    return () => window.clearInterval(timer);
  }, [mapReady, realtimeTrafficEnabled, roadGeometry]);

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

      {/* Fit Route & Real-Time Traffic Toggle */}
      {mapReady && !minimalUI && (
        <div className="absolute top-2 right-2 z-[1000] flex flex-col gap-1.5 items-end">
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
            className={`text-xs font-display tracking-widest uppercase px-3.5 py-1.5 rounded-full border backdrop-blur-md flex items-center gap-2 cursor-pointer shadow-lg transition-all ${
              realtimeTrafficEnabled
                ? 'bg-emerald-950/90 text-emerald-300 border-emerald-400/70 shadow-emerald-500/20 hover:bg-emerald-900'
                : 'bg-slate-900/90 text-slate-400 border-slate-700 hover:bg-slate-800'
            }`}
            title="Toggle Live Google Real-Time Traffic Overlay"
          >
            <span className={`w-2 h-2 rounded-full ${realtimeTrafficEnabled ? 'bg-emerald-400 animate-ping' : 'bg-slate-500'}`} />
            <span>{realtimeTrafficEnabled ? 'Live Traffic: ON' : 'Live Traffic: OFF'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
