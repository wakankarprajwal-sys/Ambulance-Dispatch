// Geocoding and Places search helper for Pune Ambulance Dispatch
// Supports:
// 1. Google Maps Places API (when VITE_GOOGLE_MAPS_API_KEY is configured)
// 2. OpenStreetMap Nominatim with Pune geographic bounding box & viewbox
// 3. Instant local curated Pune places catalog fallback (hospitals, societies, landmarks, IT parks)

import { PUNE_KNOWN_PLACES } from './punePlaces';
import { isPointInPuneServiceArea } from './serviceArea';

export interface PlaceSuggestion {
  id: string;
  name: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  source: 'google' | 'nominatim' | 'curated';
  isInsideServiceArea: boolean;
}

const GOOGLE_API_KEY = (import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY || '';

/**
 * Autocomplete / place search for Pune addresses and landmarks.
 */
export async function searchPunePlaces(query: string): Promise<PlaceSuggestion[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];

  const results: PlaceSuggestion[] = [];
  const lower = clean.toLowerCase();

  // 1. Curated Pune database match (instant, highly accurate for local hospitals and landmarks)
  const localMatches = PUNE_KNOWN_PLACES.filter(
    (p) =>
      p.name.toLowerCase().includes(lower) ||
      p.formattedAddress.toLowerCase().includes(lower)
  );

  for (const m of localMatches.slice(0, 5)) {
    results.push({
      id: `curated-${m.name}`,
      name: m.name,
      formattedAddress: m.formattedAddress,
      lat: m.lat,
      lng: m.lng,
      source: 'curated',
      isInsideServiceArea: isPointInPuneServiceArea(m.lat, m.lng),
    });
  }

  // 2. If Google Maps API key is configured and loaded, search Google Places
  if (GOOGLE_API_KEY && typeof window !== 'undefined' && (window as any).google?.maps?.places) {
    try {
      const googleResults = await searchGooglePlaces(clean);
      for (const g of googleResults) {
        if (!results.some((r) => r.name.toLowerCase() === g.name.toLowerCase())) {
          results.push(g);
        }
      }
      return results;
    } catch (e) {
      console.warn('Google Places search error, falling back to Nominatim/Local', e);
    }
  }

  // 3. OpenStreetMap Nominatim bounded to Pune (viewbox: 73.70,18.40 to 74.05,18.70)
  try {
    const puneQuery = clean.toLowerCase().includes('pune') ? clean : `${clean}, Pune, Maharashtra`;
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
      puneQuery
    )}&viewbox=73.70,18.70,74.05,18.40&bounded=1&limit=6&addressdetails=1`;

    const res = await fetch(url, {
      headers: {
        'Accept-Language': 'en',
      },
    });

    if (res.ok) {
      const data = await res.json();
      for (const item of data) {
        const lat = parseFloat(item.lat);
        const lng = parseFloat(item.lon);
        const name = item.name || item.display_name.split(',')[0];
        const formattedAddress = item.display_name;

        if (!results.some((r) => Math.abs(r.lat - lat) < 0.001 && Math.abs(r.lng - lng) < 0.001)) {
          results.push({
            id: `nom-${item.place_id || Math.random()}`,
            name,
            formattedAddress,
            lat,
            lng,
            source: 'nominatim',
            isInsideServiceArea: isPointInPuneServiceArea(lat, lng),
          });
        }
      }
    }
  } catch (err) {
    console.warn('Nominatim search failed', err);
  }

  return results;
}

/**
 * Reverse geocode coordinates to human-readable address.
 */
export async function reverseGeocodePune(lat: number, lng: number): Promise<{
  address: string;
  name: string;
  isInsideServiceArea: boolean;
}> {
  const isInside = isPointInPuneServiceArea(lat, lng);

  // Check closest known landmark within 350m
  for (const place of PUNE_KNOWN_PLACES) {
    const dLat = Math.abs(place.lat - lat);
    const dLng = Math.abs(place.lng - lng);
    if (dLat < 0.003 && dLng < 0.003) {
      return {
        address: place.formattedAddress,
        name: place.name,
        isInsideServiceArea: isInside,
      };
    }
  }

  // Google Maps Geocoder if available
  if (GOOGLE_API_KEY && typeof window !== 'undefined' && (window as any).google?.maps?.Geocoder) {
    try {
      const geocoder = new (window as any).google.maps.Geocoder();
      const res = await geocoder.geocode({ location: { lat, lng } });
      if (res.results && res.results[0]) {
        return {
          address: res.results[0].formatted_address,
          name: res.results[0].address_components?.[0]?.long_name || 'Selected Location',
          isInsideServiceArea: isInside,
        };
      }
    } catch (e) {
      // Continue to Nominatim
    }
  }

  // Fallback to OpenStreetMap reverse geocoding
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`;
    const res = await fetch(url, {
      headers: {
        'Accept-Language': 'en',
      },
    });
    if (res.ok) {
      const data = await res.json();
      return {
        address: data.display_name || `Location at ${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        name: data.name || data.address?.suburb || data.address?.road || 'Pune Location',
        isInsideServiceArea: isInside,
      };
    }
  } catch (e) {
    // Return coordinate fallback
  }

  return {
    address: `Pune Location (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
    name: `Coordinates: ${lat.toFixed(4)}, ${lng.toFixed(4)}`,
    isInsideServiceArea: isInside,
  };
}

async function searchGooglePlaces(query: string): Promise<PlaceSuggestion[]> {
  return new Promise((resolve) => {
    try {
      const google = (window as any).google;
      const service = new google.maps.places.AutocompleteService();
      // Bound autocomplete to Pune
      const bounds = new google.maps.LatLngBounds(
        new google.maps.LatLng(18.40, 73.70),
        new google.maps.LatLng(18.70, 74.02)
      );

      service.getPlacePredictions(
        {
          input: query,
          bounds,
          componentRestrictions: { country: 'in' },
        },
        (predictions: any[], status: any) => {
          if (status !== google.maps.places.PlacesServiceStatus.OK || !predictions) {
            resolve([]);
            return;
          }

          const geocoder = new google.maps.Geocoder();
          const items: PlaceSuggestion[] = [];
          let pending = predictions.slice(0, 4).length;

          if (pending === 0) {
            resolve([]);
            return;
          }

          predictions.slice(0, 4).forEach((p) => {
            geocoder.geocode({ placeId: p.place_id }, (results: any[], geoStatus: any) => {
              if (geoStatus === google.maps.GeocoderStatus.OK && results && results[0]) {
                const loc = results[0].geometry.location;
                const lat = loc.lat();
                const lng = loc.lng();
                items.push({
                  id: p.place_id,
                  name: p.structured_formatting?.main_text || p.description,
                  formattedAddress: p.description,
                  lat,
                  lng,
                  source: 'google',
                  isInsideServiceArea: isPointInPuneServiceArea(lat, lng),
                });
              }
              pending--;
              if (pending === 0) resolve(items);
            });
          });
        }
      );
    } catch (err) {
      resolve([]);
    }
  });
}
