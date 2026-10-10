import React, { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';

// Fix Leaflet default icon paths in bundlers
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

// Custom markers with labels
const createIcon = (color: string, label: string) =>
  new L.DivIcon({
    className: 'custom-map-icon',
    html: `
      <div style="display:flex; flex-direction:column; align-items:center;">
        <div style="background-color: ${color}; width: 16px; height: 16px; border-radius: 50%; border: 2px solid white; box-shadow: 0 2px 6px rgba(0,0,0,0.5);"></div>
        <span style="font-size: 9px; font-weight: 800; background: rgba(0,0,0,0.7); color: white; padding: 1px 4px; border-radius: 4px; margin-top: 2px; white-space: nowrap;">
          ${label}
        </span>
      </div>
    `,
    iconSize: [20, 30],
    iconAnchor: [10, 8],
  });

interface MapViewProps {
  center?: [number, number];
  zoom?: number;
  ambulances?: any[];
  hospitals?: any[];
  emergencies?: any[];
  routePath?: Array<{ id: string; name: string; lat: number; lng: number }>;
  selectedLocation?: [number, number] | null;
  onLocationSelect?: (lat: number, lng: number) => void;
  height?: string;
}

function ChangeView({ center, zoom }: { center: [number, number]; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, zoom);
  }, [center, zoom, map]);
  return null;
}

function LocationPicker({ onSelect }: { onSelect?: (lat: number, lng: number) => void }) {
  const map = useMap();
  useEffect(() => {
    if (!onSelect) return;
    const handleClick = (e: L.LeafletMouseEvent) => {
      onSelect(e.latlng.lat, e.latlng.lng);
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
  height = '400px',
}) => {
  // Convert routePath nodes to polyline coordinates
  const polylineCoords: [number, number][] = routePath.map((node) => [node.lat, node.lng]);

  return (
    <div style={{ height, width: '100%', borderRadius: '0.75rem', overflow: 'hidden' }} className="border border-gray-300 shadow-inner relative">
      <MapContainer center={center} zoom={zoom} style={{ height: '100%', width: '100%' }}>
        <ChangeView center={center} zoom={zoom} />
        <LocationPicker onSelect={onLocationSelect} />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {/* Selected location marker */}
        {selectedLocation && (
          <Marker position={selectedLocation} icon={createIcon('#dc2626', 'Patient')}>
            <Popup>
              <strong>Selected Patient Location</strong><br />
              Coords: {selectedLocation[0].toFixed(4)}, {selectedLocation[1].toFixed(4)}
            </Popup>
          </Marker>
        )}

        {/* Ambulances */}
        {ambulances.map((amb) => (
          <Marker
            key={amb.ambulance_id || amb.id}
            position={[amb.current_lat, amb.current_lng]}
            icon={createIcon('#2563eb', amb.ambulance_id || 'AMB')}
          >
            <Popup>
              <strong>{amb.ambulance_id}</strong> ({amb.type})<br />
              Status: <strong>{amb.status}</strong><br />
              Driver: {amb.driver_name || 'Standby'}<br />
              Equipment: {amb.equipment}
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
              <strong>{hosp.name}</strong><br />
              {hosp.address}<br />
              Helpline: {hosp.phone}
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
              <strong>{emg.emergency_id}</strong><br />
              Patient: {emg.patient_name || 'Anonymous'}<br />
              Type: {emg.emergency_type} ({emg.severity})<br />
              Status: <strong>{emg.status}</strong><br />
              Address: {emg.address}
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
                  <strong>Way Node {i + 1}: {node.name}</strong> ({node.id})<br />
                  Shortest-Path Graph Node
                </Popup>
              </Marker>
            ))}
          </>
        )}
      </MapContainer>

      {/* Legend Overlay */}
      <div className="absolute bottom-2 left-2 bg-white/90 backdrop-blur-xs p-2 rounded-lg shadow border border-gray-200 text-[10px] z-[1000] space-y-1">
        <div className="font-bold text-gray-700">Map Legend (Pune)</div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-blue-600"></span> Ambulance Unit
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span> Hospital Hub
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-red-600"></span> Emergency Incident
        </div>
        {polylineCoords.length > 1 && (
          <div className="flex items-center gap-1.5 text-red-600 font-semibold">
            <span className="w-3 h-0.5 bg-red-600 border-t border-dashed"></span> Dijkstra Route Path
          </div>
        )}
      </div>
    </div>
  );
};
