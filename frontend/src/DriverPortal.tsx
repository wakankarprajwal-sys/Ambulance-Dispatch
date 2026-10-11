import React, { useEffect, useState } from 'react';
import { api } from './api';
import { PuneMap } from './PuneMap';
import { useToast } from './ToastContext';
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
  Loader2,
  CheckCircle2,
} from 'lucide-react';

export const DriverPortal: React.FC<{ token: string; onLogout: () => void; user: any }> = ({
  token,
  onLogout,
  user,
}) => {
  const { toast } = useToast();
  const [assignment, setAssignment] = useState<any | null>(null);
  const [driverLocation, setDriverLocation] = useState<[number, number]>([18.5308, 73.8475]);
  const [updatingStatus, setUpdatingStatus] = useState<string | null>(null);
  const [broadcastingGps, setBroadcastingGps] = useState(false);
  const [lastTelemetrySync, setLastTelemetrySync] = useState<string>('');

  const fetchAssignment = async () => {
    try {
      const res = await api.getDriverAssignment(token);
      if (res.assigned) {
        setAssignment(res);
      } else {
        setAssignment(null);
      }
      setLastTelemetrySync(new Date().toLocaleTimeString());
    } catch (err) {
      console.error('Error fetching driver assignment', err);
    }
  };

  useEffect(() => {
    fetchAssignment();
    const interval = setInterval(fetchAssignment, 6000);
    return () => clearInterval(interval);
  }, []);

  const handleUpdateStatus = async (newStatus: string) => {
    if (!assignment || updatingStatus) return;
    setUpdatingStatus(newStatus);
    try {
      await api.updateStatus(token, assignment.emergency_id, newStatus, `Driver updated status to ${newStatus}`);
      toast({
        type: 'success',
        title: 'Mission Status Updated',
        message: `Incident ${assignment.emergency_id} transitioned to ${newStatus}.`,
      });
      await fetchAssignment();
    } catch (err) {
      toast({
        type: 'error',
        title: 'Status Update Failed',
        message: 'Could not record status with dispatch server. Check network connection.',
      });
    } finally {
      setUpdatingStatus(null);
    }
  };

  const handleSendGPS = () => {
    if (!('geolocation' in navigator)) {
      toast({
        type: 'error',
        title: 'GPS Unavailable',
        message: 'Browser Geolocation API is not supported on this device.',
      });
      return;
    }

    setBroadcastingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setDriverLocation([lat, lng]);
        try {
          await api.updateDriverLocation(token, lat, lng);
          toast({
            type: 'success',
            title: 'Telemetry Broadcast',
            message: `Current coordinates (${lat.toFixed(4)}, ${lng.toFixed(4)}) synced with Pune dispatch map.`,
          });
        } catch (err) {
          toast({
            type: 'error',
            title: 'Sync Error',
            message: 'Failed to upload telemetry to C++ dispatch server.',
          });
        } finally {
          setBroadcastingGps(false);
        }
      },
      () => {
        setBroadcastingGps(false);
        toast({
          type: 'error',
          title: 'Permission Denied',
          message: 'Unable to access device GPS coordinates. Permission was rejected or timed out.',
        });
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  // Structured lifecycle workflow
  const statusLifecycle = [
    { id: 'EN_ROUTE', label: '1. En Route to Patient', desc: 'Departing station for patient pickup', color: 'from-blue-600 to-indigo-600' },
    { id: 'PATIENT_PICKED_UP', label: '2. Patient Picked Up', desc: 'Patient boarded ambulance safely', color: 'from-amber-600 to-orange-600' },
    { id: 'HOSPITAL_REACHED', label: '3. Hospital Reached', desc: 'Arrived at emergency triage hospital', color: 'from-purple-600 to-violet-600' },
    { id: 'COMPLETED', label: '4. Mission Completed', desc: 'Patient admitted & unit available', color: 'from-emerald-600 to-teal-600' },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col max-w-lg mx-auto shadow-2xl border-x border-white/5 font-sans">
      {/* Top Driver Header */}
      <header className="glass-panel p-4 flex justify-between items-center border-b border-white/10 sticky top-0 z-20 backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 border border-blue-400/30 flex items-center justify-center text-white shadow-lg shadow-blue-500/20">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-black text-sm text-white tracking-tight">{user?.fullName || 'Ambulance Driver'}</h1>
              <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/40">
                DUTY ACTIVE
              </span>
            </div>
            <span className="text-[10px] text-slate-400 font-medium block">
              Vehicle telemetry linked &bull; Unit ready
            </span>
          </div>
        </div>

        <button
          onClick={onLogout}
          className="text-slate-400 hover:text-white p-2.5 rounded-xl glass-card transition border border-white/10 hover:border-rose-500/40"
          title="Sign Out"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 p-4 space-y-4">
        {/* Live GPS Broadcast Card */}
        <div className="glass-panel p-4 rounded-2xl border border-white/10 flex justify-between items-center shadow-lg">
          <div>
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-rose-500 animate-pulse" /> Live Telemetry
            </span>
            <span className="font-mono text-xs font-bold text-slate-200 block pt-0.5">
              {driverLocation[0].toFixed(5)}, {driverLocation[1].toFixed(5)}
            </span>
            {lastTelemetrySync && (
              <span className="text-[10px] text-slate-500 block">Synced: {lastTelemetrySync}</span>
            )}
          </div>

          <button
            onClick={handleSendGPS}
            disabled={broadcastingGps}
            className="bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold text-xs px-4 py-2.5 rounded-xl transition flex items-center gap-2 shadow-lg shadow-blue-600/30 cursor-pointer active:scale-95"
          >
            {broadcastingGps ? (
              <Loader2 className="w-4 h-4 animate-spin text-white" />
            ) : (
              <Navigation className="w-4 h-4" />
            )}
            <span>{broadcastingGps ? 'Broadcasting...' : 'Broadcast GPS'}</span>
          </button>
        </div>

        {/* Active Assignment Card */}
        {assignment ? (
          <div className="glass-panel rounded-3xl border-2 border-blue-500/50 p-5 shadow-2xl space-y-4 relative overflow-hidden animate-in fade-in zoom-in-95 duration-300">
            <div className="flex justify-between items-start border-b border-white/10 pb-3">
              <div>
                <span className="text-[10px] font-black text-blue-400 uppercase tracking-widest block flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-blue-500 animate-ping" />
                  ASSIGNED MISSION
                </span>
                <h2 className="text-xl font-black text-white pt-0.5">{assignment.emergency_id}</h2>
              </div>
              <span className="px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-blue-500/20 text-blue-300 border border-blue-500/40 animate-pulse">
                {assignment.status}
              </span>
            </div>

            {/* Patient & Incident Info */}
            <div className="space-y-2 text-xs">
              <div className="glass-card p-3.5 rounded-2xl border border-white/5 space-y-1">
                <span className="text-slate-400 text-[10px] font-bold uppercase tracking-wider block">
                  Patient & Medical Triage
                </span>
                <div className="flex justify-between items-center">
                  <strong className="text-rose-400 text-sm font-black">
                    {assignment.emergency_type} ({assignment.severity})
                  </strong>
                  <span className="text-slate-200 font-bold">{assignment.patient_name || 'Emergency Patient'}</span>
                </div>
                {assignment.contact_number && (
                  <a
                    href={`tel:${assignment.contact_number}`}
                    className="text-blue-400 font-bold flex items-center gap-1.5 pt-1.5 hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" /> Call Patient: {assignment.contact_number}
                  </a>
                )}
              </div>

              <div className="glass-card p-3.5 rounded-2xl border border-white/5 space-y-1.5">
                <span className="text-slate-400 text-[10px] font-bold uppercase tracking-wider block">
                  Pickup Landmark & Coordinates
                </span>
                <span className="text-white font-bold block text-sm leading-snug">
                  {assignment.address || 'Pune Area'}
                </span>
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${assignment.latitude},${assignment.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-400 hover:text-blue-300 pt-1"
                >
                  <Navigation className="w-3.5 h-3.5" /> Open Turn-by-Turn in Google Maps <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              {assignment.hospital_name && (
                <div className="glass-card p-3.5 rounded-2xl border border-white/5 space-y-1">
                  <span className="text-slate-400 text-[10px] font-bold uppercase tracking-wider block">
                    Assigned Destination Hospital
                  </span>
                  <strong className="text-white block text-sm">{assignment.hospital_name}</strong>
                  <span className="text-slate-400 text-[11px] block">{assignment.hospital_phone}</span>
                </div>
              )}

              {/* Dijkstra Closest Distance Telemetry */}
              <div className="glass-card p-3.5 rounded-2xl border border-blue-500/30 bg-blue-950/20 space-y-2">
                <span className="text-blue-300 text-[10px] font-black uppercase tracking-wider block flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-blue-400 animate-ping"></span>
                  C++ Dijkstra Road Network Telemetry
                </span>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-slate-900/60 p-2 rounded-xl border border-white/5">
                    <span className="text-slate-400 block text-[10px]">Road Distance:</span>
                    <strong className="text-white text-base">
                      {assignment.dijkstra_distance_km ? `${assignment.dijkstra_distance_km} km` : `${assignment.distance_km || 0} km`}
                    </strong>
                  </div>
                  <div className="bg-slate-900/60 p-2 rounded-xl border border-white/5">
                    <span className="text-slate-400 block text-[10px]">Estimated ETA:</span>
                    <strong className="text-blue-400 text-base">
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
              <div className="h-60 rounded-2xl overflow-hidden border border-white/10 shadow-inner">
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
                  isDraggableMarker={false}
                />
              </div>
            </div>

            {/* Trip Lifecycle Progress Actions */}
            <div className="space-y-2.5 pt-2 border-t border-white/10">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">
                Advance Mission Status
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-bold">
                {statusLifecycle.map((st) => {
                  const isCurrent = assignment.status === st.id;
                  const isLoading = updatingStatus === st.id;
                  return (
                    <button
                      key={st.id}
                      onClick={() => handleUpdateStatus(st.id)}
                      disabled={isLoading}
                      className={`p-3.5 rounded-2xl text-white transition text-left shadow-lg border relative flex flex-col justify-between cursor-pointer ${
                        isCurrent
                          ? 'bg-gradient-to-r from-blue-700 to-indigo-700 border-white/40 ring-2 ring-white/60'
                          : 'glass-card border-white/10 hover:border-white/30'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-sm">{st.label}</span>
                        {isLoading ? (
                          <Loader2 className="w-4 h-4 animate-spin text-white" />
                        ) : isCurrent ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 font-normal pt-1">{st.desc}</span>
                    </button>
                  );
                })}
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
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Unit is available in Pune fleet registry. The C++ dispatch engine will recommend this vehicle based on Dijkstra distance and emergency priority.
              </p>
            </div>
            <button
              onClick={() => {
                fetchAssignment();
                toast({ type: 'info', title: 'Checking Missions', message: 'Checked latest dispatch queue.' });
              }}
              className="glass-card hover:bg-white/10 text-slate-200 font-bold px-5 py-2.5 rounded-xl text-xs flex items-center gap-2 mx-auto transition cursor-pointer border border-white/10 shadow-lg"
            >
              <RefreshCw className="w-3.5 h-3.5 text-blue-400" /> Check for New Mission
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
