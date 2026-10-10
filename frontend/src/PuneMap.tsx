import React, { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';

// Fix Leaflet's default icon path issues in React
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

// Custom colored icons
const createIcon = (color: string) =>
  new L.DivIcon({
    className: 'custom-div-icon',
    html: `<div style="background-color: ${color}; width: 14px; height: 14px; border-radius: 50%; border: 2px solid white; box-shadow: 0 0 6px rgba(0,0,0,0.5);"></div>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7],
  });

const patientIcon = createIcon('#ef4444');
const ambulanceIcon = createIcon('#3b82f6');
const hospitalIcon = createIcon('#10b981');

interface MapViewProps {
  center?: [number, number];
  zoom?: number;
  ambulances?: any[];
  hospitals?: any[];
  emergencies?: any[];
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
  selectedLocation = null,
  onLocationSelect,
  height = '400px',
}) => {
  return (
    <div style={{ height, width: '100%', borderRadius: '0.5rem', overflow: 'hidden' }} className="border border-gray-300">
      <MapContainer center={center} zoom={zoom} style={{ height: '100%', width: '100%' }}>
        <ChangeView center={center} zoom={zoom} />
        <LocationPicker onSelect={onLocationSelect} />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {/* Selected location marker */}
        {selectedLocation && (
          <Marker position={selectedLocation} icon={patientIcon}>
            <Popup>Selected Location: {selectedLocation[0].toFixed(4)}, {selectedLocation[1].toFixed(4)}</Popup>
          </Marker>
        )}

        {/* Ambulances */}
        {ambulances.map((amb) => (
          <Marker
            key={amb.ambulance_id || amb.id}
            position={[amb.current_lat, amb.current_lng]}
            icon={ambulanceIcon}
          >
            <Popup>
              <strong>{amb.ambulance_id}</strong> ({amb.type})<br />
              Status: {amb.status}<br />
              Driver: {amb.driver_name || 'Unassigned'}
            </Popup>
          </Marker>
        ))}

        {/* Hospitals */}
        {hospitals.map((hosp) => (
          <Marker
            key={hosp.hospital_id || hosp.id}
            position={[hosp.latitude, hosp.longitude]}
            icon={hospitalIcon}
          >
            <Popup>
              <strong>{hosp.name}</strong><br />
              {hosp.address}<br />
              Phone: {hosp.phone}
            </Popup>
          </Marker>
        ))}

        {/* Emergencies */}
        {emergencies.map((emg) => (
          <Marker
            key={emg.emergency_id || emg.id}
            position={[emg.latitude, emg.longitude]}
            icon={patientIcon}
          >
            <Popup>
              <strong>{emg.emergency_id}</strong><br />
              Patient: {emg.patient_name || 'Anonymous'}<br />
              Type: {emg.emergency_type} ({emg.severity})<br />
              Status: {emg.status}
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
};
