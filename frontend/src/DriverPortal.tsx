import React, { useEffect, useState, useRef } from 'react';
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
  AlertTriangle,
} from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';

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

  const [cancelledMissionId, setCancelledMissionId] = useState<string | null>(null);
  const prevAssignmentRef = useRef<any>(null);

  const fetchAssignment = async () => {
    try {
      const res = await api.getDriverAssignment(token);
      if (res.assigned) {
        setAssignment(res);
        setCancelledMissionId(null);
        prevAssignmentRef.current = res;
      } else {
        if (prevAssignmentRef.current && prevAssignmentRef.current.emergency_id) {
          const cancelledId = prevAssignmentRef.current.emergency_id;
          setCancelledMissionId(cancelledId);
          toast({
            type: 'info',
            title: 'Mission Cancelled by Dispatcher',
            message: `Mission ${cancelledId} was cancelled by dispatch control. Vehicle released back to STANDBY.`,
          });
          prevAssignmentRef.current = null;
        }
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

  const statusLifecycle = [
    { id: 'EN_ROUTE', label: '1. En route to patient', desc: 'Departing station for patient pickup' },
    { id: 'PATIENT_PICKED_UP', label: '2. Patient picked up', desc: 'Patient boarded ambulance safely' },
    { id: 'HOSPITAL_REACHED', label: '3. Hospital reached', desc: 'Arrived at emergency triage hospital' },
    { id: 'COMPLETED', label: '4. Mission completed', desc: 'Patient admitted & unit available' },
  ];

  return (
    <div className="min-h-full flex-1 w-full max-w-lg mx-auto bg-resq-950 text-resq-200 flex flex-col border-x border-resq-750 font-sans overflow-y-auto">
      <header className="cad-mast p-4 flex justify-between items-center sticky top-0 z-20">
        <div className="flex items-center gap-3">
          <div className="cad-mark !w-10 !h-10 text-ops-cyan">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display font-semibold text-base tracking-wide uppercase text-white">{user?.fullName || 'Ambulance Driver'}</h1>
              <span className="text-[9px] font-display tracking-widest uppercase px-2 py-0.5 ops-badge-cyan">Duty active</span>
            </div>
            <span className="text-[10px] text-resq-400 font-medium block">Vehicle telemetry linked</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle variant="pill" className="!h-8 !py-1 !px-2 text-[11px]" />

          <button
            onClick={onLogout}
            className="ops-btn !p-2"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="flex-1 p-4 space-y-4">
        <div className="ops-panel p-4 flex justify-between items-center">
          <div>
            <span className="ops-label flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-ops-red" /> Live telemetry
            </span>
            <span className="font-mono text-xs font-semibold text-resq-200 block pt-0.5">
              {driverLocation[0].toFixed(5)}, {driverLocation[1].toFixed(5)}
            </span>
            {lastTelemetrySync && (
              <span className="text-[10px] text-resq-500 block">Synced: {lastTelemetrySync}</span>
            )}
          </div>

          <button
            onClick={handleSendGPS}
            disabled={broadcastingGps}
            className="ops-btn ops-btn-cyan"
          >
            {broadcastingGps ? <Loader2 className="w-4 h-4 animate-spin" /> : <Navigation className="w-4 h-4" />}
            <span>{broadcastingGps ? 'Broadcasting...' : 'Broadcast GPS'}</span>
          </button>
        </div>

        {assignment ? (
          <div className="ops-panel border-ops-cyan-border p-5 space-y-4">
            <div className="flex justify-between items-start border-b border-resq-750 pb-3">
              <div>
                <span className="ops-label flex items-center gap-1.5 text-ops-cyan">
                  <span className="w-2 h-2 bg-ops-cyan" /> Assigned mission
                </span>
                <h2 className="text-xl font-display font-semibold tracking-wide uppercase text-white pt-0.5">{assignment.emergency_id}</h2>
              </div>
              <span className="px-2 py-1 text-[11px] font-mono uppercase ops-badge-blue">{assignment.status}</span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="ops-panel-subtle p-3.5 space-y-1">
                <span className="ops-label block">Patient & medical triage</span>
                <div className="flex justify-between items-center">
                  <strong className="text-ops-red text-sm">
                    {assignment.emergency_type} ({assignment.severity})
                  </strong>
                  <span className="text-resq-200 font-medium">{assignment.patient_name || 'Emergency Patient'}</span>
                </div>
                {assignment.contact_number && (
                  <a
                    href={`tel:${assignment.contact_number}`}
                    className="text-ops-cyan font-medium flex items-center gap-1.5 pt-1.5 hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" /> Call patient: {assignment.contact_number}
                  </a>
                )}
              </div>

              <div className="ops-panel-subtle p-3.5 space-y-1.5">
                <span className="ops-label block">Pickup landmark & coordinates</span>
                <span className="text-white font-medium block text-sm leading-snug">
                  {assignment.address || 'Pune Area'}
                </span>
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${assignment.latitude},${assignment.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-ops-cyan hover:text-cyan-200 pt-1"
                >
                  <Navigation className="w-3.5 h-3.5" /> Open turn-by-turn in Google Maps <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              {assignment.hospital_name && (
                <div className="ops-panel-subtle p-3.5 space-y-1">
                  <span className="ops-label block">Assigned destination hospital</span>
                  <strong className="text-white block text-sm">{assignment.hospital_name}</strong>
                  <span className="text-resq-400 text-[11px] block">{assignment.hospital_phone}</span>
                </div>
              )}

              <div className="ops-panel-subtle p-3.5 border-ops-cyan-border space-y-2">
                <span className="ops-label text-ops-cyan flex items-center gap-1.5">
                  <span className="w-2 h-2 bg-ops-cyan" /> C++ Dijkstra telemetry
                </span>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-resq-950 p-2 border border-resq-750">
                    <span className="text-resq-400 block text-[10px]">Road distance</span>
                    <strong className="text-white text-base">
                      {assignment.dijkstra_distance_km ? `${assignment.dijkstra_distance_km} km` : `${assignment.distance_km || 0} km`}
                    </strong>
                  </div>
                  <div className="bg-resq-950 p-2 border border-resq-750">
                    <span className="text-resq-400 block text-[10px]">Estimated ETA</span>
                    <strong className="text-ops-cyan text-base">
                      {assignment.dijkstra_eta_minutes ? `${assignment.dijkstra_eta_minutes} mins` : `${assignment.eta_minutes || 0} mins`}
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="ops-label block">Live route & patient pin</span>
              <div className="h-60 overflow-hidden border border-resq-700">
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

            <div className="space-y-2.5 pt-2 border-t border-resq-750">
              <span className="ops-label block">Advance mission status</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-medium">
                {statusLifecycle.map((st) => {
                  const isCurrent = assignment.status === st.id;
                  const isLoading = updatingStatus === st.id;
                  return (
                    <button
                      key={st.id}
                      onClick={() => handleUpdateStatus(st.id)}
                      disabled={isLoading}
                      className={`p-3.5 text-left border relative flex flex-col justify-between ${
                        isCurrent
                          ? 'bg-ops-cyan-muted border-ops-cyan text-white'
                          : 'bg-resq-950 border-resq-750 hover:border-resq-600 text-resq-200'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-sm">{st.label}</span>
                        {isLoading ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : isCurrent ? (
                          <CheckCircle2 className="w-4 h-4 text-ops-teal" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5 text-resq-500" />
                        )}
                      </div>
                      <span className="text-[10px] text-resq-400 font-normal pt-1">{st.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4 my-6">
            {cancelledMissionId && (
              <div className="ops-panel p-4 border-ops-amber-border bg-ops-amber-muted text-amber-200 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-semibold text-amber-300">
                    <AlertTriangle className="w-4 h-4 text-ops-amber" />
                    <span>Mission {cancelledMissionId} cancelled</span>
                  </div>
                  <button
                    onClick={() => setCancelledMissionId(null)}
                    className="text-resq-400 hover:text-white text-xs"
                  >
                    Dismiss
                  </button>
                </div>
                <p className="text-[11px] text-resq-300 leading-relaxed">
                  The dispatcher has cancelled incident <strong>{cancelledMissionId}</strong>.
                  Your ambulance has been returned to <strong>AVAILABLE</strong> standby.
                </p>
              </div>
            )}

            <div className="ops-panel p-8 border-resq-750 text-center space-y-4">
              <div className="w-14 h-14 bg-ops-teal-muted border border-ops-teal-border flex items-center justify-center mx-auto text-ops-teal">
                <CheckCircle className="w-7 h-7" />
              </div>
              <div>
                <h3 className="font-semibold text-white text-base">Vehicle on standby</h3>
                <p className="text-xs text-resq-400 mt-1 leading-relaxed">
                  Unit is available in the Pune fleet registry. The C++ dispatch engine will recommend this vehicle based on Dijkstra distance and emergency priority.
                </p>
              </div>
              <button
                onClick={() => {
                  fetchAssignment();
                  toast({ type: 'info', title: 'Checking Missions', message: 'Checked latest dispatch queue.' });
                }}
                className="ops-btn mx-auto"
              >
                <RefreshCw className="w-3.5 h-3.5 text-ops-cyan" /> Check for new mission
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
