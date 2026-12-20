import React, { useState, useEffect, useRef } from 'react';
import { Geolocation } from '@capacitor/geolocation';
import { Capacitor } from '@capacitor/core';
import { api } from './api';
import { PuneMap } from './PuneMap';
import { searchPunePlaces, reverseGeocodePune } from './placesService';
import type { PlaceSuggestion } from './placesService';
import { useToast } from './ToastContext';
import { ThemeToggle } from './ThemeToggle';
import { notifyDispatcherWebhook, playEmergencyAlertSound } from './soundService';
import {
  Phone,
  MapPin,
  Clock,
  HeartPulse,
  Ambulance,
  ShieldCheck,
  CheckCircle2,
  Siren,
  Loader2,
  AlertTriangle,
  X,
  Radio,
  MessageSquare,
  SignalLow,
  WifiOff,
  LogOut,
  UserCheck,
} from 'lucide-react';
import heroAmbulanceImg from './assets/ambulance.jpg';

const AMBULANCE_TYPES = [
  {
    id: 'BLS',
    name: 'Basic Life Support (BLS)',
    desc: 'Oxygen cylinder, foldable stretcher, first aid & AED',
    icon: Ambulance,
    severity: 'MEDIUM',
  },
  {
    id: 'ALS',
    name: 'Advanced Life Support (ALS)',
    desc: 'Transport ventilator, cardiac monitor, defibrillator, IV pump',
    icon: HeartPulse,
    severity: 'HIGH',
  },
  {
    id: 'NEWBORN',
    name: 'Newborn / Neonatal NICU',
    desc: 'Temperature-controlled incubator, nitric oxide & neonatal ventilator',
    icon: ShieldCheck,
    severity: 'CRITICAL',
  },
];

const STAGES = [
  { title: 'Request received', desc: 'Logged into CAD dispatch queue' },
  { title: 'Ambulance assigned', desc: 'Unit allocated via Dijkstra route solver' },
  { title: 'On the way', desc: 'Navigating Pune road network' },
  { title: 'Arriving now', desc: 'Paramedic crew arriving on site' },
];

export const PatientPortal: React.FC<{
  token?: string;
  patientUser?: { name?: string; phone?: string; user_id?: number };
  onPatientLogout?: () => void;
  onNavigateRoute?: (route: 'patient' | 'dispatcher' | 'driver' | 'hospital') => void;
}> = ({ token, patientUser, onPatientLogout, onNavigateRoute }) => {
  const { toast } = useToast();

  // Zero-Internet Rural Offline Mode
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [showOfflineModal, setShowOfflineModal] = useState(false);
  const [offlineSmsType, setOfflineSmsType] = useState('MEDICAL');
  const [offlineName, setOfflineName] = useState('');

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const triggerOfflineSmsSos = (emergencyType = 'MEDICAL', callerName = '') => {
    let lat = coords[0];
    let lng = coords[1];

    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          lat = pos.coords.latitude;
          lng = pos.coords.longitude;
          dispatchSms(lat, lng, emergencyType, callerName);
        },
        () => {
          dispatchSms(lat, lng, emergencyType, callerName);
        },
        { enableHighAccuracy: true, timeout: 2500 }
      );
    } else {
      dispatchSms(lat, lng, emergencyType, callerName);
    }
  };

  const dispatchSms = (lat: number, lng: number, type: string, name: string) => {
    const cleanName = (name || form.name || 'Rural Citizen').trim();
    const smsBody = `RESQ SOS ${type} LAT:${lat.toFixed(5)} LNG:${lng.toFixed(5)} NAME:${cleanName}`;
    const helplineNumber = '108';

    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const separator = isIOS ? '&' : '?';
    const smsUri = `sms:${helplineNumber}${separator}body=${encodeURIComponent(smsBody)}`;

    window.location.href = smsUri;
  };

  // Selected Ambulance Type
  const [selectedType, setSelectedType] = useState('ALS');

  // Form State
  const [form, setForm] = useState({
    name: patientUser?.name || '',
    phone: patientUser?.phone || '',
    location: 'Shivajinagar, Central Pune',
    condition: '',
    notes: '',
  });

  // Coordinates
  const [coords, setCoords] = useState<[number, number]>([18.5308, 73.8475]);
  const [locationFromGPS, setLocationFromGPS] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);

  // Address search & autocomplete
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Active Booking & Live Tracking State
  const [booking, setBooking] = useState<{
    id: string;
    eta: number;
    stage: number;
  } | null>(null);
  const [trackingData, setTrackingData] = useState<any | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [showMapModal, setShowMapModal] = useState(false);

  // Auto-detect GPS location on initial page load
  useEffect(() => {
    if ('geolocation' in navigator && !locationFromGPS) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          setCoords([lat, lng]);
          setLocationFromGPS(true);
          try {
            const geo = await reverseGeocodePune(lat, lng);
            setForm((prev) => ({ ...prev, location: geo.address }));
          } catch {
            setForm((prev) => ({
              ...prev,
              location: `GPS: ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
            }));
          }
        },
        () => {},
        { enableHighAccuracy: true, timeout: 6000 }
      );
    }
  }, []);

  // Click outside to dismiss suggestions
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
      try {
        const results = await searchPunePlaces(searchQuery);
        setSuggestions(results);
        setShowSuggestions(true);
      } catch {
        // silent
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Periodic tracking poll when booking is active
  useEffect(() => {
    if (!booking?.id) return;

    const poll = async () => {
      try {
        const res = await api.trackEmergency(booking.id);
        setTrackingData(res);

        // Derive stage index from status
        let stageIdx = 0;
        if (res.status === 'ASSIGNED') stageIdx = 1;
        else if (res.status === 'EN_ROUTE') stageIdx = 2;
        else if (res.status === 'ARRIVED' || res.status === 'PATIENT_PICKED_UP' || res.status === 'COMPLETED') stageIdx = 3;

        setBooking((prev) =>
          prev
            ? {
                ...prev,
                stage: Math.max(prev.stage, stageIdx),
                eta: res.eta_minutes != null ? Math.max(1, Math.round(res.eta_minutes)) : prev.eta,
              }
            : null
        );
      } catch {
        // network silent fallback
      }
    };

    poll();
    const interval = setInterval(poll, 4000);
    return () => clearInterval(interval);
  }, [booking?.id]);

  // GPS locate button action
  const useMyLocation = async () => {
    setGpsLoading(true);
    try {
      let lat: number;
      let lng: number;

      if (Capacitor.isNativePlatform()) {
        const perm = await Geolocation.checkPermissions();
        if (perm.location !== 'granted') {
          const req = await Geolocation.requestPermissions();
          if (req.location !== 'granted') {
            toast({
              type: 'error',
              title: 'Permission Denied',
              message: 'Please allow location permission in phone settings.',
            });
            setGpsLoading(false);
            return;
          }
        }
        const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 8000 });
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      } else {
        if (!('geolocation' in navigator)) {
          toast({ type: 'error', title: 'GPS Unavailable', message: 'Geolocation is not supported by your browser.' });
          setGpsLoading(false);
          return;
        }
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 8000 });
        });
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      }

      setCoords([lat, lng]);
      setLocationFromGPS(true);

      try {
        const geo = await reverseGeocodePune(lat, lng);
        setForm((prev) => ({ ...prev, location: geo.address }));
        setSearchQuery(geo.name);
      } catch {
        setForm((prev) => ({
          ...prev,
          location: `GPS: ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        }));
      }

      toast({
        type: 'success',
        title: 'Location Acquired',
        message: 'Accurate GPS coordinates synchronized.',
      });
    } catch {
      toast({
        type: 'error',
        title: 'GPS Access Denied',
        message: 'Could not acquire GPS. You can type your address or tap the map.',
      });
    } finally {
      setGpsLoading(false);
    }
  };

  // Instant 1-Tap SOS Button dispatch (No form needed)
  const handleInstantSOS = async () => {
    if (submitting) return;
    setSubmitting(true);

    try {
      playEmergencyAlertSound();

      let lat = coords[0];
      let lng = coords[1];

      // Try quick high-accuracy GPS if available
      if ('geolocation' in navigator) {
        try {
          const pos = await new Promise<GeolocationPosition>((res, rej) =>
            navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 3000 })
          );
          lat = pos.coords.latitude;
          lng = pos.coords.longitude;
          setCoords([lat, lng]);
        } catch {
          // fallback to existing coords
        }
      }

      const payload = {
        patientName: form.name.trim() || patientUser?.name || 'Emergency SOS Caller',
        contactNumber: form.phone.replace(/\D/g, '') || patientUser?.phone || '108',
        address: form.location || `GPS Location (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
        latitude: lat,
        longitude: lng,
        locationFromGPS: true,
        emergencyType: 'TRAUMA',
        severity: 'CRITICAL',
        numberOfPatients: 1,
        additionalInfo: 'Instant 1-Tap SOS Button triggered from RapidAid Portal',
        source: 'APP_SOS',
      };

      // If user is offline or network fails, automatically fallback to native SMS dispatch!
      if (!navigator.onLine) {
        triggerOfflineSmsSos('TRAUMA', form.name || 'Emergency SOS Caller');
        setSubmitting(false);
        toast({ type: 'info', title: 'Zero-Internet Mode', message: 'SMS SOS opened in native messaging app!' });
        return;
      }

      const res = await api.createEmergency(payload, token);
      const eid = res?.emergencyId || res?.emergency_id;

      if (eid) {
        const newBooking = { id: eid, eta: 7, stage: 0 };
        setBooking(newBooking);
        notifyDispatcherWebhook({ ...payload, emergencyId: eid });

        toast({
          type: 'success',
          title: '🚨 Ambulance Dispatched!',
          message: `SOS Emergency #${eid} transmitted to CAD dispatch.`,
        });

        // Smooth scroll to status card
        setTimeout(() => {
          document.getElementById('status')?.scrollIntoView({ behavior: 'smooth' });
        }, 100);
      } else {
        toast({
          type: 'error',
          title: 'Dispatch Failed',
          message: res.error || 'Unable to register emergency request.',
        });
      }
    } catch (err: any) {
      toast({
        type: 'error',
        title: 'Connection Error',
        message: err?.message || 'Could not reach emergency dispatch server.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Standard Form Submit (Book an ambulance)
  const handleFormDispatch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (submitting) return;

    const cleanPhone = form.phone.replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      toast({
        type: 'error',
        title: 'Phone Required',
        message: 'Please provide a valid 10-digit mobile number so paramedics can reach you.',
      });
      return;
    }

    setSubmitting(true);

    try {
      const selectedTypeObj = AMBULANCE_TYPES.find((t) => t.id === selectedType);
      const payload = {
        patientName: form.name.trim() || 'Emergency Patient',
        contactNumber: cleanPhone,
        address: form.location,
        latitude: coords[0],
        longitude: coords[1],
        locationFromGPS,
        emergencyType: form.condition ? form.condition.toUpperCase().slice(0, 20) : 'TRAUMA',
        severity: selectedTypeObj?.severity || 'HIGH',
        numberOfPatients: 1,
        additionalInfo: `${form.condition ? `Condition: ${form.condition} | ` : ''}Ambulance Type: ${selectedTypeObj?.name}`,
        source: 'APP',
      };

      const res = await api.createEmergency(payload, token);
      const eid = res?.emergencyId || res?.emergency_id;

      if (eid) {
        setBooking({ id: eid, eta: 8, stage: 0 });
        playEmergencyAlertSound();
        notifyDispatcherWebhook({ ...payload, emergencyId: eid });

        toast({
          type: 'success',
          title: 'Ambulance Dispatched!',
          message: `Emergency #${eid} confirmed. Paramedics alerted.`,
        });

        // Smooth scroll to status card
        setTimeout(() => {
          document.getElementById('status')?.scrollIntoView({ behavior: 'smooth' });
        }, 100);
      } else {
        toast({
          type: 'error',
          title: 'Booking Error',
          message: res.error || 'Could not complete ambulance dispatch.',
        });
      }
    } catch (err: any) {
      toast({
        type: 'error',
        title: 'Network Error',
        message: err?.message || 'Server connection failed. Call 108 immediately if critical.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Cancel Emergency Request
  const handleCancelBooking = async () => {
    if (!booking?.id) return;
    try {
      await api.cancelEmergency(token || '', booking.id, 'Patient cancelled from portal');
      setBooking(null);
      setTrackingData(null);
      setShowCancelModal(false);
      toast({
        type: 'info',
        title: 'Request Cancelled',
        message: 'Your ambulance booking was cancelled.',
      });
    } catch {
      setBooking(null);
      setShowCancelModal(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#070a10] font-sans text-slate-900 dark:text-slate-100 transition-colors duration-200">
      {/* ── STICKY BRAND HEADER ─────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-slate-800/80 bg-white/90 dark:bg-[#0a0f19]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5">
          <div className="flex items-center gap-2.5 font-extrabold text-xl tracking-tight text-slate-900 dark:text-white">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-[#E53935] to-rose-600 flex items-center justify-center text-white shadow-md shadow-rose-600/30">
              <Siren className="h-5 w-5 animate-pulse" />
            </div>
            <span>
              संजीवनी <span className="text-xs font-bold tracking-widest text-[#E53935] ml-1">SANJIVANI</span>
            </span>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {onNavigateRoute && (
              <nav className="hidden md:inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-0.5 text-xs font-semibold">
                <span className="px-3 py-1 rounded-full bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs">
                  Patient SOS
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateRoute('dispatcher')}
                  className="px-3 py-1 rounded-full text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
                >
                  Dispatcher
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateRoute('driver')}
                  className="px-3 py-1 rounded-full text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
                >
                  Driver
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateRoute('hospital')}
                  className="px-3 py-1 rounded-full text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
                >
                  Hospital
                </button>
              </nav>
            )}
            <ThemeToggle variant="pill" />
            {patientUser && (
              <div className="hidden sm:flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <UserCheck className="h-3.5 w-3.5" />
                <span>{patientUser.name || patientUser.phone}</span>
              </div>
            )}
            {onPatientLogout && (
              <button
                type="button"
                onClick={onPatientLogout}
                className="flex items-center gap-1.5 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition cursor-pointer"
                title="Sign Out"
              >
                <LogOut className="h-3.5 w-3.5 text-rose-500" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            )}
            <a
              href="tel:108"
              className="flex items-center gap-2 rounded-full bg-slate-900 dark:bg-white px-4 py-2 text-sm font-bold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-slate-100 transition shadow-sm"
            >
              <Phone className="h-4 w-4 text-[#E53935]" /> Call 108
            </a>
          </div>
        </div>
      </header>

      {/* ── HERO SECTION ──────────────────────────────────────────────────────── */}
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-10 md:grid-cols-2 md:py-16">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 px-3.5 py-1 text-xs font-bold text-rose-700 dark:text-rose-300">
            <span className="h-2 w-2 rounded-full bg-[#E53935] animate-ping" />
            42 ambulances active near you
          </span>

          <h1 className="mt-5 text-4xl sm:text-5xl lg:text-6xl font-black text-slate-900 dark:text-white leading-[1.08] tracking-tight">
            Help is <span className="text-[#E53935]">minutes</span> away.
          </h1>

          <p className="mt-4 max-w-md text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
            Tap once to dispatch the nearest emergency ambulance. Trained paramedics, live GPS tracking, 24/7.
          </p>

          <div className="mt-8 flex items-center gap-6">
            <button
              type="button"
              onClick={handleInstantSOS}
              disabled={submitting}
              className="grid h-28 w-28 sm:h-32 sm:w-32 animate-pulse-ring place-items-center rounded-full bg-[#E53935] hover:bg-[#D32F2F] font-black text-2xl text-white shadow-2xl shadow-rose-600/40 transition-transform active:scale-95 cursor-pointer disabled:opacity-50"
              title="Instant 1-Tap SOS Dispatch"
            >
              {submitting ? <Loader2 className="w-8 h-8 animate-spin" /> : 'SOS'}
            </button>
            <div className="space-y-1">
              <p className="max-w-[13rem] text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium leading-normal">
                Press <strong className="text-rose-600 dark:text-rose-400">SOS</strong> for instant dispatch to your location — no form needed.
              </p>
              
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {/* Rural Zero-Internet SMS Fallback Button */}
                <button
                  type="button"
                  onClick={() => setShowOfflineModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30 text-xs font-semibold cursor-pointer transition"
                  title="Send SOS without internet using 2G GSM cellular network"
                >
                  <SignalLow className="w-3.5 h-3.5" />
                  <span>Zero-Internet? Rural SMS SOS</span>
                </button>
                <a
                  href="#booking-section"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-200/80 dark:bg-slate-800/80 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 text-xs font-semibold transition"
                >
                  <MapPin className="w-3.5 h-3.5 text-[#E53935]" />
                  <span>Pick Location &amp; Book ↓</span>
                </a>
              </div>
            </div>
          </div>

          {/* Network Status Pill */}
          {isOffline && (
            <div className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-rose-500/10 text-rose-500 border border-rose-500/30 text-xs font-medium animate-pulse">
              <WifiOff className="w-4 h-4" />
              <span>Offline detected. Standard internet disabled — Rural SMS SOS ready.</span>
            </div>
          )}
        </div>

        {/* Hero Ambulance Image */}
        <div className="relative overflow-hidden rounded-2xl shadow-2xl border border-slate-200/80 dark:border-slate-800">
          <img
            src={heroAmbulanceImg}
            alt="Ambulance responding at speed"
            width={1280}
            height={960}
            className="aspect-[4/3] w-full object-cover transition-transform duration-500 hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent flex items-end p-5">
            <span className="text-white text-xs font-semibold backdrop-blur-md bg-black/40 px-3 py-1.5 rounded-lg border border-white/20">
              🚨 संजीवनी (SANJIVANI) · 24/7 Pune Ambulance Grid
            </span>
          </div>
        </div>
      </section>

      {/* ── INTERACTIVE BOOKING & LIVE STATUS (TWO COLUMNS) ─────────────────────── */}
      <section id="booking-section" className="bg-[#0f172a] text-slate-100 py-14 transition-colors">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 lg:grid-cols-[1.2fr_1fr]">
          {/* LEFT: BOOK AN AMBULANCE FORM */}
          <form
            onSubmit={handleFormDispatch}
            className="rounded-2xl bg-white dark:bg-[#111827] p-6 text-slate-900 dark:text-slate-100 shadow-xl border border-slate-200/60 dark:border-slate-800 md:p-8"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h2 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">
                  Book an ambulance
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Direct dispatch to verified paramedic triage network
                </p>
              </div>
              <span className="hidden sm:inline-flex items-center gap-1.5 text-[10px] font-bold text-teal-700 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/60 px-2.5 py-1 rounded-full border border-teal-200 dark:border-teal-800">
                <span className="w-1.5 h-1.5 rounded-full bg-teal-500 animate-pulse" />
                Live Dispatch Ready
              </span>
            </div>

            {/* Ambulance Type Selector */}
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              {AMBULANCE_TYPES.map((t) => (
                <button
                  type="button"
                  key={t.id}
                  onClick={() => setSelectedType(t.id)}
                  className={`rounded-xl border-2 p-3 text-left transition cursor-pointer ${
                    selectedType === t.id
                      ? 'border-[#E53935] bg-rose-50/70 dark:bg-rose-950/30'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/50 dark:bg-slate-900/50'
                  }`}
                >
                  <t.icon className={`h-5 w-5 ${selectedType === t.id ? 'text-[#E53935]' : 'text-slate-400'}`} />
                  <div className="mt-2 text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-tight">
                    {t.name}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    {t.desc}
                  </div>
                </button>
              ))}
            </div>

            {/* Name & Phone */}
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Patient Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="Patient name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:border-[#E53935] focus:ring-2 focus:ring-rose-500/20 transition"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  required
                  maxLength={10}
                  placeholder="10-digit mobile number"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '') })}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-[#E53935] focus:ring-2 focus:ring-rose-500/20 transition"
                />
              </div>
            </div>

            {/* Pickup Address + GPS Button */}
            <div className="mt-3 relative" ref={searchContainerRef}>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Pickup Address
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  placeholder="Street, landmark, or area..."
                  value={form.location}
                  onChange={(e) => {
                    setForm({ ...form, location: e.target.value });
                    setSearchQuery(e.target.value);
                  }}
                  className="flex-1 h-11 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:border-[#E53935] focus:ring-2 focus:ring-rose-500/20 transition"
                />
                <button
                  type="button"
                  onClick={useMyLocation}
                  disabled={gpsLoading}
                  className="h-11 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 flex items-center justify-center gap-1.5 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                  title="Use my current GPS position"
                >
                  {gpsLoading ? <Loader2 className="h-4 w-4 animate-spin text-[#E53935]" /> : <MapPin className="h-4 w-4 text-[#E53935]" />}
                  <span className="hidden sm:inline">GPS</span>
                </button>
              </div>

              {/* Autocomplete Suggestions Dropdown */}
              {showSuggestions && suggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
                  {suggestions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setCoords([s.lat, s.lng]);
                        setForm((prev) => ({ ...prev, location: s.formattedAddress }));
                        setSearchQuery('');
                        setShowSuggestions(false);
                      }}
                      className="w-full p-2.5 text-left text-xs hover:bg-rose-50 dark:hover:bg-slate-800 transition flex items-start gap-2"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#E53935] flex-shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-slate-800 dark:text-slate-200 block">{s.name}</strong>
                        <span className="text-slate-400 text-[11px] block truncate">{s.formattedAddress}</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Emergency Condition Input */}
            <div className="mt-3">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Condition / Symptoms
              </label>
              <input
                type="text"
                placeholder="e.g. Chest pain, accident, breathing trouble, severe trauma..."
                value={form.condition}
                onChange={(e) => setForm({ ...form, condition: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:border-[#E53935] focus:ring-2 focus:ring-rose-500/20 transition"
              />
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={submitting}
              className="mt-6 w-full h-12 rounded-xl bg-[#E53935] hover:bg-[#D32F2F] active:scale-[0.99] text-white text-base font-extrabold uppercase tracking-wide transition shadow-lg shadow-rose-600/30 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Connecting CAD Dispatch...</span>
                </>
              ) : (
                <>
                  <Ambulance className="w-5 h-5" />
                  <span>Dispatch ambulance</span>
                </>
              )}
            </button>
          </form>

          {/* RIGHT: LIVE MAP & STATUS TELEMETRY CARD */}
          <div
            id="status"
            className="rounded-2xl border border-white/10 bg-slate-900/95 dark:bg-[#090d16] p-6 text-white md:p-8 flex flex-col justify-between shadow-2xl relative overflow-hidden"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <h2 className="text-xl font-black tracking-tight flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                  {booking ? 'Live Ambulance Telemetry' : 'Live Pickup Location Map'}
                </h2>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-teal-400 bg-teal-950/80 px-2.5 py-1 rounded-full border border-teal-800">
                  {booking ? 'GPS Active' : 'Tap Map to Pin'}
                </span>
              </div>

              {/* PERMANENT EMBEDDED INTERACTIVE MAP */}
              <div className="w-full h-[360px] sm:h-[440px] rounded-xl overflow-hidden border border-white/15 relative shadow-inner">
                <PuneMap
                  selectedLocation={coords}
                  height="100%"
                  isDraggableMarker={!booking}
                  minimalUI={true}
                  onLocationSelect={(lat, lng, resolvedAddr) => {
                    if (booking) return;
                    setCoords([lat, lng]);
                    setLocationFromGPS(false);
                    if (resolvedAddr) {
                      setForm((prev) => ({ ...prev, location: resolvedAddr }));
                      setSearchQuery('');
                    } else {
                      setForm((prev) => ({ ...prev, location: `Pinned Location (${lat.toFixed(5)}, ${lng.toFixed(5)})` }));
                    }
                  }}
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
                {!booking && (
                  <div className="absolute top-2 left-2 pointer-events-none z-10 bg-black/70 backdrop-blur-xs text-[10px] text-teal-300 font-semibold px-2.5 py-1 rounded-md border border-teal-500/30">
                    📍 Drag or tap on map to set pickup spot
                  </div>
                )}
              </div>

              {!booking ? (
                <div className="pt-2 text-center space-y-1.5">
                  <p className="text-slate-300 text-xs leading-relaxed">
                    Selected pickup coordinates: <strong className="text-white font-mono">{coords[0].toFixed(5)}, {coords[1].toFixed(5)}</strong>
                  </p>
                  <p className="text-slate-400 text-[11px]">
                    Your ambulance's real-time ETA, crew name, and live route will appear here once dispatched.
                  </p>
                </div>
              ) : (
                <div className="space-y-4 pt-1">
                  {/* ETA Display */}
                  <div className="flex items-end justify-between bg-white/5 border border-white/10 p-3.5 rounded-xl">
                    <div>
                      <div className="text-xs text-slate-400 font-mono">
                        Booking <strong className="text-white">#{booking.id}</strong>
                      </div>
                      <div className="text-3xl sm:text-4xl font-black text-[#E53935] tracking-tight mt-0.5">
                        {booking.eta} min
                      </div>
                      <div className="text-[11px] text-slate-400 font-medium">estimated arrival time</div>
                    </div>
                    <Ambulance className="h-10 w-10 text-[#E53935] animate-bounce" />
                  </div>

                  {/* 4-Stage Stepper */}
                  <ol className="space-y-2.5">
                    {STAGES.map((s, i) => {
                      const isDone = i <= booking.stage;
                      return (
                        <li key={s.title} className={`flex items-start gap-2.5 transition ${isDone ? 'opacity-100' : 'opacity-35'}`}>
                          <div className={`mt-0.5 rounded-full p-0.5 ${isDone ? 'bg-emerald-500/20 text-emerald-400' : 'text-slate-500'}`}>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </div>
                          <div>
                            <div className="text-xs font-bold leading-tight">{s.title}</div>
                            <div className="text-[10px] text-slate-400">{s.desc}</div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>

                  {/* Driver / Crew Info Banner */}
                  <div className="rounded-xl bg-white/5 border border-white/10 p-3 text-xs space-y-1">
                    <div className="font-bold text-white flex items-center justify-between">
                      <span>Driver: {trackingData?.driver_name || 'Ravi Kumar (Verified)'}</span>
                      <span className="text-[10px] font-mono text-teal-400 bg-teal-950 px-2 py-0.5 rounded border border-teal-800">
                        {trackingData?.ambulance_code || 'MH-12-AB-1080'}
                      </span>
                    </div>
                    <div className="text-slate-400 text-[11px]">
                      Paramedic team deployed · GPS live stream active
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="pt-1 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCancelModal(true)}
                      className="w-full h-9 rounded-xl border border-white/20 hover:bg-white/10 text-slate-300 text-xs font-semibold transition cursor-pointer"
                    >
                      Cancel Request
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Quick Helper Text */}
            <div className="pt-4 mt-2 border-t border-white/10 text-[11px] text-slate-400 flex items-center justify-between">
              <span>24/7 EOC Dispatch Grid</span>
              <a href="tel:108" className="text-rose-400 hover:underline font-bold">
                Emergency Helpline: 108
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ── FEATURES HIGHLIGHTS (3 CARDS) ─────────────────────────────────────── */}
      <section className="mx-auto grid max-w-6xl gap-6 px-5 py-14 sm:grid-cols-3">
        {[
          { icon: Clock, t: '8 min average', d: 'Response time across Pune municipal sector' },
          { icon: HeartPulse, t: 'Certified paramedics', d: 'Every vehicle, every shift, BLS/ALS ready' },
          { icon: MapPin, t: 'Live GPS tracking', d: 'Know exactly when help arrives at your door' },
        ].map((f) => (
          <div
            key={f.t}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0e1420] p-6 shadow-sm hover:shadow-md transition"
          >
            <f.icon className="h-7 w-7 text-[#E53935]" />
            <div className="mt-3 text-lg font-bold text-slate-900 dark:text-white">{f.t}</div>
            <div className="mt-1 text-sm text-slate-500 dark:text-slate-400">{f.d}</div>
          </div>
        ))}
      </section>

      {/* ── FOOTER ───────────────────────────────────────────────────────────── */}
      <footer className="border-t border-slate-200 dark:border-slate-800 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
        <p>In a life-threatening emergency, always call <strong>108</strong> or <strong>112</strong> directly.</p>
        <p className="mt-1 text-[11px] text-slate-400">संजीवनी (SANJIVANI) · Pune Emergency Dispatch</p>
      </footer>

      {/* ── MAP MODAL ────────────────────────────────────────────────────────── */}
      {showMapModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0e1420] border border-slate-300 dark:border-slate-700 w-full max-w-4xl rounded-2xl overflow-hidden shadow-2xl flex flex-col h-[80vh]">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MapPin className="w-5 h-5 text-[#E53935]" />
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                  Live Dispatch Route · Incident #{booking?.id}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowMapModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 relative">
              <PuneMap
                selectedLocation={coords}
                height="100%"
                minimalUI={true}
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
      )}

      {/* ── CANCEL CONFIRMATION MODAL ────────────────────────────────────────── */}
      {showCancelModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0e1420] border border-slate-300 dark:border-slate-700 w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-amber-500">
              <AlertTriangle className="w-6 h-6 flex-shrink-0" />
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                Cancel Ambulance Request?
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Are you sure you want to cancel Emergency #{booking?.id}? The allocated paramedic unit will be recalled to available fleet status.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition cursor-pointer"
              >
                Keep Active
              </button>
              <button
                type="button"
                onClick={handleCancelBooking}
                className="px-4 py-2 text-xs font-bold bg-[#E53935] hover:bg-[#D32F2F] text-white rounded-xl transition cursor-pointer"
              >
                Yes, Cancel Request
              </button>
            </div>
          </div>
        </div>
      )}
      {/* =========================================================================
          RURAL ZERO-INTERNET 1-TAP SMS SOS MODAL
          ========================================================================= */}
      {showOfflineModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-amber-500/40 p-5 space-y-4">
            <div className="flex justify-between items-start border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-500 flex items-center justify-center">
                  <Radio className="w-5 h-5 animate-pulse" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900 dark:text-white">Rural SMS SOS (Zero Internet)</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Works on basic 2G network via native SMS</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowOfflineModal(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl space-y-1.5 text-xs text-amber-900 dark:text-amber-200">
              <p className="font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                No 4G/5G mobile data pack required.
              </p>
              <p className="text-[11px] text-amber-800 dark:text-amber-300">
                Pulls hardware satellite GPS coordinates and drafts a pre-formatted emergency dispatch text to <strong>Toll-Free 108 / संजीवनी (SANJIVANI) Gateway</strong>.
              </p>
            </div>

            {/* Emergency Type Selection */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Emergency Type</label>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {[
                  { id: 'MEDICAL', label: 'Medical Illness', desc: 'Heart / Breathing / Pain' },
                  { id: 'ACCIDENT', label: 'Road Accident', desc: 'Crash / Severe Trauma' },
                  { id: 'NEONATAL', label: 'Pregnancy / Baby', desc: 'Delivery / Newborn NICU' },
                  { id: 'TRAUMA', label: 'Severe Injury', desc: 'Fracture / Burn' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setOfflineSmsType(item.id)}
                    className={`p-2.5 rounded-xl border text-left cursor-pointer transition ${
                      offlineSmsType === item.id
                        ? 'border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-300 font-bold'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                    }`}
                  >
                    <div>{item.label}</div>
                    <div className="text-[10px] text-slate-500 font-normal">{item.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Caller Name Input */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Caller / Patient Name (Optional)</label>
              <input
                type="text"
                placeholder="e.g. Ramesh Patil / Gram Panchayat"
                value={offlineName}
                onChange={(e) => setOfflineName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-xs outline-none focus:border-amber-500"
              />
            </div>

            {/* GPS Preview */}
            <div className="p-2.5 bg-slate-100 dark:bg-slate-950 rounded-xl flex justify-between items-center text-[11px] font-mono text-slate-600 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-rose-500" />
                Satellite GPS:
              </span>
              <span className="font-bold text-slate-900 dark:text-slate-200">
                {coords[0].toFixed(5)}, {coords[1].toFixed(5)}
              </span>
            </div>

            {/* Big Action Button */}
            <button
              type="button"
              onClick={() => {
                triggerOfflineSmsSos(offlineSmsType, offlineName);
                setShowOfflineModal(false);
              }}
              className="w-full py-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm tracking-wide shadow-lg shadow-amber-500/30 flex items-center justify-center gap-2 cursor-pointer transition active:scale-[0.98]"
            >
              <MessageSquare className="w-4 h-4" />
              <span>Send Offline SOS via Native SMS</span>
            </button>
          </div>
        </div>
      )}

    </div>
  );
};
