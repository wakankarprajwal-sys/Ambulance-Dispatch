/**
 * puneHeatmapEngine.ts — Real-time Pune Metropolitan Ambulance Coverage & Shortage Analyzer
 *
 * Strictly scoped to Pune (PMC + PCMC + suburban Pune hubs).
 * Works client-side directly from live fleet & emergency data so the Dispatcher
 * Heatmap section works seamlessly with both the C++ and Python backends.
 */

export interface PuneSectorTelemetry {
  node_id: string;
  name: string;
  zone: string;
  lat: number;
  lng: number;
  available_ambulances: number;
  busy_ambulances: number;
  total_ambulances: number;
  required_ambulances: number;
  deficit_count: number;
  surplus_count: number;
  active_emergencies: number;
  incident_risk: number; // 0..1
  probability: number;   // alias for PuneMap compatibility
  coverage_status: 'CRITICAL_SHORTAGE' | 'LOW_COVERAGE' | 'HIGH_COVERAGE';
}

export interface PuneHeatmapSummary {
  hour: number;
  critical_shortage_sectors: number;
  total_deficit_count: number;
  high_coverage_sectors: number;
  all_areas: PuneSectorTelemetry[];
  deficit_areas: PuneSectorTelemetry[];
  adequate_areas: PuneSectorTelemetry[];
}

export const PUNE_BOUNDS = {
  north: 18.695,
  south: 18.395,
  west: 73.695,
  east: 74.015,
};

export function isInsidePuneBounds(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= PUNE_BOUNDS.south &&
    lat <= PUNE_BOUNDS.north &&
    lng >= PUNE_BOUNDS.west &&
    lng <= PUNE_BOUNDS.east
  );
}

interface SectorSeed {
  node_id: string;
  name: string;
  zone: string;
  lat: number;
  lng: number;
  baseRisk: number;
  baseRequired: number;
}

export const PUNE_HEATMAP_SECTORS: SectorSeed[] = [
  { node_id: 'PNQ-01', name: 'Shivajinagar & Deccan', zone: 'Central Pune', lat: 18.5308, lng: 73.8475, baseRisk: 0.72, baseRequired: 4 },
  { node_id: 'PNQ-02', name: 'Pune Station / Sassoon', zone: 'Central Pune', lat: 18.5289, lng: 73.8650, baseRisk: 0.78, baseRequired: 4 },
  { node_id: 'PNQ-03', name: 'Swargate & Sadashiv Peth', zone: 'South-Central', lat: 18.5018, lng: 73.8586, baseRisk: 0.75, baseRequired: 3 },
  { node_id: 'PNQ-04', name: 'Kothrud & Paud Road', zone: 'West Pune', lat: 18.5074, lng: 73.8077, baseRisk: 0.62, baseRequired: 3 },
  { node_id: 'PNQ-05', name: 'Erandwane & Karve Nagar', zone: 'West Pune', lat: 18.5020, lng: 73.8293, baseRisk: 0.55, baseRequired: 2 },
  { node_id: 'PNQ-06', name: 'Warje & Bavdhan', zone: 'West Bypass', lat: 18.4865, lng: 73.7920, baseRisk: 0.58, baseRequired: 2 },
  { node_id: 'PNQ-07', name: 'Katraj & Dhankawadi', zone: 'South Pune', lat: 18.4575, lng: 73.8508, baseRisk: 0.68, baseRequired: 3 },
  { node_id: 'PNQ-08', name: 'Kondhwa & Undri', zone: 'South-East', lat: 18.4682, lng: 73.8950, baseRisk: 0.64, baseRequired: 3 },
  { node_id: 'PNQ-09', name: 'Hadapsar & Magarpatta', zone: 'East Pune', lat: 18.5032, lng: 73.9312, baseRisk: 0.76, baseRequired: 4 },
  { node_id: 'PNQ-10', name: 'Kharadi & EON IT Park', zone: 'East Pune', lat: 18.5516, lng: 73.9435, baseRisk: 0.70, baseRequired: 3 },
  { node_id: 'PNQ-11', name: 'Viman Nagar & Koregaon Park', zone: 'North-East', lat: 18.5580, lng: 73.9080, baseRisk: 0.66, baseRequired: 3 },
  { node_id: 'PNQ-12', name: 'Wagholi & Nagar Road', zone: 'North-East Hwy', lat: 18.5802, lng: 73.9789, baseRisk: 0.69, baseRequired: 3 },
  { node_id: 'PNQ-13', name: 'Aundh & University Circle', zone: 'North-West', lat: 18.5627, lng: 73.8058, baseRisk: 0.56, baseRequired: 2 },
  { node_id: 'PNQ-14', name: 'Baner & Balewadi High St', zone: 'North-West', lat: 18.5590, lng: 73.7788, baseRisk: 0.65, baseRequired: 3 },
  { node_id: 'PNQ-15', name: 'Wakad & Highway Chowk', zone: 'PCMC West', lat: 18.5987, lng: 73.7634, baseRisk: 0.74, baseRequired: 3 },
  { node_id: 'PNQ-16', name: 'Hinjewadi IT Park (Ph 1-3)', zone: 'West IT Corridor', lat: 18.5912, lng: 73.7381, baseRisk: 0.80, baseRequired: 4 },
  { node_id: 'PNQ-17', name: 'Pimpri & YCM Sector', zone: 'PCMC Central', lat: 18.6279, lng: 73.8009, baseRisk: 0.64, baseRequired: 3 },
  { node_id: 'PNQ-18', name: 'Chinchwad & Akurdi', zone: 'PCMC North-West', lat: 18.6385, lng: 73.7825, baseRisk: 0.59, baseRequired: 2 },
  { node_id: 'PNQ-19', name: 'Bhosari & MIDC Industrial', zone: 'PCMC North-East', lat: 18.6186, lng: 73.8438, baseRisk: 0.71, baseRequired: 3 },
  { node_id: 'PNQ-20', name: 'Nigdi & Pradhikaran', zone: 'North PCMC', lat: 18.6534, lng: 73.7712, baseRisk: 0.52, baseRequired: 2 },
];

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getHourlyMultiplier(hour: number): number {
  if (hour >= 8 && hour <= 11) return 1.2;  // Morning commute rush
  if (hour >= 17 && hour <= 21) return 1.3; // Evening peak traffic
  if (hour >= 0 && hour <= 5) return 0.75;  // Late night
  return 1.0;
}

export function computePuneHeatmapDemand(
  ambulances: any[],
  emergencies: any[],
  hour: number
): PuneHeatmapSummary {
  const puneAmbulances = (ambulances || []).filter((a) =>
    isInsidePuneBounds(Number(a.current_lat), Number(a.current_lng))
  );

  const puneEmergencies = (emergencies || []).filter(
    (e) =>
      e.status !== 'COMPLETED' &&
      e.status !== 'CANCELLED' &&
      isInsidePuneBounds(Number(e.latitude), Number(e.longitude))
  );

  const mult = getHourlyMultiplier(hour);

  const all_areas: PuneSectorTelemetry[] = PUNE_HEATMAP_SECTORS.map((sec) => {
    let available = 0;
    let busy = 0;

    for (const amb of puneAmbulances) {
      const dist = haversineKm(sec.lat, sec.lng, Number(amb.current_lat), Number(amb.current_lng));
      if (dist <= 3.2) {
        if (amb.status === 'AVAILABLE') available++;
        else if (amb.status !== 'MAINTENANCE') busy++;
      }
    }

    let activeEmergencies = 0;
    for (const emg of puneEmergencies) {
      const dist = haversineKm(sec.lat, sec.lng, Number(emg.latitude), Number(emg.longitude));
      if (dist <= 3.8) activeEmergencies++;
    }

    const required = Math.max(2, Math.round(sec.baseRequired * mult) + (activeEmergencies > 0 ? 1 : 0));
    const deficit = Math.max(0, required - available);
    const surplus = Math.max(0, available - required);
    const risk = Math.min(1, Number((sec.baseRisk * mult + activeEmergencies * 0.12).toFixed(2)));

    const coverage_status: PuneSectorTelemetry['coverage_status'] =
      deficit > 0 ? 'CRITICAL_SHORTAGE' : available <= required ? 'LOW_COVERAGE' : 'HIGH_COVERAGE';

    return {
      node_id: sec.node_id,
      name: sec.name,
      zone: sec.zone,
      lat: sec.lat,
      lng: sec.lng,
      available_ambulances: available,
      busy_ambulances: busy,
      total_ambulances: available + busy,
      required_ambulances: required,
      deficit_count: deficit,
      surplus_count: surplus,
      active_emergencies: activeEmergencies,
      incident_risk: risk,
      probability: risk,
      coverage_status,
    };
  });

  const deficit_areas = all_areas
    .filter((a) => a.deficit_count > 0)
    .sort((a, b) => b.deficit_count - a.deficit_count || b.incident_risk - a.incident_risk);

  const adequate_areas = all_areas
    .filter((a) => a.deficit_count === 0)
    .sort((a, b) => b.available_ambulances - a.available_ambulances);

  return {
    hour,
    critical_shortage_sectors: deficit_areas.length,
    total_deficit_count: deficit_areas.reduce((sum, s) => sum + s.deficit_count, 0),
    high_coverage_sectors: all_areas.filter((a) => a.coverage_status === 'HIGH_COVERAGE').length,
    all_areas,
    deficit_areas,
    adequate_areas,
  };
}
