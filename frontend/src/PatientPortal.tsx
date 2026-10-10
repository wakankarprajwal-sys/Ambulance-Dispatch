import React, { useState } from 'react';
import { api } from './api';
import { PuneMap } from './PuneMap';
import {
  AlertCircle,
  PhoneCall,
  Navigation,
  Activity,
  HeartPulse,
  Flame,
  Baby,
  Stethoscope,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  MapPin,
  Clock,
  Ambulance,
  CheckCircle2,
} from 'lucide-react';

export const PatientPortal: React.FC = () => {
  const [patientName, setPatientName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyType, setEmergencyType] = useState('CARDIAC');
  const [severity, setSeverity] = useState('CRITICAL');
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
          alert('GPS permission denied. Please click on the map to set location.');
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
        additionalInfo: 'Emergency requested from patient UI',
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

  const emergencyCategories = [
    { id: 'CARDIAC', label: 'Cardiac Emergency', icon: HeartPulse, color: 'from-rose-500 to-red-600', ring: 'ring-rose-500' },
    { id: 'ACCIDENT', label: 'Road Trauma / Crash', icon: Flame, color: 'from-amber-500 to-orange-600', ring: 'ring-amber-500' },
    { id: 'BREATHING', label: 'Breathing Difficulty', icon: Activity, color: 'from-cyan-500 to-blue-600', ring: 'ring-cyan-500' },
    { id: 'PREGNANCY', label: 'Maternity / Labor', icon: Baby, color: 'from-fuchsia-500 to-pink-600', ring: 'ring-fuchsia-500' },
    { id: 'OTHER', label: 'General Medical', icon: Stethoscope, color: 'from-emerald-500 to-teal-600', ring: 'ring-emerald-500' },
  ];

  return (
    <div className="max-w-6xl mx-auto p-4 md:p-6 space-y-6">
      {/* Top Banner Notice */}
      <div className="glass-card rounded-2xl p-4 border border-amber-500/20 bg-gradient-to-r from-amber-500/10 via-slate-900 to-slate-900 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center flex-shrink-0">
            <ShieldCheck className="w-5 h-5 text-amber-400" />
          </div>
          <div className="text-xs">
            <span className="font-bold text-amber-300 block text-sm">Academic Prototype Mode (Pune)</span>
            <span className="text-slate-400">
              Demonstration of real C++ Dijkstra Shortest-Path & Priority Queue Algorithms. For real emergencies in India, call <strong className="text-white">112</strong>.
            </span>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-2 bg-rose-500/10 border border-rose-500/30 px-3.5 py-2 rounded-xl text-xs">
          <PhoneCall className="w-4 h-4 text-rose-400 animate-pulse" />
          <div>
            <span className="text-[10px] text-rose-400 font-bold block">SIMULATED HELPLINE</span>
            <span className="font-mono font-bold text-white">+91-XXXX-XXXXXX</span>
          </div>
        </div>
      </div>

      {/* Active Incident Tracking Screen */}
      {activeEmergencyId && (
        <div className="glass-panel border-2 border-rose-500/60 rounded-3xl p-6 md:p-8 shadow-2xl relative overflow-hidden space-y-6 animate-in fade-in zoom-in-95 duration-300">
          <div className="absolute top-0 right-0 w-96 h-96 bg-rose-600/10 rounded-full blur-3xl pointer-events-none" />

          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-white/10 pb-6">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-600/20 border border-rose-500/40 flex items-center justify-center">
                <Ambulance className="w-6 h-6 text-rose-400" />
              </div>
              <div>
                <span className="text-[10px] font-bold text-rose-400 tracking-wider uppercase block">
                  INCIDENT REGISTERED • C++ DISPATCH ACTIVE
                </span>
                <h2 className="text-2xl font-black text-white tracking-tight">{activeEmergencyId}</h2>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="px-4 py-1.5 rounded-full text-xs font-black uppercase tracking-wider bg-rose-500/20 text-rose-300 border border-rose-500/30 animate-pulse">
                Status: {trackingData?.status || 'PENDING DISPATCH'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="glass-card p-4 rounded-2xl border border-white/5 space-y-1">
              <span className="text-slate-400 font-medium block">ASSIGNED AMBULANCE</span>
              <strong className="text-base text-white block">
                {trackingData?.ambulance_code ? `${trackingData.ambulance_code} (${trackingData.ambulance_type})` : 'Calculating Nearest Unit...'}
              </strong>
              <span className="text-slate-400 text-[11px]">
                {trackingData?.ambulance_code ? 'Driver on duty' : 'Evaluating Pune graph nodes'}
              </span>
            </div>

            <div className="glass-card p-4 rounded-2xl border border-white/5 space-y-1">
              <span className="text-slate-400 font-medium block">TRIAGE SEVERITY & TYPE</span>
              <strong className="text-base text-rose-400 block">
                {trackingData?.severity || severity} • {trackingData?.emergency_type || emergencyType}
              </strong>
              <span className="text-slate-400 text-[11px]">Priority Queue weight assigned</span>
            </div>

            <div className="glass-card p-4 rounded-2xl border border-white/5 space-y-1">
              <span className="text-slate-400 font-medium block">DESTINATION HOSPITAL</span>
              <strong className="text-base text-white block">
                {trackingData?.hospital_name || 'KEM Hospital (Primary Hub)'}
              </strong>
              <span className="text-slate-400 text-[11px]">
                {trackingData?.hospital_phone || 'Helpline: 020-26128000'}
              </span>
            </div>
          </div>

          {/* Lifecycle Progress Timeline */}
          <div className="glass-card p-4 rounded-2xl border border-white/5 space-y-3">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Trip Lifecycle & Real-Time Progress
            </span>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
              {[
                { key: 'PENDING', label: '1. Incident Received' },
                { key: 'ASSIGNED', label: '2. Unit Assigned' },
                { key: 'EN_ROUTE', label: '3. En Route to Patient' },
                { key: 'COMPLETED', label: '4. Hospital Reached' },
              ].map((step, idx) => {
                const isCurrent = (trackingData?.status || 'PENDING') === step.key;
                const isPast = ['COMPLETED'].includes(trackingData?.status || '') ||
                  (['HOSPITAL_REACHED'].includes(trackingData?.status || '') && idx < 3) ||
                  (['PATIENT_PICKED_UP', 'EN_ROUTE'].includes(trackingData?.status || '') && idx < 2);
                return (
                  <div
                    key={step.key}
                    className={`p-2.5 rounded-xl border text-center transition ${
                      isCurrent
                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 ring-1 ring-rose-500 font-bold'
                        : isPast
                        ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30 font-semibold'
                        : 'glass-panel text-slate-500 border-white/5'
                    }`}
                  >
                    <div className="flex items-center justify-center gap-1">
                      {isPast && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                      <span>{step.label}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Map of Patient and Assigned Ambulance */}
          <div className="space-y-2">
            <div className="flex justify-between items-center text-xs px-1">
              <span className="text-slate-300 font-bold flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-rose-500" /> Patient Location & Responding Ambulance Live Map
              </span>
              <span className="text-slate-400 text-[11px]">
                {trackingData?.latitude ? `${trackingData.latitude.toFixed(4)}, ${trackingData.longitude.toFixed(4)}` : 'Pune'}
              </span>
            </div>

            <div className="h-64 rounded-2xl overflow-hidden border border-white/10 shadow-inner">
              <PuneMap
                center={trackingData?.latitude ? [trackingData.latitude, trackingData.longitude] : location}
                selectedLocation={trackingData?.latitude ? [trackingData.latitude, trackingData.longitude] : location}
                ambulances={
                  trackingData?.amb_lat && trackingData?.amb_lng
                    ? [
                        {
                          ambulance_id: trackingData.ambulance_code || 'AMB',
                          type: trackingData.ambulance_type || 'ALS',
                          current_lat: trackingData.amb_lat,
                          current_lng: trackingData.amb_lng,
                          status: trackingData.status || 'ASSIGNED',
                        },
                      ]
                    : []
                }
                height="100%"
                zoom={13}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              onClick={() => fetchTracking(activeEmergencyId)}
              className="px-5 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-rose-600/30 flex items-center gap-2 cursor-pointer"
            >
              <Clock className="w-4 h-4" /> Refresh Real-Time Status
            </button>
            <button
              onClick={() => setActiveEmergencyId(null)}
              className="text-slate-400 hover:text-white text-xs font-medium px-3 py-2 transition cursor-pointer"
            >
              Submit Another Request
            </button>
          </div>
        </div>
      )}

      {/* Main Request Form & Leaflet Visualizer */}
      {!activeEmergencyId && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Booking Form (5 Cols) */}
          <form
            onSubmit={handleSOS}
            className="lg:col-span-5 glass-panel p-6 rounded-3xl border border-white/10 shadow-2xl space-y-5"
          >
            <div>
              <div className="flex items-center gap-2 text-rose-400 font-bold text-xs uppercase tracking-wider mb-1">
                <Sparkles className="w-4 h-4" /> Instant Emergency Request
              </div>
              <h2 className="text-xl font-black text-white">Select Emergency Type</h2>
              <p className="text-xs text-slate-400">No account required. Instant dispatch to nearest unit.</p>
            </div>

            {/* Quick Emergency Category Picker */}
            <div className="grid grid-cols-2 gap-2">
              {emergencyCategories.map((cat) => {
                const Icon = cat.icon;
                const isSelected = emergencyType === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setEmergencyType(cat.id)}
                    className={`p-3 rounded-2xl border text-left transition relative overflow-hidden flex flex-col justify-between h-20 ${
                      isSelected
                        ? `bg-gradient-to-br ${cat.color} text-white border-transparent ring-2 ${cat.ring} shadow-lg`
                        : 'glass-card border-white/5 text-slate-300 hover:border-white/20'
                    }`}
                  >
                    <Icon className="w-5 h-5 opacity-90" />
                    <span className="font-bold text-[11px] leading-tight">{cat.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Severity Pill Selector */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                Severity Level (Priority Queue Weight)
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'CRITICAL', label: 'Critical', bg: 'bg-rose-500/20 text-rose-300 border-rose-500/40' },
                  { id: 'HIGH', label: 'High', bg: 'bg-orange-500/20 text-orange-300 border-orange-500/40' },
                  { id: 'MEDIUM', label: 'Medium', bg: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
                ].map((sev) => (
                  <button
                    key={sev.id}
                    type="button"
                    onClick={() => setSeverity(sev.id)}
                    className={`py-2 rounded-xl text-xs font-bold border transition text-center ${
                      severity === sev.id
                        ? `${sev.bg} ring-2 ring-rose-500 font-black`
                        : 'glass-card text-slate-400 border-white/5 hover:text-white'
                    }`}
                  >
                    {sev.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Patient Optional Details */}
            <div className="space-y-3 pt-1">
              <div>
                <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block mb-1">
                  Patient Name <span className="text-slate-500 font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Ramesh Kulkarni"
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                  className="w-full glass-card border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-hidden focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block mb-1">
                  Contact Mobile <span className="text-slate-500 font-normal">(Optional)</span>
                </label>
                <input
                  type="tel"
                  placeholder="10-digit mobile number"
                  value={contactNumber}
                  onChange={(e) => setContactNumber(e.target.value)}
                  className="w-full glass-card border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-hidden focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block mb-1">
                  Address / Pune Landmark
                </label>
                <input
                  type="text"
                  placeholder="e.g. Near Deccan Gymkhana, Pune"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full glass-card border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-hidden focus:ring-2 focus:ring-rose-500"
                />
              </div>
            </div>

            {/* GPS Trigger */}
            <div className="flex items-center justify-between text-xs pt-1">
              <button
                type="button"
                onClick={requestGPS}
                className="text-rose-400 hover:text-rose-300 font-bold flex items-center gap-1.5 transition"
              >
                <Navigation className="w-4 h-4" /> Detect GPS Location
              </button>
              <span className="text-[11px] text-slate-400 font-mono">
                {location[0].toFixed(4)}, {location[1].toFixed(4)}
              </span>
            </div>

            {/* Big Red SOS Button */}
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-4 px-6 rounded-2xl font-black text-sm uppercase tracking-wider text-white bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 shadow-2xl shadow-rose-600/50 transition-all flex items-center justify-center gap-3 cursor-pointer sos-glow"
            >
              <AlertCircle className="w-5 h-5 animate-pulse" />
              {submitting ? 'DISPATCHING AMBULANCE...' : 'REQUEST EMERGENCY AMBULANCE'}
              <ArrowRight className="w-5 h-5" />
            </button>
          </form>

          {/* Interactive Map & Incident Search (7 Cols) */}
          <div className="lg:col-span-7 space-y-4">
            <div className="glass-panel p-4 rounded-3xl border border-white/10 shadow-2xl space-y-3">
              <div className="flex justify-between items-center text-xs px-1">
                <span className="font-bold text-slate-200 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-rose-500" /> Interactive Pune Map Pin Selection
                </span>
                <span className="text-slate-400 text-[11px]">Click anywhere to relocate pin</span>
              </div>

              <PuneMap
                center={location}
                selectedLocation={location}
                onLocationSelect={(lat, lng) => {
                  setLocation([lat, lng]);
                  setLocationFromGPS(false);
                }}
                height="460px"
              />
            </div>

            {/* Incident Tracker Card */}
            <div className="glass-card p-4 rounded-2xl border border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
              <div>
                <span className="font-bold text-white block">Track Existing Emergency Request</span>
                <span className="text-slate-400 text-[11px]">Enter your emergency reference number (e.g. EMG-20261010-0001)</span>
              </div>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <input
                  type="text"
                  placeholder="EMG ID"
                  value={trackInputId}
                  onChange={(e) => setTrackInputId(e.target.value)}
                  className="glass-card border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 flex-1 sm:w-44 focus:outline-hidden"
                />
                <button
                  onClick={() => {
                    if (trackInputId.trim()) {
                      setActiveEmergencyId(trackInputId.trim());
                      fetchTracking(trackInputId.trim());
                    }
                  }}
                  className="bg-slate-800 hover:bg-slate-700 text-white font-bold px-4 py-2 rounded-xl transition"
                >
                  Track
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
