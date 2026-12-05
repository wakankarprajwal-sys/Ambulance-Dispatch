import React, { useState, useEffect } from 'react';
import { api } from './api';
import {
  MapPin,
  Navigation,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  PhoneCall,
  Lock,
} from 'lucide-react';

export const LocationSharePage: React.FC = () => {
  const queryParams = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const token = queryParams.get('token') || '';

  const [loading, setLoading] = useState(true);
  const [validInfo, setValidInfo] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [isExpired, setIsExpired] = useState(false);

  // Sharing state
  const [locating, setLocating] = useState(false);
  const [successData, setSuccessData] = useState<any>(null);
  const [geoError, setGeoError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setError('No location authorization token was provided in this link.');
      setLoading(false);
      return;
    }

    const validateToken = async () => {
      try {
        const res = await api.validateLocationToken(token);
        if (res.valid || res.success) {
          setValidInfo(res);
          if (res.alreadySubmitted) {
            setSuccessData({ message: res.message || 'Location already submitted.' });
          }
        } else {
          setError(res.error || 'This location link is no longer valid.');
        }
      } catch (err: any) {
        if (err.status === 410 || (err.payload && err.payload.expired)) {
          setIsExpired(true);
          setError('This location request has expired (15-minute validity). Please ask the dispatcher to send a fresh SMS link.');
        } else {
          setError(err.message || 'Unable to validate location link. Please check your internet connection.');
        }
      } finally {
        setLoading(false);
      }
    };

    validateToken();
  }, [token]);

  const handleShareLocation = () => {
    if (locating) return;
    setGeoError(null);

    if (!navigator.geolocation) {
      setGeoError('Geolocation is not supported by your browser. Please open this link in Chrome or Safari.');
      return;
    }

    setLocating(true);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const accuracy = Math.round(pos.coords.accuracy || 0);

          const submitRes = await api.submitLocationConsent({
            token,
            latitude: lat,
            longitude: lng,
            accuracy,
          });

          setSuccessData({
            message: submitRes.message,
            coords: { lat, lng, accuracy },
          });
        } catch (err: any) {
          setGeoError(err.message || 'Failed to submit location to dispatch system.');
        } finally {
          setLocating(false);
        }
      },
      (err) => {
        setLocating(false);
        switch (err.code) {
          case err.PERMISSION_DENIED:
            setGeoError('Location permission was denied. Please allow location access in your browser settings to share your coordinates with emergency dispatch.');
            break;
          case err.POSITION_UNAVAILABLE:
            setGeoError('GPS position is currently unavailable. Please make sure location services / GPS are enabled on your phone.');
            break;
          case err.TIMEOUT:
            setGeoError('Location request timed out. Please tap "Share My Location" again.');
            break;
          default:
            setGeoError('An unknown error occurred while retrieving your location.');
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      }
    );
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col items-center justify-center p-4 sm:p-6 font-sans">
      <div className="max-w-md w-full bg-slate-800/90 border border-slate-700/80 rounded-3xl p-6 sm:p-8 shadow-2xl backdrop-blur-md">
        
        {/* Header Icon */}
        <div className="flex items-center justify-center mb-6">
          <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-500 shadow-inner">
            <MapPin className="w-8 h-8" />
          </div>
        </div>

        {/* Title */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold tracking-wide uppercase mb-2">
            <ShieldCheck className="w-3.5 h-3.5" /> Emergency Dispatch · Pune CAD
          </div>
          <h1 className="text-2xl font-black text-white tracking-tight">
            Share Your Location
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-2 leading-relaxed">
            The on-duty Emergency Ambulance Dispatcher is requesting your exact coordinates to navigate the nearest ambulance unit directly to you.
          </p>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="py-12 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-8 h-8 text-rose-500 animate-spin" />
            <p className="text-xs text-slate-400">Verifying secure authorization link...</p>
          </div>
        )}

        {/* Expired or Error State */}
        {!loading && (error || isExpired) && (
          <div className="p-4 bg-rose-950/40 border border-rose-800/60 rounded-2xl text-rose-200 text-xs sm:text-sm flex flex-col gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-400 flex-shrink-0 mt-0.5" />
              <div>
                <strong className="block text-rose-300 font-bold mb-1">
                  {isExpired ? 'Link Expired' : 'Unable to Proceed'}
                </strong>
                <p className="text-rose-200/90 leading-relaxed">{error}</p>
              </div>
            </div>
            <div className="pt-2 border-t border-rose-900/50 text-[11px] text-slate-400 flex items-center justify-between">
              <span>Immediate Emergency?</span>
              <a href="tel:108" className="inline-flex items-center gap-1 font-bold text-rose-400 underline">
                <PhoneCall className="w-3 h-3" /> Dial 108
              </a>
            </div>
          </div>
        )}

        {/* Success State */}
        {!loading && !error && successData && (
          <div className="py-6 flex flex-col items-center text-center">
            <div className="w-14 h-14 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mb-4">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h2 className="text-lg font-bold text-white mb-1">Location Delivered Safely</h2>
            <p className="text-xs text-slate-300 leading-relaxed max-w-xs mb-4">
              Your GPS coordinates have been received by the Pune CAD command center. Dispatchers and paramedic crews are tracking your pickup spot.
            </p>
            {successData.coords && (
              <div className="p-3 bg-slate-900/80 border border-slate-700/60 rounded-xl text-xs font-mono text-slate-400 w-full text-left">
                <div>Lat: {successData.coords.lat.toFixed(5)}</div>
                <div>Lng: {successData.coords.lng.toFixed(5)}</div>
                <div>Accuracy: ±{successData.coords.accuracy} meters</div>
              </div>
            )}
            <p className="text-[11px] text-slate-500 mt-4">
              You may safely close this browser window. Keep your phone line clear in case the ambulance driver calls.
            </p>
          </div>
        )}

        {/* Active Action State (Ready to share with consent) */}
        {!loading && !error && !successData && validInfo && (
          <div className="space-y-5">
            <div className="p-3.5 bg-slate-900/60 border border-slate-700/70 rounded-2xl text-xs space-y-2">
              <div className="flex items-center justify-between text-slate-400">
                <span className="flex items-center gap-1.5"><Lock className="w-3.5 h-3.5 text-teal-400" /> Security</span>
                <span className="text-teal-400 font-medium">Single-use encrypted link</span>
              </div>
              <div className="flex items-center justify-between text-slate-400">
                <span className="flex items-center gap-1.5"><Clock className="w-3.5 h-3.5 text-amber-400" /> Expiry</span>
                <span className="text-amber-400 font-medium">15 minutes</span>
              </div>
              {validInfo.emergencyId && (
                <div className="flex items-center justify-between text-slate-400">
                  <span>Incident Code</span>
                  <span className="font-mono text-white font-bold">{validInfo.emergencyId}</span>
                </div>
              )}
            </div>

            {geoError && (
              <div className="p-3 bg-rose-950/50 border border-rose-800 rounded-xl text-rose-200 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                <span>{geoError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleShareLocation}
              disabled={locating}
              className="w-full py-4 px-6 bg-rose-600 hover:bg-rose-500 active:scale-[0.98] text-white font-bold text-base rounded-2xl shadow-xl shadow-rose-600/30 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {locating ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Acquiring GPS Signal...</span>
                </>
              ) : (
                <>
                  <Navigation className="w-5 h-5" />
                  <span>Share My Location</span>
                </>
              )}
            </button>

            <p className="text-[11px] text-slate-400 text-center leading-normal">
              By tapping above, your browser will prompt for one-time location permission. Coordinates are shared strictly with verified emergency staff.
            </p>
          </div>
        )}

      </div>
    </div>
  );
};