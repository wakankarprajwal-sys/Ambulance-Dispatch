import React, { useEffect, useState } from 'react';
import { api } from './api';
import { PuneMap } from './PuneMap';
import {
  Truck,
  Navigation,
  Phone,
  CheckCircle,
  LogOut,
  RefreshCw,
  Radio,
  ExternalLink,
  ArrowUpRight,
} from 'lucide-react';

export const DriverPortal: React.FC<{ token: string; onLogout: () => void; user: any }> = ({
  token,
  onLogout,
  user,
}) => {
  const [assignment, setAssignment] = useState<any | null>(null);
  const [driverLocation, setDriverLocation] = useState<[number, number]>([18.5308, 73.8475]);

  const fetchAssignment = async () => {
    try {
      const res = await api.getDriverAssignment(token);
      if (res.assigned) {
        setAssignment(res);
      } else {
        setAssignment(null);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchAssignment();
    const interval = setInterval(fetchAssignment, 10000);
    return () => clearInterval(interval);
  }, []);

  const handleUpdateStatus = async (newStatus: string) => {
    if (!assignment) return;
    try {
      await api.updateStatus(token, assignment.emergency_id, newStatus, `Driver updated status to ${newStatus}`);
      fetchAssignment();
    } catch (err) {
      alert('Failed to update status');
    }
  };

  const handleSendGPS = () => {
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(async (pos) => {
        setDriverLocation([pos.coords.latitude, pos.coords.longitude]);
        try {
          await api.updateDriverLocation(token, pos.coords.latitude, pos.coords.longitude);
          alert('GPS location updated to dispatch');
        } catch (err) {
          console.error(err);
        }
      });
    } else {
      alert('Geolocation not supported');
    }
  };

  const statusLifecycle = [
    { id: 'EN_ROUTE', label: 'Ambulance En Route', color: 'bg-blue-600 hover:bg-blue-500' },
    { id: 'PATIENT_PICKED_UP', label: 'Patient Picked Up', color: 'bg-amber-600 hover:bg-amber-500' },
    { id: 'HOSPITAL_REACHED', label: 'Hospital Reached', color: 'bg-purple-600 hover:bg-purple-500' },
    { id: 'COMPLETED', label: 'Trip Completed', color: 'bg-emerald-600 hover:bg-emerald-500' },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col max-w-md mx-auto shadow-2xl border-x border-white/5 font-sans">
      {/* Top Driver Header */}
      <header className="glass-panel p-4 flex justify-between items-center border-b border-white/10 sticky top-0 z-20">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-500/20 border border-blue-500/30 flex items-center justify-center text-blue-400">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-black text-sm text-white tracking-tight">{user?.fullName || 'Driver'}</h1>
            <span className="text-[10px] text-blue-400 font-bold tracking-wider uppercase block flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span> Unit Active Duty
            </span>
          </div>
        </div>
        <button
          onClick={onLogout}
          className="text-slate-400 hover:text-white p-2 rounded-xl glass-card transition"
          title="Sign Out"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 p-4 space-y-4">
        {/* Live GPS Broadcast Card */}
        <div className="glass-panel p-3.5 rounded-2xl border border-white/10 flex justify-between items-center shadow-lg">
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block flex items-center gap-1">
              <Radio className="w-3 h-3 text-rose-500 animate-pulse" /> Vehicle Telemetry
            </span>
            <span className="font-mono text-xs font-bold text-slate-200">
              {driverLocation[0].toFixed(4)}, {driverLocation[1].toFixed(4)}
            </span>
          </div>
          <button
            onClick={handleSendGPS}
            className="bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 shadow-lg shadow-blue-600/30"
          >
            <Navigation className="w-3.5 h-3.5" /> Broadcast GPS
          </button>
        </div>

        {/* Active Assignment Card */}
        {assignment ? (
          <div className="glass-panel rounded-3xl border-2 border-blue-500/60 p-5 shadow-2xl space-y-4 relative overflow-hidden animate-in fade-in zoom-in-95 duration-300">
            <div className="flex justify-between items-start border-b border-white/10 pb-3">
              <div>
                <span className="text-[10px] font-black text-blue-400 uppercase tracking-widest block">
                  ACTIVE MISSION ASSIGNED
                </span>
                <h2 className="text-xl font-black text-white">{assignment.emergency_id}</h2>
              </div>
              <span className="px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-blue-500/20 text-blue-300 border border-blue-500/40 animate-pulse">
                {assignment.status}
              </span>
            </div>

            {/* Patient & Incident Info */}
            <div className="space-y-2 text-xs">
              <div className="glass-card p-3 rounded-2xl border border-white/5 space-y-1">
                <span className="text-slate-400 text-[10px] font-bold uppercase tracking-wider block">
                  Incident Severity & Type
                </span>
                <div className="flex justify-between items-center">
                  <strong className="text-rose-400 text-sm font-black">
                    {assignment.emergency_type} ({assignment.severity})
                  </strong>
                  <span className="text-slate-300 font-semibold">{assignment.patient_name || 'Anonymous Patient'}</span>
                </div>
                {assignment.contact_number && (
                  <a
                    href={`tel:${assignment.contact_number}`}
                    className="text-blue-400 font-bold flex items-center gap-1.5 pt-1 hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" /> {assignment.contact_number}
                  </a>
                )}
              </div>

              <div className="glass-card p-3 rounded-2xl border border-white/5 space-y-1.5">
                <span className="text-slate-400 text-[10px] font-bold uppercase tracking-wider block">
                  Patient Location in Pune
                </span>
                <span className="text-white font-bold block">{assignment.address || 'Pune Area'}</span>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${assignment.latitude},${assignment.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-bold text-blue-400 hover:text-blue-300 pt-1"
                >
                  Navigate in Google Maps <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              {assignment.hospital_name && (
                <div className="glass-card p-3 rounded-2xl border border-white/5 space-y-1">
                  <span className="text-slate-400 text-[10px] font-bold uppercase tracking-wider block">
                    Assigned Destination Hospital
                  </span>
                  <strong className="text-white block text-sm">{assignment.hospital_name}</strong>
                  <span className="text-slate-400 text-[11px] block">{assignment.hospital_phone}</span>
                </div>
              )}

              {/* Dijkstra Closest Distance Telemetry */}
              <div className="glass-card p-3 rounded-2xl border border-blue-500/30 bg-blue-950/20 space-y-1">
                <span className="text-blue-300 text-[10px] font-black uppercase tracking-wider block flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-blue-400 animate-ping"></span>
                  C++ Dijkstra Shortest Road Distance Telemetry
                </span>
                <div className="flex justify-between items-center text-xs">
                  <div>
                    <span className="text-slate-400 block text-[11px]">Closest Road Distance:</span>
                    <strong className="text-white text-sm">
                      {assignment.dijkstra_distance_km ? `${assignment.dijkstra_distance_km} km` : `${assignment.distance_km || 0} km`}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Estimated Travel Time:</span>
                    <strong className="text-blue-400 text-sm">
                      {assignment.dijkstra_eta_minutes ? `${assignment.dijkstra_eta_minutes} mins` : `${assignment.eta_minutes || 0} mins`}
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Interactive Map View with Dijkstra Route */}
            <div className="space-y-1.5">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Live Route & Patient Pin Map
              </span>
              <div className="h-56 rounded-2xl overflow-hidden border border-white/10 shadow-inner">
                <PuneMap
                  center={[assignment.latitude, assignment.longitude]}
                  selectedLocation={[assignment.latitude, assignment.longitude]}
                  ambulances={[
                    {
                      ambulance_id: assignment.ambulance_code || 'MY-AMB',
                      type: 'ALS',
                      current_lat: driverLocation[0],
                      current_lng: driverLocation[1],
                      status: assignment.status,
                    },
                  ]}
                  routePath={assignment.routePath || []}
                  height="100%"
                  zoom={13}
                />
              </div>
            </div>

            {/* Trip Lifecycle Progress Actions */}
            <div className="space-y-2 pt-2 border-t border-white/10">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">
                Update Trip Lifecycle Progress
              </span>
              <div className="grid grid-cols-2 gap-2 text-xs font-bold">
                {statusLifecycle.map((st) => (
                  <button
                    key={st.id}
                    onClick={() => handleUpdateStatus(st.id)}
                    className={`p-3 rounded-xl text-white transition text-center shadow-lg flex items-center justify-center gap-1.5 ${st.color} ${
                      assignment.status === st.id ? 'ring-2 ring-white font-black' : ''
                    }`}
                  >
                    <span>{st.label}</span>
                    <ArrowUpRight className="w-3.5 h-3.5 opacity-70" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="glass-panel rounded-3xl p-8 border border-white/10 text-center space-y-4 shadow-xl my-8">
            <div className="w-14 h-14 rounded-full bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center mx-auto text-emerald-400">
              <CheckCircle className="w-7 h-7" />
            </div>
            <div>
              <h3 className="font-bold text-white text-base">Vehicle on Standby</h3>
              <p className="text-xs text-slate-400 mt-1">
                You are currently available in the Pune fleet registry. The C++ dispatch engine will recommend your unit based on distance & triage priority.
              </p>
            </div>
            <button
              onClick={fetchAssignment}
              className="glass-card hover:bg-white/10 text-slate-300 font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 mx-auto transition"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Check for New Mission
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
