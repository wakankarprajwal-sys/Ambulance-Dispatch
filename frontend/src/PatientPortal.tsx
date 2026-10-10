import React, { useState } from 'react';
import { api } from './api';
import { PuneMap } from './PuneMap';
import { AlertCircle, PhoneCall, Navigation } from 'lucide-react';

export const PatientPortal: React.FC = () => {
  const [patientName, setPatientName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyType, setEmergencyType] = useState('CARDIAC');
  const [severity, setSeverity] = useState('CRITICAL');
  const [additionalInfo] = useState('');
  const [location, setLocation] = useState<[number, number]>([18.5204, 73.8567]);
  const [locationFromGPS, setLocationFromGPS] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [activeEmergencyId, setActiveEmergencyId] = useState<string | null>(null);
  const [trackingData, setTrackingData] = useState<any | null>(null);
  const [trackInputId, setTrackInputId] = useState('');

  const requestGPS = () => {
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setLocation([pos.coords.latitude, pos.coords.longitude]);
          setLocationFromGPS(true);
        },
        () => {
          alert('GPS permission denied or unavailable. You can click on the map to set location.');
        }
      );
    }
  };

  const handleSOS = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.createEmergency({
        patientName,
        contactNumber,
        address,
        latitude: location[0],
        longitude: location[1],
        locationFromGPS,
        emergencyType,
        severity,
        additionalInfo,
        source: 'APP',
      });
      if (res.emergencyId) {
        setActiveEmergencyId(res.emergencyId);
        fetchTracking(res.emergencyId);
      }
    } catch (err) {
      alert('Failed to submit emergency request. Check backend connection.');
    } finally {
      setSubmitting(false);
    }
  };

  const fetchTracking = async (id: string) => {
    try {
      const res = await api.trackEmergency(id);
      setTrackingData(res);
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="max-w-4xl mx-auto p-4 space-y-6">
      {/* Prototype Banner */}
      <div className="bg-amber-100 border-l-4 border-amber-500 text-amber-800 p-4 rounded text-sm flex items-start gap-2">
        <AlertCircle className="w-5 h-5 flex-shrink-0 text-amber-600 mt-0.5" />
        <div>
          <span className="font-semibold">Academic Prototype Only:</span> This application is an educational DS & OOPS demonstration for Pune, Maharashtra. It is not connected to a live dispatch service or real emergency helpline. In an actual emergency in India, please call 112.
        </div>
      </div>

      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center border-b pb-4 gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Pune Emergency Ambulance Portal</h1>
          <p className="text-sm text-gray-600">Quick emergency assistance — No login required</p>
        </div>
        <div className="flex items-center gap-3 bg-red-50 border border-red-200 px-4 py-2 rounded-lg">
          <PhoneCall className="w-5 h-5 text-red-600 animate-pulse" />
          <div>
            <div className="text-xs text-red-600 font-semibold uppercase">Helpline (Simulated)</div>
            <div className="text-sm font-bold text-red-800">+91-XXXX-XXXXXX</div>
          </div>
        </div>
      </div>

      {/* Active Request Tracker */}
      {activeEmergencyId && (
        <div className="bg-white border-2 border-red-500 rounded-xl p-6 shadow-sm space-y-4">
          <div className="flex justify-between items-center border-b pb-3">
            <div>
              <span className="text-xs font-semibold text-gray-500">EMERGENCY ID</span>
              <h2 className="text-xl font-bold text-red-600">{activeEmergencyId}</h2>
            </div>
            <span className="px-3 py-1 bg-red-100 text-red-700 font-bold rounded-full text-sm">
              {trackingData?.status || 'PENDING'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div className="bg-gray-50 p-3 rounded">
              <span className="text-gray-500 text-xs block">ASSIGNED AMBULANCE</span>
              <span className="font-semibold text-gray-800">
                {trackingData?.ambulance_code ? `${trackingData.ambulance_code} (${trackingData.ambulance_type})` : 'Awaiting assignment...'}
              </span>
            </div>
            <div className="bg-gray-50 p-3 rounded">
              <span className="text-gray-500 text-xs block">ASSIGNED HOSPITAL</span>
              <span className="font-semibold text-gray-800">
                {trackingData?.hospital_name || 'To be determined'}
              </span>
            </div>
            <div className="bg-gray-50 p-3 rounded">
              <span className="text-gray-500 text-xs block">SEVERITY / TYPE</span>
              <span className="font-semibold text-gray-800">
                {trackingData?.severity} • {trackingData?.emergency_type}
              </span>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => fetchTracking(activeEmergencyId)}
              className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded text-sm font-medium transition"
            >
              Refresh Status
            </button>
            <button
              onClick={() => setActiveEmergencyId(null)}
              className="px-4 py-2 text-gray-500 hover:text-gray-700 text-sm font-medium"
            >
              Book Another Emergency
            </button>
          </div>
        </div>
      )}

      {/* Booking Form & Map */}
      {!activeEmergencyId && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleSOS} className="lg:col-span-5 space-y-4 bg-white p-6 border rounded-xl shadow-sm">
            <h3 className="font-bold text-gray-800 text-lg flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-red-600" /> Emergency Information
            </h3>

            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase">Emergency Type</label>
              <select
                value={emergencyType}
                onChange={(e) => setEmergencyType(e.target.value)}
                className="mt-1 block w-full rounded border-gray-300 border p-2 text-sm focus:ring-red-500 focus:border-red-500"
              >
                <option value="CARDIAC">Cardiac Emergency</option>
                <option value="ACCIDENT">Road Accident / Trauma</option>
                <option value="BREATHING">Breathing Difficulty</option>
                <option value="PREGNANCY">Pregnancy / Labor</option>
                <option value="STROKE">Stroke / Neurological</option>
                <option value="OTHER">Other Medical Emergency</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase">Severity</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                className="mt-1 block w-full rounded border-gray-300 border p-2 text-sm focus:ring-red-500 focus:border-red-500"
              >
                <option value="CRITICAL">Critical (Life-threatening)</option>
                <option value="HIGH">High (Urgent care needed)</option>
                <option value="MEDIUM">Medium (Stable but urgent)</option>
                <option value="LOW">Low (Non-emergency transport)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase">Patient Name (Optional)</label>
              <input
                type="text"
                placeholder="Enter patient name"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                className="mt-1 block w-full rounded border-gray-300 border p-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase">Contact Phone (Optional)</label>
              <input
                type="tel"
                placeholder="Mobile number for dispatcher"
                value={contactNumber}
                onChange={(e) => setContactNumber(e.target.value)}
                className="mt-1 block w-full rounded border-gray-300 border p-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase">Address / Landmark</label>
              <input
                type="text"
                placeholder="e.g. Near Swargate Bus Stand, Pune"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="mt-1 block w-full rounded border-gray-300 border p-2 text-sm"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={requestGPS}
                className="text-xs text-blue-600 hover:text-blue-800 font-semibold flex items-center gap-1"
              >
                <Navigation className="w-4 h-4" /> Use Current GPS Location
              </button>
              <span className="text-xs text-gray-500">
                {location[0].toFixed(4)}, {location[1].toFixed(4)}
              </span>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-3 px-4 rounded-lg shadow-md hover:shadow-lg transition flex items-center justify-center gap-2 text-base"
            >
              <AlertCircle className="w-5 h-5" />
              {submitting ? 'Requesting...' : 'REQUEST EMERGENCY AMBULANCE'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-2">
            <div className="flex justify-between items-center text-xs text-gray-500 px-1">
              <span>Click anywhere on the map to set patient location pin</span>
              <span>Pune Area</span>
            </div>
            <PuneMap
              center={location}
              selectedLocation={location}
              onLocationSelect={(lat, lng) => {
                setLocation([lat, lng]);
                setLocationFromGPS(false);
              }}
              height="450px"
            />
          </div>
        </div>
      )}

      {/* Manual Track Form */}
      <div className="border-t pt-4">
        <h4 className="text-sm font-semibold text-gray-700 mb-2">Already have an Emergency ID? Track it here:</h4>
        <div className="flex gap-2 max-w-md">
          <input
            type="text"
            placeholder="e.g. EMG-20261010-0001"
            value={trackInputId}
            onChange={(e) => setTrackInputId(e.target.value)}
            className="rounded border border-gray-300 p-2 text-sm flex-1"
          />
          <button
            onClick={() => {
              if (trackInputId.trim()) {
                setActiveEmergencyId(trackInputId.trim());
                fetchTracking(trackInputId.trim());
              }
            }}
            className="bg-gray-800 hover:bg-gray-900 text-white px-4 py-2 rounded text-sm font-medium"
          >
            Track
          </button>
        </div>
      </div>
    </div>
  );
};
