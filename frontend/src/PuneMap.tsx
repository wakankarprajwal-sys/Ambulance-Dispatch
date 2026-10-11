import React, { useEffect, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, Polygon, useMap } from 'react-leaflet';
import L from 'leaflet';
import { PUNE_SERVICE_AREA_POLYGON, isPointInPuneServiceArea } from './serviceArea';
import { reverseGeocodePune } from './placesService';
import { ShieldCheck } from 'lucide-react';

// Fix Leaflet marker icons
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

// Custom interactive DivIcons
const createIcon = (color: string, label: string, isPatient = false) =>
  new L.DivIcon({
    className: 'custom-map-icon',
    html: `
      <div style="display:flex; flex-direction:column; align-items:center; transform: translate(-50%, -100%);">
        <div style="background-color: ${color}; width: ${isPatient ? '22px' : '16px'}; height: ${isPatient ? '22px' : '16px'}; border-radius: 50%; border: 3px solid white; box-shadow: 0 3px 8px rgba(0,0,0,0.6); display: flex; align-items: center; justify-content: center;">
          ${isPatient ? '<div style="width: 6px; height: 6px; background: white; border-radius: 50%;"></div>' : ''}
        </div>
        <div style="width: 0; height: 0; border-left: 5px solid transparent; border-right: 5px solid transparent; border-top: 6px solid ${color}; margin-top: -1px;"></div>
        <span style="font-size: 10px; font-weight: 800; background: rgba(15,23,42,0.9); color: white; padding: 2px 6px; border-radius: 6px; margin-top: 2px; white-space: nowrap; border: 1px solid rgba(255,255,255,0.2);">
          ${label}
        </span>
      </div>
    `,
    iconSize: [30, 42],
    iconAnchor: [0, 0],
  });

interface MapViewProps {
  center?: [number, number];
  zoom?: number;
  ambulances?: any[];
  hospitals?: any[];
  emergencies?: any[];
  routePath?: Array<{ id: string; name: string; lat: number; lng: number }>;
  selectedLocation?: [number, number] | null;
  onLocationSelect?: (lat: number, lng: number, resolvedAddress?: string) => void;
  height?: string;
  isDraggableMarker?: boolean;
  showServiceBoundary?: boolean;
}

// Controller to smoothly pan & zoom
function ChangeView({ center, zoom }: { center: [number, number]; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, zoom, { animate: true });
  }, [center, zoom, map]);
  return null;
}

// Click to pick location
function LocationPicker({
  onSelect,
}: {
  onSelect?: (lat: number, lng: number, resolvedAddress?: string) => void;
}) {
  const map = useMap();
  useEffect(() => {
    if (!onSelect) return;
    const handleClick = async (e: L.LeafletMouseEvent) => {
      const lat = e.latlng.lat;
      const lng = e.latlng.lng;
      onSelect(lat, lng);
      // Asynchronously resolve address and call back
      const geo = await reverseGeocodePune(lat, lng);
      onSelect(lat, lng, geo.address);
    };
    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
    };
  }, [map, onSelect]);
  return null;
}

export const PuneMap: React.FC<MapViewProps> = ({
  center = [18.5204, 73.8567], // Pune center
  zoom = 12,
  ambulances = [],
  hospitals = [],
  emergencies = [],
  routePath = [],
  selectedLocation = null,
  onLocationSelect,
  height = '420px',
  isDraggableMarker = false,
  showServiceBoundary = true,
}) => {
  const markerRef = useRef<any>(null);
  const [googleKeyConfigured, setGoogleKeyConfigured] = useState<boolean>(false);
  const [useGoogleMap, setUseGoogleMap] = useState<boolean>(false);
  const googleMapRef = useRef<HTMLDivElement>(null);
  const googleMapInstance = useRef<any>(null);
  const googleMarkerInstance = useRef<any>(null);

  // Check if Google Maps API key is configured
  useEffect(() => {
    const key = (import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY;
    if (key && key.trim() !== '' && key !== 'YOUR_GOOGLE_MAPS_API_KEY') {
      setGoogleKeyConfigured(true);
      // Attempt loading Google Maps script dynamically if not already present
      if (!(window as any).google?.maps) {
        const scriptId = 'google-maps-script';
        if (!document.getElementById(scriptId)) {
          const script = document.createElement('script');
          script.id = scriptId;
          script.src = `https://maps.googleapis.com/maps/api/js?key=${key}&libraries=places`;
          script.async = true;
          script.onload = () => {
            setUseGoogleMap(true);
          };
          script.onerror = () => {
            console.warn('Google Maps script failed to load. Using Leaflet engine fallback.');
            setUseGoogleMap(false);
          };
          document.head.appendChild(script);
        }
      } else {
        setUseGoogleMap(true);
      }
    } else {
      setGoogleKeyConfigured(false);
      setUseGoogleMap(false);
    }
  }, []);

  // Initialize and synchronize Google Maps when useGoogleMap is enabled
  useEffect(() => {
    if (!useGoogleMap || !googleMapRef.current || !(window as any).google?.maps) return;

    const google = (window as any).google;
    const initialCenter = selectedLocation
      ? { lat: selectedLocation[0], lng: selectedLocation[1] }
      : { lat: center[0], lng: center[1] };

    if (!googleMapInstance.current) {
      const map = new google.maps.Map(googleMapRef.current, {
        center: initialCenter,
        zoom,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: true,
        styles: [
          { featureType: 'poi.business', stylers: [{ visibility: 'simplified' }] },
          { featureType: 'transit', stylers: [{ visibility: 'simplified' }] },
        ],
      });

      googleMapInstance.current = map;

      // Draw Pune polygon on Google Maps
      if (showServiceBoundary) {
        const polyCoords = PUNE_SERVICE_AREA_POLYGON.map((p) => ({ lat: p[0], lng: p[1] }));
        new google.maps.Polygon({
          paths: polyCoords,
          strokeColor: '#059669',
          strokeOpacity: 0.8,
          strokeWeight: 2,
          fillColor: '#10b981',
          fillOpacity: 0.1,
          map,
        });
      }

      // Click to pick on Google Maps
      map.addListener('click', async (e: any) => {
        if (!onLocationSelect) return;
        const lat = e.latLng.lat();
        const lng = e.latLng.lng();
        onLocationSelect(lat, lng);
        const geo = await reverseGeocodePune(lat, lng);
        onLocationSelect(lat, lng, geo.address);
      });
    } else {
      googleMapInstance.current.setCenter(initialCenter);
      googleMapInstance.current.setZoom(zoom);
    }

    // Update marker on Google Maps
    if (selectedLocation) {
      const pos = { lat: selectedLocation[0], lng: selectedLocation[1] };
      if (!googleMarkerInstance.current) {
        const marker = new google.maps.Marker({
          position: pos,
          map: googleMapInstance.current,
          draggable: isDraggableMarker,
          title: 'Selected Pickup Location',
          animation: google.maps.Animation.DROP,
        });

        if (isDraggableMarker && onLocationSelect) {
          marker.addListener('dragend', async (e: any) => {
            const lat = e.latLng.lat();
            const lng = e.latLng.lng();
            onLocationSelect(lat, lng);
            const geo = await reverseGeocodePune(lat, lng);
            onLocationSelect(lat, lng, geo.address);
          });
        }
        googleMarkerInstance.current = marker;
      } else {
        googleMarkerInstance.current.setPosition(pos);
      }
    }
  }, [useGoogleMap, selectedLocation, center, zoom, isDraggableMarker, showServiceBoundary, onLocationSelect]);

  // Marker drag handler for Leaflet
  const handleMarkerDragEnd = async () => {
    const marker = markerRef.current;
    if (marker != null && onLocationSelect) {
      const latlng = marker.getLatLng();
      onLocationSelect(latlng.lat, latlng.lng);
      const geo = await reverseGeocodePune(latlng.lat, latlng.lng);
      onLocationSelect(latlng.lat, latlng.lng, geo.address);
    }
  };

  const polylineCoords: [number, number][] = routePath.map((node) => [node.lat, node.lng]);
  const isSelectedInside = selectedLocation
    ? isPointInPuneServiceArea(selectedLocation[0], selectedLocation[1])
    : true;

  return (
    <div
      style={{ height, width: '100%', borderRadius: '1rem', overflow: 'hidden' }}
      className="border border-white/10 shadow-2xl relative bg-slate-950 flex flex-col"
    >
      {/* Top Banner Status Info */}
      <div className="absolute top-2 left-2 right-2 z-[1000] flex items-center justify-between pointer-events-none gap-2">
        <div className="bg-slate-900/90 backdrop-blur-md px-3 py-1.5 rounded-xl border border-white/10 shadow-lg text-[11px] font-bold text-slate-200 pointer-events-auto flex items-center gap-2">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span>Pune Service Area Polygon Active</span>
          {selectedLocation && (
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                isSelectedInside
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
              }`}
            >
              {isSelectedInside ? '✓ Inside Service Boundary' : '✕ Outside Service Area'}
            </span>
          )}
        </div>

        {/* Engine indicator badge */}
        <div className="bg-slate-900/90 backdrop-blur-md px-2.5 py-1 rounded-xl border border-white/10 text-[10px] text-slate-400 pointer-events-auto flex items-center gap-1.5">
          <span
            className={`w-2 h-2 rounded-full ${
              useGoogleMap ? 'bg-blue-400' : 'bg-emerald-400'
            } animate-pulse`}
          />
          <span className="font-semibold text-white">
            {useGoogleMap ? 'Google Maps API' : 'Leaflet / OSM GIS Engine'}
          </span>
        </div>
      </div>

      {/* Map Rendering Container */}
      {useGoogleMap ? (
        <div ref={googleMapRef} style={{ height: '100%', width: '100%' }} />
      ) : (
        <MapContainer
          center={center}
          zoom={zoom}
          zoomControl={true}
          style={{ height: '100%', width: '100%' }}
        >
          <ChangeView center={center} zoom={zoom} />
          <LocationPicker onSelect={onLocationSelect} />

          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {/* Pune Operational Service Area Boundary Polygon */}
          {showServiceBoundary && (
            <Polygon
              positions={PUNE_SERVICE_AREA_POLYGON}
              pathOptions={{
                color: '#10b981',
                weight: 2,
                opacity: 0.8,
                fillColor: '#10b981',
                fillOpacity: 0.08,
                dashArray: '4, 4',
              }}
            >
              <Popup>
                <div className="text-xs font-sans">
                  <strong className="text-emerald-700 block text-sm">Pune Ambulance Service Boundary</strong>
                  Encompasses PMC, PCMC, Hinjewadi, Wakad, Hadapsar, Kharadi, Katraj, and contiguous urban zones.
                </div>
              </Popup>
            </Polygon>
          )}

          {/* Selected Patient Pickup Marker (Interactive & Draggable) */}
          {selectedLocation && (
            <Marker
              position={selectedLocation}
              draggable={isDraggableMarker}
              eventHandlers={{
                dragend: handleMarkerDragEnd,
              }}
              ref={markerRef}
              icon={createIcon(isSelectedInside ? '#dc2626' : '#9333ea', 'Pickup Location', true)}
            >
              <Popup>
                <div className="text-xs space-y-1 font-sans">
                  <strong className="text-rose-600 block text-sm">Pickup Location Pin</strong>
                  <div>
                    {isDraggableMarker ? (
                      <span className="text-slate-600">Drag marker to adjust exact pickup gate or landmark.</span>
                    ) : (
                      <span className="text-slate-600">Current incident location.</span>
                    )}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 pt-1">
                    {selectedLocation[0].toFixed(5)}, {selectedLocation[1].toFixed(5)}
                  </div>
                  <div className="pt-1">
                    <span
                      className={`font-bold ${
                        isSelectedInside ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {isSelectedInside ? '✓ Inside Pune Service Area' : '✕ Outside Supported Area'}
                    </span>
                  </div>
                </div>
              </Popup>
            </Marker>
          )}

          {/* Active Ambulances */}
          {ambulances.map((amb) => (
            <Marker
              key={amb.ambulance_id || amb.id}
              position={[amb.current_lat, amb.current_lng]}
              icon={createIcon('#2563eb', amb.ambulance_id || 'AMB')}
            >
              <Popup>
                <div className="text-xs font-sans">
                  <strong className="text-blue-700">{amb.ambulance_id}</strong> ({amb.type})<br />
                  Status: <strong>{amb.status}</strong><br />
                  Driver: {amb.driver_name || 'Standby'}<br />
                  Equipment: {amb.equipment}
                </div>
              </Popup>
            </Marker>
          ))}

          {/* Hospitals */}
          {hospitals.map((hosp) => (
            <Marker
              key={hosp.hospital_id || hosp.id}
              position={[hosp.latitude, hosp.longitude]}
              icon={createIcon('#059669', hosp.node_id || 'HSP')}
            >
              <Popup>
                <div className="text-xs font-sans">
                  <strong className="text-emerald-700">{hosp.name}</strong><br />
                  {hosp.address}<br />
                  Helpline: {hosp.phone}
                </div>
              </Popup>
            </Marker>
          ))}

          {/* Emergencies */}
          {emergencies.map((emg) => (
            <Marker
              key={emg.emergency_id || emg.id}
              position={[emg.latitude, emg.longitude]}
              icon={createIcon(emg.severity === 'CRITICAL' ? '#b91c1c' : '#ea580c', emg.emergency_id)}
            >
              <Popup>
                <div className="text-xs font-sans">
                  <strong>{emg.emergency_id}</strong><br />
                  Patient: {emg.patient_name || 'Anonymous'}<br />
                  Type: {emg.emergency_type} ({emg.severity})<br />
                  Status: <strong>{emg.status}</strong><br />
                  Address: {emg.address}
                </div>
              </Popup>
            </Marker>
          ))}

          {/* Dijkstra Shortest-Path Route Polyline */}
          {polylineCoords.length > 1 && (
            <>
              <Polyline
                positions={polylineCoords}
                pathOptions={{ color: '#dc2626', weight: 4, dashArray: '8, 8', opacity: 0.9 }}
              />
              {routePath.map((node, i) => (
                <Marker
                  key={`route-node-${i}`}
                  position={[node.lat, node.lng]}
                  icon={createIcon('#7c3aed', node.name)}
                >
                  <Popup>
                    <div className="text-xs font-sans">
                      <strong>Way Node {i + 1}: {node.name}</strong> ({node.id})<br />
                      Shortest-Path Graph Node
                    </div>
                  </Popup>
                </Marker>
              ))}
            </>
          )}
        </MapContainer>
      )}

      {/* Map Legend Overlay */}
      <div className="absolute bottom-2 left-2 bg-slate-900/90 backdrop-blur-md p-2.5 rounded-xl shadow-lg border border-white/10 text-[10px] z-[1000] space-y-1">
        <div className="font-bold text-slate-300">Pune Service Area GIS Legend</div>
        <div className="flex items-center gap-1.5 text-slate-300">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 border border-emerald-300"></span> Service Boundary Polygon
        </div>
        <div className="flex items-center gap-1.5 text-slate-300">
          <span className="w-2.5 h-2.5 rounded-full bg-rose-600 border border-white"></span> Pickup Location Marker
        </div>
        <div className="flex items-center gap-1.5 text-slate-300">
          <span className="w-2.5 h-2.5 rounded-full bg-blue-600"></span> Ambulance Unit
        </div>
        <div className="flex items-center gap-1.5 text-slate-300">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span> Hospital Hub
        </div>
        {polylineCoords.length > 1 && (
          <div className="flex items-center gap-1.5 text-rose-400 font-semibold">
            <span className="w-3 h-0.5 bg-rose-500 border-t border-dashed"></span> Dijkstra Route
          </div>
        )}
      </div>

      {/* Google Maps Credentials Notification Notice */}
      {!googleKeyConfigured && (
        <div className="absolute bottom-2 right-2 max-w-xs bg-slate-900/90 backdrop-blur-md p-2 rounded-xl border border-amber-500/30 text-[10px] text-amber-300 z-[1000] hidden sm:block">
          <span className="font-bold block text-amber-200">GIS Engine Status</span>
          Leaflet + OpenStreetMap engine active. To enable Google Maps JS & Places Autocomplete, configure{' '}
          <code className="bg-black/40 px-1 py-0.5 rounded text-[9px] text-amber-100">
            VITE_GOOGLE_MAPS_API_KEY
          </code>.
        </div>
      )}
    </div>
  );
};
