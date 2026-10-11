import React, { useState, useEffect, useRef } from 'react';
import { api } from './api';
import { PuneMap } from './PuneMap';
import { searchPunePlaces, reverseGeocodePune } from './placesService';
import type { PlaceSuggestion } from './placesService';
import { isPointInPuneServiceArea, OUT_OF_SERVICE_MESSAGE } from './serviceArea';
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
  Search,
  Loader2,
  X,
  AlertTriangle,
  Move,
} from 'lucide-react';

export const PatientPortal: React.FC = () => {
  const [patientName, setPatientName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [address, setAddress] = useState('Shivajinagar, Central Pune');
  const [emergencyType, setEmergencyType] = useState('CARDIAC');
  const [severity, setSeverity] = useState('CRITICAL');
  const [location, setLocation] = useState<[number, number]>([18.5308, 73.8475]); // Shivajinagar default
  const [locationFromGPS, setLocationFromGPS] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [activeEmergencyId, setActiveEmergencyId] = useState<string | null>(null);
  const [trackingData, setTrackingData] = useState<any | null>(null);
  const [trackInputId, setTrackInputId] = useState('');

  // Search & Places Autocomplete state
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // GPS State
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  // Geographic validation state
  const [isLocationResolved, setIsLocationResolved] = useState(true);
  const [isInsideServiceArea, setIsInsideServiceArea] = useState(true);

  // Booking result/confirmation state
  const [bookingError, setBookingError] = useState<string | null>(null);

  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Validate current location whenever coordinates change
  useEffect(() => {
    const inside = isPointInPuneServiceArea(location[0], location[1]);
    setIsInsideServiceArea(inside);
  }, [location]);

  // Click outside listener for suggestions popup
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced search query handler
  useEffect(() => {
    if (!searchQuery || searchQuery.trim().length < 2) {
      setSuggestions([]);
      setSearchError(null);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      setSearchError(null);
      try {
        const results = await searchPunePlaces(searchQuery);
        setSuggestions(results);
        setShowSuggestions(true);
        if (results.length === 0) {
          setSearchError(`No Pune address or landmark found for "${searchQuery}". Try a nearby area or hospital name.`);
        }
      } catch (err) {
        setSearchError('Address search service is temporarily unavailable. You can click or drag directly on the map.');
      } finally {
        setIsSearching(false);
      }
    }, 280);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // GPS Detection Handler
  const requestGPS = () => {
    setGpsError(null);
    if (!('geolocation' in navigator)) {
      setGpsError('Geolocation is not supported by your browser. Please search your address or tap the map.');
      return;
    }

    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setLocation([lat, lng]);
        setLocationFromGPS(true);
        setIsLocationResolved(true);

        const inside = isPointInPuneServiceArea(lat, lng);
        setIsInsideServiceArea(inside);

        // Reverse geocode to human-readable address
        try {
          const geo = await reverseGeocodePune(lat, lng);
          setAddress(geo.address);
          setSearchQuery(geo.name);
        } catch {
          setAddress(`GPS Location (${lat.toFixed(5)}, ${lng.toFixed(5)})`);
        }

        if (!inside) {
          setGpsError(OUT_OF_SERVICE_MESSAGE);
        } else {
          setGpsError(null);
        }
        setGpsLoading(false);
      },
      (err) => {
        setGpsLoading(false);
        switch (err.code) {
          case err.PERMISSION_DENIED:
            setGpsError('GPS permission was denied. You can search your address or click directly on the Pune map.');
            break;
          case err.POSITION_UNAVAILABLE:
            setGpsError('Location signal unavailable. Please search for a nearby Pune landmark.');
            break;
          case err.TIMEOUT:
            setGpsError('GPS request timed out. Please try again or search your landmark.');
            break;
          default:
            setGpsError('Unable to detect location. Please use manual address search.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  // Place Suggestion Picked
  const handleSelectPlace = (place: PlaceSuggestion) => {
    setLocation([place.lat, place.lng]);
    setAddress(place.formattedAddress);
    setSearchQuery(place.name);
    setShowSuggestions(false);
    setLocationFromGPS(false);
    setIsLocationResolved(true);
    setSearchError(null);

    const inside = isPointInPuneServiceArea(place.lat, place.lng);
    setIsInsideServiceArea(inside);
  };

  // Map Click or Marker Drag Selection
  const handleMapLocationSelect = (lat: number, lng: number, resolvedAddr?: string) => {
    setLocation([lat, lng]);
    setLocationFromGPS(false);
    setIsLocationResolved(true);

    if (resolvedAddr) {
      setAddress(resolvedAddr);
      setSearchQuery('');
    } else {
      setAddress(`Selected Location (${lat.toFixed(5)}, ${lng.toFixed(5)})`);
    }

    const inside = isPointInPuneServiceArea(lat, lng);
    setIsInsideServiceArea(inside);
  };

  // SOS Emergency Booking Submission
  const handleSOS = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingError(null);

    // Front-end service area validation check
    if (!isInsideServiceArea) {
      setBookingError(OUT_OF_SERVICE_MESSAGE);
      return;
    }

    if (!isLocationResolved) {
      setBookingError('Please select and confirm a valid pickup location in Pune before requesting an ambulance.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.createEmergency({
        patientName: patientName.trim() || 'Emergency Patient',
        contactNumber: contactNumber.trim() || 'Not Provided',
        address,
        latitude: location[0],
        longitude: location[1],
        locationFromGPS,
        emergencyType,
        severity,
        additionalInfo: 'Emergency requested from patient UI (validated Pune boundary)',
        source: 'APP',
      });

      if (res.emergencyId) {
        setActiveEmergencyId(res.emergencyId);
        fetchTracking(res.emergencyId);
      } else if (res.error) {
        setBookingError(res.error);
      } else {
        setBookingError('Server returned unexpected response. Please try again.');
      }
    } catch (err: any) {
      setBookingError(
        'Failed to submit emergency request to backend server. Ensure backend is running on http://localhost:8080.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const fetchTracking = async (id: string) => {
    try {
      const res = await api.trackEmergency(id);
      setTrackingData(res);
    } catch (err) {
      console.error('Failed to fetch tracking data', err);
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
            <span className="font-bold text-amber-300 block text-sm">
              Pune Operational Emergency Dispatch Prototype
            </span>
            <span className="text-slate-400">
              C++ Dijkstra shortest-path engine active for PMC, PCMC, and suburban Pune. For real emergencies in India, dial <strong className="text-white">112</strong>.
            </span>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-2 bg-rose-500/10 border border-rose-500/30 px-3.5 py-2 rounded-xl text-xs">
          <PhoneCall className="w-4 h-4 text-rose-400 animate-pulse" />
          <div>
            <span className="text-[10px] text-rose-400 font-bold block">HELPLINE SIMULATOR</span>
            <span className="font-mono font-bold text-white">+91-XXXX-XXXXXX</span>
          </div>
        </div>
      </div>

      {/* Active Incident Tracking Screen (Confirmed Booking) */}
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
                  BOOKING CONFIRMED &bull; C++ EMS DISPATCH ACTIVE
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
                {trackingData?.ambulance_code
                  ? `${trackingData.ambulance_code} (${trackingData.ambulance_type || 'ALS'})`
                  : 'Evaluating Nearest Unit...'}
              </strong>
              <span className="text-slate-400 text-[11px]">
                {trackingData?.ambulance_code ? 'Driver on duty' : 'Evaluating Pune graph nodes'}
              </span>
            </div>

            <div className="glass-card p-4 rounded-2xl border border-white/5 space-y-1">
              <span className="text-slate-400 font-medium block">TRIAGE SEVERITY & TYPE</span>
              <strong className="text-base text-rose-400 block">
                {trackingData?.severity || severity} &bull; {trackingData?.emergency_type || emergencyType}
              </strong>
              <span className="text-slate-400 text-[11px]">Priority Queue weight assigned in C++</span>
            </div>

            <div className="glass-card p-4 rounded-2xl border border-white/5 space-y-1">
              <span className="text-slate-400 font-medium block">CONFIRMED PICKUP ADDRESS</span>
              <strong className="text-base text-white block truncate">
                {trackingData?.address || address}
              </strong>
              <span className="text-slate-400 text-[11px]">
                Coordinates: {location[0].toFixed(4)}, {location[1].toFixed(4)}
              </span>
            </div>
          </div>

          {/* Lifecycle Progress Timeline */}
          <div className="glass-card p-4 rounded-2xl border border-white/5 space-y-3">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Trip Lifecycle & Real-Time Status
            </span>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
              {[
                { key: 'PENDING', label: '1. Incident Received' },
                { key: 'ASSIGNED', label: '2. Unit Assigned' },
                { key: 'EN_ROUTE', label: '3. En Route to Patient' },
                { key: 'COMPLETED', label: '4. Hospital Reached' },
              ].map((step, idx) => {
                const isCurrent = (trackingData?.status || 'PENDING') === step.key;
                const isPast =
                  ['COMPLETED'].includes(trackingData?.status || '') ||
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
                <MapPin className="w-4 h-4 text-rose-500" /> Confirmed Pickup Location & Dispatched Unit
              </span>
              <span className="text-slate-400 text-[11px]">
                {location[0].toFixed(4)}, {location[1].toFixed(4)}
              </span>
            </div>

            <div className="h-72 rounded-2xl overflow-hidden border border-white/10 shadow-inner">
              <PuneMap
                center={location}
                selectedLocation={location}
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
                isDraggableMarker={false}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              onClick={() => fetchTracking(activeEmergencyId)}
              className="px-5 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-rose-600/30 flex items-center gap-2 cursor-pointer"
            >
              <Clock className="w-4 h-4" /> Refresh Status from C++ Backend
            </button>
            <button
              onClick={() => {
                setActiveEmergencyId(null);
              }}
              className="text-slate-400 hover:text-white text-xs font-medium px-3 py-2 transition cursor-pointer"
            >
              Submit Another Emergency Request
            </button>
          </div>
        </div>
      )}

      {/* Main Request Form & Map Booking Flow */}
      {!activeEmergencyId && (
        <div className="space-y-6">
          {/* Top Quick Search & Location Bar */}
          <div className="glass-panel p-5 rounded-3xl border border-white/10 shadow-2xl space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h1 className="text-xl md:text-2xl font-black text-white flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-rose-500 animate-pulse" />
                  Instant Pune Emergency Booking
                </h1>
                <p className="text-xs text-slate-400">
                  Search landmark, detect GPS, or drag the map pin. No login required.
                </p>
              </div>

              {/* Detect My Location Action Button */}
              <button
                type="button"
                onClick={requestGPS}
                disabled={gpsLoading}
                className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 active:scale-95 text-rose-400 hover:text-rose-300 rounded-xl text-xs font-bold border border-rose-500/30 transition flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-slate-900/50"
              >
                {gpsLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-rose-400" />
                ) : (
                  <Navigation className="w-4 h-4" />
                )}
                <span>{gpsLoading ? 'Detecting GPS...' : 'Detect My Location'}</span>
              </button>
            </div>

            {/* Places Autocomplete Input */}
            <div className="relative" ref={searchContainerRef}>
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search Pune address, hospital, landmark, society, or IT park (e.g. KEM Hospital, Deccan, Wakad)..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onFocus={() => {
                    if (suggestions.length > 0) setShowSuggestions(true);
                  }}
                  className="w-full glass-card border border-white/20 rounded-2xl pl-10 pr-10 py-3.5 text-xs text-white placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-rose-500 transition shadow-inner"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSuggestions([]);
                      setShowSuggestions(false);
                      setSearchError(null);
                    }}
                    className="absolute right-3.5 text-slate-400 hover:text-white p-1"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Suggestions Dropdown */}
              {showSuggestions && suggestions.length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-2 bg-slate-900/95 backdrop-blur-xl border border-white/20 rounded-2xl shadow-2xl z-[1500] max-h-72 overflow-y-auto divide-y divide-white/5 animate-in fade-in slide-in-from-top-2 duration-200">
                  {suggestions.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectPlace(item)}
                      className="w-full p-3.5 text-left hover:bg-white/10 transition flex items-start gap-3 text-xs group cursor-pointer"
                    >
                      <MapPin
                        className={`w-4 h-4 flex-shrink-0 mt-0.5 ${
                          item.isInsideServiceArea ? 'text-rose-400' : 'text-slate-500'
                        }`}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-white group-hover:text-rose-300 flex items-center gap-2 truncate">
                          <span>{item.name}</span>
                          {!item.isInsideServiceArea && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-rose-500/20 text-rose-400 border border-rose-500/30">
                              Outside Pune Boundary
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {item.formattedAddress}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* Search Loading Indicator */}
              {isSearching && (
                <div className="absolute right-12 top-3.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-400" />
                  <span>Searching...</span>
                </div>
              )}
            </div>

            {/* Error notifications */}
            {searchError && (
              <div className="bg-amber-500/10 border border-amber-500/30 text-amber-300 p-3 rounded-xl text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0" />
                <span>{searchError}</span>
              </div>
            )}

            {gpsError && (
              <div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 p-3 rounded-xl text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
                <span>{gpsError}</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Interactive Map & Pickup Resolution (7 Cols) */}
            <div className="lg:col-span-7 space-y-4">
              <div className="glass-panel p-4 rounded-3xl border border-white/10 shadow-2xl space-y-3">
                <div className="flex justify-between items-center text-xs px-1">
                  <span className="font-bold text-slate-200 flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-rose-500" /> Interactive Pickup Map (Pune)
                  </span>
                  <span className="text-slate-400 text-[11px] flex items-center gap-1">
                    <Move className="w-3 h-3" /> Drag marker or click anywhere
                  </span>
                </div>

                <div className="h-[430px] rounded-2xl overflow-hidden">
                  <PuneMap
                    center={location}
                    selectedLocation={location}
                    onLocationSelect={handleMapLocationSelect}
                    height="100%"
                    zoom={13}
                    isDraggableMarker={true}
                    showServiceBoundary={true}
                  />
                </div>
              </div>

              {/* Resolved Address Details Card */}
              <div
                className={`glass-panel p-4 rounded-2xl border transition-all ${
                  isInsideServiceArea
                    ? 'border-emerald-500/40 bg-emerald-500/5'
                    : 'border-rose-500/60 bg-rose-500/10'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
                        RESOLVED PICKUP ADDRESS
                      </span>
                      <span
                        className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${
                          isInsideServiceArea
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                        }`}
                      >
                        {isInsideServiceArea ? '✓ Service Area Validated' : '✕ Outside Pune Area'}
                      </span>
                    </div>

                    <p className="text-sm font-bold text-white leading-snug">{address}</p>

                    <div className="flex items-center gap-3 text-[11px] font-mono text-slate-400 pt-0.5">
                      <span>Lat: {location[0].toFixed(5)}</span>
                      <span>Lng: {location[1].toFixed(5)}</span>
                      {locationFromGPS && (
                        <span className="text-emerald-400 font-sans font-bold flex items-center gap-1">
                          <Navigation className="w-3 h-3" /> GPS Verified
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {!isInsideServiceArea && (
                  <div className="mt-3 p-2.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-xs text-rose-300 font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    <span>{OUT_OF_SERVICE_MESSAGE}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Emergency Booking Form (5 Cols) */}
            <div className="lg:col-span-5">
              <form
                onSubmit={handleSOS}
                className="glass-panel p-6 rounded-3xl border border-white/10 shadow-2xl space-y-5"
              >
                <div>
                  <div className="flex items-center gap-2 text-rose-400 font-bold text-xs uppercase tracking-wider mb-1">
                    <Sparkles className="w-4 h-4" /> Emergency Triage & Dispatch
                  </div>
                  <h2 className="text-xl font-black text-white">Select Emergency Category</h2>
                  <p className="text-xs text-slate-400">Directly feeds C++ Priority Queue for immediate ambulance assignment.</p>
                </div>

                {/* Category Picker */}
                <div className="grid grid-cols-2 gap-2">
                  {emergencyCategories.map((cat) => {
                    const Icon = cat.icon;
                    const isSelected = emergencyType === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setEmergencyType(cat.id)}
                        className={`p-3 rounded-2xl border text-left transition relative overflow-hidden flex flex-col justify-between h-20 cursor-pointer ${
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
                        className={`py-2 rounded-xl text-xs font-bold border transition text-center cursor-pointer ${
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

                {/* Patient Information Fields (Minimal for Emergency) */}
                <div className="space-y-3 pt-1">
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block mb-1">
                      Patient Name <span className="text-slate-500 font-normal">(Optional)</span>
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Ramesh Patil"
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
                      Pickup Landmark / Gate
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Near Main Gate / Building A"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full glass-card border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-hidden focus:ring-2 focus:ring-rose-500"
                    />
                  </div>
                </div>

                {/* Booking Error Banner */}
                {bookingError && (
                  <div className="bg-rose-500/20 border border-rose-500/40 text-rose-300 p-3 rounded-xl text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                    <span>{bookingError}</span>
                  </div>
                )}

                {/* Big Red SOS Action Button */}
                <button
                  type="submit"
                  disabled={submitting || !isInsideServiceArea}
                  className={`w-full py-4 px-6 rounded-2xl font-black text-sm uppercase tracking-wider text-white transition-all flex items-center justify-center gap-3 cursor-pointer shadow-2xl ${
                    !isInsideServiceArea
                      ? 'bg-slate-800 text-slate-500 border border-white/10 cursor-not-allowed opacity-60'
                      : 'bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 shadow-rose-600/50 sos-glow'
                  }`}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span>DISPATCHING AMBULANCE...</span>
                    </>
                  ) : !isInsideServiceArea ? (
                    <>
                      <AlertTriangle className="w-5 h-5 text-amber-400" />
                      <span>OUTSIDE PUNE SERVICE AREA</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="w-5 h-5 animate-pulse" />
                      <span>REQUEST EMERGENCY AMBULANCE</span>
                      <ArrowRight className="w-5 h-5" />
                    </>
                  )}
                </button>
              </form>

              {/* Existing Incident Tracker Card */}
              <div className="mt-4 glass-card p-4 rounded-2xl border border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
                <div>
                  <span className="font-bold text-white block">Track Existing Emergency Request</span>
                  <span className="text-slate-400 text-[11px]">
                    Enter your reference number (e.g. EMG-20261012-0001)
                  </span>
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
                    className="bg-slate-800 hover:bg-slate-700 text-white font-bold px-4 py-2 rounded-xl transition cursor-pointer"
                  >
                    Track
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
