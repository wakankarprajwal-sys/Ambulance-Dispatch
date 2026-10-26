import React, { useEffect, useState, useRef, useCallback } from 'react';
import { api } from './api';
import { PuneMap } from './PuneMap';
import { fetchRealRoadRoute, type RoadRouteResult } from './routingService';
import { useToast } from './ToastContext';
import {
  Truck,
  Navigation,
  Phone,
  CheckCircle2,
  AlertTriangle,
  Radio,
  ExternalLink,
  MapPin,
  User,
  History,
  Compass,
  Building2,
  RefreshCw,
  LogOut,
  Maximize2,
  Power,
  Activity,
  LocateFixed
} from 'lucide-react';

interface DriverPortalProps {
  token: string;
  onLogout: () => void;
  user: any;
}

type TabType = 'active' | 'map' | 'history' | 'profile';

export const DriverPortal: React.FC<DriverPortalProps> = ({ token, onLogout, user }) => {
  const { toast } = useToast();

  // Navigation tabs
  const [activeTab, setActiveTab] = useState<TabType>('active');

  // Assignment & Driver profile
  const [assignment, setAssignment] = useState<any | null>(null);
  const [driverProfile, setDriverProfile] = useState<any | null>(null);
  const [tripHistory, setTripHistory] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState<string | null>(null);
  const [updatingDuty, setUpdatingDuty] = useState(false);

  // GPS Tracking State
  const [gpsCoords, setGpsCoords] = useState<[number, number] | null>(null);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [gpsHeading, setGpsHeading] = useState<number | null>(null);
  const [gpsSpeed, setGpsSpeed] = useState<number | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'acquiring' | 'locked' | 'denied' | 'unsupported'>('acquiring');
  const [gpsErrorMessage, setGpsErrorMessage] = useState<string>('');
  const [lastTelemetrySync, setLastTelemetrySync] = useState<string>('');

  // Road Routing calculation
  const [roadRoute, setRoadRoute] = useState<RoadRouteResult | null>(null);
  const [, setLoadingRoute] = useState<boolean>(false);

  // Watch ID & sync tracking refs
  const watchIdRef = useRef<number | null>(null);
  const lastSyncTimeRef = useRef<number>(0);
  const prevAssignmentRef = useRef<any>(null);

  // -------------------------------------------------------------------------
  // Fetch Driver Data & Assignment
  // -------------------------------------------------------------------------
  const fetchDriverProfile = useCallback(async () => {
    try {
      const res = await api.getDriverMe(token);
      if (res && !res.error) {
        setDriverProfile(res);
      }
    } catch (err) {
      console.warn('Could not fetch driver profile', err);
    }
  }, [token]);

  const fetchAssignment = useCallback(async () => {
    try {
      const res = await api.getDriverAssignment(token);
      if (res && res.assigned) {
        setAssignment(res);
        prevAssignmentRef.current = res;
      } else {
        if (prevAssignmentRef.current && prevAssignmentRef.current.emergency_id) {
          const cancelledId = prevAssignmentRef.current.emergency_id;
          toast({
            type: 'info',
            title: 'Mission Updated by CAD',
            message: `Mission ${cancelledId} has been concluded or reassigned by dispatch control.`,
          });
          prevAssignmentRef.current = null;
        }
        setAssignment(null);
        setRoadRoute(null);
      }
    } catch (err) {
      console.error('Error fetching driver assignment', err);
    }
  }, [token, toast]);

  const fetchHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await api.getDriverTripHistory(token);
      if (Array.isArray(res)) {
        setTripHistory(res);
      }
    } catch (err) {
      console.warn('Could not fetch trip history', err);
    } finally {
      setLoadingHistory(false);
    }
  }, [token]);

  // Initial load & Polling assignment every 4 seconds
  useEffect(() => {
    fetchDriverProfile();
    fetchAssignment();
    const interval = setInterval(fetchAssignment, 4000);
    return () => clearInterval(interval);
  }, [fetchDriverProfile, fetchAssignment]);

  useEffect(() => {
    if (activeTab === 'history') {
      fetchHistory();
    }
  }, [activeTab, fetchHistory]);

  // -------------------------------------------------------------------------
  // Continuous GPS Tracking (watchPosition)
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      setGpsStatus('unsupported');
      setGpsErrorMessage('Browser Geolocation is not supported on this device/browser.');
      return;
    }

    setGpsStatus('acquiring');

    const handlePosSuccess = (pos: GeolocationPosition) => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const acc = pos.coords.accuracy;
      const heading = pos.coords.heading;
      const speed = pos.coords.speed;

      setGpsCoords([lat, lng]);
      setGpsAccuracy(acc);
      setGpsHeading(heading);
      setGpsSpeed(speed);
      setGpsStatus('locked');
      setGpsErrorMessage('');

      // Throttle server telemetry upload to every 5 seconds
      const now = Date.now();
      if (now - lastSyncTimeRef.current >= 5000) {
        lastSyncTimeRef.current = now;
        api.updateDriverLocation(token, lat, lng).then(() => {
          setLastTelemetrySync(new Date().toLocaleTimeString());
        }).catch((err) => {
          console.warn('Failed to upload live driver telemetry', err);
        });
      }
    };

    const handlePosError = (err: GeolocationPositionError) => {
      console.warn('Geolocation watchPosition error:', err);
      if (err.code === err.PERMISSION_DENIED) {
        setGpsStatus('denied');
        setGpsErrorMessage('Location permission denied. Please enable GPS permissions in browser settings for live dispatch tracking.');
      } else if (err.code === err.POSITION_UNAVAILABLE) {
        setGpsStatus('denied');
        setGpsErrorMessage('GPS position unavailable. Ensure high accuracy location / device GPS is toggled on.');
      } else {
        setGpsStatus('acquiring');
      }
    };

    watchIdRef.current = navigator.geolocation.watchPosition(
      handlePosSuccess,
      handlePosError,
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 10000,
      }
    );

    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [token]);

  // -------------------------------------------------------------------------
  // Compute Real Road Routing when Assignment or GPS changes
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!assignment) {
      setRoadRoute(null);
      return;
    }

    // Origin: Driver's current GPS position (or fallback from vehicle assignment)
    const originLat = gpsCoords ? gpsCoords[0] : (assignment.amb_lat || 18.5204);
    const originLng = gpsCoords ? gpsCoords[1] : (assignment.amb_lng || 73.8567);

    // Destination: If patient picked up or transporting, route to hospital; else to patient pickup
    const isEnRouteToHospital =
      assignment.status === 'PATIENT_PICKED_UP' ||
      assignment.status === 'TRANSPORTING' ||
      assignment.status === 'HOSPITAL_REACHED';

    let destLat = assignment.latitude;
    let destLng = assignment.longitude;

    if (isEnRouteToHospital && assignment.hospital_lat && assignment.hospital_lng) {
      destLat = assignment.hospital_lat;
      destLng = assignment.hospital_lng;
    }

    if (!destLat || !destLng) return;

    let isSubscribed = true;
    setLoadingRoute(true);

    fetchRealRoadRoute(originLat, originLng, destLat, destLng)
      .then((res) => {
        if (isSubscribed && res) {
          setRoadRoute(res);
        }
      })
      .catch((err) => {
        console.warn('Road route computation failed', err);
      })
      .finally(() => {
        if (isSubscribed) setLoadingRoute(false);
      });

    return () => {
      isSubscribed = false;
    };
  }, [assignment?.emergency_id, assignment?.status, assignment?.latitude, assignment?.longitude, assignment?.hospital_lat, assignment?.hospital_lng, gpsCoords]);

  // -------------------------------------------------------------------------
  // Trip Workflow Handler
  // -------------------------------------------------------------------------
  const handleUpdateTripStatus = async (newStatus: string) => {
    if (!assignment || updatingStatus) return;
    setUpdatingStatus(newStatus);
    try {
      await api.updateStatus(
        token,
        assignment.emergency_id,
        newStatus,
        `Crew advanced status to ${newStatus}`
      );
      toast({
        type: 'success',
        title: 'Status Updated',
        message: `Mission ${assignment.emergency_id} is now ${newStatus.replace(/_/g, ' ')}.`,
      });
      await fetchAssignment();
      await fetchDriverProfile();
    } catch (err: any) {
      toast({
        type: 'error',
        title: 'Status Update Failed',
        message: err.message || 'Server rejected status transition. Verify connection.',
      });
    } finally {
      setUpdatingStatus(null);
    }
  };

  // -------------------------------------------------------------------------
  // Driver Duty Status Toggle
  // -------------------------------------------------------------------------
  const handleToggleDuty = async () => {
    if (updatingDuty) return;
    const currentStatus = driverProfile?.status || 'AVAILABLE';
    const nextStatus = currentStatus === 'AVAILABLE' ? 'OFF_DUTY' : 'AVAILABLE';

    if (assignment && nextStatus === 'OFF_DUTY') {
      toast({
        type: 'info',
        title: 'Active Mission Running',
        message: 'Cannot go OFF DUTY while handling an active emergency call.',
      });
      return;
    }

    setUpdatingDuty(true);
    try {
      await api.updateDriverStatus(token, nextStatus);
      toast({
        type: 'success',
        title: `Duty Status: ${nextStatus}`,
        message: nextStatus === 'AVAILABLE' ? 'You are marked AVAILABLE for emergency dispatch.' : 'You are now OFF DUTY.',
      });
      await fetchDriverProfile();
    } catch (err: any) {
      toast({
        type: 'error',
        title: 'Could Not Update Duty Status',
        message: err.message || 'Server rejected duty transition.',
      });
    } finally {
      setUpdatingDuty(false);
    }
  };

  // -------------------------------------------------------------------------
  // External Navigation Launchers
  // -------------------------------------------------------------------------
  const handleOpenGoogleMapsNav = (lat: number, lng: number, _label?: string) => {
    const originParam = gpsCoords ? `${gpsCoords[0]},${gpsCoords[1]}` : '';
    const destParam = `${lat},${lng}`;
    const url = originParam
      ? `https://www.google.com/maps/dir/?api=1&origin=${originParam}&destination=${destParam}&travelmode=driving`
      : `https://www.google.com/maps/dir/?api=1&destination=${destParam}&travelmode=driving`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  // -------------------------------------------------------------------------
  // Prepare Map Markers and Overlays
  // -------------------------------------------------------------------------
  const currentAmbulanceCode = driverProfile?.assigned_ambulance_code || assignment?.ambulance_code || 'AMB-UNIT';

  // Driver ambulance marker for PuneMap
  const driverAmbulanceObj = {
    ambulance_id: currentAmbulanceCode,
    status: assignment ? (assignment.status === 'PATIENT_PICKED_UP' ? 'TRANSPORTING' : 'EN_ROUTE') : (driverProfile?.status || 'AVAILABLE'),
    current_lat: gpsCoords ? gpsCoords[0] : (assignment?.amb_lat || 18.5204),
    current_lng: gpsCoords ? gpsCoords[1] : (assignment?.amb_lng || 73.8567),
    driver_name: driverProfile?.name || user?.fullName || 'Crew',
    type: 'ALS',
  };

  // Emergencies marker for PuneMap
  const emergencyMarkers = assignment ? [
    {
      id: assignment.emergency_id,
      emergency_id: assignment.emergency_id,
      latitude: assignment.latitude,
      longitude: assignment.longitude,
      patient_name: assignment.patient_name || 'Emergency Caller',
      severity: assignment.severity || 'CRITICAL',
      status: assignment.status,
      address: assignment.address || 'Reported Incident Location',
    }
  ] : [];

  // Hospital marker for PuneMap
  const hospitalMarkers = (assignment && assignment.hospital_lat && assignment.hospital_lng) ? [
    {
      id: assignment.hospital_id || 1,
      hospital_id: assignment.hospital_id || 'HOSP-01',
      name: assignment.hospital_name || 'Designated Receiving Hospital',
      latitude: assignment.hospital_lat,
      longitude: assignment.hospital_lng,
      address: assignment.hospital_address || '',
      phone: assignment.hospital_phone || '',
    }
  ] : [];

  // Route geometry for PuneMap
  const roadGeometry: [number, number][] = roadRoute?.coordinates || [];

  return (
    <div className="flex flex-col h-[100dvh] w-full bg-[#0a0f1d] text-slate-100 font-sans select-none overflow-hidden">
      {/* =====================================================================
          TOP HEADER: Callsign, Unit, Real GPS Lock Pill, Duty Toggle, Emergency 108
      ===================================================================== */}
      <header className="flex-none bg-[#0e1628] border-b border-slate-800/80 px-3 py-2.5 sm:px-4 sm:py-3 z-30 shadow-md">
        <div className="flex items-center justify-between gap-2 max-w-7xl mx-auto">
          {/* Unit Callout */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-red-600/20 border border-red-500/40 flex items-center justify-center shrink-0 shadow-inner">
              <Truck className="h-5 w-5 text-red-400" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-sm font-bold tracking-tight text-white font-mono truncate">
                  {currentAmbulanceCode}
                </span>
                <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700/60">
                  {driverProfile?.license_number || 'PARAMEDIC'}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 truncate flex items-center gap-1">
                <span className="truncate">{driverProfile?.name || user?.fullName || 'Driver'}</span>
              </div>
            </div>
          </div>

          {/* Right Controls: GPS Pill & Duty Status & 108 SOS */}
          <div className="flex items-center gap-2 shrink-0">
            {/* GPS Status Pill */}
            <div
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border transition ${
                gpsStatus === 'locked'
                  ? 'bg-emerald-950/70 text-emerald-300 border-emerald-700/60'
                  : gpsStatus === 'acquiring'
                  ? 'bg-amber-950/70 text-amber-300 border-amber-700/60 animate-pulse'
                  : 'bg-rose-950/70 text-rose-300 border-rose-700/60'
              }`}
              title={gpsErrorMessage || (gpsCoords ? `GPS Accuracy: ±${Math.round(gpsAccuracy || 0)}m` : 'Acquiring GPS...')}
            >
              <Radio className={`h-3 w-3 ${gpsStatus === 'locked' ? 'text-emerald-400' : gpsStatus === 'acquiring' ? 'animate-spin' : 'text-rose-400'}`} />
              <span className="hidden sm:inline">
                {gpsStatus === 'locked' ? `GPS LOCKED (±${Math.round(gpsAccuracy || 0)}m)` : gpsStatus === 'acquiring' ? 'ACQUIRING GPS...' : 'GPS OFF'}
              </span>
              <span className="sm:hidden">
                {gpsStatus === 'locked' ? 'GPS' : gpsStatus === 'acquiring' ? 'SYNC' : 'NO GPS'}
              </span>
            </div>

            {/* Quick Duty Status Switcher */}
            <button
              onClick={handleToggleDuty}
              disabled={updatingDuty || !!assignment}
              className={`touch-target-emergency flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                (driverProfile?.status || 'AVAILABLE') === 'AVAILABLE'
                  ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/50 hover:bg-emerald-600/30'
                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
              } disabled:opacity-60 disabled:cursor-not-allowed`}
              title="Toggle Duty Status"
            >
              <Power className="h-3 w-3" />
              <span>{(driverProfile?.status || 'AVAILABLE') === 'AVAILABLE' ? 'ON DUTY' : 'OFF DUTY'}</span>
            </button>

            {/* Helpline 108 Emergency Dial Action */}
            <a
              href="tel:108"
              className="h-8 px-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold flex items-center gap-1 shadow-sm transition active:scale-95"
              title="Call Central Dispatch (108)"
            >
              <Phone className="h-3.5 w-3.5" />
              <span className="hidden sm:inline font-mono">108</span>
            </a>
          </div>
        </div>

        {/* GPS Warning Banner if Denied */}
        {gpsStatus === 'denied' && (
          <div className="mt-2 text-xs bg-rose-950/80 border border-rose-700/80 text-rose-200 px-3 py-1.5 rounded-lg flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
              <span>{gpsErrorMessage}</span>
            </div>
          </div>
        )}
      </header>

      {/* =====================================================================
          MAIN BODY: SWITCHES BETWEEN TABS (ACTIVE, MAP, HISTORY, PROFILE)
      ===================================================================== */}
      <main className="flex-1 relative overflow-hidden flex flex-col">
        {/* TAB 1: ACTIVE TRIP SCREEN */}
        {activeTab === 'active' && (
          <div className="flex-1 overflow-y-auto p-3 sm:p-5 max-w-4xl mx-auto w-full space-y-4">
            {assignment ? (
              /* LIVE ACTIVE EMERGENCY CARD */
              <div className="bg-[#121b2f] border border-slate-700/80 rounded-2xl p-4 sm:p-6 shadow-xl space-y-4">
                {/* Emergency Header: ID, Severity, Status */}
                <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-mono font-bold text-red-400 bg-red-950/80 border border-red-800/80 px-2 py-0.5 rounded">
                        INCIDENT {assignment.emergency_id}
                      </span>
                      <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${
                        assignment.severity === 'CRITICAL'
                          ? 'bg-rose-950 text-rose-300 border border-rose-800'
                          : 'bg-amber-950 text-amber-300 border border-amber-800'
                      }`}>
                        {assignment.severity || 'HIGH'} PRIORITY
                      </span>
                    </div>
                    <h2 className="text-lg sm:text-xl font-bold text-white mt-1.5 tracking-tight">
                      {assignment.emergency_type || 'Medical Emergency'}
                    </h2>
                  </div>

                  {/* Current Trip Status Badge */}
                  <div className="text-right">
                    <span className="inline-block px-2.5 py-1 text-xs font-bold font-mono tracking-wider rounded-lg bg-teal-950 text-teal-300 border border-teal-700">
                      {assignment.status.replace(/_/g, ' ')}
                    </span>
                    <div className="text-[10px] font-mono text-slate-400 mt-1">
                      Assigned: {assignment.assigned_at ? new Date(assignment.assigned_at).toLocaleTimeString() : 'Recent'}
                    </div>
                  </div>
                </div>

                {/* Patient Information & Contact */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#0a0f1d]/70 p-3.5 rounded-xl border border-slate-800/80">
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-teal-400" />
                      <span>Patient / Caller Details</span>
                    </div>
                    <div className="text-sm font-semibold text-white">
                      {assignment.patient_name || 'Emergency Caller'}
                    </div>
                    {assignment.contact_number ? (
                      <a
                        href={`tel:${assignment.contact_number}`}
                        className="inline-flex items-center gap-1.5 text-xs text-teal-400 hover:text-teal-300 font-mono mt-0.5 transition"
                      >
                        <Phone className="h-3 w-3" />
                        <span>{assignment.contact_number}</span>
                      </a>
                    ) : (
                      <span className="text-xs text-slate-500 font-mono">No direct caller number</span>
                    )}
                  </div>

                  {/* Destination Hospital */}
                  <div className="space-y-1 sm:border-l sm:border-slate-800 sm:pl-3">
                    <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5 text-red-400" />
                      <span>Designated Triage Hospital</span>
                    </div>
                    <div className="text-sm font-semibold text-white truncate">
                      {assignment.hospital_name || 'Pune Central Emergency Hospital'}
                    </div>
                    <div className="text-xs text-slate-400 truncate">
                      {assignment.hospital_address || 'Triage Ward & Trauma Center'}
                    </div>
                  </div>
                </div>

                {/* Pickup Address & Road Navigation Metrics */}
                <div className="bg-[#0a0f1d]/70 p-3.5 rounded-xl border border-slate-800/80 space-y-2">
                  <div className="flex items-start gap-2">
                    <MapPin className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                        Incident Pickup Location
                      </div>
                      <div className="text-sm text-slate-200 font-medium">
                        {assignment.address || 'GPS Coordinates on file'}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        LAT: {Number(assignment.latitude).toFixed(5)} | LNG: {Number(assignment.longitude).toFixed(5)}
                      </div>
                    </div>
                  </div>

                  {/* Distance & ETA Pills */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-800/60 font-mono">
                    <div className="bg-[#121b2f] p-2 rounded-lg border border-slate-700/60 text-center">
                      <span className="text-[10px] text-slate-400 block">ROAD DISTANCE</span>
                      <span className="text-sm font-bold text-white">
                        {roadRoute ? `${roadRoute.distanceKm.toFixed(1)} km` : (assignment.distance_km ? `${assignment.distance_km.toFixed(1)} km` : 'Calculating...')}
                      </span>
                    </div>
                    <div className="bg-[#121b2f] p-2 rounded-lg border border-slate-700/60 text-center">
                      <span className="text-[10px] text-slate-400 block">EST. DRIVE TIME</span>
                      <span className="text-sm font-bold text-teal-400">
                        {roadRoute ? `${Math.ceil(roadRoute.durationMinutes)} min` : (assignment.eta_minutes ? `${Math.ceil(assignment.eta_minutes)} min` : 'Calculating...')}
                      </span>
                    </div>
                    <div className="col-span-2 sm:col-span-1 bg-[#121b2f] p-2 rounded-lg border border-slate-700/60 text-center flex flex-col justify-center">
                      <span className="text-[10px] text-slate-400 block">TELEMETRY SYNC</span>
                      <span className="text-xs font-semibold text-slate-300">
                        {lastTelemetrySync || 'Connected'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Turn-by-Turn External Google Maps Button */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    onClick={() => {
                      if (assignment.status === 'PATIENT_PICKED_UP' || assignment.status === 'TRANSPORTING') {
                        if (assignment.hospital_lat && assignment.hospital_lng) {
                          handleOpenGoogleMapsNav(assignment.hospital_lat, assignment.hospital_lng, assignment.hospital_name || 'Hospital');
                        } else {
                          handleOpenGoogleMapsNav(assignment.latitude, assignment.longitude, 'Patient');
                        }
                      } else {
                        handleOpenGoogleMapsNav(assignment.latitude, assignment.longitude, 'Patient');
                      }
                    }}
                    className="touch-target-emergency w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-teal-900/30 active:scale-[0.98] transition"
                  >
                    <Navigation className="h-4 w-4" />
                    <span>NAVIGATE IN GOOGLE MAPS</span>
                    <ExternalLink className="h-3.5 w-3.5 opacity-80" />
                  </button>

                  <button
                    onClick={() => setActiveTab('map')}
                    className="touch-target-emergency w-full py-3.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition"
                  >
                    <Maximize2 className="h-4 w-4 text-teal-400" />
                    <span>OPEN FULLSCREEN TACTICAL MAP</span>
                  </button>
                </div>

                {/* TRIP LIFECYCLE WORKFLOW STEPPER */}
                <div className="pt-2 border-t border-slate-800 space-y-2">
                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    Update Incident Trip Status
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-medium">
                    {/* Step 1: EN_ROUTE */}
                    <button
                      onClick={() => handleUpdateTripStatus('EN_ROUTE')}
                      disabled={updatingStatus !== null || assignment.status === 'EN_ROUTE'}
                      className={`p-3 rounded-xl border text-left flex items-center justify-between transition ${
                        assignment.status === 'EN_ROUTE'
                          ? 'bg-amber-950/60 border-amber-500/80 text-amber-200 ring-1 ring-amber-500/50'
                          : 'bg-[#0a0f1d] border-slate-800 hover:border-slate-700 text-slate-300'
                      }`}
                    >
                      <div>
                        <div className="font-bold">1. Start Navigation</div>
                        <div className="text-[11px] text-slate-400">En route to patient pickup point</div>
                      </div>
                      {assignment.status === 'EN_ROUTE' && <CheckCircle2 className="h-4 w-4 text-amber-400 shrink-0" />}
                    </button>

                    {/* Step 2: AT_SCENE */}
                    <button
                      onClick={() => handleUpdateTripStatus('AT_SCENE')}
                      disabled={updatingStatus !== null || assignment.status === 'AT_SCENE'}
                      className={`p-3 rounded-xl border text-left flex items-center justify-between transition ${
                        assignment.status === 'AT_SCENE'
                          ? 'bg-purple-950/60 border-purple-500/80 text-purple-200 ring-1 ring-purple-500/50'
                          : 'bg-[#0a0f1d] border-slate-800 hover:border-slate-700 text-slate-300'
                      }`}
                    >
                      <div>
                        <div className="font-bold">2. Arrived at Scene</div>
                        <div className="text-[11px] text-slate-400">Ambulance on-site with patient</div>
                      </div>
                      {assignment.status === 'AT_SCENE' && <CheckCircle2 className="h-4 w-4 text-purple-400 shrink-0" />}
                    </button>

                    {/* Step 3: PATIENT_PICKED_UP / TRANSPORTING */}
                    <button
                      onClick={() => handleUpdateTripStatus('PATIENT_PICKED_UP')}
                      disabled={updatingStatus !== null || assignment.status === 'PATIENT_PICKED_UP'}
                      className={`p-3 rounded-xl border text-left flex items-center justify-between transition ${
                        assignment.status === 'PATIENT_PICKED_UP'
                          ? 'bg-indigo-950/60 border-indigo-500/80 text-indigo-200 ring-1 ring-indigo-500/50'
                          : 'bg-[#0a0f1d] border-slate-800 hover:border-slate-700 text-slate-300'
                      }`}
                    >
                      <div>
                        <div className="font-bold">3. Patient Picked Up</div>
                        <div className="text-[11px] text-slate-400">Boarded; transporting to hospital</div>
                      </div>
                      {assignment.status === 'PATIENT_PICKED_UP' && <CheckCircle2 className="h-4 w-4 text-indigo-400 shrink-0" />}
                    </button>

                    {/* Step 4: HOSPITAL_REACHED */}
                    <button
                      onClick={() => handleUpdateTripStatus('HOSPITAL_REACHED')}
                      disabled={updatingStatus !== null || assignment.status === 'HOSPITAL_REACHED'}
                      className={`p-3 rounded-xl border text-left flex items-center justify-between transition ${
                        assignment.status === 'HOSPITAL_REACHED'
                          ? 'bg-blue-950/60 border-blue-500/80 text-blue-200 ring-1 ring-blue-500/50'
                          : 'bg-[#0a0f1d] border-slate-800 hover:border-slate-700 text-slate-300'
                      }`}
                    >
                      <div>
                        <div className="font-bold">4. Hospital Reached</div>
                        <div className="text-[11px] text-slate-400">Arrived at triage emergency bay</div>
                      </div>
                      {assignment.status === 'HOSPITAL_REACHED' && <CheckCircle2 className="h-4 w-4 text-blue-400 shrink-0" />}
                    </button>
                  </div>

                  {/* Step 5: COMPLETE MISSION (Large Action) */}
                  <button
                    onClick={() => handleUpdateTripStatus('COMPLETED')}
                    disabled={updatingStatus !== null}
                    className="touch-target-emergency w-full mt-2 py-3.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 active:scale-[0.98] transition disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-5 w-5" />
                    <span>COMPLETE MISSION & RETURN UNIT TO AVAILABLE</span>
                  </button>
                </div>
              </div>
            ) : (
              /* CLEAN "WAITING FOR DISPATCH" STANDBY STATE */
              <div className="bg-[#121b2f] border border-slate-800 rounded-2xl p-6 sm:p-10 text-center shadow-xl space-y-6">
                <div className="h-20 w-20 rounded-2xl bg-teal-500/10 border border-teal-500/30 mx-auto flex items-center justify-center shadow-inner">
                  <Radio className="h-10 w-10 text-teal-400 animate-pulse" />
                </div>

                <div className="space-y-2 max-w-md mx-auto">
                  <h3 className="text-xl font-bold text-white tracking-tight">
                    Waiting for Emergency Dispatch
                  </h3>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    Unit <span className="font-mono text-teal-300 font-semibold">{currentAmbulanceCode}</span> is online and transmitting live GPS telemetry to the CAD server. You will be alerted the moment a job is dispatched.
                  </p>
                </div>

                {/* Duty status toggle card */}
                <div className="bg-[#0a0f1d]/70 p-4 rounded-xl border border-slate-800/80 max-w-md mx-auto flex items-center justify-between gap-4">
                  <div className="text-left">
                    <span className="text-[10px] font-mono text-slate-500 uppercase block">Duty Readiness</span>
                    <span className="text-sm font-bold text-white flex items-center gap-1.5">
                      <span className={`h-2.5 w-2.5 rounded-full ${driverProfile?.status === 'AVAILABLE' ? 'bg-emerald-500 animate-ping' : 'bg-slate-500'}`} />
                      {driverProfile?.status || 'AVAILABLE'}
                    </span>
                  </div>

                  <button
                    onClick={handleToggleDuty}
                    disabled={updatingDuty}
                    className="touch-target-emergency px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold border border-slate-700 text-slate-200 transition"
                  >
                    Toggle Duty
                  </button>
                </div>

                {/* Live GPS Telemetry metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-w-lg mx-auto text-left font-mono text-xs">
                  <div className="bg-[#0a0f1d] p-3 rounded-xl border border-slate-800">
                    <div className="text-[10px] text-slate-500">CURRENT LAT</div>
                    <div className="font-bold text-slate-200">{gpsCoords ? gpsCoords[0].toFixed(5) : 'Acquiring...'}</div>
                  </div>
                  <div className="bg-[#0a0f1d] p-3 rounded-xl border border-slate-800">
                    <div className="text-[10px] text-slate-500">CURRENT LNG</div>
                    <div className="font-bold text-slate-200">{gpsCoords ? gpsCoords[1].toFixed(5) : 'Acquiring...'}</div>
                  </div>
                  <div className="col-span-2 sm:col-span-1 bg-[#0a0f1d] p-3 rounded-xl border border-slate-800">
                    <div className="text-[10px] text-slate-500">LAST SERVER SYNC</div>
                    <div className="font-bold text-teal-400">{lastTelemetrySync || 'Awaiting'}</div>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    onClick={() => setActiveTab('map')}
                    className="touch-target-emergency inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold border border-slate-700 transition"
                  >
                    <Compass className="h-4 w-4 text-teal-400" />
                    <span>View Staging Area on Google Map</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: FULL-SCREEN GOOGLE MAP VIEW */}
        {activeTab === 'map' && (
          <div className="flex-1 relative w-full h-full">
            {/* The Google Map Component */}
            <PuneMap
              center={gpsCoords || (assignment ? [assignment.latitude, assignment.longitude] : [18.5204, 73.8567])}
              zoom={assignment ? 14 : 13}
              height="100%"
              ambulances={[driverAmbulanceObj]}
              emergencies={emergencyMarkers}
              hospitals={hospitalMarkers}
              roadGeometry={roadGeometry}
              autoFitRouteTrigger={assignment?.emergency_id || null}
            />

            {/* Floating Top Floating HUD on Map */}
            <div className="absolute top-3 left-3 right-3 z-10 pointer-events-none flex flex-col gap-2 max-w-md">
              {assignment ? (
                <div className="pointer-events-auto bg-[#0e1628]/95 backdrop-blur-md border border-slate-700/80 p-3 rounded-xl shadow-xl flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-red-500 animate-ping" />
                      <span className="text-xs font-bold text-white font-mono truncate">
                        {assignment.emergency_id} · {assignment.severity}
                      </span>
                    </div>
                    <div className="text-xs text-slate-300 font-medium truncate mt-0.5">
                      {assignment.patient_name || 'Emergency Caller'}
                    </div>
                    <div className="text-[11px] font-mono text-teal-300">
                      {roadRoute ? `${roadRoute.distanceKm.toFixed(1)} km · ~${Math.ceil(roadRoute.durationMinutes)} min drive` : 'Calculating route...'}
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      if (assignment.status === 'PATIENT_PICKED_UP' || assignment.status === 'TRANSPORTING') {
                        if (assignment.hospital_lat && assignment.hospital_lng) {
                          handleOpenGoogleMapsNav(assignment.hospital_lat, assignment.hospital_lng, assignment.hospital_name || 'Hospital');
                        } else {
                          handleOpenGoogleMapsNav(assignment.latitude, assignment.longitude, 'Patient');
                        }
                      } else {
                        handleOpenGoogleMapsNav(assignment.latitude, assignment.longitude, 'Patient');
                      }
                    }}
                    className="touch-target-emergency px-3 py-2 bg-gradient-to-r from-teal-600 to-emerald-600 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shrink-0 shadow"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    <span>NAVIGATE</span>
                  </button>
                </div>
              ) : (
                <div className="pointer-events-auto bg-[#0e1628]/90 backdrop-blur-md border border-slate-700/80 px-3 py-2 rounded-xl shadow-lg flex items-center justify-between text-xs font-mono">
                  <span className="text-slate-300">STAGING: {currentAmbulanceCode} (STANDBY)</span>
                  <span className="text-emerald-400">GPS ACTIVE</span>
                </div>
              )}
            </div>

            {/* Floating Quick Action Recenter / Active Trip Sheet */}
            <div className="absolute bottom-4 left-3 right-3 z-10 flex items-center justify-between pointer-events-none">
              <button
                onClick={() => {
                  if (gpsCoords) {
                    toast({
                      type: 'info',
                      title: 'GPS Position',
                      message: `Centered on coordinates: ${gpsCoords[0].toFixed(5)}, ${gpsCoords[1].toFixed(5)}`,
                    });
                  }
                }}
                className="pointer-events-auto h-11 w-11 rounded-xl bg-[#0e1628]/95 border border-slate-700 text-teal-400 flex items-center justify-center shadow-lg active:scale-95 transition"
                title="Recenter on GPS Location"
              >
                <LocateFixed className="h-5 w-5" />
              </button>

              {assignment && (
                <button
                  onClick={() => setActiveTab('active')}
                  className="pointer-events-auto px-4 py-2.5 rounded-xl bg-[#0e1628]/95 border border-slate-700 text-white text-xs font-bold flex items-center gap-2 shadow-lg active:scale-95 transition"
                >
                  <Activity className="h-4 w-4 text-red-400" />
                  <span>Trip Controls ({assignment.status.replace(/_/g, ' ')})</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: COMPLETED TRIP HISTORY */}
        {activeTab === 'history' && (
          <div className="flex-1 overflow-y-auto p-3 sm:p-5 max-w-4xl mx-auto w-full space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
                  <History className="h-5 w-5 text-teal-400" />
                  <span>Completed Run Log</span>
                </h3>
                <p className="text-xs text-slate-400">Official log of emergency missions serviced by this crew</p>
              </div>
              <button
                onClick={fetchHistory}
                disabled={loadingHistory}
                className="touch-target-emergency p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
                title="Refresh Run History"
              >
                <RefreshCw className={`h-4 w-4 ${loadingHistory ? 'animate-spin text-teal-400' : ''}`} />
              </button>
            </div>

            {loadingHistory ? (
              <div className="text-center py-12 text-slate-500 font-mono text-sm">
                Retrieving mission records...
              </div>
            ) : tripHistory.length === 0 ? (
              <div className="bg-[#121b2f] border border-slate-800 rounded-2xl p-8 text-center text-slate-400 space-y-2">
                <History className="h-10 w-10 text-slate-600 mx-auto" />
                <div className="text-sm font-semibold text-slate-300">No completed runs recorded yet</div>
                <div className="text-xs text-slate-500">Runs completed during your shift will be logged here with timestamps.</div>
              </div>
            ) : (
              <div className="space-y-3">
                {tripHistory.map((trip: any, idx: number) => (
                  <div
                    key={trip.assignment_id || idx}
                    className="bg-[#121b2f] border border-slate-800 rounded-xl p-4 hover:border-slate-700 transition space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-bold text-teal-400 bg-teal-950/80 px-2 py-0.5 rounded border border-teal-800/80">
                            {trip.emergency_id}
                          </span>
                          <span className="text-xs font-semibold text-white">
                            {trip.emergency_type || 'Emergency'}
                          </span>
                        </div>
                        <div className="text-xs text-slate-300 mt-1">
                          Patient: <span className="font-semibold">{trip.patient_name || 'Caller'}</span>
                        </div>
                      </div>
                      <div className="text-right text-[11px] font-mono text-slate-400">
                        {trip.assigned_at ? new Date(trip.assigned_at).toLocaleDateString() : 'Recent'}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-400 bg-[#0a0f1d] p-2.5 rounded-lg border border-slate-800/80">
                      <div>
                        <span className="text-[10px] text-slate-500 block">PICKUP LOCATION</span>
                        <span className="text-slate-200 truncate block">{trip.pickup_address || 'Reported Scene'}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block">HOSPITAL DESTINATION</span>
                        <span className="text-slate-200 truncate block">{trip.hospital_name || 'Triage Center'}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: CREW PROFILE & LOGOUT */}
        {activeTab === 'profile' && (
          <div className="flex-1 overflow-y-auto p-3 sm:p-5 max-w-2xl mx-auto w-full space-y-4">
            <div className="border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
                <User className="h-5 w-5 text-teal-400" />
                <span>Crew & Vehicle Profile</span>
              </h3>
              <p className="text-xs text-slate-400">Driver credentials, vehicle code, and session telemetry</p>
            </div>

            <div className="bg-[#121b2f] border border-slate-800 rounded-2xl p-5 space-y-4 shadow-xl">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-2xl bg-teal-600/20 border border-teal-500/40 flex items-center justify-center">
                  <User className="h-6 w-6 text-teal-400" />
                </div>
                <div>
                  <div className="text-base font-bold text-white">{driverProfile?.name || user?.fullName || 'Paramedic Driver'}</div>
                  <div className="text-xs font-mono text-slate-400">ID: {user?.username || 'Crew Account'}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-3 border-t border-slate-800 font-mono">
                <div className="bg-[#0a0f1d] p-3 rounded-xl border border-slate-800">
                  <span className="text-[10px] text-slate-500 block">ASSIGNED AMBULANCE</span>
                  <span className="text-sm font-bold text-teal-300">{currentAmbulanceCode}</span>
                </div>
                <div className="bg-[#0a0f1d] p-3 rounded-xl border border-slate-800">
                  <span className="text-[10px] text-slate-500 block">LICENSE / CALLSIGN</span>
                  <span className="text-sm font-bold text-slate-200">{driverProfile?.license_number || 'DL-MH-12-PARAMEDIC'}</span>
                </div>
                <div className="bg-[#0a0f1d] p-3 rounded-xl border border-slate-800">
                  <span className="text-[10px] text-slate-500 block">DUTY STATUS</span>
                  <span className="text-sm font-bold text-emerald-400">{driverProfile?.status || 'AVAILABLE'}</span>
                </div>
                <div className="bg-[#0a0f1d] p-3 rounded-xl border border-slate-800">
                  <span className="text-[10px] text-slate-500 block">TOTAL SHIFT RUNS</span>
                  <span className="text-sm font-bold text-slate-200">{driverProfile?.total_trips ?? tripHistory.length} Runs</span>
                </div>
              </div>

              {/* GPS Telemetry Specs */}
              <div className="bg-[#0a0f1d] p-3 rounded-xl border border-slate-800 text-xs space-y-1.5 font-mono">
                <div className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Device GPS Status</div>
                <div className="text-slate-300">
                  Coordinates: {gpsCoords ? `${gpsCoords[0].toFixed(5)}, ${gpsCoords[1].toFixed(5)}` : 'No fix'}
                </div>
                <div className="text-slate-300">
                  Accuracy: {gpsAccuracy ? `±${Math.round(gpsAccuracy)} meters` : 'Unknown'}
                </div>
                <div className="text-slate-300">
                  Heading: {gpsHeading ? `${Math.round(gpsHeading)}°` : 'N/A'} | Speed: {gpsSpeed ? `${(gpsSpeed * 3.6).toFixed(1)} km/h` : '0 km/h'}
                </div>
              </div>

              {/* Logout Action */}
              <div className="pt-4 border-t border-slate-800">
                <button
                  onClick={onLogout}
                  className="touch-target-emergency w-full py-3 px-4 rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-800 text-rose-200 font-bold text-xs flex items-center justify-center gap-2 transition"
                >
                  <LogOut className="h-4 w-4" />
                  <span>SIGN OUT OF CREW TERMINAL</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* =====================================================================
          BOTTOM NAVIGATION BAR: HOME / ACTIVE TRIP, MAP, HISTORY, PROFILE
      ===================================================================== */}
      <nav className="flex-none bg-[#0e1628] border-t border-slate-800/80 px-2 py-1.5 sm:px-4 sm:py-2 z-30">
        <div className="grid grid-cols-4 max-w-md mx-auto gap-1">
          {/* Active Trip Tab */}
          <button
            onClick={() => setActiveTab('active')}
            className={`touch-target-emergency flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-xs font-semibold transition ${
              activeTab === 'active'
                ? 'text-teal-400 bg-teal-950/60 border border-teal-800/60 shadow-inner'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className="relative">
              <Truck className="h-5 w-5" />
              {assignment && (
                <span className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-red-500 animate-ping" />
              )}
            </div>
            <span className="text-[10px] mt-1 tracking-tight">Active Trip</span>
          </button>

          {/* Map Navigation Tab */}
          <button
            onClick={() => setActiveTab('map')}
            className={`touch-target-emergency flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-xs font-semibold transition ${
              activeTab === 'map'
                ? 'text-teal-400 bg-teal-950/60 border border-teal-800/60 shadow-inner'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Compass className="h-5 w-5" />
            <span className="text-[10px] mt-1 tracking-tight">Google Map</span>
          </button>

          {/* History Tab */}
          <button
            onClick={() => setActiveTab('history')}
            className={`touch-target-emergency flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-xs font-semibold transition ${
              activeTab === 'history'
                ? 'text-teal-400 bg-teal-950/60 border border-teal-800/60 shadow-inner'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <History className="h-5 w-5" />
            <span className="text-[10px] mt-1 tracking-tight">Trip Log</span>
          </button>

          {/* Profile Tab */}
          <button
            onClick={() => setActiveTab('profile')}
            className={`touch-target-emergency flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-xs font-semibold transition ${
              activeTab === 'profile'
                ? 'text-teal-400 bg-teal-950/60 border border-teal-800/60 shadow-inner'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <User className="h-5 w-5" />
            <span className="text-[10px] mt-1 tracking-tight">Crew Profile</span>
          </button>
        </div>
      </nav>
    </div>
  );
};
