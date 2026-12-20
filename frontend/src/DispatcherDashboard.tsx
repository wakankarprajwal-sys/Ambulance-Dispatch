import React, { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { api, getApiBaseUrl } from './api';
import { PuneMap } from './PuneMap';
import { computePuneHeatmapDemand } from './puneHeatmapEngine';
import { useToast } from './ToastContext';
import { playEmergencyAlertSound } from './soundService';
import type { RoadRouteResult } from './routingService';
import {
  ShieldAlert,
  PhoneCall,
  CheckCircle,
  RefreshCw,
  LogOut,
  XCircle,
  Truck,
  Building2,
  BarChart3,
  Search,
  Loader2,
  CheckCircle2,
  Layers,
  ArrowUpDown,
  Navigation,
  AlertTriangle,
  Flame,
  X,
  History,
  Route,
  ShieldCheck,
  Play,
  Pause,
  RotateCcw,
  Zap,
  Gauge,
  PlusCircle,
  Trash2,
  MapPin,
  Send,
  Copy,
  ExternalLink,
  Check,
} from 'lucide-react';
import {
  calculateTrafficAwareRoute,
} from './trafficRoutingService';
import type { TrafficRouteResult } from './trafficRoutingService';
import blsAmbulanceImg from './assets/ambulance_bls.svg';
import alsAmbulanceImg from './assets/ambulance_als.svg';
import newbornAmbulanceImg from './assets/ambulance_newborn.svg';
import { fetchRoadRouteMatrix } from './routingService';
import { formatDistance, formatEta, formatEtaCompact } from './formatters';
import {
  INITIAL_SIMULATED_FLEET,
  stepAmbulanceSimulation,
  assignAmbulanceToPatientRoute,
} from './ambulanceSimulation';
import type { SimulatedAmbulanceState } from './ambulanceSimulation';
import {
  VERIFIED_PUNE_HOSPITALS,
  getHospitalBedSummary,
} from './hospitalData';
import { ThemeToggle } from './ThemeToggle';

interface ActivityLogItem {
  id: string;
  timestamp: string;
  type: 'SELECT' | 'ASSIGN' | 'CANCEL' | 'ROUTE';
  message: string;
}

export const DispatcherDashboard: React.FC<{ token: string; onLogout: () => void; user: any }> = ({
  token,
  onLogout,
  user,
}) => {
  const { toast } = useToast();
  const [emergencies, setEmergencies] = useState<any[]>([]);
  const [ambulances, setAmbulances] = useState<any[]>([]);
  const [hospitals, setHospitals] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [analyticsData, setAnalyticsData] = useState<any | null>(null);

  // Selected Emergency & Candidate state
  const [selectedEmergency, setSelectedEmergency] = useState<any | null>(null);
  const [selectedCandidate, setSelectedCandidate] = useState<any | null>(null);
  const [recommendation, setRecommendation] = useState<any | null>(null);
  const [loadingRec, setLoadingRec] = useState(false);

  // Real Street-Level Road Route & Traffic state
  const [roadRoute, setRoadRoute] = useState<RoadRouteResult | null>(null);
  const [trafficRoute, setTrafficRoute] = useState<TrafficRouteResult | null>(null);
  const [loadingRoute, setLoadingRoute] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  // Simulation Controls & Fleet State
  const [simFleet, setSimFleet] = useState<SimulatedAmbulanceState[]>(INITIAL_SIMULATED_FLEET);
  const [isSimRunning, setIsSimRunning] = useState<boolean>(true);
  const [simSpeed, setSimSpeed] = useState<number>(1);
  const [trafficSimEnabled, setTrafficSimEnabled] = useState<boolean>(true);
  const [autoFitTrigger, setAutoFitTrigger] = useState<any>(0);

  // Ambulance detail panel state (populated on map marker click)
  const [selectedAmbulanceDetails, setSelectedAmbulanceDetails] = useState<SimulatedAmbulanceState | null>(null);
  const [stagingSuggestion, setStagingSuggestion] = useState<{node_id:string;name:string;lat:number;lng:number;probability:number}|null>(null);
  const [stagingLoading, setStagingLoading] = useState(false);

  // Dedicated Heatmap & Ambulance Demand state
  const [heatmapHour, setHeatmapHour] = useState<number>(new Date().getHours());
  const [heatmapMode, setHeatmapMode] = useState<'shortage' | 'density'>('shortage');
  const [heatmapDemandData, setHeatmapDemandData] = useState<any>(null);
  const [heatmapDemandLoading, setHeatmapDemandLoading] = useState(false);

  // Filters, Search & Sorting
  const [filter, setFilter] = useState<'pending' | 'active' | 'all' | 'cancelled'>('pending');
  const [activeTab, setActiveTab] = useState<'dispatch' | 'ambulances' | 'hospitals' | 'heatmap' | 'analytics'>('dispatch');
  const [mobileDispatchView, setMobileDispatchView] = useState<'queue' | 'map' | 'action'>('queue');
  const [selectedHospitalId, setSelectedHospitalId] = useState<string>('HSP-001');
  const [recommendedHospital, setRecommendedHospital] = useState<any | null>(null);
  const [hospitalCandidates, setHospitalCandidates] = useState<any[]>([]);
  const [searchFilter, setSearchFilter] = useState('');
  const [sortBy, setSortBy] = useState<'urgency' | 'waiting' | 'recent'>('urgency');

  // Fleet tab search & filter
  const [fleetSearch, setFleetSearch] = useState('');
  const [fleetStatusFilter, setFleetStatusFilter] = useState<'ALL' | 'AVAILABLE' | 'TRANSPORTING' | 'EN_ROUTE' | 'MAINTENANCE'>('ALL');

  // Confirmation modal state
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [candidateToAssign, setCandidateToAssign] = useState<any | null>(null);
  const [isAssigning, setIsAssigning] = useState(false);

  // Activity Log
  const [activityLogs, setActivityLogs] = useState<ActivityLogItem[]>([
    {
      id: 'init-1',
      timestamp: new Date().toLocaleTimeString(),
      type: 'ROUTE',
      message: 'Dispatcher Command Center initialized. Real road routing engine active.',
    },
  ]);

  // Cancel dialog state
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelCategory, setCancelCategory] = useState<
    'Duplicate request' | 'Patient no longer needs an ambulance' | 'Request created by mistake' | 'Other'
  >('Patient no longer needs an ambulance');
  const [cancelExplanation, setCancelExplanation] = useState('');
  const [isCanceling, setIsCanceling] = useState(false);

  // Permanent Delete dialog state
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Live Location Request state (UI active; backend SMS_ENABLED=False generates link without charging SMS)
  const SMS_FEATURE_ENABLED = true;
  const [locPhoneInput, setLocPhoneInput] = useState('');
  const [isSendingLocReq, setIsSendingLocReq] = useState(false);
  const [recentLocRequests, setRecentLocRequests] = useState<any[]>([]);
  const [lastCreatedShareUrl, setLastCreatedShareUrl] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Add dummy ambulance state
  const [showAddAmbModal, setShowAddAmbModal] = useState(false);
  const [newAmbCode, setNewAmbCode] = useState('');
  const [newVehNum, setNewVehNum] = useState('');
  const [newAmbType, setNewAmbType] = useState('ALS');
  const [newDriverName, setNewDriverName] = useState('');
  const [newDriverPhone, setNewDriverPhone] = useState('9823000000');
  const [newDriverUser, setNewDriverUser] = useState('');
  const [newDriverPass, setNewDriverPass] = useState('driver123');
  const [newStationNode, setNewStationNode] = useState('N01');
  const [creatingAmb, setCreatingAmb] = useState(false);

  // Helpline state
  const [incomingCall, setIncomingCall] = useState<any | null>(null);
  const [liveRingingCall, setLiveRingingCall] = useState<any | null>(null);
  const [sendingRingSms, setSendingRingSms] = useState(false);
  const seenCallIdsRef = useRef<Set<string>>(new Set());
  const [showCallForm, setShowCallForm] = useState(false);
  const [callPatientName, setCallPatientName] = useState('');
  const [callContact, setCallContact] = useState('');
  const [callAddress, setCallAddress] = useState('Swargate, Pune');
  const [callType, setCallType] = useState('CARDIAC');
  const [callSeverity, setCallSeverity] = useState('CRITICAL');

  // Last refresh time
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string>('');
  const selectedEmergencyRef = useRef<any>(null);
  selectedEmergencyRef.current = selectedEmergency;

  const logActivity = (type: ActivityLogItem['type'], message: string) => {
    setActivityLogs((prev) => [
      {
        id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
        timestamp: new Date().toLocaleTimeString(),
        type,
        message,
      },
      ...prev.slice(0, 49),
    ]);
  };

  const loadHeatmapDemand = async (hr?: number) => {
    const targetHr = hr !== undefined ? hr : heatmapHour;
    try {
      setHeatmapDemandLoading(true);
      const res = await api.getHeatmapDemand(token, targetHr);
      if (res?.data?.all_areas?.length > 0) {
        setHeatmapDemandData(res.data);
      } else {
        setHeatmapDemandData(computePuneHeatmapDemand(displayAmbulances, emergencies, targetHr));
      }
    } catch {
      // C++ backend doesn't expose /analytics/heatmap/demand — compute live from Pune fleet & emergencies
      setHeatmapDemandData(computePuneHeatmapDemand(displayAmbulances, emergencies, targetHr));
    } finally {
      setHeatmapDemandLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'heatmap') {
      setHeatmapDemandData(computePuneHeatmapDemand(displayAmbulances, emergencies, heatmapHour));
    }
  }, [activeTab, heatmapHour, simFleet.length, emergencies.length]);

  // Poll for live incoming ringing calls every 3 seconds
  useEffect(() => {
    if (!SMS_FEATURE_ENABLED || !token) return;
    let active = true;
    const pollCalls = async () => {
      try {
        const res = await api.getRecentIncomingCalls(token);
        const list = Array.isArray(res) ? res : (res?.data || []);
        if (!active) return;
        if (list.length > 0) {
          const latest = list[0];
          setLiveRingingCall(latest);
          if (latest.callId && !seenCallIdsRef.current.has(latest.callId)) {
            seenCallIdsRef.current.add(latest.callId);
            playEmergencyAlertSound();
            toast({
              type: 'info',
              title: '📞 Incoming Call Ringing',
              message: `Caller ${latest.normalizedPhone || latest.phone} is ringing — click Send Location SMS.`,
            });
          }
        } else {
          setLiveRingingCall(null);
        }
      } catch {
        // Ignore transient network errors during background poll
      }
    };
    pollCalls();
    const timer = window.setInterval(pollCalls, 4000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [token]);

  const refreshData = async (silent = false) => {
    try {
      const serverFilter = filter === 'cancelled' ? 'all' : filter;
      const [emg, amb, hosp, st, an, locReqs] = await Promise.all([
        api.getEmergencies(token, serverFilter),
        api.getAmbulances(token),
        api.getHospitals(token),
        api.getStats(token),
        api.getAnalytics(token),
        api.getLocationRequests(token).catch(() => []),
      ]);

      const rawEmergencies: any[] = emg || [];
      const prevCount = emergencies.length;
      if (rawEmergencies.length > prevCount && prevCount > 0) {
        // Sound and visual chime alert for new incoming emergency in CAD
        playEmergencyAlertSound();
      }
      const displayEmergencies =
        filter === 'cancelled'
          ? rawEmergencies.filter((e) => e.status === 'CANCELLED')
          : rawEmergencies;

      setEmergencies(displayEmergencies);
      setAmbulances(amb || []);
      setHospitals(hosp || []);
      setStats(st || null);
      setAnalyticsData(an || null);
      setRecentLocRequests(locReqs || []);
      setLastRefreshedAt(new Date().toLocaleTimeString());

      // Preserve selection without resetting or causing layout popups
      if (selectedEmergencyRef.current && emg) {
        const updated = emg.find((e: any) => e.emergency_id === selectedEmergencyRef.current.emergency_id);
        if (updated) {
          setSelectedEmergency(updated);
        }
      }
    } catch (err) {
      if (!silent) {
        console.error('Error refreshing dispatcher data', err);
      }
    }
  };

  useEffect(() => {
    refreshData();
    const interval = setInterval(() => refreshData(true), 15000);
    return () => clearInterval(interval);
  }, [filter]);

  const refreshDataRef = useRef<() => void>(() => {});
  refreshDataRef.current = () => {
    void refreshData(true);
  };

  // Real-time WebSocket listener for instant CAD sync (new emergencies, assignments, driver GPS, incoming calls)
  useEffect(() => {
    if (!token) return;
    let ws: WebSocket | null = null;
    try {
      const wsBase = getApiBaseUrl().replace(/\/api$/, '').replace(/^http/, 'ws');
      ws = new WebSocket(`${wsBase}/ws/dispatcher`);
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg?.event === 'INCOMING_CALL' && msg.call) {
            const c = msg.call;
            setLiveRingingCall(c);
            if (c.callId && !seenCallIdsRef.current.has(c.callId)) {
              seenCallIdsRef.current.add(c.callId);
              playEmergencyAlertSound();
              toast({
                type: 'info',
                title: '📞 Incoming Call Ringing',
                message: `Caller ${c.normalizedPhone || c.phone} is ringing — click Send Location SMS.`,
              });
            }
            return;
          }
          if (msg?.event === 'CALL_DISMISSED') {
            setLiveRingingCall((prev: any) => (prev?.callId === msg.callId ? null : prev));
            return;
          }
        } catch {
          // non-JSON message, fall through to refresh
        }
        refreshDataRef.current();
      };
    } catch {
      // Polling remains active as fallback if WebSocket is unavailable
    }
    return () => {
      if (ws && ws.readyState <= WebSocket.OPEN) {
        ws.close();
      }
    };
  }, [token]);

  // Handle request selection: smooth switch, clear previous route, recalculate with fastest road ETA
  const handleSelectEmergency = async (emg: any) => {
    // If clicking same emergency, do not re-trigger
    if (selectedEmergency?.emergency_id === emg.emergency_id) return;

    setSelectedEmergency(emg);
    setSelectedCandidate(null);
    setRecommendation(null);
    setRoadRoute(null);
    setRouteError(null);

    logActivity('SELECT', `Selected incident ${emg.emergency_id} (${emg.patient_name || 'Patient'} - ${emg.address})`);

    if (emg.status === 'PENDING' || emg.status === 'AWAITING_DISPATCH') {
      setLoadingRec(true);
      try {
        const rec = await api.getRecommendation(token, emg.emergency_id);

        if (rec && rec.candidates && rec.candidates.length > 0) {
          // Request real road routing matrix for all eligible candidates to patient location
          const origins = rec.candidates.map((c: any) => ({
            id: c.ambulanceId,
            lat: c.currentLat || 18.5308,
            lng: c.currentLng || 73.8475,
          }));

          const roadMatrix = await fetchRoadRouteMatrix(origins, emg.latitude, emg.longitude);

          if (roadMatrix && roadMatrix.size > 0) {
            // Update candidates with genuine road routing duration and distance
            rec.candidates.forEach((cand: any) => {
              const roadResult = roadMatrix.get(cand.ambulanceId);
              if (roadResult) {
                cand.distanceKm = roadResult.distanceKm;
                cand.etaMinutes = roadResult.durationMinutes;
                cand.isRoadMatrix = true;
              }
            });

            // Re-rank candidates by road travel duration (primary), then road distance (secondary)
            rec.candidates.sort((a: any, b: any) => {
              const diff = a.etaMinutes - b.etaMinutes;
              if (Math.abs(diff) > 0.1) return diff;
              return a.distanceKm - b.distanceKm;
            });

            // Pick the truly fastest ambulance by road
            const fastest = rec.candidates[0];
            rec.ambulanceId = fastest.ambulanceId;
            rec.ambulanceType = fastest.type;
            rec.driverName = fastest.driverName;
            rec.distanceKm = fastest.distanceKm;
            rec.etaMinutes = fastest.etaMinutes;
            rec.routePath = fastest.routePath;
            rec.reason = `Fastest road arrival: ${formatDistance(fastest.distanceKm)} road network (~${formatEta(fastest.etaMinutes)})`;

            rec.candidates.forEach((c: any) => {
              c.isRecommended = c.ambulanceId === fastest.ambulanceId;
            });
          }
        }

        setRecommendation(rec);
        if (rec.recommended_hospital) {
          setRecommendedHospital(rec.recommended_hospital);
          setSelectedHospitalId(rec.recommended_hospital.hospital_id);
        }
        if (rec.hospital_candidates) {
          setHospitalCandidates(rec.hospital_candidates);
        }

        // Calculate and render full road route geometry for the recommended fastest unit
        if (rec?.found && rec?.ambulanceId) {
          const ambObj = ambulances.find((a: any) => a.ambulance_id === rec.ambulanceId);
          const origLat = ambObj?.current_lat || 18.5308;
          const origLng = ambObj?.current_lng || 73.8475;
          const destLat = emg.latitude;
          const destLng = emg.longitude;

          calculateRoadRoute(origLat, origLng, destLat, destLng, rec.ambulanceId);
        }
      } catch (err) {
        console.error('Error calculating recommendation', err);
      } finally {
        setLoadingRec(false);
      }
    }
  };

  // Simulation Engine Interval: moves simulated fleet along waypoints without resetting map
  useEffect(() => {
    if (!isSimRunning) return;
    const simInterval = setInterval(() => {
      setSimFleet((prev) => stepAmbulanceSimulation(prev, simSpeed));
    }, 1500);
    return () => clearInterval(simInterval);
  }, [isSimRunning, simSpeed]);

  // Combined fleet: server ambulances are authoritative for status and assignment!
  // Overlay simulated coordinates and route telemetry on top of server DB status.
  const displayAmbulances: SimulatedAmbulanceState[] = [
    ...simFleet.map((sim) => {
      const serverMatch = ambulances.find((a: any) => a.ambulance_id === sim.ambulance_id);
      if (serverMatch) {
        // If server DB marked this ambulance as ASSIGNED / BUSY, server status & live GPS MUST take precedence!
        const isAssignedOnServer = serverMatch.status !== 'AVAILABLE';
        const effectiveStatus = isAssignedOnServer ? serverMatch.status : sim.status;
        return {
          ...sim,
          ...serverMatch,
          current_lat: isAssignedOnServer ? (serverMatch.current_lat ?? sim.current_lat) : sim.current_lat,
          current_lng: isAssignedOnServer ? (serverMatch.current_lng ?? sim.current_lng) : sim.current_lng,
          status: effectiveStatus,
        };
      }
      return sim;
    }),
    // Add any DB ambulances that don't have a simFleet counterpart (newly created units)
    ...ambulances
      .filter((a: any) => !simFleet.find((s) => s.ambulance_id === a.ambulance_id))
      .map((a: any) => ({
        ambulance_id: a.ambulance_id,
        vehicle_number: a.vehicle_number || a.ambulance_id,
        type: a.type || 'BLS',
        current_lat: a.current_lat ?? 18.5308,
        current_lng: a.current_lng ?? 73.8475,
        status: (a.status === 'AVAILABLE' ? 'AVAILABLE' : a.status) as any,
        driver_name: a.driver_name || 'Assigned Driver',
        driver_id: String(a.driver_db_id || ''),
        driver_phone: a.driver_phone || '',
        equipment: a.equipment || 'Standard Equipment',
        station_name: a.station_node || 'Pune Hub',
        route_coordinates: [[a.current_lat ?? 18.5308, a.current_lng ?? 73.8475]] as [number, number][],
        current_point_index: 0,
        route_total_distance_km: 0,
        distance_covered_km: 0,
        remaining_distance_km: 0,
        current_speed_kmh: 0,
        eta_minutes: 0,
        last_updated: 'DB Record',
      })),
  ];

  // Calculate traffic-aware road route (OSRM geometry + congestion overlays)
  const calculateRoadRoute = async (
    origLat: number,
    origLng: number,
    destLat: number,
    destLng: number,
    unitId: string
  ) => {
    setLoadingRoute(true);
    setRouteError(null);
    try {
      const trafficRes = await calculateTrafficAwareRoute(origLat, origLng, destLat, destLng, trafficSimEnabled);
      if (trafficRes && trafficRes.primaryRoute.coordinates.length > 1) {
        setTrafficRoute(trafficRes);
        setRoadRoute(trafficRes.primaryRoute);
        // Trigger auto-fit viewport ONLY on newly calculated route
        setAutoFitTrigger(Date.now());
        logActivity(
          'ROUTE',
          `Road route for ${unitId}: ${trafficRes.primaryRoute.distanceKm} km, ~${trafficRes.trafficEtaMinutes} min ETA with ${trafficRes.overallCongestion} traffic (${trafficRes.trafficDelayMinutes}m delay)`
        );
      } else {
        setTrafficRoute(null);
        setRoadRoute(null);
        setRouteError('Road network routing unavailable; displaying topological shortest-path fallback.');
      }
    } catch (e) {
      setTrafficRoute(null);
      setRoadRoute(null);
      setRouteError('Routing service error.');
    } finally {
      setLoadingRoute(false);
    }
  };

  // Clear selection control without modifying the actual emergency booking
  const handleClearSelection = (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const clearedId = selectedEmergency?.emergency_id;
    setSelectedEmergency(null);
    setSelectedCandidate(null);
    setRecommendation(null);
    setRoadRoute(null);
    setRouteError(null);
    if (clearedId) {
      logActivity('SELECT', `Cleared selection for ${clearedId} (booking retained in queue)`);
      toast({
        type: 'info',
        title: 'Selection Cleared',
        message: `Incident ${clearedId} deselected. Details panel returned to standby.`,
      });
    }
  };

  // Select and preview an alternative candidate ambulance
  const handlePreviewCandidate = (cand: any) => {
    if (!cand || cand.status === 'BUSY' || cand.status === 'ON_DUTY') return;
    setSelectedCandidate(cand);
    setCandidateToAssign(cand);
    setRecommendation((prev: any) => ({
      ...prev,
      ambulanceId: cand.ambulanceId,
      ambulanceType: cand.type,
      driverName: cand.driverName,
      distanceKm: cand.distanceKm,
      etaMinutes: cand.etaMinutes,
      routePath: cand.routePath,
      reason: `Manual selection: Unit ${cand.ambulanceId} (${formatDistance(cand.distanceKm)}, ${formatEta(cand.etaMinutes)})`,
    }));

    if (selectedEmergency) {
      calculateRoadRoute(
        cand.currentLat || 18.5308,
        cand.currentLng || 73.8475,
        selectedEmergency.latitude,
        selectedEmergency.longitude,
        cand.ambulanceId
      );
    }
  };

  // Open confirmation modal for dispatch
  const promptDispatchConfirmation = (candidate?: any) => {
    if (candidate) {
      handlePreviewCandidate(candidate);
      setCandidateToAssign(candidate);
    } else {
      const activeCand = selectedCandidate || (recommendation?.ambulanceId ? {
        ambulanceId: recommendation.ambulanceId,
        type: recommendation.ambulanceType,
        driverName: recommendation.driverName,
        distanceKm: roadRoute?.distanceKm || recommendation.distanceKm,
        etaMinutes: roadRoute?.durationMinutes || recommendation.etaMinutes,
        routePath: recommendation.routePath,
      } : null);
      setCandidateToAssign(activeCand);
    }
    setShowConfirmModal(true);
  };

  // Execute assignment
  const handleConfirmAssignment = async () => {
    if (!selectedEmergency) return;
    const cand = candidateToAssign || (recommendation?.ambulanceId ? {
      ambulanceId: recommendation.ambulanceId,
      etaMinutes: roadRoute?.durationMinutes || recommendation.etaMinutes,
      distanceKm: roadRoute?.distanceKm || recommendation.distanceKm,
      routePath: recommendation.routePath,
    } : null);

    if (!cand || !cand.ambulanceId) {
      toast({
        type: 'error',
        title: 'No Ambulance Selected',
        message: 'Please choose an available ambulance before confirming dispatch.',
      });
      return;
    }

    // Protection against assigning conflicting active requests
    const ambUnit = ambulances.find((a: any) => a.ambulance_id === cand.ambulanceId);
    if (ambUnit && ambUnit.status !== 'AVAILABLE') {
      toast({
        type: 'error',
        title: 'Conflict Detected',
        message: `Ambulance ${cand.ambulanceId} is currently ${ambUnit.status} and cannot take a new active assignment.`,
      });
      setShowConfirmModal(false);
      return;
    }

    setIsAssigning(true);
    try {
      await api.assignAmbulance(token, {
        emergencyId: selectedEmergency.emergency_id,
        ambulanceId: cand.ambulanceId,
        hospitalId: selectedHospitalId || hospitals[0]?.hospital_id || 'HSP-001',
        etaMinutes: roadRoute?.durationMinutes || cand.etaMinutes,
        distanceKm: roadRoute?.distanceKm || cand.distanceKm,
        routePath: cand.routePath || [],
      });

      // Transition the dispatched ambulance to EN_ROUTE in the simulation fleet
      const simUnit = simFleet.find((a) => a.ambulance_id === cand.ambulanceId);
      if (simUnit && selectedEmergency.latitude && selectedEmergency.longitude) {
        try {
          const enRouteUnit = await assignAmbulanceToPatientRoute(
            simUnit,
            selectedEmergency.latitude,
            selectedEmergency.longitude,
            selectedEmergency.emergency_id,
            selectedEmergency.address
          );
          setSimFleet((prev) => prev.map((a) => a.ambulance_id === cand.ambulanceId ? enRouteUnit : a));
        } catch {
          // Non-fatal: sim update failed, real assignment succeeded
        }
      }

      toast({
        type: 'success',
        title: 'Ambulance Assigned',
        message: `Unit ${cand.ambulanceId} successfully dispatched to incident ${selectedEmergency.emergency_id}.`,
      });

      logActivity('ASSIGN', `Dispatched unit ${cand.ambulanceId} to ${selectedEmergency.emergency_id} (${roadRoute?.distanceKm || cand.distanceKm} km, ${roadRoute?.durationMinutes || cand.etaMinutes} mins)`);

      setShowConfirmModal(false);
      setCandidateToAssign(null);
      setSelectedEmergency(null);
      setSelectedCandidate(null);
      setRecommendation(null);
      setRoadRoute(null);
      refreshData();
    } catch (err: any) {
      toast({
        type: 'error',
        title: 'Assignment Failed',
        message: err?.message || 'Could not assign ambulance. Unit may already be assigned.',
      });
    } finally {
      setIsAssigning(false);
    }
  };

  const handleCancelEmergency = async () => {
    if (!selectedEmergency || isCanceling) return;

    if (selectedEmergency.status === 'COMPLETED' || selectedEmergency.status === 'CANCELLED') {
      toast({
        type: 'info',
        title: 'Action Unavailable',
        message: `This incident is already ${selectedEmergency.status} and cannot be cancelled again.`,
      });
      setShowCancelModal(false);
      return;
    }

    const fullReason =
      cancelCategory === 'Other'
        ? cancelExplanation.trim() ? `Other: ${cancelExplanation.trim()}` : 'Other'
        : cancelExplanation.trim()
        ? `${cancelCategory} — Note: ${cancelExplanation.trim()}`
        : cancelCategory;

    setIsCanceling(true);
    try {
      const res = await api.cancelEmergency(token, selectedEmergency.emergency_id, fullReason);
      if (res && res.error) {
        throw new Error(res.error);
      }

      toast({
        type: 'info',
        title: 'Request Cancelled',
        message: `Incident ${selectedEmergency.emergency_id} cancelled. ${
          selectedEmergency.ambulance_code ? `Unit ${selectedEmergency.ambulance_code} released back to Available.` : ''
        }`,
      });

      logActivity('CANCEL', `Cancelled incident ${selectedEmergency.emergency_id}: ${fullReason}`);

      setShowCancelModal(false);
      setSelectedEmergency(null);
      setSelectedCandidate(null);
      setCandidateToAssign(null);
      setRecommendation(null);
      setRoadRoute(null);
      setRouteError(null);
      setCancelExplanation('');
      await refreshData();
    } catch (err: any) {
      toast({
        type: 'error',
        title: 'Cancellation Failed',
        message: err?.message || 'Unable to cancel this emergency request. Please try again.',
      });
    } finally {
      setIsCanceling(false);
    }
  };

  const handleSendLocationRequest = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isSendingLocReq) return;

    const raw = locPhoneInput.trim();
    if (!raw) {
      toast({ type: 'error', title: 'Phone Required', message: 'Please enter a 10-digit mobile number to send location request SMS.' });
      return;
    }

    // Clean phone number
    const clean = raw.replace(/\D/g, '');
    if (clean.length < 10) {
      toast({ type: 'error', title: 'Invalid Phone Number', message: 'Please enter a valid 10-digit Indian phone number.' });
      return;
    }

    setIsSendingLocReq(true);
    try {
      const eid = selectedEmergency?.emergency_id || '';
      const res = await api.sendLocationRequest(token, raw, eid);

      if (res.success) {
        const shareUrl = res.shareUrl || res.share_url;
        const normPhone = res.normalizedPhone || raw;
        if (shareUrl) {
          setLastCreatedShareUrl(shareUrl);
        }
        if (res.sms_status === 'DISABLED' || res.sms_status === 'SENT_MOCK') {
          toast({
            type: 'success',
            title: 'Location Link Ready',
            message: `Link generated for ${normPhone} (SMS sending paused — copy link below).`,
          });
        } else if (res.sms_status === 'FAILED' || res.sms_status === 'EXCEPTION') {
          toast({
            type: 'info',
            title: 'Link Generated (SMS Gateway Note)',
            message: `Link ready to share. Fast2SMS returned: ${res.sms_error || 'Delivery failed'}`,
          });
        } else {
          toast({
            type: 'success',
            title: 'Location Link Dispatched',
            message: `SMS link sent to ${normPhone}. Valid for 15 minutes.`,
          });
        }

        logActivity('ASSIGN', `Sent live location request SMS to ${normPhone} (${res.requestId || res.request_id || ''})`);
        setLocPhoneInput('');
        await refreshData(true);
      } else {
        toast({ type: 'error', title: 'SMS Request Failed', message: res.error || 'Failed to dispatch location SMS.' });
      }
    } catch (err: any) {
      toast({ type: 'error', title: 'Failed to Send SMS', message: err?.message || 'Server error while sending location request.' });
    } finally {
      setIsSendingLocReq(false);
    }
  };

  const handleSendSmsToRingingCall = async (call: any) => {
    if (!call || sendingRingSms) return;
    setSendingRingSms(true);
    try {
      const targetPhone = call.normalizedPhone || call.phone;
      const eid = selectedEmergency?.emergency_id || '';
      const res = await api.sendLocationRequest(token, targetPhone, eid);
      if (res.success) {
        const shareUrl = res.shareUrl || res.share_url;
        if (shareUrl) setLastCreatedShareUrl(shareUrl);
        setLocPhoneInput(targetPhone);
        await api.dismissIncomingCall(token, call.callId, 'SMS_SENT').catch(() => {});
        setLiveRingingCall(null);
        if (res.sms_status === 'DISABLED' || res.sms_status === 'SENT_MOCK') {
          toast({
            type: 'success',
            title: 'Location Link Ready',
            message: `Link generated for ${res.normalizedPhone || targetPhone} (SMS paused — copy link below).`,
          });
        } else if (res.sms_status === 'FAILED' || res.sms_status === 'EXCEPTION') {
          toast({
            type: 'info',
            title: 'Link Generated (SMS Gateway Note)',
            message: `Fast2SMS returned: ${res.sms_error || 'Delivery failed'}. Share link shown below.`,
          });
        } else {
          toast({
            type: 'success',
            title: 'SMS Sent to Caller',
            message: `Location SMS dispatched to ${res.normalizedPhone || targetPhone}.`,
          });
        }
        logActivity('ASSIGN', `1-click SMS sent to ringing caller ${res.normalizedPhone || targetPhone}`);
        await refreshData(true);
      } else {
        toast({ type: 'error', title: 'SMS Failed', message: res.error || 'Could not send SMS.' });
      }
    } catch (err: any) {
      toast({ type: 'error', title: 'SMS Failed', message: err?.message || 'Server error sending SMS.' });
    } finally {
      setSendingRingSms(false);
    }
  };

  const handleDismissRingingCall = async (call: any) => {
    if (!call) return;
    setLiveRingingCall(null);
    await api.dismissIncomingCall(token, call.callId, 'DISMISSED').catch(() => {});
  };

  const handleDeleteEmergency = async () => {
    if (!selectedEmergency || isDeleting) return;
    const eid = selectedEmergency.emergency_id;
    if (!eid) {
      toast({ type: 'error', title: 'Invalid Incident', message: 'No incident selected for deletion.' });
      return;
    }

    setIsDeleting(true);
    try {
      const res = await api.deleteEmergency(token, eid);
      if (res && res.error) {
        throw new Error(res.error);
      }

      toast({
        type: 'success',
        title: 'Incident Deleted',
        message: `Incident #${eid} has been permanently deleted from SQLite database.`,
      });

      logActivity('CANCEL', `Permanently deleted incident #${eid} from database records.`);

      setShowDeleteModal(false);
      setSelectedEmergency(null);
      setSelectedCandidate(null);
      setCandidateToAssign(null);
      setRecommendation(null);
      setRoadRoute(null);
      setRouteError(null);
      await refreshData();
    } catch (err: any) {
      toast({
        type: 'error',
        title: 'Deletion Failed',
        message: err?.message || 'Unable to permanently delete this emergency request.',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSimulateCall = async () => {
    try {
      const call = await api.simulateIncomingCall(token);
      setIncomingCall(call);
      setShowCallForm(true);
      toast({ type: 'info', title: 'Incoming Helpline Call', message: `Simulated call ID ${call.callId} received.` });
    } catch (err) {
      console.error(err);
    }
  };

  const handleRegisterCallEmergency = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.createHelplineRequest(token, {
        patientName: callPatientName,
        contactNumber: callContact,
        address: callAddress,
        latitude: 18.5018,
        longitude: 73.8636,
        emergencyType: callType,
        severity: callSeverity,
        additionalInfo: 'Registered via simulated helpline phone call',
      });
      toast({
        type: 'success',
        title: 'Helpline Call Registered',
        message: `Created emergency ${res.emergencyId} in Pune dispatch queue.`,
      });
      logActivity('SELECT', `Registered phone helpline emergency ${res.emergencyId} (${callPatientName})`);
      setShowCallForm(false);
      setIncomingCall(null);
      setCallPatientName('');
      setCallContact('');
      refreshData();
    } catch (err) {
      toast({ type: 'error', title: 'Registration Failed', message: 'Could not register helpline call request.' });
    }
  };

  // Filter and sort emergencies
  const filteredEmergencies = emergencies
    .filter((emg) => {
      if (!searchFilter.trim()) return true;
      const q = searchFilter.toLowerCase();
      return (
        emg.emergency_id.toLowerCase().includes(q) ||
        (emg.patient_name && emg.patient_name.toLowerCase().includes(q)) ||
        (emg.address && emg.address.toLowerCase().includes(q)) ||
        (emg.ambulance_code && emg.ambulance_code.toLowerCase().includes(q)) ||
        (emg.emergency_type && emg.emergency_type.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => {
      if (sortBy === 'urgency') {
        const severityRank: Record<string, number> = { CRITICAL: 3, HIGH: 2, MEDIUM: 1, LOW: 0 };
        const diff = (severityRank[b.severity] || 0) - (severityRank[a.severity] || 0);
        if (diff !== 0) return diff;
      }
      if (sortBy === 'waiting') {
        return (a.created_at || '').localeCompare(b.created_at || '');
      }
      // default: most recent first
      return (b.id || 0) - (a.id || 0);
    });

  // Calculate unassigned requests count
  const unassignedCount = emergencies.filter(
    (e) => e.status === 'PENDING' || e.status === 'AWAITING_DISPATCH'
  ).length;

  return (
    <div className="min-h-screen bg-resq-950 text-resq-200 flex flex-col font-sans">
      {/* Top Operations Header */}
      <header className="cad-mast px-4 py-2 flex flex-wrap justify-between items-center sticky top-0 z-30 gap-2">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="w-2 h-6 bg-ops-red"></span>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display font-semibold text-[15px] uppercase tracking-[0.16em] text-white">
                  संजीवनी · SANJIVANI
                </h1>
                {unassignedCount > 0 ? (
                  <span className="text-[10px] font-display tracking-widest font-semibold px-1.5 py-0.5 bg-ops-red-muted border border-ops-red-border text-red-400">
                    {unassignedCount} UNASSIGNED
                  </span>
                ) : (
                  <span className="text-[10px] font-display tracking-widest px-1.5 py-0.5 bg-ops-teal-muted border border-ops-teal-border text-ops-teal-bright">
                    QUEUE CLEAR
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* View Switcher Tabs (Precision Command Segment Control) */}
        <div className="cad-tabs flex flex-wrap text-xs">
          <button
            onClick={() => setActiveTab('dispatch')}
            className={`px-3 py-1.5 transition cursor-pointer flex items-center gap-1.5 text-[11px] ${
              activeTab === 'dispatch' ? 'is-active' : 'hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" /> DISPATCH &amp; ROUTE
          </button>
          <button
            onClick={() => setActiveTab('ambulances')}
            className={`px-3 py-1.5 transition cursor-pointer flex items-center gap-1.5 text-[11px] ${
              activeTab === 'ambulances' ? 'is-active' : 'hover:text-white'
            }`}
          >
            <Truck className="w-3.5 h-3.5" /> FLEET ({displayAmbulances.length})
          </button>
          <button
            onClick={() => setActiveTab('hospitals')}
            className={`px-3 py-1.5 transition cursor-pointer flex items-center gap-1.5 text-[11px] ${
              activeTab === 'hospitals' ? 'is-active' : 'hover:text-white'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" /> HOSPITALS ({VERIFIED_PUNE_HOSPITALS.length})
          </button>
          <button
            onClick={() => setActiveTab('heatmap')}
            className={`px-3 py-1.5 transition cursor-pointer flex items-center gap-1.5 text-[11px] ${
              activeTab === 'heatmap' ? 'is-active text-orange-400' : 'hover:text-white'
            }`}
            title="Predictive Incident Heatmap & Ambulance Shortage Sentry"
          >
            <Flame className="w-3.5 h-3.5 text-orange-500 animate-pulse" /> HEATMAP &amp; DEMAND
            {heatmapDemandData?.critical_shortage_sectors > 0 && (
              <span className="bg-rose-500/30 text-rose-300 border border-rose-500/50 text-[9px] px-1.5 py-0.2 rounded font-mono font-bold">
                {heatmapDemandData.critical_shortage_sectors} DEFICIT
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('analytics')}
            className={`px-3 py-1.5 transition cursor-pointer flex items-center gap-1.5 text-[11px] ${
              activeTab === 'analytics' ? 'is-active' : 'hover:text-white'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" /> LOGS &amp; AUDIT
          </button>
        </div>

        <div className="flex items-center gap-2.5 text-xs font-mono">
          <span className="text-resq-400 hidden xl:inline text-[11px]">
            OP: <strong className="text-resq-200">{user?.fullName || 'DISPATCH_01'}</strong>
            {lastRefreshedAt && <span className="text-[10px] text-resq-500 ml-2">[{lastRefreshedAt}]</span>}
          </span>

          <button
            onClick={handleSimulateCall}
            className="ops-btn ops-btn-amber !py-1"
            title="Simulate 112 emergency phone call intake"
          >
            <PhoneCall className="w-3 h-3 text-amber-400 animate-pulse" />
            <span className="hidden sm:inline">INCOMING CALL (112)</span>
          </button>

          <ThemeToggle variant="pill" className="!h-7 !py-0.5 !px-2 text-[11px]" />

          <button
            onClick={() => {
              refreshData();
              toast({ type: 'info', title: 'Data Refreshed', message: 'Operational database records updated.' });
            }}
            className="ops-btn !p-1.5"
            title="Manual Sync Database"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={onLogout}
            className="ops-btn !p-1.5 hover:!text-red-400"
            title="Sign Out"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Live Incoming Phone Ring Banner (from /api/calls/incoming webhook or Test Ring) */}
      {SMS_FEATURE_ENABLED && liveRingingCall && (
        <div className="bg-emerald-950/95 border-b-2 border-emerald-500 text-emerald-100 px-4 py-2.5 flex flex-wrap justify-between items-center gap-3 text-xs font-mono shadow-lg animate-in fade-in duration-150">
          <div className="flex items-center gap-3">
            <span className="h-8 w-8 rounded-full bg-emerald-500/20 border border-emerald-400 flex items-center justify-center text-emerald-300 animate-bounce">
              <PhoneCall className="w-4 h-4" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-1.5 py-0.5 rounded bg-emerald-500 text-slate-950 font-black text-[10px] uppercase tracking-wider animate-pulse">
                  RINGING
                </span>
                <span className="font-bold text-sm text-white">
                  {liveRingingCall.normalizedPhone || liveRingingCall.phone}
                </span>
                {liveRingingCall.callerName && (
                  <span className="text-emerald-300 text-[11px]">({liveRingingCall.callerName})</span>
                )}
              </div>
              <div className="text-[10px] text-emerald-300/80">
                Incoming call detected on helpline bridge · Tap to send GPS location SMS immediately
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSendSmsToRingingCall(liveRingingCall)}
              disabled={sendingRingSms}
              className="px-3.5 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition shadow-md disabled:opacity-50"
            >
              {sendingRingSms ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              {sendingRingSms ? 'Sending SMS...' : 'Send Location SMS'}
            </button>
            <button
              type="button"
              onClick={() => handleDismissRingingCall(liveRingingCall)}
              className="px-2.5 py-1.5 rounded bg-resq-900 hover:bg-resq-800 text-resq-300 border border-resq-700 text-xs cursor-pointer transition"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Simulated Call Banner */}
      {incomingCall && showCallForm && (
        <div className="bg-ops-amber-muted border-b border-ops-amber-border text-amber-200 px-4 py-2 flex flex-col md:flex-row justify-between items-center text-xs font-mono gap-2 animate-in fade-in duration-150">
          <div className="flex items-center gap-2">
            <PhoneCall className="w-3.5 h-3.5 text-amber-400 animate-bounce" />
            <span>
              <strong>HOTLINE 112 [CALL #{incomingCall.callId}]:</strong> Active caller intake — enter details to register incident:
            </span>
          </div>
          <form onSubmit={handleRegisterCallEmergency} className="flex flex-wrap items-center gap-1.5">
            <input
              type="text"
              placeholder="Caller / Patient"
              value={callPatientName}
              onChange={(e) => setCallPatientName(e.target.value)}
              className="p-1 rounded text-xs bg-resq-950 border border-resq-700 text-white font-mono"
              required
            />
            <input
              type="text"
              placeholder="Contact No"
              value={callContact}
              onChange={(e) => setCallContact(e.target.value)}
              className="p-1 rounded text-xs bg-resq-950 border border-resq-700 text-white font-mono w-28"
            />
            <input
              type="text"
              placeholder="Pune Landmark / Road"
              value={callAddress}
              onChange={(e) => setCallAddress(e.target.value)}
              className="p-1 rounded text-xs bg-resq-950 border border-resq-700 text-white font-mono w-40"
              required
            />
            <select
              value={callType}
              onChange={(e) => setCallType(e.target.value)}
              className="p-1 rounded text-xs bg-resq-950 border border-resq-700 text-white font-mono"
            >
              <option value="CARDIAC">CARDIAC</option>
              <option value="ACCIDENT">ACCIDENT</option>
              <option value="BREATHING">BREATHING</option>
              <option value="PREGNANCY">PREGNANCY</option>
              <option value="OTHER">OTHER</option>
            </select>
            <select
              value={callSeverity}
              onChange={(e) => setCallSeverity(e.target.value)}
              className="p-1 rounded text-xs bg-resq-950 border border-resq-700 text-white font-mono font-bold"
            >
              <option value="CRITICAL">CRITICAL</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
            </select>
            <button
              type="submit"
              className="bg-ops-amber hover:bg-amber-600 text-resq-950 font-bold px-2.5 py-1 rounded cursor-pointer font-mono text-[11px]"
            >
              REGISTER
            </button>
            <button
              type="button"
              onClick={() => {
                setShowCallForm(false);
                setIncomingCall(null);
              }}
              className="text-resq-400 hover:text-white px-1.5 cursor-pointer text-xs"
            >
              DISMISS
            </button>
          </form>
        </div>
      )}

      {/* ResQGrid Telemetry Bar: Compact status indicators with monospace figures */}
      <div className="bg-resq-900 border-b border-resq-750 px-2 sm:px-3 py-1.5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-1 text-xs">
        <div className="hud-meter border-l-ops-red">
          <span className="hud-k">Unassigned</span>
          <div className="flex items-baseline gap-1">
            <span className={`hud-v ${unassignedCount > 0 ? 'text-red-400' : ''}`}>{unassignedCount}</span>
            <span className="text-[10px] text-resq-500 font-mono">REQ</span>
          </div>
        </div>

        <div className="hud-meter border-l-ops-blue">
          <span className="hud-k">Active missions</span>
          <div className="flex items-baseline gap-1">
            <span className="hud-v text-blue-300">{stats?.active_requests ?? 0}</span>
            <span className="text-[10px] text-resq-500 font-mono">EN ROUTE</span>
          </div>
        </div>

        <div className="hud-meter border-l-ops-teal">
          <span className="hud-k">Available fleet</span>
          <div className="flex items-baseline gap-1">
            <span className="hud-v text-ops-teal-bright">
              {simFleet.filter((a) => a.status === 'AVAILABLE').length}
            </span>
            <span className="text-[10px] text-resq-500 font-mono">/ {simFleet.length}</span>
          </div>
        </div>

        <div className="hud-meter border-l-ops-cyan">
          <span className="hud-k">Patient transit</span>
          <div className="flex items-baseline gap-1">
            <span className="hud-v text-ops-cyan">
              {simFleet.filter((a) => a.status === 'TRANSPORTING').length}
            </span>
            <span className="text-[10px] text-resq-500 font-mono">{isSimRunning ? 'LIVE' : 'PAUSED'}</span>
          </div>
        </div>

        <div className="hud-meter border-l-ops-amber">
          <span className="hud-k">Dispatched</span>
          <div className="flex items-baseline gap-1">
            <span className="hud-v text-amber-300">
              {simFleet.filter((a) => a.status === 'EN_ROUTE' || a.status === 'AT_SCENE').length}
            </span>
            <span className="text-[10px] text-resq-500 font-mono">RESPONDING</span>
          </div>
        </div>

        <div className="hud-meter">
          <span className="hud-k">Off duty / maint</span>
          <div className="flex items-baseline gap-1">
            <span className="hud-v">
              {simFleet.filter((a) => a.status === 'MAINTENANCE').length}
            </span>
            <span className="text-[10px] text-resq-500 font-mono">STANDBY</span>
          </div>
        </div>

        <div className="hud-meter">
          <span className="hud-k">Completed admits</span>
          <div className="flex items-baseline gap-1">
            <span className="hud-v">{stats?.completed_trips ?? 0}</span>
            <span className="text-[10px] text-resq-500 font-mono">CASES</span>
          </div>
        </div>

        <div className="hud-meter border-l-ops-teal">
          <span className="hud-k">Trauma centers</span>
          <div className="flex items-baseline gap-1">
            <span className="hud-v text-ops-teal-bright">{VERIFIED_PUNE_HOSPITALS.length}</span>
            <span className="text-[10px] text-resq-500 font-mono">BEDS</span>
          </div>
        </div>
      </div>

      {/* ResQGrid Simulation & Scenario Controls */}
      <div className="bg-resq-900 border-b border-resq-750 px-4 py-2 flex flex-wrap items-center justify-between gap-2.5 text-xs font-mono">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-resq-800 border border-resq-700 text-resq-300 text-[11px]">
            <Gauge className="w-3 h-3 text-ops-blue" />
            <span className="font-bold">SIM ENGINE</span>
          </div>
          <span className="text-[10px] text-resq-400 hidden md:inline">
            70-UNIT PUNE ROAD PATROL &bull; OSRM REAL GEOMETRY
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Play / Pause Toggle */}
          <button
            onClick={() => {
              setIsSimRunning((prev) => !prev);
              toast({
                type: 'info',
                title: isSimRunning ? 'Simulation Paused' : 'Simulation Resumed',
                message: isSimRunning
                  ? 'Ambulance movements paused.'
                  : 'Ambulances resuming road waypoint navigation.',
              });
            }}
            className={`px-2.5 py-1 rounded font-mono text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer ${
              isSimRunning
                ? 'bg-ops-amber-muted text-amber-300 border border-ops-amber-border hover:bg-amber-950/80'
                : 'bg-ops-teal-muted text-ops-teal-bright border border-ops-teal-border hover:bg-teal-950/80'
            }`}
          >
            {isSimRunning ? (
              <>
                <Pause className="w-3 h-3" /> PAUSE PATROL
              </>
            ) : (
              <>
                <Play className="w-3 h-3" /> RESUME PATROL
              </>
            )}
          </button>

          {/* Speed Multiplier */}
          <div className="flex items-center bg-resq-950 border border-resq-750 rounded p-0.5 text-[11px] font-mono">
            {[1, 2, 5].map((spd) => (
              <button
                key={spd}
                onClick={() => setSimSpeed(spd)}
                className={`px-2 py-0.5 rounded font-bold cursor-pointer transition ${
                  simSpeed === spd
                    ? 'bg-resq-750 text-white border border-resq-600'
                    : 'text-resq-400 hover:text-white'
                }`}
              >
                {spd}X
              </button>
            ))}
          </div>

          {/* Toggle Traffic Conditions */}
          <button
            onClick={() => {
              setTrafficSimEnabled((prev) => {
                const nextVal = !prev;
                if (selectedEmergency && (selectedCandidate || recommendation)) {
                  const ambCode = selectedCandidate?.ambulanceId || recommendation?.ambulanceId;
                  const cand = displayAmbulances.find((a) => a.ambulance_id === ambCode);
                  if (cand) {
                    calculateRoadRoute(cand.current_lat, cand.current_lng, selectedEmergency.latitude, selectedEmergency.longitude, ambCode);
                  }
                }
                return nextVal;
              });
            }}
            className={`px-2.5 py-1 rounded font-mono text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer ${
              trafficSimEnabled
                ? 'bg-ops-blue-muted text-blue-300 border border-ops-blue-border'
                : 'bg-resq-950 text-resq-400 border border-resq-750 hover:text-white'
            }`}
            title="Toggle Pune road traffic congestion overlays"
          >
            <Zap className="w-3 h-3 text-amber-400" />
            <span>TRAFFIC OVERLAYS: {trafficSimEnabled ? 'ON' : 'OFF'}</span>
          </button>

          {/* Reset Demo Simulation */}
          <button
            onClick={() => {
              setSimFleet(INITIAL_SIMULATED_FLEET);
              setIsSimRunning(true);
              setSimSpeed(1);
              toast({
                type: 'info',
                title: 'Simulation Reset',
                message: 'All ambulance coordinates and patrol routes reset to starting stations.',
              });
            }}
            className="px-2.5 py-1 rounded bg-resq-850 hover:bg-resq-800 text-resq-300 border border-resq-700 flex items-center gap-1 cursor-pointer font-mono text-[11px]"
            title="Reset ambulance positions to starting depot"
          >
            <RotateCcw className="w-3 h-3" />
            <span>RESET FLEET</span>
          </button>

          {/* Quick Inject Sample Emergency */}
          <button
            onClick={async () => {
              const sampleIncidents = [
                {
                  patientName: 'Pooja Kulkarni',
                  contact: '9822014589',
                  address: 'FC Road, Deccan Gymkhana, Pune',
                  lat: 18.5186,
                  lng: 73.8415,
                  type: 'TRAUMA',
                  severity: 'HIGH',
                },
                {
                  patientName: 'Mahesh Deshmukh',
                  contact: '9890123456',
                  address: 'Kalyani Nagar Bridge, Pune',
                  lat: 18.5482,
                  lng: 73.9025,
                  type: 'CARDIAC',
                  severity: 'CRITICAL',
                },
                {
                  patientName: 'Amit Shinde',
                  contact: '9765432100',
                  address: 'Bhumkar Chowk, Wakad, Pune',
                  lat: 18.5986,
                  lng: 73.7548,
                  type: 'RESPIRATORY',
                  severity: 'MEDIUM',
                },
              ];
              const picked = sampleIncidents[Math.floor(Math.random() * sampleIncidents.length)];
              try {
                const res = await api.createEmergency({
                  patient_name: picked.patientName,
                  contact_number: picked.contact,
                  latitude: picked.lat,
                  longitude: picked.lng,
                  address: picked.address,
                  emergency_type: picked.type,
                  severity: picked.severity,
                  additional_info: 'Injected via ResQGrid Ops Center',
                  source: 'DEMO_INJECT',
                });
                toast({
                  type: 'success',
                  title: 'Incident Queued',
                  message: `New incident ${res.emergency_id || 'EMG'} in ${picked.address} added to C++ priority queue.`,
                });
                refreshData();
              } catch (err) {
                toast({ type: 'error', title: 'Injection Failed', message: 'Unable to inject demo incident.' });
              }
            }}
            className="px-2.5 py-1 rounded bg-ops-red hover:bg-red-600 text-white font-mono font-bold text-[11px] flex items-center gap-1.5 cursor-pointer uppercase tracking-wider"
          >
            <PlusCircle className="w-3 h-3" />
            <span>INJECT INCIDENT</span>
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: Dispatch & Routing Workspace (MOBILE ADAPTABLE 3-COLUMN WORKSPACE) */}
      {/* ========================================================================= */}
      {activeTab === 'dispatch' && (
        <div className="flex-1 flex flex-col p-2 bg-resq-950 overflow-y-auto">
          {/* Mobile view sub-switcher (shown on screens < xl) */}
          <div className="xl:hidden flex items-center justify-between mb-2 bg-resq-900 p-1 border border-resq-750 font-mono text-xs">
            <span className="text-[10px] text-resq-400 pl-1">CAD FOCUS:</span>
            <div className="flex gap-1">
              <button
                onClick={() => setMobileDispatchView('queue')}
                className={`px-2.5 py-1 text-[11px] font-bold rounded transition ${
                  mobileDispatchView === 'queue' ? 'bg-ops-red text-white' : 'text-resq-300 hover:text-white'
                }`}
              >
                QUEUE ({filteredEmergencies.length})
              </button>
              <button
                onClick={() => setMobileDispatchView('map')}
                className={`px-2.5 py-1 text-[11px] font-bold rounded transition ${
                  mobileDispatchView === 'map' ? 'bg-ops-blue text-white' : 'text-resq-300 hover:text-white'
                }`}
              >
                MAP
              </button>
              <button
                onClick={() => setMobileDispatchView('action')}
                className={`px-2.5 py-1 text-[11px] font-bold rounded transition ${
                  mobileDispatchView === 'action' ? 'bg-ops-teal text-resq-950' : 'text-resq-300 hover:text-white'
                }`}
              >
                {selectedEmergency ? `ACTION (${selectedEmergency.emergency_id})` : 'ACTION'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-2 items-stretch">
            {/* COLUMN 1: INCOMING REQUESTS QUEUE */}
            <div className={`xl:col-span-3 flex flex-col steel-frame overflow-hidden min-h-[420px] ${
              mobileDispatchView === 'queue' ? 'flex' : 'hidden xl:flex'
            }`}>
              <div className="p-3 border-b border-resq-750 space-y-2 bg-resq-850">
                <div className="flex justify-between items-center">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 bg-ops-red rounded-full" />
                    <h2 className="font-mono font-bold text-xs uppercase tracking-wider text-white">
                      INCIDENT QUEUE
                    </h2>
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-resq-950 border border-resq-700 text-resq-300 font-mono font-bold">
                      {filteredEmergencies.length}
                    </span>
                  </div>

                <div className="flex bg-resq-950 p-0.5 rounded border border-resq-750 text-[10px] font-mono">
                  {(['pending', 'active', 'cancelled', 'all'] as const).map((f) => (
                    <button
                      key={f}
                      onClick={() => setFilter(f)}
                      className={`px-2 py-0.5 uppercase transition cursor-pointer ${
                        filter === f ? 'bg-resq-750 text-white font-bold' : 'text-resq-400 hover:text-white'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {/* Filter search bar & sorting */}
              <div className="space-y-1.5 font-mono">
                <div className="relative">
                  <Search className="w-3 h-3 text-resq-400 absolute left-2.5 top-2 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="FILTER: ID, NAME, ROAD..."
                    value={searchFilter}
                    onChange={(e) => setSearchFilter(e.target.value)}
                    className="w-full bg-resq-950 border border-resq-700 rounded pl-7 pr-3 py-1 text-xs text-white placeholder-resq-500 font-mono focus:outline-none focus:border-resq-600"
                  />
                  {searchFilter && (
                    <button
                      onClick={() => setSearchFilter('')}
                      className="absolute right-2 top-1.5 text-resq-400 hover:text-white text-xs cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-resq-400 flex items-center gap-1">
                    <ArrowUpDown className="w-2.5 h-2.5 text-resq-500" /> ORDER:
                  </span>
                  <div className="flex gap-1">
                    {[
                      { id: 'urgency', label: 'PRIORITY' },
                      { id: 'waiting', label: 'WAIT' },
                      { id: 'recent', label: 'RECENT' },
                    ].map((s) => (
                      <button
                        key={s.id}
                        onClick={() => setSortBy(s.id as any)}
                        className={`px-1.5 py-0.5 rounded font-bold transition cursor-pointer ${
                          sortBy === s.id ? 'bg-resq-750 text-white' : 'text-resq-400 hover:text-white'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Scrollable Requests List */}
            <div className="flex-1 overflow-y-auto divide-y divide-resq-750 max-h-[calc(100vh-270px)] font-sans">
              {filteredEmergencies.length === 0 ? (
                <div className="p-8 text-center text-resq-400 text-xs space-y-2 font-mono">
                  <CheckCircle2 className="w-6 h-6 text-resq-600 mx-auto" />
                  <p className="font-semibold text-resq-300">QUEUE EMPTY</p>
                  <span className="text-[10px] block text-resq-500">Incoming calls &amp; SOS bookings appear here immediately.</span>
                </div>
              ) : (
                filteredEmergencies.map((emg) => {
                  const isSelected = selectedEmergency?.emergency_id === emg.emergency_id;
                  const isPending = emg.status === 'PENDING' || emg.status === 'AWAITING_DISPATCH';
                  return (
                    <div
                      key={emg.emergency_id}
                      onClick={() => handleSelectEmergency(emg)}
                      className={`p-2.5 cursor-pointer hover:bg-resq-850 transition text-xs space-y-1 ${
                        isSelected
                          ? 'bg-resq-850 border-l-2 border-ops-red'
                          : ''
                      }`}
                    >
                      <div className="flex justify-between items-center">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-white tracking-tight">{emg.emergency_id}</span>
                          {isPending && (
                            <span className="w-1.5 h-1.5 rounded-full bg-ops-amber animate-ping" title="Awaiting Unit Assignment" />
                          )}
                        </div>
                        <span
                          className={`px-1.5 py-0.2 rounded text-[10px] font-mono font-bold uppercase ${
                            emg.severity === 'CRITICAL'
                              ? 'bg-ops-red-muted text-red-300 border border-ops-red-border'
                              : emg.severity === 'HIGH'
                              ? 'bg-amber-950/60 text-amber-300 border border-amber-700/60'
                              : 'bg-resq-800 text-resq-300 border border-resq-700'
                          }`}
                        >
                          {emg.severity}
                        </span>
                      </div>

                      <div className="text-resq-200 font-medium flex items-center justify-between text-xs">
                        <span className="truncate max-w-[150px]">{emg.patient_name || 'Emergency Patient'}</span>
                        <span className="text-[10px] font-mono text-resq-400">{emg.emergency_type}</span>
                      </div>

                      <div className="text-resq-400 text-[11px] flex justify-between items-center pt-0.5 font-mono">
                        <span className="truncate max-w-[160px] text-[10px]" title={emg.address}>{emg.address || 'Pune Area'}</span>
                        <span
                          className={`uppercase font-bold text-[9px] px-1.5 py-0.2 rounded border ${
                            isPending
                              ? 'text-amber-300 bg-ops-amber-muted border-ops-amber-border'
                              : emg.status === 'ASSIGNED'
                              ? 'text-blue-300 bg-ops-blue-muted border-ops-blue-border'
                              : emg.status === 'COMPLETED'
                              ? 'text-ops-teal-bright bg-ops-teal-muted border-ops-teal-border'
                              : 'text-resq-400 bg-resq-950 border-resq-750'
                          }`}
                        >
                          {emg.status}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* COLUMN 2: PERSISTENT OPERATIONAL MAP */}
          <div className={`xl:col-span-6 flex flex-col steel-frame p-2.5 min-h-[420px] ${
            mobileDispatchView === 'map' ? 'flex' : 'hidden xl:flex'
          }`}>
            <div className="flex justify-between items-center px-1 pb-2 border-b border-resq-750 font-mono text-xs">
              <div className="flex items-center gap-2">
                <Navigation className="w-3.5 h-3.5 text-ops-blue" />
                <span className="font-bold text-white text-[11px] uppercase tracking-wider">
                  PUNE METROPOLITAN SECTOR MAP
                </span>
                <span className="text-[10px] text-resq-400">
                  [{displayAmbulances.length} UNITS &bull; {VERIFIED_PUNE_HOSPITALS.length} HOSPITALS]
                </span>
              </div>

              {selectedEmergency && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold text-red-400 bg-ops-red-muted px-1.5 py-0.5 rounded border border-ops-red-border">
                    LOCK: {selectedEmergency.emergency_id}
                  </span>
                  <button
                    onClick={handleClearSelection}
                    className="text-[10px] text-resq-400 hover:text-white bg-resq-850 px-1.5 py-0.5 rounded border border-resq-700 cursor-pointer"
                  >
                    CLEAR
                  </button>
                </div>
              )}
            </div>

            {/* Permanent Designated Map Container (Never unmounts or expands unexpectedly) */}
            <div className="flex-1 h-[540px] xl:h-[760px] rounded-xl overflow-hidden mt-2 relative border border-slate-700/60 shadow-inner">
              <PuneMap
                height="100%"
                ambulances={displayAmbulances}
                hospitals={VERIFIED_PUNE_HOSPITALS}
                emergencies={emergencies}
                routePath={recommendation?.routePath || []}
                roadGeometry={roadRoute?.coordinates || []}
                trafficSegments={trafficRoute?.segments || []}
                selectedLocation={selectedEmergency ? [selectedEmergency.latitude, selectedEmergency.longitude] : null}
                selectedAmbulanceId={selectedCandidate?.ambulanceId || recommendation?.ambulanceId || null}
                showServiceBoundary={true}
                autoFitRouteTrigger={autoFitTrigger}
                onAmbulanceSelect={(amb: any) => setSelectedAmbulanceDetails(amb as SimulatedAmbulanceState)}
                activeTransportRoutes={[]}
              />
            </div>
          </div>

          {/* COLUMN 3: SELECTED REQUEST DETAILS & DISPATCH DECISION PANEL */}
          <div className={`xl:col-span-3 flex flex-col steel-frame p-3 min-h-[420px] overflow-y-auto ${
            mobileDispatchView === 'action' ? 'flex' : 'hidden xl:flex'
          }`}>
            {selectedEmergency ? (
              <div className="space-y-3 font-sans">
                {/* Header with Clear Selection control */}
                <div className="flex justify-between items-start border-b border-resq-750 pb-2.5 font-mono">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-ops-red" />
                      <span className="text-[10px] font-bold uppercase text-red-400 tracking-wider">
                        INCIDENT ACTIVE
                      </span>
                    </div>
                    <h3 className="font-bold text-sm text-white tracking-tight">
                      {selectedEmergency.emergency_id}
                    </h3>
                    <p className="text-xs text-resq-200 mt-0.5 font-sans">
                      <strong className="text-white">{selectedEmergency.patient_name || 'Emergency Patient'}</strong> &bull; {selectedEmergency.contact_number || '112'}
                    </p>
                    <span className="text-[11px] text-resq-400 block truncate font-sans" title={selectedEmergency.address}>
                      {selectedEmergency.address}
                    </span>
                    <span className="text-[10px] text-resq-500 font-mono">
                      GEO: {selectedEmergency.latitude.toFixed(5)}, {selectedEmergency.longitude.toFixed(5)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 flex-wrap justify-end font-mono">
                    <button
                      onClick={handleClearSelection}
                      className="bg-resq-850 hover:bg-resq-800 text-resq-300 hover:text-white text-[10px] font-bold px-2 py-1 rounded border border-resq-700 transition flex items-center gap-1 cursor-pointer"
                      title="Clear selection from details panel"
                    >
                      <X className="w-3 h-3" /> CLEAR
                    </button>
                    <button
                      onClick={() => setShowCancelModal(true)}
                      disabled={selectedEmergency.status === 'COMPLETED' || selectedEmergency.status === 'CANCELLED'}
                      className={`text-[10px] font-bold px-2 py-1 rounded border transition flex items-center gap-1 ${
                        selectedEmergency.status === 'COMPLETED' || selectedEmergency.status === 'CANCELLED'
                          ? 'opacity-40 bg-resq-950 border-resq-800 text-resq-500 cursor-not-allowed'
                          : 'bg-ops-amber-muted hover:bg-amber-950/80 text-amber-300 border-ops-amber-border cursor-pointer'
                      }`}
                      title={
                        selectedEmergency.status === 'COMPLETED' || selectedEmergency.status === 'CANCELLED'
                          ? `Request already ${selectedEmergency.status}`
                          : 'Cancel this emergency request'
                      }
                    >
                      <XCircle className="w-3 h-3 text-amber-400" /> CANCEL
                    </button>
                    <button
                      onClick={() => setShowDeleteModal(true)}
                      className="bg-ops-red-muted hover:bg-red-950/80 text-red-300 hover:text-red-200 text-[10px] font-bold px-2 py-1 rounded border border-ops-red-border transition flex items-center gap-1 cursor-pointer"
                      title="Permanently delete incident from database"
                    >
                      <Trash2 className="w-3 h-3 text-red-400" /> DELETE
                    </button>
                  </div>
                </div>

                {/* Route Engine Telemetry Banner (Real Road Network + Live Traffic) */}
                <div className="bg-resq-850 p-2.5 rounded border border-resq-700 space-y-1.5 text-xs font-mono">
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] font-bold uppercase text-ops-blue tracking-wider flex items-center gap-1.5">
                      <Route className="w-3 h-3 text-ops-blue" />
                      OSRM ROAD GRAPH &bull; LIVE TRAFFIC
                    </span>
                    {loadingRoute && (
                      <span className="flex items-center gap-1 text-[10px] text-blue-300">
                        <Loader2 className="w-3 h-3 animate-spin" /> SOLVING...
                      </span>
                    )}
                  </div>

                  {trafficRoute ? (
                    <div className="space-y-1.5">
                      <div className="grid grid-cols-3 gap-1.5 text-xs pt-0.5">
                        <div className="bg-resq-900 p-1.5 rounded border border-resq-750">
                          <span className="text-resq-400 block text-[9px] uppercase">ROAD DIST</span>
                          <strong className="text-white text-xs">{formatDistance(trafficRoute.primaryRoute.distanceKm)}</strong>
                        </div>
                        <div className="bg-resq-900 p-1.5 rounded border border-resq-750">
                          <span className="text-resq-400 block text-[9px] uppercase">TRAFFIC ETA</span>
                          <strong className="text-ops-teal-bright text-xs">{formatEta(trafficRoute.trafficEtaMinutes)}</strong>
                          <span className="text-[8px] text-resq-500 block">
                            (+{trafficRoute.trafficDelayMinutes}m DELAY)
                          </span>
                        </div>
                        <div className="bg-resq-900 p-1.5 rounded border border-resq-750">
                          <span className="text-resq-400 block text-[9px] uppercase">TRAFFIC LEVEL</span>
                          <span
                            className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase inline-block mt-0.5 ${
                              trafficRoute.overallCongestion === 'LOW'
                                ? 'bg-ops-teal-muted text-ops-teal-bright border border-ops-teal-border'
                                : trafficRoute.overallCongestion === 'MODERATE'
                                ? 'bg-ops-amber-muted text-amber-300 border border-ops-amber-border'
                                : 'bg-ops-red-muted text-red-300 border border-ops-red-border animate-pulse'
                            }`}
                          >
                            {trafficRoute.overallCongestion}
                          </span>
                        </div>
                      </div>

                      {/* Route Alternative: Fastest vs Nearest Comparison */}
                      {trafficRoute.alternativeRoute && (
                        <div className="bg-resq-900 p-2 rounded border border-resq-750 text-[10px] space-y-0.5 font-mono">
                          <div className="flex justify-between items-center">
                            <span className="font-bold text-resq-300 flex items-center gap-1">
                              <Zap className="w-2.5 h-2.5 text-amber-400" />
                              BYPASS ALTERNATIVE:
                            </span>
                            {trafficRoute.alternativeRoute.isFastest && (
                              <span className="text-[8px] bg-ops-teal-muted text-ops-teal-bright border border-ops-teal-border px-1 py-0.2 rounded font-bold uppercase">
                                FASTEST LINK
                              </span>
                            )}
                          </div>
                          <div className="flex justify-between text-resq-400 text-[10px]">
                            <span className="truncate max-w-[180px]">{trafficRoute.alternativeRoute.summary}</span>
                            <span className="text-resq-200 font-bold">
                              {formatDistance(trafficRoute.alternativeRoute.distanceKm)} &bull; {formatEta(trafficRoute.alternativeRoute.etaMinutes)}
                            </span>
                          </div>
                        </div>
                      )}

                      <div className="flex justify-between items-center text-[9px] text-resq-500 pt-0.5 border-t border-resq-750 font-mono">
                        <span>SYNC: {trafficRoute.lastUpdated}</span>
                        <span>{trafficRoute.sourceNotice}</span>
                      </div>
                    </div>
                  ) : roadRoute ? (
                    <div className="grid grid-cols-2 gap-1.5 text-xs pt-0.5">
                      <div className="bg-resq-900 p-1.5 rounded border border-resq-750">
                        <span className="text-resq-400 block text-[9px] uppercase">ROAD DIST</span>
                        <strong className="text-white text-xs">{formatDistance(roadRoute.distanceKm)}</strong>
                      </div>
                      <div className="bg-resq-900 p-1.5 rounded border border-resq-750">
                        <span className="text-resq-400 block text-[9px] uppercase">EST TIME</span>
                        <strong className="text-blue-400 text-xs">{formatEta(roadRoute.durationMinutes)}</strong>
                      </div>
                    </div>
                  ) : routeError ? (
                    <div className="text-[10px] text-amber-300 bg-ops-amber-muted p-1.5 rounded border border-ops-amber-border">
                      {routeError}
                    </div>
                  ) : (
                    <div className="text-[10px] text-resq-400">
                      Select an ambulance below to calculate real driving turn-by-turn road geometry.
                    </div>
                  )}
                </div>

                {/* Dispatcher Recommendation Panel */}
                {loadingRec ? (
                  <div className="text-xs text-resq-300 py-4 flex items-center justify-center gap-2 font-mono">
                    <Loader2 className="w-4 h-4 animate-spin text-ops-red" />
                    <span>Analyzing road network &amp; identifying fastest ambulance...</span>
                  </div>
                ) : recommendation?.found ? (
                  <div className="space-y-3 font-sans">
                    {/* Recommended Ambulance — Fastest ETA Card */}
                    <div className="p-3 rounded-xl border-2 border-emerald-500/70 bg-emerald-950/25 text-xs space-y-2 font-mono shadow-lg">
                      <div className="flex justify-between items-center">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                          <span className="text-emerald-400 font-bold text-[10px] uppercase tracking-wider">
                            Recommended ambulance — Fastest ETA
                          </span>
                        </div>
                        <span className="bg-emerald-500/20 text-emerald-300 text-[9px] font-bold px-2 py-0.5 rounded border border-emerald-500/40">
                          RECOMMENDED
                        </span>
                      </div>

                      <div className="flex justify-between items-start gap-3 pt-0.5">
                        <div className="space-y-1">
                          <div className="flex items-baseline gap-2">
                            <strong className="text-white text-base font-extrabold tracking-wide">
                              {recommendation.ambulanceId}
                            </strong>
                            <span className="text-resq-400 text-[10px]">
                              ({recommendation.ambulanceType || 'ALS'})
                            </span>
                          </div>
                          <div className="text-[11px] text-resq-300 font-sans">
                            Driver: <strong className="text-white">{recommendation.driverName || 'Standby Driver'}</strong>
                          </div>
                          <div className="text-[10px] text-emerald-300 font-sans">
                            {recommendation.reason || 'Fastest estimated road arrival to patient'}
                          </div>
                        </div>

                        <div className="text-right space-y-0.5 flex-shrink-0">
                          <div className="text-xs text-resq-300">
                            Distance: <strong className="text-emerald-400">{formatDistance(recommendation.distanceKm)}</strong>
                          </div>
                          <div className="text-xs text-resq-300">
                            Estimated arrival: <strong className="text-white text-sm">{formatEta(recommendation.etaMinutes)}</strong>
                          </div>
                          <div className="text-[9px] text-emerald-400 font-semibold uppercase">
                            Status: Available
                          </div>
                        </div>
                      </div>

                      <div className="pt-1.5 flex items-center justify-between border-t border-emerald-900/60">
                        <span className="text-[10px] text-resq-400 font-sans">
                          {selectedCandidate?.ambulanceId === recommendation.ambulanceId ? '✓ Previewing on map' : 'Automatic fastest unit'}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const recCand = recommendation.candidates?.find((c: any) => c.ambulanceId === recommendation.ambulanceId);
                              if (recCand) handlePreviewCandidate(recCand);
                            }}
                            className="bg-resq-800 hover:bg-resq-700 text-white text-[10px] font-bold px-2.5 py-1 rounded cursor-pointer transition uppercase"
                          >
                            Preview Route
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const recCand = recommendation.candidates?.find((c: any) => c.ambulanceId === recommendation.ambulanceId);
                              promptDispatchConfirmation(recCand);
                            }}
                            className="bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold px-3 py-1 rounded cursor-pointer transition uppercase shadow-sm"
                          >
                            Select Ambulance
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Eligible Candidate Ambulances List Ranked by ETA */}
                    {recommendation?.candidates && recommendation.candidates.length > 0 ? (
                      <div className="space-y-1.5 pt-0.5">
                        <div className="flex justify-between items-center font-mono">
                          <span className="font-bold text-white text-[11px] uppercase">
                            OTHER AVAILABLE AMBULANCES ({recommendation.candidates.length}):
                          </span>
                          <span className="text-[9px] text-resq-400">
                            RANKED BY ROAD ETA
                          </span>
                        </div>

                        <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5 font-mono">
                          {recommendation.candidates.map((cand: any, idx: number) => {
                            const isSelected =
                              (selectedCandidate && selectedCandidate.ambulanceId === cand.ambulanceId) ||
                              (!selectedCandidate && recommendation.ambulanceId === cand.ambulanceId);
                            const isRecommended = cand.ambulanceId === recommendation.ambulanceId;

                            // Find ambulance object for live station/location info
                            const ambUnit = ambulances.find((a: any) => a.ambulance_id === cand.ambulanceId);
                            const locationLabel = ambUnit?.station_name || ambUnit?.station_node || 'Pune Hub';

                            return (
                              <div
                                key={cand.ambulanceId}
                                onClick={() => handlePreviewCandidate(cand)}
                                className={`p-2 rounded-lg border text-xs transition cursor-pointer relative ${
                                  isSelected
                                    ? 'bg-resq-850 border-ops-teal-bright ring-1 ring-ops-teal-bright'
                                    : 'bg-resq-850 border-resq-750 hover:border-resq-600'
                                }`}
                              >
                                <div className="flex justify-between items-start gap-2">
                                  <div className="space-y-0.5 flex-1">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-[9px] text-resq-500 font-bold">#{idx + 1}</span>
                                      <strong className={`font-bold ${isSelected ? 'text-ops-teal-bright text-xs' : 'text-white'}`}>
                                        {cand.ambulanceId}
                                      </strong>
                                      <span className="bg-resq-950 text-resq-300 text-[9px] font-bold px-1.5 py-0.2 rounded border border-resq-750">
                                        {cand.type}
                                      </span>
                                      {isRecommended && (
                                        <span className="bg-emerald-500/20 text-emerald-300 text-[9px] font-bold px-1.5 py-0.2 rounded border border-emerald-500/30">
                                          ★ FASTEST
                                        </span>
                                      )}
                                      {isSelected && !isRecommended && (
                                        <span className="bg-ops-blue-muted text-blue-300 text-[9px] font-bold px-1.5 py-0.2 rounded border border-ops-blue-border">
                                          ✓ SELECTED
                                        </span>
                                      )}
                                    </div>

                                    <div className="text-[10px] text-resq-300 font-sans truncate">
                                      Driver: <strong className="text-white">{cand.driverName || 'Standby Driver'}</strong> &bull; {locationLabel}
                                    </div>

                                    <div className="flex items-center gap-2 pt-0.5 text-[10px]">
                                      <span className="text-ops-teal-bright font-bold">
                                        {isSelected && roadRoute ? formatDistance(roadRoute.distanceKm) : formatDistance(cand.distanceKm)}
                                      </span>
                                      <span className="text-resq-200 font-semibold">
                                        {isSelected && roadRoute ? formatEta(roadRoute.durationMinutes) : formatEta(cand.etaMinutes)}
                                      </span>
                                      <span className="text-[9px] text-emerald-400 bg-emerald-950/40 px-1 py-0.2 rounded border border-emerald-800 font-bold">
                                        AVAILABLE
                                      </span>
                                    </div>
                                  </div>

                                  <div className="flex flex-col gap-1 items-end flex-shrink-0">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        promptDispatchConfirmation(cand);
                                      }}
                                      className="bg-ops-red hover:bg-red-600 text-white font-mono font-bold text-[10px] px-2.5 py-1 rounded cursor-pointer transition uppercase"
                                    >
                                      DISPATCH
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="p-2.5 bg-ops-amber-muted border border-ops-amber-border rounded text-amber-300 text-xs flex items-start gap-2 font-mono">
                        <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5 text-amber-400" />
                        <div>
                          <strong className="text-xs">NO AVAILABLE AMBULANCES IN SECTOR</strong>
                          <p className="text-[10px] text-resq-300 mt-0.5 font-sans">
                            All fleet ambulances are currently assigned or offline. Awaiting unit release or register additional units via Fleet tab.
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Receiving Hospital Selection & Multi-Factor Recommendation */}
                    <div className="pt-2 border-t border-resq-750 flex flex-col gap-1.5 text-xs font-mono">
                      <div className="flex justify-between items-center">
                        <span className="font-bold text-white text-[11px] uppercase flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-ops-cyan" />
                          DESTINATION HOSPITAL &amp; BED ALLOCATION:
                        </span>
                        <span className="text-[9px] text-ops-cyan font-mono font-bold">AI SMART MATCH</span>
                      </div>

                      {/* AI Recommended Hospital Card */}
                      {recommendedHospital && (
                        <div className="p-2.5 rounded-lg bg-cyan-950/40 border border-cyan-500/50 space-y-1.5">
                          <div className="flex justify-between items-start">
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="bg-cyan-500 text-slate-950 font-mono text-[9px] font-black px-1.5 py-0.2 rounded uppercase">
                                  BEST MATCH
                                </span>
                                <span className="font-mono font-bold text-xs text-white">{recommendedHospital.name}</span>
                              </div>
                              <span className="text-[10px] text-cyan-300 font-mono block mt-0.5">
                                Transport ETA: <strong>~{recommendedHospital.eta_minutes} min</strong> ({recommendedHospital.distance_km} km)
                              </span>
                            </div>
                            <span className="text-right font-mono text-[10px] text-cyan-400 font-bold bg-cyan-900/60 px-2 py-0.5 border border-cyan-500/30 rounded">
                              Score: {recommendedHospital.composite_score}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5 bg-resq-950/80 p-1.5 rounded text-[10px] font-mono border border-cyan-500/20">
                            <div className="flex justify-between">
                              <span className="text-resq-400">ICU Beds:</span>
                              <strong className={recommendedHospital.icu_available_beds > 0 ? 'text-emerald-400' : 'text-rose-400'}>
                                {recommendedHospital.icu_available_beds} free
                              </strong>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-resq-400">ER Beds:</span>
                              <strong className={recommendedHospital.er_available_beds > 0 ? 'text-emerald-400' : 'text-rose-400'}>
                                {recommendedHospital.er_available_beds} free
                              </strong>
                            </div>
                          </div>

                          <p className="text-[10px] text-resq-300 font-mono italic">
                            Match Reason: {recommendedHospital.primary_reason}
                          </p>
                        </div>
                      )}

                      {/* Dropdown with all evaluated hospitals and bed counters */}
                      <select
                        value={selectedHospitalId}
                        onChange={(e) => {
                          setSelectedHospitalId(e.target.value);
                          const match = hospitalCandidates.find((h) => h.hospital_id === e.target.value);
                          if (match) setRecommendedHospital(match);
                        }}
                        className="p-2 rounded border border-resq-700 bg-resq-950 font-mono text-xs text-white focus:outline-none focus:border-cyan-500"
                      >
                        {hospitalCandidates.length > 0 ? (
                          hospitalCandidates.map((hosp: any) => (
                            <option key={hosp.hospital_id} value={hosp.hospital_id}>
                              {hosp.is_recommended ? '⭐ [BEST] ' : ''}{hosp.name} — ETA ~{hosp.eta_minutes}m ({hosp.icu_available_beds} ICU, {hosp.er_available_beds} ER Beds)
                            </option>
                          ))
                        ) : (
                          hospitals.map((hosp) => (
                            <option key={hosp.hospital_id} value={hosp.hospital_id}>
                              {hosp.name} [{hosp.node_id}] — {hosp.address}
                            </option>
                          ))
                        )}
                      </select>
                    </div>

                    {/* Main Confirm & Dispatch CTA */}
                    <div className="pt-1">
                      <button
                        onClick={() => promptDispatchConfirmation(null)}
                        className="w-full bg-ops-red hover:bg-red-600 text-white font-mono font-bold py-2.5 px-3 rounded text-xs shadow flex items-center justify-center gap-2 cursor-pointer uppercase tracking-wider transition"
                      >
                        <CheckCircle className="w-4 h-4" />
                        <span>
                          CONFIRM ALLOCATION &bull; {selectedCandidate?.ambulanceId || recommendation.ambulanceId} (C++)
                        </span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-ops-amber bg-ops-amber/10 p-3 border border-ops-amber/30 space-y-1">
                    <div className="font-mono font-bold flex items-center gap-1.5 uppercase text-[11px] tracking-wider">
                      <AlertTriangle className="w-3.5 h-3.5 text-ops-amber" />
                      <span>Zero Units Available</span>
                    </div>
                    <p className="text-[11px] text-resq-300 leading-relaxed">
                      All units in Pune fleet are currently committed to active missions, maintenance, or offline.
                      Review Fleet registry or register emergency auxiliary unit.
                    </p>
                  </div>
                )}
              </div>
            ) : selectedAmbulanceDetails ? (
              /* Ambulance Detail Panel — shown when dispatcher clicks a marker on the map */
              <div className="space-y-3 animate-in fade-in duration-150">
                {/* Header */}
                <div className="flex justify-between items-start border-b border-resq-800 pb-2.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 text-[9px] font-mono font-bold uppercase tracking-wider ${
                        selectedAmbulanceDetails.status === 'AVAILABLE' ? 'bg-ops-teal/20 text-ops-teal border border-ops-teal/40'
                          : selectedAmbulanceDetails.status === 'TRANSPORTING' ? 'bg-ops-blue/20 text-ops-blue border border-ops-blue/40'
                          : selectedAmbulanceDetails.status === 'EN_ROUTE' ? 'bg-ops-amber/20 text-ops-amber border border-ops-amber/40'
                          : selectedAmbulanceDetails.status === 'AT_SCENE' ? 'bg-purple-900/40 text-purple-300 border border-purple-500/40'
                          : 'bg-resq-800 text-resq-400 border border-resq-700'
                      }`}>
                        {selectedAmbulanceDetails.status}
                      </span>
                      <span className="font-mono text-[10px] text-resq-400">{selectedAmbulanceDetails.type}</span>
                    </div>
                    <h3 className="font-mono font-black text-sm text-resq-100 mt-1">{selectedAmbulanceDetails.ambulance_id}</h3>
                    <p className="text-[11px] text-resq-400 font-mono">{selectedAmbulanceDetails.vehicle_number}</p>
                  </div>
                  <button
                    onClick={() => setSelectedAmbulanceDetails(null)}
                    className="text-resq-400 hover:text-resq-100 bg-resq-900 hover:bg-resq-800 px-2 py-1 border border-resq-700 text-[10px] font-mono uppercase tracking-wider flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <X className="w-3 h-3" /> Dismiss
                  </button>
                </div>

                {/* Ambulance Vehicle Showcase & Dedicated Type Badge */}
                <div className="relative rounded-lg overflow-hidden border border-resq-700 bg-resq-950 shadow-md">
                  <img
                    src={
                      selectedAmbulanceDetails.type === 'NEWBORN'
                        ? newbornAmbulanceImg
                        : selectedAmbulanceDetails.type === 'ALS' || selectedAmbulanceDetails.type === 'MICU'
                        ? alsAmbulanceImg
                        : blsAmbulanceImg
                    }
                    alt={`${selectedAmbulanceDetails.type} Ambulance Vehicle`}
                    className="w-full h-36 object-contain bg-slate-950/80 p-1.5"
                  />
                  <div className="absolute top-2 left-2 flex items-center gap-1.5 bg-black/85 backdrop-blur-md px-2.5 py-1 rounded border border-white/10 shadow">
                    <span className={`w-2 h-2 rounded-full animate-pulse ${
                      selectedAmbulanceDetails.type === 'NEWBORN' ? 'bg-emerald-400'
                        : selectedAmbulanceDetails.type === 'ALS' || selectedAmbulanceDetails.type === 'MICU' ? 'bg-rose-500'
                        : 'bg-sky-400'
                    }`} />
                    <span className="font-mono font-bold text-[10px] tracking-wider text-white uppercase">
                      {selectedAmbulanceDetails.type === 'NEWBORN' ? 'Neonatal / Newborn Unit'
                        : selectedAmbulanceDetails.type === 'ALS' ? 'Advanced Life Support (ALS)'
                        : selectedAmbulanceDetails.type === 'MICU' ? 'Mobile ICU Unit'
                        : 'Basic Life Support (BLS)'}
                    </span>
                  </div>
                  <div className="p-2.5 bg-resq-900/60 border-t border-resq-800 flex justify-between items-center text-[11px]">
                    <span className="text-resq-400 font-mono">Payload Capability:</span>
                    <span className="font-semibold text-resq-100 font-mono">
                      {selectedAmbulanceDetails.type === 'NEWBORN'
                        ? 'Transport Incubator + Nitric Oxide'
                        : selectedAmbulanceDetails.type === 'ALS' || selectedAmbulanceDetails.type === 'MICU'
                        ? 'Defibrillator + Ventilator + ECG'
                        : 'Oxygen + Foldable Stretcher'}
                    </span>
                  </div>
                </div>

                {/* Driver Info */}
                <div className="ops-panel-subtle p-2.5 space-y-1 text-xs">
                  <span className="text-[9px] font-mono uppercase text-resq-400 tracking-wider block">Crew / Assigned Operator</span>
                  <div className="flex justify-between items-center">
                    <span className="text-resq-100 font-medium text-xs">{selectedAmbulanceDetails.driver_name}</span>
                    <span className="text-resq-300 font-mono text-[11px]">{selectedAmbulanceDetails.driver_phone}</span>
                  </div>
                  <div className="text-[10px] text-resq-500 font-mono">OP_ID: {selectedAmbulanceDetails.driver_id}</div>
                </div>

                {/* Station / Current Location */}
                <div className="ops-panel-subtle p-2.5 space-y-1 text-xs">
                  <span className="text-[9px] font-mono uppercase text-resq-400 tracking-wider block">Staging Station / Position</span>
                  <p className="text-resq-200 font-medium text-[11px] leading-snug">{selectedAmbulanceDetails.station_name}</p>
                  <p className="text-resq-400 font-mono text-[10px] tnum">
                    GPS: {selectedAmbulanceDetails.current_lat.toFixed(5)}, {selectedAmbulanceDetails.current_lng.toFixed(5)}
                  </p>
                </div>

                {/* Speed & ETA Telemetry — only for moving units */}
                {(selectedAmbulanceDetails.status === 'TRANSPORTING' || selectedAmbulanceDetails.status === 'EN_ROUTE') && (
                  <div className="grid grid-cols-3 gap-1.5 text-xs">
                    <div className="bg-resq-950 p-2 border border-resq-800 text-center">
                      <span className="text-resq-500 block text-[9px] font-mono uppercase">Speed</span>
                      <strong className="text-ops-teal font-mono text-xs tnum">{selectedAmbulanceDetails.current_speed_kmh} km/h</strong>
                    </div>
                    <div className="bg-resq-950 p-2 border border-resq-800 text-center">
                      <span className="text-resq-500 block text-[9px] font-mono uppercase">Dist Rem</span>
                      <strong className="text-ops-amber font-mono text-xs tnum">{selectedAmbulanceDetails.remaining_distance_km} km</strong>
                    </div>
                    <div className="bg-resq-950 p-2 border border-resq-800 text-center">
                      <span className="text-resq-500 block text-[9px] font-mono uppercase">ETA</span>
                      <strong className="text-ops-red font-mono text-xs tnum">{selectedAmbulanceDetails.eta_minutes} min</strong>
                    </div>
                  </div>
                )}

                {/* Active Mission (TRANSPORTING or EN_ROUTE) */}
                {selectedAmbulanceDetails.trip_id && (
                  <div className="ops-panel-subtle p-2.5 border-l-2 border-l-ops-blue space-y-1.5 text-xs">
                    <span className="text-[9px] font-mono uppercase text-ops-blue tracking-wider block font-bold">Active CAD Mission</span>
                    <div className="flex justify-between text-resq-300">
                      <span className="text-resq-500 font-mono text-[10px]">TRIP ID</span>
                      <span className="font-mono font-bold text-resq-100 text-[11px]">{selectedAmbulanceDetails.trip_id}</span>
                    </div>
                    {selectedAmbulanceDetails.patient_id && (
                      <div className="flex justify-between text-resq-300">
                        <span className="text-resq-500 font-mono text-[10px]">INCIDENT</span>
                        <span className="font-mono text-resq-200 text-[11px]">{selectedAmbulanceDetails.patient_id}</span>
                      </div>
                    )}
                    {selectedAmbulanceDetails.origin_name && (
                      <div className="flex justify-between text-resq-300">
                        <span className="text-resq-500 font-mono text-[10px]">ORIGIN</span>
                        <span className="text-right max-w-[170px] truncate text-[11px] text-resq-200">{selectedAmbulanceDetails.origin_name}</span>
                      </div>
                    )}
                    {selectedAmbulanceDetails.destination_name && (
                      <div className="flex justify-between text-resq-300">
                        <span className="text-resq-500 font-mono text-[10px]">DEST</span>
                        <span className="text-right max-w-[170px] truncate text-[11px] text-resq-200">{selectedAmbulanceDetails.destination_name}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-resq-300 font-mono text-[10px]">
                      <span className="text-resq-500">COVERAGE</span>
                      <span className="tnum">{selectedAmbulanceDetails.distance_covered_km} / {selectedAmbulanceDetails.route_total_distance_km} km</span>
                    </div>
                  </div>
                )}

                {/* Equipment */}
                <div className="ops-panel-subtle p-2.5 space-y-1 text-xs">
                  <span className="text-[9px] font-mono uppercase text-resq-400 tracking-wider block">Life-Support Equipment</span>
                  <p className="text-resq-300 font-mono text-[11px] leading-relaxed">{selectedAmbulanceDetails.equipment}</p>
                </div>

                {/* Assign to Patient button */}
                {selectedAmbulanceDetails.status === 'AVAILABLE' && selectedEmergency && (
                  <button
                    onClick={() => {
                      const cand = {
                        ambulanceId: selectedAmbulanceDetails.ambulance_id,
                        type: selectedAmbulanceDetails.type,
                        driverName: selectedAmbulanceDetails.driver_name,
                        currentLat: selectedAmbulanceDetails.current_lat,
                        currentLng: selectedAmbulanceDetails.current_lng,
                        distanceKm: 0,
                        etaMinutes: 0,
                        status: 'AVAILABLE',
                      };
                      handlePreviewCandidate(cand);
                      promptDispatchConfirmation(cand);
                    }}
                    className="w-full bg-ops-teal hover:bg-emerald-500 text-resq-950 font-mono font-bold py-2 text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <Truck className="w-4 h-4" /> Commit to Active Incident ({selectedEmergency.emergency_id})
                  </button>
                )}
                {selectedAmbulanceDetails.status === 'AVAILABLE' && !selectedEmergency && (
                  <div className="space-y-2">
                    <p className="text-center font-mono text-resq-500 text-[10px] py-1">Select an incident from queue first to commit this unit.</p>
                    {/* Suggested Staging Node */}
                    <div className="ops-panel-subtle p-2.5 border-l-2 border-l-orange-500/60 space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-[9px] font-mono uppercase text-orange-400 tracking-wider font-bold">AI Staging Suggestion</span>
                        <button
                          onClick={async () => {
                            const token = localStorage.getItem('resqgrid_token');
                            if (!token || !selectedAmbulanceDetails.ambulance_id) return;
                            setStagingLoading(true);
                            setStagingSuggestion(null);
                            try {
                              const r = await fetch(`/api/dispatch/suggest-staging/${selectedAmbulanceDetails.ambulance_id}`, {
                                headers: { Authorization: `Bearer ${token}` }
                              });
                              const j = await r.json();
                              if (j.success && j.data) setStagingSuggestion(j.data);
                            } catch {}
                            setStagingLoading(false);
                          }}
                          className="text-[9px] font-mono px-2 py-0.5 bg-orange-950/60 hover:bg-orange-900 text-orange-300 border border-orange-500/40 cursor-pointer transition-colors"
                          disabled={stagingLoading}
                        >
                          {stagingLoading ? 'Analyzing...' : 'Get Suggestion'}
                        </button>
                      </div>
                      {stagingSuggestion ? (
                        <div className="space-y-1 text-[11px]">
                          <div className="flex justify-between">
                            <span className="text-resq-500 font-mono text-[10px]">NODE</span>
                            <span className="font-mono font-bold text-orange-200">{stagingSuggestion.node_id}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-resq-500 font-mono text-[10px]">LOCATION</span>
                            <span className="text-right max-w-[160px] truncate text-resq-200 text-[10px]">{stagingSuggestion.name}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-resq-500 font-mono text-[10px]">RISK SCORE</span>
                            <span className="font-mono text-orange-300">{(stagingSuggestion.probability * 100).toFixed(0)}%</span>
                          </div>
                          <p className="text-[10px] text-resq-500 leading-relaxed pt-0.5">Reposition this unit manually toward the suggested node for optimal coverage.</p>
                        </div>
                      ) : (
                        <p className="text-[10px] text-resq-500 font-mono">Click 'Get Suggestion' to analyze historical incident patterns.</p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Normal Empty Standby State (Displayed when no request is selected, without layout jumps) */
              <div className="flex-1 flex flex-col justify-between p-3 space-y-3 text-resq-400">
                <div className="text-center space-y-2 py-4">
                  <div className="w-10 h-10 mx-auto bg-resq-900 border border-resq-700 flex items-center justify-center text-ops-teal">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="font-mono font-bold text-xs text-resq-100 uppercase tracking-wider">Dispatcher Ready</h3>
                    <p className="text-[11px] text-resq-400 max-w-xs mx-auto leading-relaxed">
                      Select an incoming incident from the queue or click an ambulance on the map to inspect telemetry and route.
                    </p>
                    {unassignedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextPending = emergencies.find((e: any) => e.status === 'PENDING' || e.status === 'AWAITING_DISPATCH');
                          if (nextPending) handleSelectEmergency(nextPending);
                        }}
                        className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold uppercase tracking-wider cursor-pointer transition shadow-sm"
                      >
                        <ShieldAlert className="w-3.5 h-3.5 animate-pulse" />
                        Select Next Pending ({unassignedCount})
                      </button>
                    )}
                  </div>
                </div>

                <div className="w-full ops-panel-subtle p-2.5 text-left text-xs space-y-2">
                  <div className="font-mono font-bold text-[10px] uppercase text-resq-300 tracking-wider flex items-center gap-1.5 pb-1 border-b border-resq-800">
                    <History className="w-3 h-3 text-ops-blue" /> CAD Dispatch Activity Log
                  </div>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto divide-y divide-resq-800/60 font-mono text-[10px]">
                    {activityLogs.map((log) => (
                      <div key={log.id} className="pt-1.5 leading-tight flex items-start gap-1.5">
                        <span className="text-resq-500 whitespace-nowrap tnum">{log.timestamp}</span>
                        <span className="text-resq-300">{log.message}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* ── REQUEST LIVE LOCATION CARD ───────────────────────────── */}
                {SMS_FEATURE_ENABLED && (
                <div className="w-full ops-panel-subtle p-2.5 text-left text-xs space-y-2.5 border border-resq-700">
                  {/* Header */}
                  <div className="font-mono font-bold text-[10px] uppercase text-resq-300 tracking-wider flex items-center justify-between pb-1 border-b border-resq-800">
                    <span className="flex items-center gap-1.5">
                      <MapPin className="w-3 h-3 text-ops-teal" /> Request Live Location
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        const testPhone = locPhoneInput.replace(/^\+91/, '').length === 10 ? locPhoneInput : '+919876543210';
                        try {
                          await api.triggerIncomingCall(testPhone, 'Caller on Helpline', 'LAPTOP_TEST');
                          toast({ type: 'info', title: 'Test Ring Triggered', message: `Ringing ${testPhone} on laptop...` });
                        } catch (err: any) {
                          toast({ type: 'error', title: 'Ring Failed', message: err?.message || 'Could not trigger incoming call.' });
                        }
                      }}
                      className="px-2 py-0.5 rounded bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 border border-emerald-500/40 text-[9px] font-bold uppercase cursor-pointer transition flex items-center gap-1"
                      title="Simulate your phone ringing on this laptop (uses entered number or demo)"
                    >
                      <PhoneCall className="w-2.5 h-2.5" /> Test Ring
                    </button>
                  </div>

                  {/* Phone input row */}
                  <div className="flex gap-1.5 items-stretch">
                    {/* Country code badge */}
                    <span className="bg-resq-900 border border-resq-700 px-2 flex items-center font-mono text-[11px] text-resq-300 select-none">
                      +91
                    </span>
                    <input
                      type="tel"
                      placeholder="10-digit mobile number"
                      value={locPhoneInput.replace(/^\+91/, '')}
                      maxLength={10}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                        setLocPhoneInput(digits ? `+91${digits}` : '');
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleSendLocationRequest(); }}
                      disabled={isSendingLocReq}
                      className="flex-1 bg-resq-950 border border-resq-700 px-2 py-1.5 font-mono text-[11px] text-resq-100 placeholder-resq-600 focus:outline-none focus:border-ops-teal disabled:opacity-50"
                    />
                    <button
                      type="button"
                      onClick={handleSendLocationRequest}
                      disabled={isSendingLocReq || locPhoneInput.replace(/^\+91/, '').length !== 10}
                      className="bg-ops-teal hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-resq-950 font-mono font-bold text-[10px] px-2.5 uppercase tracking-wider flex items-center gap-1 transition cursor-pointer"
                    >
                      {isSendingLocReq
                        ? <Loader2 className="w-3 h-3 animate-spin" />
                        : <Send className="w-3 h-3" />}
                      {isSendingLocReq ? 'Sending…' : 'Send Link'}
                    </button>
                  </div>

                  {/* Helper text */}
                  <p className="text-[10px] text-resq-500 leading-relaxed font-sans">
                    Sends a consent-based location link via SMS. Recipient must tap&nbsp;
                    <strong className="text-resq-400">Share My Location</strong> before coordinates are shared.
                  </p>

                  {/* Generated Link Banner for instant testing / fallback copy */}
                  {lastCreatedShareUrl && (
                    <div className="bg-ops-teal/10 border border-ops-teal/40 p-2 space-y-1.5 animate-in fade-in duration-200">
                      <div className="flex items-center justify-between text-[10px] font-mono font-bold text-ops-teal">
                        <span>🔗 LOCATION SHARING LINK</span>
                        <span className="text-[9px] text-resq-400">Expires in 15m</span>
                      </div>
                      <div className="bg-resq-950 p-1.5 border border-resq-800 text-[10px] font-mono text-resq-300 break-all select-all">
                        {lastCreatedShareUrl}
                      </div>
                      <div className="flex gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(lastCreatedShareUrl);
                            setCopiedLink(true);
                            setTimeout(() => setCopiedLink(false), 2000);
                          }}
                          className="flex-1 bg-resq-900 hover:bg-resq-800 text-ops-teal border border-resq-700 py-1 px-2 text-[10px] font-mono font-bold uppercase flex items-center justify-center gap-1 cursor-pointer transition"
                        >
                          {copiedLink ? <Check className="w-3 h-3 text-ops-teal" /> : <Copy className="w-3 h-3" />}
                          {copiedLink ? 'Copied!' : 'Copy Link'}
                        </button>
                        <a
                          href={lastCreatedShareUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="bg-ops-teal hover:bg-emerald-500 text-resq-950 py-1 px-2 text-[10px] font-mono font-bold uppercase flex items-center justify-center gap-1 transition"
                        >
                          <ExternalLink className="w-3 h-3" /> Open
                        </a>
                      </div>
                    </div>
                  )}

                  {/* Recent location requests list */}
                  {recentLocRequests.length > 0 && (
                    <div className="space-y-1.5 max-h-52 overflow-y-auto divide-y divide-resq-800/50">
                      {recentLocRequests.map((lr: any) => {
                        // Backend fields: recipient_phone, accuracy, responded_at, display_status
                        const displayStatus = lr.display_status || lr.status;
                        const statusColor =
                          displayStatus === 'RECEIVED'  ? 'text-ops-teal  border-ops-teal/40  bg-ops-teal/10'  :
                          displayStatus === 'OPENED'    ? 'text-ops-blue  border-ops-blue/40  bg-ops-blue/10'  :
                          displayStatus === 'SENT'      ? 'text-ops-amber border-ops-amber/40 bg-ops-amber/10' :
                          displayStatus === 'EXPIRED'   ? 'text-resq-500  border-resq-700     bg-resq-900/40'  :
                                                          'text-red-400   border-red-800/40   bg-red-950/30';
                        const phone = lr.recipient_phone ?? lr.phone_number ?? '';

                        return (
                          <div key={lr.request_id} className="pt-1.5 space-y-1 font-mono">
                            {/* Status + phone row */}
                            <div className="flex items-center justify-between gap-1.5">
                              <span className={`text-[9px] font-bold px-1.5 py-0.5 border uppercase ${statusColor}`}>
                                {displayStatus}
                              </span>
                              <span className="text-resq-300 text-[10px] tnum truncate">{phone}</span>
                              <span className="text-resq-600 text-[9px] whitespace-nowrap">
                                {new Date(lr.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>

                            {/* Coordinates row (only when received) */}
                            {displayStatus === 'RECEIVED' && lr.latitude != null && lr.longitude != null && (
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-resq-400 text-[9px] tnum">
                                  {Number(lr.latitude).toFixed(5)}, {Number(lr.longitude).toFixed(5)}
                                  {lr.accuracy != null && (
                                    <span className="text-resq-600"> ±{Math.round(Number(lr.accuracy))}m</span>
                                  )}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const phoneDigits = phone.replace(/\D/g, '').slice(-10);
                                    const emg = emergencies.find((e: any) =>
                                      (lr.emergency_id && e.emergency_id === lr.emergency_id) ||
                                      (phoneDigits && e.contact_number && e.contact_number.includes(phoneDigits))
                                    );
                                    if (emg) {
                                      handleSelectEmergency(emg);
                                    } else {
                                      toast({
                                        type: 'info',
                                        title: 'Incident Queue',
                                        message: 'Incident has been resolved, completed, or removed.',
                                      });
                                    }
                                  }}
                                  className="bg-resq-900 text-ops-teal border border-resq-700 hover:border-ops-teal text-[9px] font-bold px-1.5 py-0.5 uppercase tracking-wider transition cursor-pointer"
                                >
                                  Select in Queue
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                )}
                {/* ────────────────────────────────────────────────────────── */}
              </div>
            )}
          </div>
        </div>
      </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: Fleet & Maintenance Records */}
      {/* ========================================================================= */}
      {activeTab === 'ambulances' && (
        <div className="p-4 flex-1">
          <div className="ops-panel p-4 space-y-3">
            <div className="flex justify-between items-center border-b border-resq-800 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-ops-teal"></span>
                  <h2 className="text-sm font-mono font-bold text-resq-100 uppercase tracking-wider">Fleet Asset Registry & Telemetry</h2>
                </div>
                <p className="text-[11px] text-resq-400 mt-0.5">Live status, life-support classification, and operator assignments from SQLite engine</p>
              </div>
              <button
                onClick={() => {
                  setNewAmbCode(`AMB-00${ambulances.length + 1}`);
                  setNewVehNum(`MH12-EF-${3000 + ambulances.length}`);
                  setNewDriverName(`Driver Unit ${ambulances.length + 1}`);
                  setNewDriverUser(`driver_${ambulances.length + 1}`);
                  setShowAddAmbModal(true);
                }}
                className="bg-ops-teal hover:bg-emerald-500 text-resq-950 font-mono font-bold text-xs px-3 py-1.5 flex items-center gap-1.5 cursor-pointer transition uppercase tracking-wider"
              >
                <Truck className="w-3.5 h-3.5" /> + Register Auxiliary Unit
              </button>
            </div>

            {/* Fleet Status Summary Counters */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pb-3 border-b border-resq-800">
              {([
                { label: 'Total Fleet',  count: displayAmbulances.length,                                                                           color: 'text-resq-100',  bg: 'bg-resq-800/60',   f: 'ALL'          },
                { label: 'Available',    count: displayAmbulances.filter((a: any) => a.status === 'AVAILABLE').length,                              color: 'text-ops-teal',  bg: 'bg-ops-teal/10',   f: 'AVAILABLE'    },
                { label: 'Transporting', count: displayAmbulances.filter((a: any) => a.status === 'TRANSPORTING').length,                           color: 'text-ops-blue',  bg: 'bg-ops-blue/10',   f: 'TRANSPORTING' },
                { label: 'Responding',   count: displayAmbulances.filter((a: any) => a.status === 'EN_ROUTE' || a.status === 'AT_SCENE').length,    color: 'text-ops-amber', bg: 'bg-ops-amber/10',  f: 'EN_ROUTE'     },
                { label: 'Maintenance',  count: displayAmbulances.filter((a: any) => a.status === 'MAINTENANCE').length,                            color: 'text-resq-400',  bg: 'bg-resq-900/60',   f: 'MAINTENANCE'  },
              ] as const).map(({ label, count, color, bg, f }) => (
                <button
                  key={f}
                  onClick={() => setFleetStatusFilter(fleetStatusFilter === f ? 'ALL' : f)}
                  className={`${bg} border ${fleetStatusFilter === f ? 'border-ops-teal' : 'border-resq-800'} p-2.5 text-center cursor-pointer hover:border-ops-teal/50 transition`}
                >
                  <div className={`text-lg font-mono font-bold tnum ${color}`}>{count}</div>
                  <div className="text-[10px] text-resq-500 uppercase tracking-wider">{label}</div>
                </button>
              ))}
            </div>

            {/* Search & Filter Bar */}
            <div className="flex flex-wrap items-center gap-2 pb-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-resq-500" />
                <input
                  type="text"
                  placeholder="Search by ID, plate, driver, station..."
                  value={fleetSearch}
                  onChange={e => setFleetSearch(e.target.value)}
                  className="w-full bg-resq-900 border border-resq-700 text-resq-200 text-xs font-mono pl-7 pr-3 py-1.5 focus:outline-none focus:border-ops-teal placeholder-resq-600"
                />
              </div>
              <div className="flex items-center gap-1 text-[10px] font-mono text-resq-400">
                {(['ALL','AVAILABLE','TRANSPORTING','EN_ROUTE','MAINTENANCE'] as const).map(s => (
                  <button
                    key={s}
                    onClick={() => setFleetStatusFilter(s)}
                    className={`px-2 py-1 border transition cursor-pointer ${fleetStatusFilter === s ? 'bg-ops-teal/20 text-ops-teal border-ops-teal/40' : 'border-resq-700 text-resq-500 hover:text-resq-300 hover:border-resq-600'}`}
                  >
                    {s === 'EN_ROUTE' ? 'RESPONDING' : s}
                  </button>
                ))}
              </div>
            </div>

            {/* Fleet Table */}
            <div className="overflow-x-auto">
              {(() => {
                const srch = fleetSearch.toLowerCase();
                const filtered = displayAmbulances.filter((amb: any) => {
                  const matchStatus = fleetStatusFilter === 'ALL'
                    ? true
                    : fleetStatusFilter === 'EN_ROUTE'
                      ? (amb.status === 'EN_ROUTE' || amb.status === 'AT_SCENE')
                      : amb.status === fleetStatusFilter;
                  const matchSearch = !fleetSearch
                    ? true
                    : amb.ambulance_id.toLowerCase().includes(srch)
                      || (amb.vehicle_number || '').toLowerCase().includes(srch)
                      || (amb.driver_name || '').toLowerCase().includes(srch)
                      || (amb.station_name || '').toLowerCase().includes(srch);
                  return matchStatus && matchSearch;
                });
                const statusOrd: Record<string, number> = { AVAILABLE: 0, EN_ROUTE: 1, AT_SCENE: 2, TRANSPORTING: 3, MAINTENANCE: 4 };
                const sorted = [...filtered].sort((a: any, b: any) => {
                  const ao = statusOrd[a.status] ?? 5;
                  const bo = statusOrd[b.status] ?? 5;
                  return ao !== bo ? ao - bo : a.ambulance_id.localeCompare(b.ambulance_id);
                });

                if (sorted.length === 0) return (
                  <div className="py-12 text-center text-resq-500 font-mono">
                    <Truck className="w-8 h-8 mx-auto mb-2 opacity-30" />
                    <p className="text-sm">No units match your search or filter</p>
                    <button onClick={() => { setFleetSearch(''); setFleetStatusFilter('ALL'); }} className="mt-2 text-ops-teal text-xs underline cursor-pointer">Clear filters</button>
                  </div>
                );

                return (
                  <>
                    <div className="text-[10px] text-resq-500 font-mono mb-1.5">
                      Showing {sorted.length} of {displayAmbulances.length} units — AVAILABLE units listed first
                    </div>
                    <table className="w-full text-left text-xs font-mono">
                      <thead className="bg-resq-950 text-resq-400 font-bold border-b border-resq-800 text-[10px] uppercase tracking-wider">
                        <tr>
                          <th className="p-2.5">Unit ID</th>
                          <th className="p-2.5">Plate</th>
                          <th className="p-2.5">Type</th>
                          <th className="p-2.5">Status</th>
                          <th className="p-2.5">Station / Location</th>
                          <th className="p-2.5">Driver</th>
                          <th className="p-2.5">Speed</th>
                          <th className="p-2.5">ETA</th>
                          <th className="p-2.5">Active Trip</th>
                          <th className="p-2.5">Equipment</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-resq-800/60 text-resq-300 text-[11px]">
                        {sorted.map((amb: any) => (
                          <tr
                            key={amb.ambulance_id}
                            className={`hover:bg-resq-900/60 transition cursor-pointer ${amb.status === 'AVAILABLE' ? 'border-l-2 border-l-ops-teal/50' : ''}`}
                            onClick={() => setSelectedAmbulanceDetails(amb)}
                          >
                            <td className="p-2.5 font-bold text-resq-100">{amb.ambulance_id}</td>
                            <td className="p-2.5 text-resq-400">{amb.vehicle_number}</td>
                            <td className="p-2.5">
                              <span className="bg-resq-900 text-resq-300 px-1.5 py-0.5 border border-resq-700 text-[9px] font-bold">
                                {amb.type}
                              </span>
                            </td>
                            <td className="p-2.5">
                              <span
                                className={`px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                                  amb.status === 'AVAILABLE'
                                    ? 'bg-ops-teal/20 text-ops-teal border border-ops-teal/40'
                                    : amb.status === 'TRANSPORTING'
                                    ? 'bg-ops-blue/20 text-ops-blue border border-ops-blue/40'
                                    : amb.status === 'EN_ROUTE'
                                    ? 'bg-ops-amber/20 text-ops-amber border border-ops-amber/40'
                                    : amb.status === 'AT_SCENE'
                                    ? 'bg-purple-900/40 text-purple-300 border border-purple-500/40'
                                    : 'bg-resq-800 text-resq-400 border border-resq-700'
                                }`}
                              >
                                {amb.status}
                              </span>
                            </td>
                            <td className="p-2.5 text-resq-300 max-w-[170px] truncate" title={amb.station_name}>
                              {amb.station_name}
                            </td>
                            <td className="p-2.5">
                              {amb.driver_name ? (
                                <span className="text-resq-200">{amb.driver_name}</span>
                              ) : (
                                <span className="text-resq-600">Unassigned</span>
                              )}
                            </td>
                            <td className="p-2.5 text-ops-teal tnum">
                              {amb.current_speed_kmh > 0 ? `${Math.round(amb.current_speed_kmh)} km/h` : '—'}
                            </td>
                            <td className="p-2.5 text-ops-red tnum font-semibold">
                              {amb.eta_minutes > 0 ? formatEtaCompact(amb.eta_minutes) : '—'}
                            </td>
                            <td className="p-2.5 text-resq-400 max-w-[150px] truncate" title={amb.trip_id ?? ''}>
                              {amb.trip_id ? (
                                <span className="text-ops-blue font-bold">{amb.trip_id}</span>
                              ) : '—'}
                            </td>
                            <td className="p-2.5 max-w-xs truncate text-resq-400" title={amb.equipment}>
                              {amb.equipment}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: Hospital Records & Bed Availability */}
      {/* ========================================================================= */}
      {activeTab === 'hospitals' && (
        <div className="p-4 flex-1">
          <div className="ops-panel p-4 space-y-3">
            <div className="border-b border-resq-800 pb-3 flex justify-between items-center">
              <div>
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-ops-blue"></span>
                  <h2 className="text-sm font-mono font-bold text-resq-100 uppercase tracking-wider">Hospital Facility Network & Triage Capacity</h2>
                </div>
                <p className="text-[11px] text-resq-400 mt-0.5">Real-time emergency bed telemetry and specialty units across Pune jurisdiction</p>
              </div>
              <span className="text-[10px] font-mono text-resq-400 bg-resq-950 px-2.5 py-1 border border-resq-800">
                10 VERIFIED CENTERS
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {VERIFIED_PUNE_HOSPITALS.map((hosp) => {
                const bedSummary = getHospitalBedSummary(hosp);
                return (
                  <div key={hosp.hospital_id} className="ops-panel-subtle p-3 space-y-2.5 text-xs hover:border-resq-600 transition">
                    <div className="flex justify-between items-start">
                      <div className="space-y-0.5">
                        <span className="text-[9px] font-mono text-ops-teal font-bold uppercase tracking-wider block">{hosp.type}</span>
                        <h3 className="font-bold text-resq-100 text-xs">{hosp.name}</h3>
                        <span className="text-resq-400 block text-[10px] truncate max-w-[220px]">{hosp.address}</span>
                        <span className="text-ops-blue block font-mono text-[10px] pt-0.5">📞 {hosp.phone}</span>
                      </div>
                      <span className="bg-resq-950 text-resq-300 font-mono text-[10px] px-2 py-0.5 border border-resq-700">
                        {hosp.node_id}
                      </span>
                    </div>

                    {/* Bed Capacity Grid (Available = Total - Occupied) */}
                    <div className="bg-resq-950 p-2.5 border border-resq-800 space-y-2">
                      <div className="flex justify-between items-center text-[10px] font-mono">
                        <span className="text-resq-400 uppercase tracking-wider">Bed Telemetry</span>
                        <span className="text-ops-teal font-bold tnum">{bedSummary.availableBeds} Available</span>
                      </div>
                      <div className="grid grid-cols-3 gap-1 text-center font-mono text-[10px]">
                        <div className="bg-resq-900 p-1.5 border border-resq-800">
                          <span className="text-resq-500 block text-[8px] uppercase">Total</span>
                          <strong className="text-resq-200 text-xs tnum">{bedSummary.totalBeds}</strong>
                        </div>
                        <div className="bg-resq-900 p-1.5 border border-resq-800">
                          <span className="text-resq-500 block text-[8px] uppercase">Occupied</span>
                          <strong className="text-ops-amber text-xs tnum">{bedSummary.occupiedBeds}</strong>
                        </div>
                        <div className="bg-ops-teal/10 p-1.5 border border-ops-teal/30">
                          <span className="text-ops-teal block text-[8px] font-bold uppercase">Available</span>
                          <strong className="text-ops-teal text-xs tnum">{bedSummary.availableBeds}</strong>
                        </div>
                      </div>

                      {/* Ward-level breakdown */}
                      <div className="space-y-0.5 pt-1 border-t border-resq-800/60 font-mono text-[10px]">
                        {hosp.facilities.map((fac, idx) => (
                          <div key={idx} className="flex justify-between text-resq-400 text-[10px]">
                            <span>{fac.facility_name}</span>
                            <span className="text-resq-200 tnum">
                              {fac.available_beds} / {fac.total_beds} ({Math.round(((fac.total_beds - fac.available_beds) / fac.total_beds) * 100)}% occ)
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Specialties */}
                    <div className="space-y-1">
                      <span className="text-[9px] font-mono text-resq-400 uppercase tracking-wider block">Specialties</span>
                      <div className="flex flex-wrap gap-1">
                        {hosp.specialties.map((spec, idx) => (
                          <span key={idx} className="bg-resq-900 text-resq-300 font-mono text-[9px] px-1.5 py-0.5 border border-resq-800">
                            {spec}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="text-[9px] font-mono text-resq-500 pt-1 border-t border-resq-800/60 flex justify-between items-center">
                      <span>{hosp.demoLabel}</span>
                      <span className="tnum">{hosp.lastBedUpdate}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* ========================================================================= */}
      {/* TAB: PREDICTIVE HEATMAP & AMBULANCE SHORTAGE DEMAND */}
      {/* ========================================================================= */}
      {activeTab === 'heatmap' && (
        <div className="p-4 flex-1 space-y-4">
          {/* Top KPI Bar */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 font-mono">
            <div className="ops-panel p-3 border-l-4 border-l-rose-500 bg-resq-900/60">
              <span className="text-[10px] text-resq-400 uppercase tracking-widest block">Critical Shortage Areas</span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-black text-rose-400">{heatmapDemandData?.critical_shortage_sectors ?? 0}</span>
                <span className="text-[10px] text-resq-400">Sectors with &lt; required idle units</span>
              </div>
            </div>

            <div className="ops-panel p-3 border-l-4 border-l-amber-500 bg-resq-900/60">
              <span className="text-[10px] text-resq-400 uppercase tracking-widest block">Ambulances Needed</span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-black text-amber-300">{heatmapDemandData?.total_deficit_count ?? 0}</span>
                <span className="text-[10px] text-resq-400">Total units to stage for safe buffer</span>
              </div>
            </div>

            <div className="ops-panel p-3 border-l-4 border-l-emerald-500 bg-resq-900/60">
              <span className="text-[10px] text-resq-400 uppercase tracking-widest block">Available Standby Units</span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-black text-emerald-400">
                  {displayAmbulances.filter((a) => a.status === 'AVAILABLE').length}
                </span>
                <span className="text-[10px] text-resq-400">of {displayAmbulances.length} fleet units</span>
              </div>
            </div>

            <div className="ops-panel p-3 border-l-4 border-l-cyan-500 bg-resq-900/60">
              <span className="text-[10px] text-resq-400 uppercase tracking-widest block">Active Analysis Hour</span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-black text-cyan-300">{String(heatmapHour).padStart(2, '0')}:00</span>
                <span className="text-[10px] text-resq-400">
                  {8 <= heatmapHour && heatmapHour <= 11 ? 'Morning Commute Peak' : 17 <= heatmapHour && heatmapHour <= 21 ? 'Evening Rush Peak' : 'Standard Watch'}
                </span>
              </div>
            </div>
          </div>

          {/* Time Machine & Preset Scrub Bar */}
          <div className="ops-panel p-3 bg-resq-950 flex flex-wrap items-center justify-between gap-3 border border-resq-800">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <Flame className="w-4 h-4 text-orange-400" />
                <span className="text-xs font-mono font-bold text-resq-200 uppercase tracking-wider">Predictive Incident Hour:</span>
              </div>
              <input
                type="range"
                min={0}
                max={23}
                value={heatmapHour}
                onChange={(e) => setHeatmapHour(Number(e.target.value))}
                className="w-48 accent-orange-500 cursor-pointer"
              />
              <span className="text-sm font-mono font-black text-orange-400 bg-orange-950/60 px-2 py-0.5 border border-orange-500/40 rounded">
                {String(heatmapHour).padStart(2, '0')}:00
              </span>
            </div>

            {/* Quick Presets */}
            <div className="flex items-center gap-1.5 text-[10px] font-mono">
              <span className="text-resq-400 uppercase mr-1">Presets:</span>
              <button
                onClick={() => setHeatmapHour(new Date().getHours())}
                className="px-2 py-1 bg-resq-900 hover:bg-resq-800 text-resq-200 border border-resq-700 cursor-pointer transition"
              >
                Now ({String(new Date().getHours()).padStart(2, '0')}:00)
              </button>
              <button
                onClick={() => setHeatmapHour(9)}
                className="px-2 py-1 bg-resq-900 hover:bg-resq-800 text-amber-300 border border-amber-500/40 cursor-pointer transition"
              >
                Morning Rush (09:00)
              </button>
              <button
                onClick={() => setHeatmapHour(19)}
                className="px-2 py-1 bg-resq-900 hover:bg-resq-800 text-rose-300 border border-rose-500/40 cursor-pointer transition"
              >
                Evening Peak (19:00)
              </button>
              <button
                onClick={() => setHeatmapHour(3)}
                className="px-2 py-1 bg-resq-900 hover:bg-resq-800 text-blue-300 border border-blue-500/40 cursor-pointer transition"
              >
                Night (03:00)
              </button>
              <button
                onClick={() => loadHeatmapDemand(heatmapHour)}
                className="ml-2 px-2.5 py-1 bg-ops-teal/20 hover:bg-ops-teal/30 text-ops-teal border border-ops-teal/40 flex items-center gap-1 cursor-pointer transition"
              >
                {heatmapDemandLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Refresh Sentry'}
              </button>
            </div>
          </div>

          {/* Main Grid: Live Interactive Map (Left) + Demand Shortage Table (Right) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left 7 Cols: Full Predictive Google Map (Pune Only) */}
            <div className="lg:col-span-7 ops-panel overflow-hidden border border-resq-800 shadow-xl flex flex-col">
              <div className="p-2.5 bg-resq-900 border-b border-resq-800 flex flex-wrap justify-between items-center gap-2 text-xs font-mono">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-orange-400 animate-pulse" />
                  <span className="font-bold text-resq-100 uppercase tracking-wider">Pune Coverage &amp; Shortage Heatmap</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setHeatmapMode('shortage')}
                    className={`px-2 py-1 text-[10px] font-bold uppercase border cursor-pointer transition ${
                      heatmapMode === 'shortage'
                        ? 'bg-rose-950/90 text-rose-300 border-rose-500'
                        : 'bg-resq-950 text-resq-400 border-resq-700 hover:text-white'
                    }`}
                  >
                    Low / Needed Zones
                  </button>
                  <button
                    onClick={() => setHeatmapMode('density')}
                    className={`px-2 py-1 text-[10px] font-bold uppercase border cursor-pointer transition ${
                      heatmapMode === 'density'
                        ? 'bg-emerald-950/90 text-emerald-300 border-emerald-500'
                        : 'bg-resq-950 text-resq-400 border-resq-700 hover:text-white'
                    }`}
                  >
                    More Ambulances
                  </button>
                </div>
              </div>
              <div className="flex-1 min-h-[640px]">
                <PuneMap
                  height="640px"
                  ambulances={displayAmbulances}
                  hospitals={hospitals}
                  externalHeatmapEnabled={true}
                  externalHeatmapHour={heatmapHour}
                  externalHeatmapData={heatmapDemandData?.all_areas || []}
                  heatmapMode={heatmapMode}
                  puneOnlyBounds={true}
                  onAmbulanceSelect={(amb: any) => setSelectedAmbulanceDetails(amb as SimulatedAmbulanceState)}
                />
              </div>
            </div>

            {/* Right 5 Cols: Area Deficit & Ambulance Shortage List */}
            <div className="lg:col-span-5 ops-panel p-3 flex flex-col justify-between border border-resq-800 max-h-[565px] overflow-hidden">
              <div className="space-y-2">
                <div className="flex justify-between items-center border-b border-resq-800 pb-2">
                  <div>
                    <h3 className="font-mono font-bold text-xs uppercase text-resq-100 tracking-wider flex items-center gap-1.5">
                      <Flame className="w-3.5 h-3.5 text-rose-500" /> Sector Demand &amp; Shortage Analysis
                    </h3>
                    <p className="text-[10px] text-resq-400 font-mono">Real-time gap between predicted emergency risk &amp; available standby fleet</p>
                  </div>
                </div>

                {/* Sector Cards Scrollable List */}
                <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                  {heatmapDemandData?.deficit_areas && heatmapDemandData.deficit_areas.length > 0 ? (
                    heatmapDemandData.deficit_areas.map((sec: any) => (
                      <div
                        key={sec.node_id}
                        className="p-2.5 bg-resq-950 border border-rose-500/40 rounded space-y-2 hover:border-rose-400 transition"
                      >
                        <div className="flex justify-between items-start">
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-black text-xs text-rose-300">{sec.node_id}</span>
                              <span className="text-xs font-semibold text-resq-100">{sec.name}</span>
                            </div>
                            <span className="text-[10px] font-mono text-resq-400 block mt-0.5">
                              Predicted Risk: <strong className="text-orange-400">{Math.round(sec.incident_risk * 100)}%</strong>
                            </span>
                          </div>
                          <span className="px-2 py-0.5 bg-rose-500/20 text-rose-400 border border-rose-500/40 text-[9px] font-mono font-bold uppercase rounded">
                            {sec.deficit_count} NEEDED
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-1 bg-resq-900/60 p-1.5 text-[10px] font-mono border border-resq-800 text-center">
                          <div>
                            <span className="text-resq-500 block text-[9px]">AVAILABLE</span>
                            <span className={sec.available_ambulances === 0 ? 'text-rose-400 font-bold' : 'text-emerald-400 font-bold'}>
                              {sec.available_ambulances} units
                            </span>
                          </div>
                          <div>
                            <span className="text-resq-500 block text-[9px]">MIN REQUIRED</span>
                            <span className="text-resq-200 font-bold">{sec.required_ambulances} units</span>
                          </div>
                          <div>
                            <span className="text-resq-500 block text-[9px]">STATUS</span>
                            <span className="text-rose-400 font-bold">DEFICIT</span>
                          </div>
                        </div>

                        <div className="flex justify-between items-center pt-1 text-[10px] font-mono">
                          <span className="text-resq-500 text-[9px]">Reposition nearest available ambulance here</span>
                          <button
                            onClick={() => {
                              const avail = displayAmbulances.find((a) => a.status === 'AVAILABLE');
                              if (avail) {
                                setSelectedAmbulanceDetails(avail);
                                setActiveTab('dispatch');
                              }
                            }}
                            className="px-2 py-1 bg-orange-950/80 hover:bg-orange-900 text-orange-300 border border-orange-500/50 text-[10px] cursor-pointer transition flex items-center gap-1"
                          >
                            Stage Available Unit &rarr;
                          </button>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="p-6 text-center text-resq-400 font-mono text-xs">
                      {heatmapDemandLoading ? (
                        <div className="flex items-center justify-center gap-2">
                          <Loader2 className="w-4 h-4 animate-spin text-ops-cyan" /> Analyzing sector demand...
                        </div>
                      ) : (
                        <div className="text-emerald-400">
                          <ShieldCheck className="w-8 h-8 mx-auto mb-2 text-emerald-400" />
                          Fleet coverage is optimal across all sectors for {String(heatmapHour).padStart(2, '0')}:00.
                        </div>
                      )}
                    </div>
                  )}

                  {/* Adequate / Surplus Sectors Accordion / Info */}
                  {heatmapDemandData?.adequate_areas && heatmapDemandData.adequate_areas.length > 0 && (
                    <div className="pt-2">
                      <span className="text-[10px] font-mono text-resq-400 uppercase tracking-widest block mb-1">
                        Sectors with Adequate Coverage ({heatmapDemandData.adequate_areas.length})
                      </span>
                      <div className="grid grid-cols-2 gap-1 text-[10px] font-mono">
                        {heatmapDemandData.adequate_areas.slice(0, 6).map((sec: any) => (
                          <div key={sec.node_id} className="p-1.5 bg-resq-950 border border-resq-800 flex justify-between">
                            <span className="text-resq-300 truncate max-w-[100px]">{sec.name}</span>
                            <span className="text-emerald-400">{sec.available_ambulances} amb</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: System Analytics & Audit Logs */}
      {/* ========================================================================= */}
      {activeTab === 'analytics' && (
        <div className="p-4 flex-1 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="ops-panel p-3.5 space-y-2 text-xs">
              <h3 className="font-mono font-bold text-xs uppercase tracking-wider text-resq-100 border-b border-resq-800 pb-2 flex items-center gap-2">
                <BarChart3 className="w-3.5 h-3.5 text-ops-red" /> Triage Severity Matrix
              </h3>
              <div className="space-y-1 pt-1 font-mono text-[11px]">
                {analyticsData?.severity_breakdown?.map((item: any, i: number) => (
                  <div key={i} className="flex justify-between p-2 bg-resq-950 border border-resq-800">
                    <span className="text-resq-300">{item.severity}</span>
                    <span className="text-ops-red font-bold tnum">
                      {item.count} missions
                    </span>
                  </div>
                )) || <div className="text-resq-500">No telemetry recorded</div>}
              </div>
            </div>

            <div className="ops-panel p-3.5 space-y-2 text-xs">
              <h3 className="font-mono font-bold text-xs uppercase tracking-wider text-resq-100 border-b border-resq-800 pb-2 flex items-center gap-2">
                <ShieldAlert className="w-3.5 h-3.5 text-ops-blue" /> Incident Classifications
              </h3>
              <div className="space-y-1 pt-1 font-mono text-[11px]">
                {analyticsData?.type_breakdown?.map((item: any, i: number) => (
                  <div key={i} className="flex justify-between p-2 bg-resq-950 border border-resq-800">
                    <span className="text-resq-300">{item.emergency_type}</span>
                    <span className="text-ops-blue font-bold tnum">
                      {item.count} missions
                    </span>
                  </div>
                )) || <div className="text-resq-500">No telemetry recorded</div>}
              </div>
            </div>

            <div className="ops-panel p-3.5 space-y-2 text-xs">
              <h3 className="font-mono font-bold text-xs uppercase tracking-wider text-resq-100 border-b border-resq-800 pb-2 flex items-center gap-2">
                <CheckCircle className="w-3.5 h-3.5 text-ops-teal" /> Lifecycle Disposition
              </h3>
              <div className="space-y-1 pt-1 font-mono text-[11px]">
                {analyticsData?.status_breakdown?.map((item: any, i: number) => (
                  <div key={i} className="flex justify-between p-2 bg-resq-950 border border-resq-800">
                    <span className="text-resq-300">{item.status}</span>
                    <span className="text-ops-teal font-bold tnum">
                      {item.count}
                    </span>
                  </div>
                )) || <div className="text-resq-500">No telemetry recorded</div>}
              </div>
            </div>
          </div>

          {/* Audit Logs Table */}
          <div className="ops-panel p-4 space-y-3">
            <div className="border-b border-resq-800 pb-2 flex justify-between items-center">
              <h3 className="font-mono font-bold text-xs uppercase tracking-wider text-resq-100 flex items-center gap-2">
                <History className="w-3.5 h-3.5 text-ops-teal" /> Chronological CAD Audit Trail (Doubly Linked List + SQLite Engine)
              </h3>
              <span className="text-[10px] font-mono text-resq-500">VERIFIED STATE MACHINE</span>
            </div>
            <div className="overflow-x-auto max-h-60 overflow-y-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-resq-950 text-resq-400 font-bold border-b border-resq-800 text-[10px] uppercase tracking-wider">
                  <tr>
                    <th className="p-2">Timestamp</th>
                    <th className="p-2">Incident ID</th>
                    <th className="p-2">Action Executed</th>
                    <th className="p-2">Operator</th>
                    <th className="p-2">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-resq-800/60 text-resq-300 text-[11px]">
                  {analyticsData?.recent_audits?.map((log: any, idx: number) => (
                    <tr key={idx} className="hover:bg-resq-900/60 transition">
                      <td className="p-2 text-resq-500 tnum">{log.timestamp}</td>
                      <td className="p-2 font-bold text-resq-100">{log.emergency_id || 'SYSTEM'}</td>
                      <td className="p-2">
                        <span className="bg-resq-900 text-resq-300 px-1.5 py-0.5 border border-resq-700 text-[9px] font-bold">
                          {log.action}
                        </span>
                      </td>
                      <td className="p-2 text-resq-400">{log.user_id || 'SYSTEM'}</td>
                      <td className="p-2 text-resq-300">{log.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Dispatch Confirmation Dialog Modal (Rendered via React Portal onto document.body) */}
      {showConfirmModal && selectedEmergency && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 bg-black/85 flex items-center justify-center p-4 z-[9999] backdrop-blur-xs overflow-y-auto font-sans"
          onClick={() => !isAssigning && setShowConfirmModal(false)}
        >
          <div
            className="ops-panel max-w-lg w-full p-5 space-y-4 shadow-2xl text-xs my-8 animate-in zoom-in-95 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center border-b border-resq-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 bg-ops-red/20 border border-ops-red/40 flex items-center justify-center text-ops-red">
                  <ShieldAlert className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-mono font-bold text-resq-100 text-sm uppercase tracking-wider">Mission Dispatch Authorization</h3>
                  <p className="text-[10px] text-resq-400 font-mono">Verify target incident coordinates, assigned asset, and hospital triage</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                disabled={isAssigning}
                className="text-resq-400 hover:text-resq-100 font-mono text-sm px-2 py-1 cursor-pointer transition"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 font-mono">
              {/* Target Patient Card */}
              <div className="ops-panel-subtle p-3 space-y-1.5 border-l-2 border-l-ops-red">
                <div className="flex justify-between items-center">
                  <span className="text-[9px] uppercase tracking-wider text-resq-400">Target Incident Telemetry</span>
                  <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase bg-ops-red/20 text-ops-red border border-ops-red/40">
                    {selectedEmergency.severity || 'EMERGENCY'}
                  </span>
                </div>
                <div className="font-bold text-xs text-resq-100 font-sans">
                  {selectedEmergency.patient_name || 'Emergency Patient'} ({selectedEmergency.emergency_id})
                </div>
                <div className="text-[11px] text-resq-300 font-sans">
                  {selectedEmergency.address}
                </div>
                <div className="text-[10px] text-resq-500 tnum">
                  GPS: {selectedEmergency.latitude.toFixed(5)}, {selectedEmergency.longitude.toFixed(5)}
                </div>
              </div>

              {/* Selected Ambulance Details */}
              <div className="ops-panel-subtle p-3 space-y-1.5 border-l-2 border-l-ops-teal">
                <div className="flex justify-between items-center">
                  <span className="text-[9px] uppercase tracking-wider text-ops-teal">Allocated Fleet Asset</span>
                  <span className="bg-ops-teal/20 text-ops-teal text-[9px] font-bold px-1.5 py-0.5 border border-ops-teal/40">
                    {candidateToAssign?.type || recommendation?.ambulanceType || 'ALS'}
                  </span>
                </div>
                <div className="font-bold text-xs text-resq-100 flex items-center justify-between">
                  <span>UNIT: {candidateToAssign?.ambulanceId || recommendation?.ambulanceId}</span>
                  <span className="text-[10px] text-resq-400 font-normal">
                    OPERATOR: <strong className="text-resq-200">{candidateToAssign?.driverName || recommendation?.driverName || 'Standby Driver'}</strong>
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                  <div className="bg-resq-950 p-2 border border-resq-800">
                    <span className="text-resq-500 block text-[9px] uppercase">Route Distance</span>
                    <strong className="text-resq-100 font-bold text-xs tnum">
                      {formatDistance(roadRoute?.distanceKm ?? candidateToAssign?.distanceKm ?? recommendation?.distanceKm)}
                    </strong>
                    <span className="text-[8px] text-ops-blue block pt-0.5">
                      {roadRoute ? 'OSRM Driving Geometry' : 'Road Route Matrix'}
                    </span>
                  </div>
                  <div className="bg-resq-950 p-2 border border-resq-800">
                    <span className="text-resq-500 block text-[9px] uppercase">Target ETA</span>
                    <strong className="text-ops-teal font-bold text-xs tnum">
                      {formatEta(roadRoute?.durationMinutes ?? candidateToAssign?.etaMinutes ?? recommendation?.etaMinutes)}
                    </strong>
                    <span className="text-[8px] text-resq-500 block pt-0.5">Road Network Duration</span>
                  </div>
                </div>
              </div>

              {/* Hospital Destination */}
              <div className="ops-panel-subtle p-2.5 text-[11px] flex justify-between items-center">
                <div>
                  <span className="text-[9px] text-resq-500 uppercase block">Receiving Facility</span>
                  <strong className="text-resq-200 font-sans text-xs">
                    {hospitals.find((h) => h.hospital_id === selectedHospitalId)?.name || 'Default Pune Emergency Hospital'}
                  </strong>
                </div>
                <span className="text-[9px] text-ops-teal font-mono bg-ops-teal/10 px-2 py-0.5 border border-ops-teal/30">
                  READY
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-resq-800 font-mono text-xs">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                disabled={isAssigning}
                className="px-3.5 py-2 text-resq-300 hover:text-resq-100 bg-resq-900 hover:bg-resq-800 border border-resq-700 uppercase tracking-wider cursor-pointer transition"
              >
                Abort & Review
              </button>
              <button
                type="button"
                onClick={handleConfirmAssignment}
                disabled={isAssigning}
                className="px-4 py-2 bg-ops-red hover:bg-rose-600 text-white font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition"
              >
                {isAssigning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle className="w-3.5 h-3.5" />}
                <span>{isAssigning ? 'Transmitting...' : 'Authorize Dispatch'}</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Cancel Emergency Modal (Rendered via React Portal onto document.body) */}
      {showCancelModal && selectedEmergency && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 bg-black/85 flex items-center justify-center p-4 z-[9999] backdrop-blur-xs overflow-y-auto font-sans"
          onClick={() => !isCanceling && setShowCancelModal(false)}
        >
          <div
            className="ops-panel border-ops-amber/50 max-w-md w-full p-5 space-y-3.5 shadow-2xl text-xs my-8 animate-in zoom-in-95 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex justify-between items-center border-b border-resq-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 bg-ops-amber/20 border border-ops-amber/40 flex items-center justify-center text-ops-amber">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-mono font-bold text-resq-100 text-sm uppercase tracking-wider">Cancel CAD Incident</h3>
                  <p className="text-[10px] text-resq-400 font-mono">Incident #{selectedEmergency.emergency_id}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                disabled={isCanceling}
                className="text-resq-400 hover:text-resq-100 font-mono text-sm px-2 py-1 cursor-pointer transition"
              >
                ✕
              </button>
            </div>

            {/* Target Request Info */}
            <div className="ops-panel-subtle p-3 space-y-1 font-mono">
              <div className="flex justify-between items-center">
                <span className="text-[9px] uppercase tracking-wider text-resq-500">Target Record</span>
                <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase bg-ops-amber/20 text-ops-amber border border-ops-amber/40">
                  {selectedEmergency.status}
                </span>
              </div>
              <div className="font-bold text-xs text-resq-100 font-sans">
                {selectedEmergency.patient_name || 'Emergency Patient'} ({selectedEmergency.emergency_id})
              </div>
              <div className="text-[11px] text-resq-300 font-sans">
                {selectedEmergency.address}
              </div>
            </div>

            {/* Warning for Assigned/Dispatched Request */}
            {selectedEmergency.ambulance_code ? (
              <div className="p-2.5 bg-ops-amber/10 border border-ops-amber/30 text-xs space-y-1 font-mono">
                <div className="flex items-center gap-1.5 font-bold text-ops-amber text-[11px]">
                  <AlertTriangle className="w-3.5 h-3.5 text-ops-amber flex-shrink-0" />
                  <span>UNIT DISPATCHED: {selectedEmergency.ambulance_code}</span>
                </div>
                <p className="text-[10px] text-resq-300 leading-relaxed font-sans">
                  Unit <strong>{selectedEmergency.ambulance_code}</strong> will abort mission and release back to <strong>AVAILABLE</strong> in fleet registry.
                </p>
              </div>
            ) : (
              <p className="text-[11px] text-resq-400 leading-relaxed font-mono">
                Pending incident will be flagged as <strong>CANCELLED</strong> in chronological audit trail.
              </p>
            )}

            {/* Reason Category Selector */}
            <div className="space-y-1 font-mono">
              <label className="text-[10px] uppercase text-resq-400 block tracking-wider">
                Cancellation Classification
              </label>
              <select
                value={cancelCategory}
                onChange={(e) => setCancelCategory(e.target.value as any)}
                className="w-full bg-resq-950 border border-resq-800 px-2.5 py-1.5 text-xs text-resq-200 focus:outline-hidden focus:border-ops-amber"
              >
                <option value="Duplicate request">Duplicate request</option>
                <option value="Patient no longer needs an ambulance">Patient no longer needs an ambulance</option>
                <option value="Request created by mistake">Request created by mistake</option>
                <option value="Other">Other (enter custom reason below)</option>
              </select>
            </div>

            {/* Optional / Custom Explanation Input */}
            <div className="space-y-1 font-mono">
              <label className="text-[10px] uppercase text-resq-500 block tracking-wider">
                {cancelCategory === 'Other' ? 'Mandatory Reason Notes *' : 'Audit Trail Notes (Optional)'}
              </label>
              <textarea
                value={cancelExplanation}
                onChange={(e) => setCancelExplanation(e.target.value)}
                rows={2}
                placeholder={
                  cancelCategory === 'Other'
                    ? 'State specific reason for cancellation...'
                    : 'Optional note for audit logs...'
                }
                className="w-full bg-resq-950 border border-resq-800 p-2 text-xs text-resq-200 focus:outline-hidden focus:border-ops-amber resize-none font-sans"
              />
            </div>

            {/* Actions: Keep Request vs Confirm Cancellation */}
            <div className="flex justify-end gap-2 pt-2.5 border-t border-resq-800 font-mono text-xs">
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                disabled={isCanceling}
                className="px-3 py-1.5 bg-resq-900 hover:bg-resq-800 text-resq-300 hover:text-resq-100 border border-resq-700 uppercase tracking-wider cursor-pointer transition"
              >
                Keep Active
              </button>
              <button
                type="button"
                onClick={handleCancelEmergency}
                disabled={isCanceling || (cancelCategory === 'Other' && !cancelExplanation.trim())}
                className="px-3.5 py-1.5 bg-ops-amber hover:bg-amber-600 disabled:opacity-50 text-resq-950 font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition"
              >
                {isCanceling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <XCircle className="w-3.5 h-3.5" />}
                <span>{isCanceling ? 'Cancelling...' : 'Confirm Cancel'}</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Permanent Delete Emergency Modal (Rendered via React Portal onto document.body) */}
      {showDeleteModal && selectedEmergency && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 bg-black/90 flex items-center justify-center p-4 z-[9999] backdrop-blur-xs overflow-y-auto font-sans"
          onClick={() => !isDeleting && setShowDeleteModal(false)}
        >
          <div
            className="ops-panel border-ops-red max-w-md w-full p-5 space-y-3.5 shadow-2xl text-xs my-8 animate-in zoom-in-95 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex justify-between items-center border-b border-resq-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 bg-ops-red/20 border border-ops-red/50 flex items-center justify-center text-ops-red">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-mono font-bold text-ops-red text-sm uppercase tracking-wider">Permanent Database Purge</h3>
                  <p className="text-[10px] text-resq-400 font-mono">Incident #{selectedEmergency.emergency_id}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                disabled={isDeleting}
                className="text-resq-400 hover:text-resq-100 font-mono text-sm px-2 py-1 cursor-pointer transition"
              >
                ✕
              </button>
            </div>

            {/* Target Request Info */}
            <div className="ops-panel-subtle p-3 space-y-1 font-mono">
              <div className="flex justify-between items-center">
                <span className="text-[9px] uppercase tracking-wider text-resq-500">Record to Purge</span>
                <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase bg-ops-red/20 text-ops-red border border-ops-red/40">
                  {selectedEmergency.status}
                </span>
              </div>
              <div className="font-bold text-xs text-resq-100 font-sans">
                {selectedEmergency.patient_name || 'Emergency Patient'} ({selectedEmergency.emergency_id})
              </div>
              <div className="text-[11px] text-resq-300 font-sans">
                {selectedEmergency.address}
              </div>
            </div>

            {/* Danger Warning Notice */}
            <div className="p-2.5 bg-ops-red/10 border border-ops-red/40 text-xs space-y-1 font-mono">
              <div className="flex items-center gap-1.5 font-bold text-ops-red text-[11px]">
                <AlertTriangle className="w-3.5 h-3.5 text-ops-red flex-shrink-0" />
                <span>IRREVERSIBLE DATABASE ACTION</span>
              </div>
              <p className="text-[10px] text-resq-300 leading-relaxed font-sans">
                Permanently wipes incident #{selectedEmergency.emergency_id} and relational keys from SQLite.
                {selectedEmergency.ambulance_code ? (
                  <span className="block mt-1 text-ops-amber font-mono text-[10px]">
                    Assigned unit {selectedEmergency.ambulance_code} will be restored to AVAILABLE.
                  </span>
                ) : null}
              </p>
            </div>

            {/* Actions: Cancel vs Confirm Delete */}
            <div className="flex justify-end gap-2 pt-2.5 border-t border-resq-800 font-mono text-xs">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                disabled={isDeleting}
                className="px-3 py-1.5 bg-resq-900 hover:bg-resq-800 text-resq-300 hover:text-resq-100 border border-resq-700 uppercase tracking-wider cursor-pointer transition"
              >
                Keep Incident
              </button>
              <button
                type="button"
                onClick={handleDeleteEmergency}
                disabled={isDeleting}
                className="px-3.5 py-1.5 bg-ops-red hover:bg-rose-600 disabled:opacity-50 text-white font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition"
              >
                {isDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                <span>{isDeleting ? 'Purging...' : 'Purge Record'}</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Add Auxiliary Ambulance & Driver Modal */}
      {showAddAmbModal && (
        <div className="fixed inset-0 bg-black/85 flex items-center justify-center p-4 z-50 backdrop-blur-xs font-sans">
          <div className="ops-panel max-w-md w-full p-5 space-y-3.5 shadow-2xl text-xs animate-in zoom-in-95">
            <div className="flex justify-between items-center border-b border-resq-800 pb-3">
              <div>
                <h3 className="font-mono font-bold text-resq-100 text-sm uppercase tracking-wider flex items-center gap-2">
                  <Truck className="w-4 h-4 text-ops-teal" /> Register Auxiliary Fleet Asset
                </h3>
                <p className="text-[10px] text-resq-400 font-mono mt-0.5">
                  Provisions vehicle coordinates and driver authentication in SQLite
                </p>
              </div>
              <button
                onClick={() => setShowAddAmbModal(false)}
                className="text-resq-400 hover:text-resq-100 font-mono text-sm px-2 py-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setCreatingAmb(true);
                try {
                  const res = await api.createAmbulance(token, {
                    ambulanceId: newAmbCode,
                    vehicleNumber: newVehNum,
                    type: newAmbType,
                    equipment: 'Oxygen,First Aid Kit,Defibrillator,AED,GPS Unit',
                    driverName: newDriverName,
                    driverPhone: newDriverPhone,
                    driverUsername: newDriverUser,
                    driverPassword: newDriverPass,
                    stationNode: newStationNode,
                  });
                  if (res.success) {
                    toast({
                      type: 'success',
                      title: 'Asset Provisioned',
                      message: `Ambulance ${newAmbCode} & Operator ${newDriverUser} committed to database!`,
                    });
                    logActivity('ASSIGN', `Registered auxiliary unit ${newAmbCode} (${newAmbType}) at ${newStationNode}`);
                    setShowAddAmbModal(false);
                    refreshData();
                  } else {
                    toast({ type: 'error', title: 'Provisioning Failed', message: res.error || 'Failed to create ambulance' });
                  }
                } catch (err) {
                  toast({ type: 'error', title: 'Server Error', message: 'Network or server error creating ambulance' });
                } finally {
                  setCreatingAmb(false);
                }
              }}
              className="space-y-3 font-mono text-xs"
            >
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-resq-400 text-[10px] uppercase block mb-1">Asset Code</label>
                  <input
                    type="text"
                    value={newAmbCode}
                    onChange={(e) => setNewAmbCode(e.target.value)}
                    className="w-full bg-resq-950 border border-resq-800 p-2 text-xs text-resq-100"
                    required
                  />
                </div>
                <div>
                  <label className="text-resq-400 text-[10px] uppercase block mb-1">Plate Number</label>
                  <input
                    type="text"
                    value={newVehNum}
                    onChange={(e) => setNewVehNum(e.target.value)}
                    className="w-full bg-resq-950 border border-resq-800 p-2 text-xs text-resq-100"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-resq-400 text-[10px] uppercase block mb-1">Hardware Tier</label>
                  <select
                    value={newAmbType}
                    onChange={(e) => setNewAmbType(e.target.value)}
                    className="w-full bg-resq-950 border border-resq-800 p-2 text-xs text-resq-100"
                  >
                    <option value="ALS">ALS (Advanced Life Support)</option>
                    <option value="BLS">BLS (Basic Life Support)</option>
                    <option value="MICU">MICU (Mobile ICU)</option>
                  </select>
                </div>
                <div>
                  <label className="text-resq-400 text-[10px] uppercase block mb-1">Staging Node</label>
                  <select
                    value={newStationNode}
                    onChange={(e) => setNewStationNode(e.target.value)}
                    className="w-full bg-resq-950 border border-resq-800 p-2 text-xs text-resq-100"
                  >
                    <option value="N01">N01 - Shivajinagar</option>
                    <option value="N02">N02 - Deccan Gymkhana</option>
                    <option value="N03">N03 - Kothrud</option>
                    <option value="N04">N04 - Hadapsar</option>
                    <option value="N05">N05 - Baner</option>
                    <option value="N06">N06 - Pimpri</option>
                    <option value="N07">N07 - Aundh</option>
                    <option value="N08">N08 - Camp</option>
                    <option value="N09">N09 - Viman Nagar</option>
                    <option value="N10">N10 - Koregaon Park</option>
                    <option value="N11">N11 - Swargate</option>
                    <option value="N12">N12 - Katraj</option>
                  </select>
                </div>
              </div>

              <div className="border-t border-resq-800 pt-2 space-y-2">
                <span className="text-ops-teal block text-[10px] uppercase tracking-wider font-bold">
                  Operator Credentials & Auth:
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-resq-400 text-[10px] uppercase block mb-1">Operator Name</label>
                    <input
                      type="text"
                      value={newDriverName}
                      onChange={(e) => setNewDriverName(e.target.value)}
                      className="w-full bg-resq-950 border border-resq-800 p-2 text-xs text-resq-100"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-resq-400 text-[10px] uppercase block mb-1">Radio / Phone</label>
                    <input
                      type="text"
                      value={newDriverPhone}
                      onChange={(e) => setNewDriverPhone(e.target.value)}
                      className="w-full bg-resq-950 border border-resq-800 p-2 text-xs text-resq-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-resq-400 text-[10px] uppercase block mb-1">Callsign / User</label>
                    <input
                      type="text"
                      value={newDriverUser}
                      onChange={(e) => setNewDriverUser(e.target.value)}
                      className="w-full bg-resq-950 border border-resq-800 p-2 text-xs text-resq-100"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-resq-400 text-[10px] uppercase block mb-1">Access Pass</label>
                    <input
                      type="password"
                      value={newDriverPass}
                      onChange={(e) => setNewDriverPass(e.target.value)}
                      className="w-full bg-resq-950 border border-resq-800 p-2 text-xs text-resq-100"
                      required
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-resq-800 font-mono text-xs">
                <button
                  type="button"
                  onClick={() => setShowAddAmbModal(false)}
                  className="px-3 py-1.5 text-resq-400 hover:text-resq-100 bg-resq-900 border border-resq-700 uppercase tracking-wider cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingAmb}
                  className="px-3.5 py-1.5 bg-ops-teal hover:bg-emerald-500 text-resq-950 font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                >
                  <Truck className="w-3.5 h-3.5" />
                  {creatingAmb ? 'Provisioning...' : 'Commit Unit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
