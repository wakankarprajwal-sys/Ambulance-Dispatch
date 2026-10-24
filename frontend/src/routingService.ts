/**
 * routingService.ts — Real Road Network Routing Service
 *
 * Provides real street-level route geometries, road distances, and estimated travel times
 * using OSRM (Open Source Routing Machine) with OpenStreetMap real road network data.
 *
 * Handles coordinates in [latitude, longitude] format and performs GeoJSON [lng, lat] conversion.
 */

export interface RoadRouteResult {
  coordinates: [number, number][]; // [lat, lng] array formatted for Leaflet & Google Maps
  distanceKm: number;
  durationMinutes: number;
  engine: 'OSRM' | 'FALLBACK';
  summary?: string;
}

const DEFAULT_OSRM_URL = 'https://router.project-osrm.org';

export const getRoadRoutingServiceUrl = (): string => {
  return (
    (import.meta as any).env?.VITE_ROUTING_SERVICE_URL ||
    DEFAULT_OSRM_URL
  );
};

/**
 * Calculates a genuine road route between an origin and destination coordinate
 * following actual streets, highways, intersections, and turns in Pune.
 *
 * @param originLat Ambulance / start latitude
 * @param originLng Ambulance / start longitude
 * @param destLat Patient / destination latitude
 * @param destLng Patient / destination longitude
 */
export async function fetchRealRoadRoute(
  originLat: number,
  originLng: number,
  destLat: number,
  destLng: number
): Promise<RoadRouteResult | null> {
  if (
    !Number.isFinite(originLat) ||
    !Number.isFinite(originLng) ||
    !Number.isFinite(destLat) ||
    !Number.isFinite(destLng)
  ) {
    return null;
  }

  const baseUrl = getRoadRoutingServiceUrl().replace(/\/$/, '');
  // Note: OSRM expects coordinates in {longitude},{latitude} format
  const url = `${baseUrl}/route/v1/driving/${originLng.toFixed(6)},${originLat.toFixed(6)};${destLng.toFixed(6)},${destLat.toFixed(6)}?overview=full&geometries=geojson&steps=false`;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6500);

    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (!response.ok) {
      console.warn(`Routing service returned status: ${response.status}`);
      return null;
    }

    const data = await response.json();
    if (data.code === 'Ok' && data.routes && data.routes.length > 0) {
      const primaryRoute = data.routes[0];
      const rawGeoJsonCoords: [number, number][] = primaryRoute.geometry.coordinates;

      // Convert GeoJSON [lng, lat] to Leaflet / Map [lat, lng]
      const latLngPoints: [number, number][] = rawGeoJsonCoords.map(([lng, lat]) => [
        lat,
        lng,
      ]);

      const distanceKm = Number((primaryRoute.distance / 1000).toFixed(2));
      const durationMinutes = Math.max(1, Math.round(primaryRoute.duration / 60));

      return {
        coordinates: latLngPoints,
        distanceKm,
        durationMinutes,
        engine: 'OSRM',
        summary: primaryRoute.legs?.[0]?.summary || 'Primary Road Network',
      };
    }
    return null;
  } catch (error) {
    console.warn('Real road routing service unavailable or timed out:', error);
    return null;
  }
}

export interface RouteMatrixElement {
  distanceKm: number;
  durationMinutes: number;
}

/**
 * In-memory short-lived cache for matrix calculations to prevent spamming routing service
 * Cache key: `${destLat.toFixed(4)},${destLng.toFixed(4)}`
 */
const matrixCache = new Map<string, { timestamp: number; results: Map<string, RouteMatrixElement> }>();
const CACHE_TTL_MS = 15000; // 15 seconds cache

/**
 * Computes road distance and duration from multiple ambulance origins to a single patient destination
 * using OSRM Table Service.
 *
 * Falls back gracefully or returns null if service is unreachable.
 *
 * @param origins Array of { id: string; lat: number; lng: number }
 * @param destLat Patient destination latitude
 * @param destLng Patient destination longitude
 */
export async function fetchRoadRouteMatrix(
  origins: { id: string; lat: number; lng: number }[],
  destLat: number,
  destLng: number
): Promise<Map<string, RouteMatrixElement> | null> {
  if (!origins || origins.length === 0 || !Number.isFinite(destLat) || !Number.isFinite(destLng)) {
    return null;
  }

  const cacheKey = `${destLat.toFixed(4)},${destLng.toFixed(4)}`;
  const cached = matrixCache.get(cacheKey);
  const now = Date.now();
  if (cached && now - cached.timestamp < CACHE_TTL_MS) {
    return cached.results;
  }

  const validOrigins = origins.filter(
    o => Number.isFinite(o.lat) && Number.isFinite(o.lng) && o.lat !== 0 && o.lng !== 0
  );

  if (validOrigins.length === 0) return null;

  const baseUrl = getRoadRoutingServiceUrl().replace(/\/$/, '');
  const allCoords = validOrigins.map(o => `${o.lng.toFixed(6)},${o.lat.toFixed(6)}`);
  allCoords.push(`${destLng.toFixed(6)},${destLat.toFixed(6)}`);

  const destIndex = validOrigins.length;
  const sourcesStr = validOrigins.map((_, idx) => idx).join(';');
  const coordsStr = allCoords.join(';');

  const url = `${baseUrl}/table/v1/driving/${coordsStr}?sources=${sourcesStr}&destinations=${destIndex}&annotations=duration,distance`;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (!response.ok) {
      console.warn(`Routing table service HTTP status: ${response.status}`);
      return null;
    }

    const data = await response.json();
    if (data.code === 'Ok' && Array.isArray(data.durations)) {
      const results = new Map<string, RouteMatrixElement>();

      for (let i = 0; i < validOrigins.length; i++) {
        const amb = validOrigins[i];
        const durArr = data.durations[i];
        const distArr = data.distances ? data.distances[i] : null;

        const durSec = durArr && Number.isFinite(durArr[0]) ? durArr[0] : null;
        const distM = distArr && Number.isFinite(distArr[0]) ? distArr[0] : null;

        if (durSec !== null) {
          const durationMinutes = Math.max(0.5, durSec / 60);
          const distanceKm = distM !== null ? distM / 1000 : (durationMinutes * 30) / 60; // fallback approx if distances omitted

          results.set(amb.id, {
            distanceKm,
            durationMinutes,
          });
        }
      }

      matrixCache.set(cacheKey, { timestamp: now, results });
      return results;
    }

    return null;
  } catch (err) {
    console.warn('Real road matrix routing service unavailable:', err);
    return null;
  }
}

