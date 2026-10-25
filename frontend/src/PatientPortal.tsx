import React, { useState, useEffect, useRef } from 'react';
import { Geolocation } from '@capacitor/geolocation';
import { Capacitor } from '@capacitor/core';
import { api } from './api';
import { PuneMap } from './PuneMap';
import { searchPunePlaces, reverseGeocodePune } from './placesService';
import type { PlaceSuggestion } from './placesService';
import { isPointInPuneServiceArea, OUT_OF_SERVICE_MESSAGE } from './serviceArea';
import { useToast } from './ToastContext';
import { notifyDispatcherWebhook, playEmergencyAlertSound } from './soundService';
import {
  AlertTriangle,
  Phone,
  PhoneCall,
  MapPin,
  Ambulance,
  HeartPulse,
  Flame,
  Activity,
  Stethoscope,
  Users,
  CheckCircle2,
  Navigation,
  Loader2,
  Clock,
  ShieldCheck,
  RotateCcw,
  Sparkles,
  Check,
  X,
} from 'lucide-react';

const EMERGENCY_TYPES = [
  { id: 'CARDIAC', label: 'Cardiac Arrest / Chest Pain', desc: 'Heart attack, sudden collapse', icon: HeartPulse, priority: 'CRITICAL', color: 'text-rose-600 bg-rose-50 border-rose-200 dark:bg-rose-950/40 dark:border-rose-900/60' },
  { id: 'ACCIDENT', label: 'Road Accident / Trauma', desc: 'Vehicular collision, heavy bleeding', icon: Flame, priority: 'CRITICAL', color: 'text-amber-600 bg-amber-50 border-amber-200 dark:bg-amber-950/40 dark:border-amber-900/60' },
  { id: 'BREATHING', label: 'Severe Breathlessness', desc: 'Asthma, choking, respiratory distress', icon: Activity, priority: 'HIGH', color: 'text-teal-600 bg-teal-50 border-teal-200 dark:bg-teal-950/40 dark:border-teal-900/60' },
  { id: 'OTHER', label: 'General Medical Emergency', desc: 'High fever, seizure, stroke, urgent care', icon: Stethoscope, priority: 'MEDIUM', color: 'text-blue-600 bg-blue-50 border-blue-200 dark:bg-blue-950/40 dark:border-blue-900/60' },
];

export const PatientPortal: React.FC = () => {
  const { toast } = useToast();

  // Mode: 'home' (initial hero) -> 'form' (request intake) -> 'tracking' (live confirmation)
  const [viewMode, setViewMode] = useState<'home' | 'form' | 'tracking'>('home');

  // Form Fields
  const [patientName, setPatientName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [numberOfPatients, setNumberOfPatients] = useState<number>(1);
  const [emergencyType, setEmergencyType] = useState('CARDIAC');
  const [severity, setSeverity] = useState<'CRITICAL' | 'HIGH' | 'MEDIUM'>('CRITICAL');
  const [notes, setNotes] = useState('');
  const [honeypot, setHoneypot] = useState(''); // Anti-spam honeypot

  // Location & Map State
  const [address, setAddress] = useState('Shivajinagar, Central Pune');
  const [location, setLocation] = useState<[number, number]>([18.5308, 73.8475]);
  const [locationFromGPS, setLocationFromGPS] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [isInsideServiceArea, setIsInsideServiceArea] = useState(true);

  // Search Places Autocomplete
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Review / Confirmation Modal
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  // Submission & Tracking State
  const [submitting, setSubmitting] = useState(false);
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const [activeEmergencyId, setActiveEmergencyId] = useState<string | null>(null);
  const [trackingData, setTrackingData] = useState<any | null>(null);
  const [lastSubmitTime, setLastSubmitTime] = useState<number>(0);
  const [refreshingTracking, setRefreshingTracking] = useState(false);

  // Auto-detect location on initial load for faster emergency action
  useEffect(() => {
    if ('geolocation' in navigator && !locationFromGPS) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          setLocation([lat, lng]);
          setLocationFromGPS(true);
          setIsInsideServiceArea(isPointInPuneServiceArea(lat, lng));
          try {
            const geo = await reverseGeocodePune(lat, lng);
            setAddress(geo.address);
          } catch {
            setAddress(`GPS Location (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
          }
        },
        () => {},
        { enableHighAccuracy: true, timeout: 5000 }
      );
    }
  }, []);

  // Check boundary on location change
  useEffect(() => {
    const inside = isPointInPuneServiceArea(location[0], location[1]);
    setIsInsideServiceArea(inside);
  }, [location]);

  // Click outside to close place suggestions
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Search debounce
  useEffect(() => {
    if (!searchQuery || searchQuery.trim().length < 2) {
      setSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const results = await searchPunePlaces(searchQuery);
        setSuggestions(results);
        setShowSuggestions(true);
      } catch {
        // silent fallback
      } finally {
        setSearchLoading(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Periodic tracking poll
  useEffect(() => {
    if (!activeEmergencyId) return;

    fetchTracking(activeEmergencyId);
    const interval = setInterval(() => {
      fetchTracking(activeEmergencyId);
    }, 4500);

    return () => clearInterval(interval);
  }, [activeEmergencyId]);

  const requestGPS = async () => {
    setGpsLoading(true);

    try {
      let lat: number;
      let lng: number;

      if (Capacitor.isNativePlatform()) {
        const perm = await Geolocation.checkPermissions();
        if (perm.location !== 'granted') {
          const req = await Geolocation.requestPermissions();
          if (req.location !== 'granted') {
            setGpsLoading(false);
            toast({ type: 'error', title: 'Location Permission Needed', message: 'Please allow location permission in Android settings to locate you accurately.' });
            return;
          }
        }
        const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 10000 });
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      } else {
        if (!('geolocation' in navigator)) {
          setGpsLoading(false);
          toast({ type: 'error', title: 'GPS Unavailable', message: 'Geolocation is not supported by your browser.' });
          return;
        }
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 8000 });
        });
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      }

      setLocation([lat, lng]);
      setLocationFromGPS(true);

      const inside = isPointInPuneServiceArea(lat, lng);
      setIsInsideServiceArea(inside);

      try {
        const geo = await reverseGeocodePune(lat, lng);
        setAddress(geo.address);
        setSearchQuery(geo.name);
      } catch {
        setAddress(`GPS Location (${lat.toFixed(5)}, ${lng.toFixed(5)})`);
      }

      if (!inside) {
        toast({ type: 'error', title: 'Outside Service Area', message: OUT_OF_SERVICE_MESSAGE });
      } else {
        toast({ type: 'success', title: 'Location Verified', message: 'Current GPS location acquired inside Pune service grid.' });
      }
    } catch {
      toast({ type: 'error', title: 'GPS Access Denied', message: 'Please search your address or tap directly on the map.' });
    } finally {
      setGpsLoading(false);
    }
  };

  const handleSelectPlace = (place: PlaceSuggestion) => {
    setLocation([place.lat, place.lng]);
    setAddress(place.formattedAddress);
    setSearchQuery(place.name);
    setShowSuggestions(false);
    setLocationFromGPS(false);
    setIsInsideServiceArea(isPointInPuneServiceArea(place.lat, place.lng));
  };

  const handleMapLocationSelect = (lat: number, lng: number, resolvedAddr?: string) => {
    setLocation([lat, lng]);
    setLocationFromGPS(false);
    if (resolvedAddr) {
      setAddress(resolvedAddr);
      setSearchQuery('');
    } else {
      setAddress(`Selected Location (${lat.toFixed(5)}, ${lng.toFixed(5)})`);
    }
    setIsInsideServiceArea(isPointInPuneServiceArea(lat, lng));
  };

  const handleSubmitRequest = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (submitting) return;

    // Spam honeypot detection
    if (honeypot) return;

    // Client-side rate limiting (cooldown: 15 seconds)
    const now = Date.now();
    if (now - lastSubmitTime < 15000) {
      toast({ type: 'error', title: 'Rate Limited', message: 'Please wait a few seconds before submitting another request.' });
      return;
    }

    setSubmissionError(null);

    // Validation
    const cleanPhone = contactNumber.replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      setSubmissionError('Please provide a valid 10-digit emergency contact phone number.');
      toast({ type: 'error', title: 'Invalid Phone Number', message: 'A 10-digit phone number is required so paramedics can contact you.' });
      return;
    }

    if (!isInsideServiceArea) {
      setSubmissionError(OUT_OF_SERVICE_MESSAGE);
      toast({ type: 'error', title: 'Outside Service Area', message: OUT_OF_SERVICE_MESSAGE });
      return;
    }

    setSubmitting(true);
    setLastSubmitTime(now);

    try {
      const payload = {
        patientName: patientName.trim() || 'Emergency Patient',
        contactNumber: cleanPhone,
        address,
        latitude: location[0],
        longitude: location[1],
        locationFromGPS,
        emergencyType,
        severity: severity,
        numberOfPatients: Number(numberOfPatients) || 1,
        additionalInfo: `${notes ? `Notes: ${notes} | ` : ''}Patients: ${numberOfPatients} | Severity: ${severity} | No-Login SOS App`,
        source: 'APP',
      };

      const res = await api.createEmergency(payload);

      if (res.emergencyId) {
        setActiveEmergencyId(res.emergencyId);
        setViewMode('tracking');
        setShowConfirmModal(false);
        playEmergencyAlertSound();
        notifyDispatcherWebhook({ ...payload, emergencyId: res.emergencyId });

        toast({
          type: 'success',
          title: 'Ambulance Dispatched!',
          message: `Emergency #${res.emergencyId} received by Pune CAD.`,
        });
        fetchTracking(res.emergencyId);
      } else if (res.error) {
        setSubmissionError(res.error);
        toast({ type: 'error', title: 'Dispatch Failure', message: res.error });
      }
    } catch (err: any) {
      console.error('[PatientPortal SOS error]', err);
      const detailMsg = err?.message || 'Could not reach the emergency dispatch server.';
      setSubmissionError(`${detailMsg} If this is an immediate life-threatening emergency, please call 108 or 112 directly.`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenConfirmModal = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSubmissionError(null);

    const cleanPhone = contactNumber.replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      setSubmissionError('Please enter a valid 10-digit mobile number for paramedic crew communication.');
      toast({ type: 'error', title: 'Mobile Number Needed', message: 'Enter a 10-digit number so the driver can reach you.' });
      return;
    }

    if (!isInsideServiceArea) {
      setSubmissionError(OUT_OF_SERVICE_MESSAGE);
      toast({ type: 'error', title: 'Outside Service Area', message: OUT_OF_SERVICE_MESSAGE });
      return;
    }

    setShowConfirmModal(true);
  };

  const fetchTracking = async (id: string, isManualRefresh = false) => {
    if (isManualRefresh) setRefreshingTracking(true);
    try {
      const res = await api.trackEmergency(id);
      setTrackingData(res);
      if (isManualRefresh) {
        toast({ type: 'success', title: 'Status Refreshed', message: `Current Status: ${res.status || 'PENDING'}` });
      }
    } catch (err) {
      console.error(err);
      if (isManualRefresh) {
        toast({ type: 'error', title: 'Network Error', message: 'Could not refresh tracking status.' });
      }
    } finally {
      if (isManualRefresh) setRefreshingTracking(false);
    }
  };

  const currentStatus = trackingData?.status || 'PENDING';
  const isCancelled = currentStatus === 'CANCELLED';
  const isAssigned = currentStatus === 'ASSIGNED' || currentStatus === 'EN_ROUTE';
  const isEnRoute = currentStatus === 'EN_ROUTE';
  const isArrived = currentStatus === 'ARRIVED' || currentStatus === 'PATIENT_PICKED_UP';
  const isCompleted = currentStatus === 'COMPLETED';

  const stages = [
    { title: 'Request Received', desc: 'Logged into EOC dispatch queue', done: true },
    { title: 'Ambulance Dispatched', desc: trackingData?.ambulance_code ? `Unit ${trackingData.ambulance_code} en route` : 'Selecting nearest optimal unit', done: isAssigned || isEnRoute || isArrived || isCompleted },
    { title: 'Arriving at Location', desc: isArrived ? 'Paramedic crew arrived on site' : 'Estimated arrival under 8 mins', done: isArrived || isCompleted },
    { title: 'Completed', desc: 'Patient safely received at hospital', done: isCompleted },
  ];

  return (
    <div className="w-full min-h-screen bg-slate-50 dark:bg-[#070a10] text-slate-900 dark:text-slate-100 flex flex-col font-sans pb-16 transition-colors duration-200">
      {/* ─────────────────────────────────────────────────────────────
          SAFETY WARNING BANNER (Prominent Medical Safety Notice)
      ───────────────────────────────────────────────────────────── */}
      <div className="bg-rose-50 dark:bg-rose-950/40 border-b border-rose-200 dark:border-rose-900/60 px-4 py-2.5 text-rose-900 dark:text-rose-200 text-xs sm:text-sm font-medium flex items-center justify-between gap-3 shadow-sm transition-colors duration-200">
        <div className="flex items-center gap-2 max-w-4xl mx-auto">
          <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0" />
          <span>
            <strong>Emergency Notice:</strong> If this is an immediate life-threatening emergency, call{' '}
            <a href="tel:108" className="underline font-bold text-rose-700 dark:text-rose-300 hover:text-rose-800">108</a> or{' '}
            <a href="tel:112" className="underline font-bold text-rose-700 dark:text-rose-300 hover:text-rose-800">112</a> immediately.
            <span className="hidden sm:inline text-rose-700/80 dark:text-rose-300/80 ml-2">(Simulation & Prototype System)</span>
          </span>
        </div>
        <a
          href="tel:108"
          className="flex-shrink-0 touch-target-emergency inline-flex items-center gap-1.5 px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-full text-xs font-bold transition shadow-sm"
        >
          <Phone className="w-3.5 h-3.5" /> Call 108
        </a>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          1. HOME VIEW (One Big Red Button + Direct Helplines)
      ───────────────────────────────────────────────────────────── */}
      {viewMode === 'home' && (
        <section className="flex-1 max-w-4xl w-full mx-auto px-4 py-8 md:py-16 flex flex-col items-center justify-center text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-300 text-xs font-semibold mb-6">
            <span className="w-2 h-2 rounded-full bg-teal-500 animate-pulse" />
            Emergency Ambulance Assistance · Pune 24/7 Grid
          </div>

          <h1 className="text-3xl sm:text-5xl font-black text-slate-900 dark:text-white tracking-tight leading-tight max-w-2xl">
            Emergency Ambulance Assistance
          </h1>
          <p className="mt-3 text-lg font-bold text-rose-600 dark:text-rose-400">
            Instant 1-Tap SOS Dispatch — No Account or Login Required
          </p>
          <p className="mt-2 text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed">
            Directly dispatches the closest verified ALS/BLS emergency ambulance unit with certified paramedics and live GPS route telemetry.
          </p>

          {/* Core Emergency Action: Big Red Tap Button (min 48px, high contrast #E53935) */}
          <div className="mt-10 flex flex-col items-center gap-4 w-full max-w-md">
            <button
              type="button"
              onClick={() => setViewMode('form')}
              className="w-full touch-target-emergency py-5 px-8 bg-[#E53935] hover:bg-[#D32F2F] active:scale-[0.98] text-white font-extrabold text-xl sm:text-2xl rounded-2xl shadow-xl shadow-rose-600/25 transition-all flex items-center justify-center gap-3 border-2 border-rose-600 cursor-pointer"
            >
              <Ambulance className="w-7 h-7" />
              <span>Request Ambulance Now</span>
            </button>

            <div className="flex items-center justify-center gap-4 w-full mt-2">
              <a
                href="tel:108"
                className="flex-1 touch-target-emergency py-3.5 px-4 bg-white dark:bg-[#0e1420] hover:bg-slate-100 dark:hover:bg-slate-800 border-2 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-bold rounded-xl text-sm flex items-center justify-center gap-2 transition shadow-sm"
              >
                <PhoneCall className="w-4 h-4 text-rose-600 dark:text-rose-400" /> Dial 108 (Free)
              </a>
              <a
                href="tel:112"
                className="flex-1 touch-target-emergency py-3.5 px-4 bg-white dark:bg-[#0e1420] hover:bg-slate-100 dark:hover:bg-slate-800 border-2 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold rounded-xl text-sm flex items-center justify-center gap-2 transition shadow-sm"
              >
                <Phone className="w-4 h-4 text-slate-700 dark:text-slate-300" /> Dial 112 (National)
              </a>
            </div>
          </div>

          {/* Quick Features Highlight */}
          <div className="mt-12 grid grid-cols-1 sm:grid-cols-3 gap-4 w-full text-left">
            <div className="bg-white dark:bg-[#0e1420] p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-start gap-3 transition-colors">
              <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 flex items-center justify-center text-teal-700 dark:text-teal-300 flex-shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">8 Min Average</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Rapid city-wide response via street graph</p>
              </div>
            </div>

            <div className="bg-white dark:bg-[#0e1420] p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-start gap-3 transition-colors">
              <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 flex items-center justify-center text-rose-700 dark:text-rose-300 flex-shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Certified Paramedics</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Equipped with Oxygen, ECG, & First Aid</p>
              </div>
            </div>

            <div className="bg-white dark:bg-[#0e1420] p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-start gap-3 transition-colors">
              <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 flex items-center justify-center text-sky-700 dark:text-sky-300 flex-shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Live GPS Tracking</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Real-time driver location on Google Maps</p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ─────────────────────────────────────────────────────────────
          2. REQUEST FORM (Two-Column Desktop, Stacked Mobile, Full Height Map)
      ───────────────────────────────────────────────────────────── */}
      {viewMode === 'form' && (
        <section className="max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 flex-1 flex flex-col">
          <div className="flex items-center justify-between mb-3 flex-shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('home')}
              className="text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center gap-1.5 py-1.5 px-3 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 transition"
            >
              ← Back to Home
            </button>
            <div className="flex items-center gap-2">
              <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${isInsideServiceArea ? 'text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 border-teal-200 dark:border-teal-800' : 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800'}`}>
                {isInsideServiceArea ? '✓ Inside Pune Service Area' : '⚠ Outside Pune Service Area'}
              </span>
              <span className="hidden sm:inline-block text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700">
                Live CAD Intake
              </span>
            </div>
          </div>

          {/* TWO-COLUMN GRID (Map Left 58%, Form Right 42%) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1 items-start">
            
            {/* LEFT COLUMN: INTERACTIVE MAP (58% width, 75-80vh on desktop) */}
            <div className="lg:col-span-7 bg-white dark:bg-[#0e1420] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden flex flex-col h-[400px] sm:h-[480px] lg:h-[calc(84vh-80px)] lg:sticky lg:top-4 transition-colors">
              {/* Map Header Toolbar */}
              <div className="p-3.5 bg-slate-50 dark:bg-[#141c2c] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 flex-shrink-0 transition-colors">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-rose-100 dark:bg-rose-950/60 flex items-center justify-center text-rose-600 dark:text-rose-400 flex-shrink-0">
                    <MapPin className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white leading-tight">Emergency Pickup Location</h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Tap map or drag marker to set precise gate</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={requestGPS}
                  disabled={gpsLoading}
                  className="touch-target-emergency inline-flex items-center gap-1.5 text-xs font-bold text-teal-800 dark:text-teal-200 hover:text-teal-900 bg-teal-100 dark:bg-teal-900/60 hover:bg-teal-200 dark:hover:bg-teal-900 border border-teal-300 dark:border-teal-700 px-3 py-1.5 rounded-xl transition cursor-pointer shadow-sm"
                >
                  {gpsLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700 dark:text-teal-300" /> : <Navigation className="w-3.5 h-3.5 text-teal-700 dark:text-teal-300" />}
                  <span>{gpsLoading ? 'Locating...' : 'Auto-detect GPS'}</span>
                </button>
              </div>

              {/* Map Container */}
              <div className="flex-1 w-full relative min-h-0">
                <PuneMap
                  center={location}
                  selectedLocation={location}
                  onLocationSelect={handleMapLocationSelect}
                  height="100%"
                  zoom={14}
                  isDraggableMarker={true}
                  showServiceBoundary={true}
                />

                {/* Floating Map Status Overlay */}
                <div className="absolute bottom-3 left-3 right-3 sm:right-auto sm:max-w-md bg-white/95 dark:bg-[#0e1420]/95 backdrop-blur-md p-2.5 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between gap-3 pointer-events-auto transition-colors">
                  <div className="truncate">
                    <div className="text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase tracking-wider">Pin Location</div>
                    <div className="font-semibold text-slate-800 dark:text-slate-200 text-xs truncate" title={address}>
                      {address || `${location[0].toFixed(5)}, ${location[1].toFixed(5)}`}
                    </div>
                  </div>
                  <div className={`px-2 py-0.5 rounded-md text-[10px] font-bold flex-shrink-0 ${isInsideServiceArea ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300' : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'}`}>
                    {isInsideServiceArea ? 'Active Service Grid' : 'Out of Boundary'}
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: BOOKING FORM (42% width, independently scrollable) */}
            <div className="lg:col-span-5 flex flex-col">
              <form
                onSubmit={handleSubmitRequest}
                className="bg-white dark:bg-[#0e1420] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-7 shadow-xl space-y-5 transition-colors"
              >
                <div>
                  <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                    <Ambulance className="w-6 h-6 text-rose-600" />
                    <span>Emergency Ambulance Request</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Details are dispatched directly to the on-duty Pune CAD system in real time.
                  </p>
                </div>

                {/* Anti-spam honeypot */}
                <input
                  type="text"
                  name="honeypot"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                  className="hidden"
                />

                {/* 1. Address Search Autocomplete Input */}
                <div className="space-y-1.5" ref={searchContainerRef}>
                  <label className="block text-xs uppercase font-bold tracking-wider text-slate-700 dark:text-slate-300">
                    Pickup Address / Landmark <span className="text-rose-600">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="Search landmark, society, road name..."
                      value={searchQuery || address}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setAddress(e.target.value);
                      }}
                      onFocus={() => {
                        if (suggestions.length > 0) setShowSuggestions(true);
                      }}
                      className="w-full h-12 pl-3.5 pr-10 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 font-medium transition"
                      required
                    />
                    {searchLoading && (
                      <Loader2 className="w-4 h-4 text-teal-600 animate-spin absolute right-3.5 top-4 pointer-events-none" />
                    )}
                  </div>

                  {/* Suggestions Dropdown */}
                  {showSuggestions && suggestions.length > 0 && (
                    <div className="bg-white dark:bg-[#141c2c] border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden shadow-2xl divide-y divide-slate-100 dark:divide-slate-800 z-30 max-h-48 overflow-y-auto">
                      {suggestions.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectPlace(item)}
                          className="w-full p-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 transition flex items-start gap-2.5 text-xs"
                        >
                          <MapPin className="w-4 h-4 text-rose-600 mt-0.5 flex-shrink-0" />
                          <div className="truncate">
                            <div className="font-bold text-slate-900 dark:text-white truncate">{item.name}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{item.formattedAddress}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* 2. Patient & Contact Information */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs uppercase font-bold tracking-wider text-slate-700 dark:text-slate-300 mb-1">
                      Caller / Patient Name <span className="text-slate-400 font-normal">(Optional)</span>
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Ramesh Kulkarni"
                      value={patientName}
                      onChange={(e) => setPatientName(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 font-medium transition"
                    />
                  </div>

                  <div>
                    <label className="block text-xs uppercase font-bold tracking-wider text-slate-700 dark:text-slate-300 mb-1">
                      Emergency Phone <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="tel"
                      placeholder="10-digit mobile"
                      required
                      value={contactNumber}
                      onChange={(e) => setContactNumber(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 font-mono font-medium transition"
                    />
                  </div>
                </div>

                {/* 3. Emergency Condition Selector */}
                <div className="space-y-2">
                  <label className="block text-xs uppercase font-bold tracking-wider text-slate-700 dark:text-slate-300">
                    Emergency Condition <span className="text-rose-600">*</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {EMERGENCY_TYPES.map((t) => {
                      const Icon = t.icon;
                      const isSelected = emergencyType === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setEmergencyType(t.id);
                            if (t.priority === 'CRITICAL' || t.priority === 'HIGH' || t.priority === 'MEDIUM') {
                              setSeverity(t.priority as any);
                            }
                          }}
                          className={`touch-target-emergency p-3 rounded-2xl border-2 text-left flex items-start gap-2.5 transition cursor-pointer ${
                            isSelected
                              ? 'border-rose-600 bg-rose-50/70 dark:bg-rose-950/40 shadow-sm ring-2 ring-rose-600/20'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141c2c] hover:border-slate-300 dark:hover:border-slate-600'
                          }`}
                        >
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${t.color}`}>
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="truncate">
                            <div className="text-xs font-bold text-slate-900 dark:text-white leading-tight">{t.label}</div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">{t.desc}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 4. Explicit Emergency Severity Selector */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs uppercase font-bold tracking-wider text-slate-700 dark:text-slate-300">
                      Triage Severity Level <span className="text-rose-600">*</span>
                    </label>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">Controls dispatch priority</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setSeverity('CRITICAL')}
                      className={`py-2.5 px-2 rounded-xl text-xs font-extrabold border-2 transition cursor-pointer flex flex-col items-center gap-1 ${
                        severity === 'CRITICAL'
                          ? 'border-rose-600 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 shadow-sm'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141c2c] text-slate-700 dark:text-slate-300 hover:border-slate-300'
                      }`}
                    >
                      <span className="flex items-center gap-1 text-[11px]">
                        <span className="w-2 h-2 rounded-full bg-rose-600 animate-ping" />
                        CRITICAL
                      </span>
                      <span className="text-[9px] font-normal text-slate-500 dark:text-slate-400">Life Threatening</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSeverity('HIGH')}
                      className={`py-2.5 px-2 rounded-xl text-xs font-extrabold border-2 transition cursor-pointer flex flex-col items-center gap-1 ${
                        severity === 'HIGH'
                          ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 shadow-sm'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141c2c] text-slate-700 dark:text-slate-300 hover:border-slate-300'
                      }`}
                    >
                      <span className="flex items-center gap-1 text-[11px]">
                        <span className="w-2 h-2 rounded-full bg-amber-500" />
                        HIGH
                      </span>
                      <span className="text-[9px] font-normal text-slate-500 dark:text-slate-400">Urgent Care</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSeverity('MEDIUM')}
                      className={`py-2.5 px-2 rounded-xl text-xs font-extrabold border-2 transition cursor-pointer flex flex-col items-center gap-1 ${
                        severity === 'MEDIUM'
                          ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 shadow-sm'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141c2c] text-slate-700 dark:text-slate-300 hover:border-slate-300'
                      }`}
                    >
                      <span className="flex items-center gap-1 text-[11px]">
                        <span className="w-2 h-2 rounded-full bg-blue-500" />
                        MEDIUM
                      </span>
                      <span className="text-[9px] font-normal text-slate-500 dark:text-slate-400">Non-Immediate</span>
                    </button>
                  </div>
                </div>

                {/* 5. Number of Patients Counter */}
                <div className="flex items-center justify-between p-3 bg-slate-50 dark:bg-[#141c2c] rounded-2xl border border-slate-200 dark:border-slate-800 transition-colors">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">Number of Patients</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Stretcher capacity allocation</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, '4+'].map((num) => {
                      const isSel = numberOfPatients === (typeof num === 'number' ? num : 4);
                      return (
                        <button
                          key={num}
                          type="button"
                          onClick={() => setNumberOfPatients(typeof num === 'number' ? num : 4)}
                          className={`w-8 h-8 rounded-lg font-bold text-xs transition cursor-pointer ${
                            isSel
                              ? 'bg-teal-700 dark:bg-teal-600 text-white shadow-sm'
                              : 'bg-white dark:bg-[#1e273c] border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                          }`}
                        >
                          {num}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 5. Optional Notes */}
                <div>
                  <label className="block text-xs uppercase font-bold tracking-wider text-slate-700 dark:text-slate-300 mb-1">
                    Gate / Floor / Medical Notes <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 3rd floor, elevator near Wing B"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-rose-500 transition"
                  />
                </div>

                {/* Error Message with Fallback Call button */}
                {submissionError && (
                  <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-2xl text-rose-900 dark:text-rose-200 space-y-2.5">
                    <div className="flex items-start gap-2 text-xs font-semibold">
                      <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                      <span>{submissionError}</span>
                    </div>
                    <div className="flex items-center gap-2 pt-1 border-t border-rose-200/80 dark:border-rose-800">
                      <a
                        href="tel:108"
                        className="touch-target-emergency px-3.5 py-1.5 bg-rose-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 hover:bg-rose-700 transition"
                      >
                        <Phone className="w-3.5 h-3.5" /> Call 108 Direct
                      </a>
                      <button
                        type="button"
                        onClick={handleSubmitRequest}
                        className="touch-target-emergency px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Retry
                      </button>
                    </div>
                  </div>
                )}

                {/* Primary SOS Action Button (#E53935) */}
                <button
                  type="button"
                  onClick={handleOpenConfirmModal}
                  disabled={submitting || !isInsideServiceArea}
                  className="w-full touch-target-emergency h-14 rounded-2xl bg-[#E53935] hover:bg-[#D32F2F] active:scale-[0.99] disabled:opacity-50 text-white font-extrabold text-base tracking-wide uppercase shadow-lg shadow-rose-600/30 flex items-center justify-center gap-2.5 transition cursor-pointer"
                >
                  <Ambulance className="w-5 h-5" />
                  <span>Review & Send Emergency SOS</span>
                </button>
              </form>
            </div>
          </div>

          {/* ─────────────────────────────────────────────────────────────
              EXPLICIT CONFIRMATION MODAL (Prevents accidental SOS taps)
          ───────────────────────────────────────────────────────────── */}
          {showConfirmModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-200">
              <div className="bg-white dark:bg-[#0e1420] border-2 border-rose-500/80 rounded-3xl max-w-lg w-full p-6 sm:p-7 shadow-2xl space-y-5 text-left">
                <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-950/80 border border-rose-300 dark:border-rose-800 flex items-center justify-center text-rose-600 dark:text-rose-400 flex-shrink-0">
                      <AlertTriangle className="w-6 h-6 animate-pulse" />
                    </div>
                    <div>
                      <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white leading-tight">
                        Confirm Emergency Dispatch
                      </h3>
                      <p className="text-xs text-rose-600 dark:text-rose-400 font-semibold mt-0.5">
                        Will immediately alert nearest on-duty ambulance crew
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowConfirmModal(false)}
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="space-y-3 bg-slate-50 dark:bg-[#141c2c] p-4 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs">
                  <div className="flex justify-between items-start gap-2">
                    <span className="text-slate-500 dark:text-slate-400 uppercase font-bold text-[10px]">Condition:</span>
                    <span className="font-bold text-slate-900 dark:text-white text-right">
                      {EMERGENCY_TYPES.find((t) => t.id === emergencyType)?.label || emergencyType}
                    </span>
                  </div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-slate-500 dark:text-slate-400 uppercase font-bold text-[10px]">Triage Priority:</span>
                    <span className={`px-2 py-0.5 rounded-full font-extrabold text-[11px] ${
                      severity === 'CRITICAL' ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300' :
                      severity === 'HIGH' ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300' :
                      'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                    }`}>
                      {severity}
                    </span>
                  </div>
                  <div className="flex justify-between items-start gap-2">
                    <span className="text-slate-500 dark:text-slate-400 uppercase font-bold text-[10px]">Pickup Address:</span>
                    <span className="font-semibold text-slate-900 dark:text-white text-right max-w-[240px] truncate" title={address}>
                      {address}
                    </span>
                  </div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-slate-500 dark:text-slate-400 uppercase font-bold text-[10px]">Coordinates:</span>
                    <span className="font-mono text-slate-700 dark:text-slate-300">
                      {location[0].toFixed(5)}, {location[1].toFixed(5)} ({locationFromGPS ? 'GPS Verified' : 'Map Pin'})
                    </span>
                  </div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-slate-500 dark:text-slate-400 uppercase font-bold text-[10px]">Contact Mobile:</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      +91 {contactNumber}
                    </span>
                  </div>
                  {patientName.trim() && (
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-slate-500 dark:text-slate-400 uppercase font-bold text-[10px]">Patient Name:</span>
                      <span className="font-bold text-slate-900 dark:text-white">{patientName}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-slate-500 dark:text-slate-400 uppercase font-bold text-[10px]">Patients:</span>
                    <span className="font-bold text-slate-900 dark:text-white">{numberOfPatients} Person(s)</span>
                  </div>
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowConfirmModal(false)}
                    className="flex-1 py-3 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold text-xs transition"
                  >
                    Edit Details
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSubmitRequest()}
                    disabled={submitting}
                    className="flex-1 py-3 px-4 rounded-xl bg-[#E53935] hover:bg-[#D32F2F] text-white font-black text-xs uppercase tracking-wide transition shadow-lg shadow-rose-600/30 flex items-center justify-center gap-2"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Transmitting...</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Confirm & Dispatch</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ─────────────────────────────────────────────────────────────
          3. CONFIRMATION & REAL-TIME TRACKING VIEW
      ───────────────────────────────────────────────────────────── */}
      {viewMode === 'tracking' && (
        <section className="max-w-4xl w-full mx-auto px-4 py-6 space-y-6">
          {/* Status Header Card */}
          <div className="bg-white dark:bg-[#0e1420] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-6 transition-colors">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2.5 py-0.5 rounded-full font-mono">
                  Active Dispatch #{activeEmergencyId}
                </span>
                <button
                  type="button"
                  onClick={() => activeEmergencyId && fetchTracking(activeEmergencyId, true)}
                  disabled={refreshingTracking}
                  className="touch-target-emergency text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200 dark:border-slate-700 flex items-center gap-1 transition"
                  title="Refresh live status immediately"
                >
                  <RotateCcw className={`w-3 h-3 ${refreshingTracking ? 'animate-spin text-teal-600' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                {isArrived
                  ? 'Ambulance On Site'
                  : isCompleted
                  ? 'Mission Completed'
                  : isCancelled
                  ? 'Request Cancelled'
                  : isAssigned
                  ? 'Ambulance Assigned & En Route'
                  : 'Awaiting CAD Unit Assignment'}
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Pickup destination: <strong className="text-slate-800 dark:text-slate-200">{address}</strong>
              </p>
            </div>

            <div className="flex items-center gap-4 bg-slate-50 dark:bg-[#141c2c] border border-slate-200 dark:border-slate-800 p-4 rounded-2xl transition-colors">
              <div>
                <div className="text-xs uppercase font-bold text-slate-500 dark:text-slate-400 font-mono">ETA to Patient</div>
                <div className="text-3xl font-extrabold text-[#E53935]">
                  {isArrived ? 'On Site' : isCompleted ? 'Done' : isCancelled ? 'N/A' : (trackingData?.ambulance_code ? '6-8 min' : 'Calculating...')}
                </div>
              </div>
              <div className="w-12 h-12 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 flex items-center justify-center text-rose-600">
                <Ambulance className="w-6 h-6 animate-bounce" />
              </div>
            </div>
          </div>

          {/* Stepper Timeline & Map Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.3fr] gap-6">
            {/* Timeline Stepper */}
            <div className="bg-white dark:bg-[#0e1420] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-md space-y-5 transition-colors">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-teal-600" />
                <span>Live Response Timeline</span>
              </h3>

              <div className="space-y-4">
                {stages.map((st, i) => (
                  <div key={st.title} className="flex items-start gap-3">
                    <div className="flex flex-col items-center">
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                          st.done
                            ? 'bg-teal-600 text-white shadow-sm'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-400 border border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        {st.done ? <CheckCircle2 className="w-4 h-4" /> : i + 1}
                      </div>
                      {i < stages.length - 1 && (
                        <div className={`w-0.5 h-8 my-1 ${st.done ? 'bg-teal-500' : 'bg-slate-200 dark:bg-slate-800'}`} />
                      )}
                    </div>
                    <div>
                      <div className={`text-sm font-bold ${st.done ? 'text-slate-900 dark:text-white' : 'text-slate-400'}`}>
                        {st.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{st.desc}</div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Telemetry / Driver Info */}
              {trackingData?.ambulance_code && (
                <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#141c2c] p-3.5 rounded-2xl text-xs space-y-1 transition-colors">
                  <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                    <span>Allocated Vehicle: {trackingData.ambulance_code}</span>
                    <span className="font-mono text-teal-700 dark:text-teal-400">{trackingData.ambulance_type || 'ALS'}</span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">
                    Driver / Crew: <strong>{trackingData.driver_name || 'Ravi Kumar (Certified)'}</strong>
                  </div>
                </div>
              )}

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('form');
                    setActiveEmergencyId(null);
                    setTrackingData(null);
                  }}
                  className="flex-1 touch-target-emergency py-2.5 px-3 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition"
                >
                  New Request
                </button>
                <a
                  href="tel:108"
                  className="touch-target-emergency py-2.5 px-4 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <Phone className="w-3.5 h-3.5" /> Call 108
                </a>
              </div>
            </div>

            {/* Live Google Map Tracking */}
            <div className="bg-white dark:bg-[#0e1420] border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-md flex flex-col h-[400px] lg:h-auto transition-colors">
              <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#141c2c] flex items-center justify-between transition-colors">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-rose-600" /> Live Vehicle Road Position
                </span>
                <span className="text-[11px] font-mono text-teal-700 dark:text-teal-400 font-semibold">Google Maps Live</span>
              </div>
              <div className="flex-1 relative">
                <PuneMap
                  center={location}
                  selectedLocation={location}
                  height="100%"
                  zoom={14}
                  isDraggableMarker={false}
                  showServiceBoundary={true}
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
                />
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ─────────────────────────────────────────────────────────────
          PERSISTENT MOBILE EMERGENCY BAR (Quick 108 dialer)
      ───────────────────────────────────────────────────────────── */}
      <aside aria-label="Emergency direct dial bar" className="fixed bottom-0 left-0 right-0 z-50 bg-white/95 dark:bg-[#0e1420]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 py-2.5 px-4 flex items-center justify-between shadow-lg transition-colors duration-200">
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-ping" />
          <span className="text-xs font-bold text-slate-800 dark:text-slate-200">Direct Helpline:</span>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="tel:108"
            className="touch-target-emergency inline-flex items-center gap-1.5 px-4 py-2 bg-[#E53935] hover:bg-[#D32F2F] text-white font-extrabold text-xs rounded-xl shadow-sm transition"
          >
            <PhoneCall className="w-3.5 h-3.5" /> Call 108
          </a>
          <a
            href="tel:112"
            className="touch-target-emergency inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs rounded-xl border border-slate-300 dark:border-slate-700 transition"
          >
            <Phone className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" /> 112
          </a>
        </div>
      </aside>
    </div>
  );
};
