// Pune Operational Service Area Boundary Polygon coordinates [lat, lng]
// Encompassing Pune Municipal Corporation (PMC), Pimpri-Chinchwad Municipal Corporation (PCMC),
// and suburban development clusters (Hinjewadi, Wakad, Baner, Kothrud, Katraj, Hadapsar, Kharadi, Wagholi, Moshi).

export interface GeoPoint {
  lat: number;
  lng: number;
}

export const PUNE_SERVICE_AREA_POLYGON: [number, number][] = [
  [18.6750, 73.8400], // Moshi / North PCMC
  [18.6600, 73.9000], // Charholi / Alandi Road
  [18.6100, 73.9700], // Wagholi / Keshav Nagar East
  [18.5550, 73.9850], // Kharadi / Manjari
  [18.5050, 73.9800], // Hadapsar / Fursungi
  [18.4500, 73.9100], // Kondhwa / Undri
  [18.4150, 73.8550], // Katraj / Ambegaon South
  [18.4450, 73.8050], // Dhayari / Narhe
  [18.4750, 73.7650], // Warje / Uttam Nagar
  [18.5200, 73.7400], // Bavdhan / Pirangut pass
  [18.5950, 73.7150], // Hinjewadi Phase 3 / Marunji
  [18.6500, 73.7300], // Ravet / Kiwale North-West
  [18.6700, 73.7800], // Nigdi / Chikhali
  [18.6750, 73.8400], // Closing point
];

/**
 * Validates whether the given geographic coordinates fall within the Pune operational service polygon.
 * Uses the ray-casting point-in-polygon algorithm matching the C++ backend.
 */
export function isPointInPuneServiceArea(lat: number, lng: number): boolean {
  // Bounding box pre-check
  if (lat < 18.40 || lat > 18.70 || lng < 73.70 || lng > 74.02) {
    return false;
  }

  let inside = false;
  const poly = PUNE_SERVICE_AREA_POLYGON;
  const n = poly.length;

  for (let i = 0, j = n - 1; i < n; j = i++) {
    const latI = poly[i][0];
    const lngI = poly[i][1];
    const latJ = poly[j][0];
    const lngJ = poly[j][1];

    const intersect =
      latI > lat !== latJ > lat &&
      lng < ((lngJ - lngI) * (lat - latI)) / (latJ - latI) + lngI;

    if (intersect) inside = !inside;
  }

  return inside;
}

export const OUT_OF_SERVICE_MESSAGE =
  'Sorry, ambulance booking is currently available only within our Pune service area.';
