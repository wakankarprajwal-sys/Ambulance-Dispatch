import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { api } from './api';
import { PatientPortal } from './PatientPortal';
import { DispatcherDashboard } from './DispatcherDashboard';
import { DriverPortal } from './DriverPortal';
import { LocationSharePage } from './LocationSharePage';
import { AlgorithmDocsModal } from './AlgorithmDocsModal';
import { Shield, Truck, User, BookOpen, Siren, Phone } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';

function MissionClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <time className="font-mono text-[11px] text-gray-300 tabular-nums" dateTime={now.toISOString()}>
      {now.toLocaleTimeString('en-IN', { hour12: false })}
    </time>
  );
}

export const App: React.FC = () => {
  const queryParams = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const urlMode = queryParams.get('mode') || queryParams.get('app');

  // If opening a secure location sharing SMS link, render dedicated recipient consent page
  if (urlMode === 'share-location' || queryParams.has('token')) {
    return <LocationSharePage />;
  }

  // On native Android app, default directly to dedicated patient SOS app
  const isDedicatedPatientApp = Capacitor.isNativePlatform() || urlMode === 'patient' || urlMode === 'sos' || urlMode === 'assistance';

  const [role, setRole] = useState<'patient' | 'dispatcher' | 'driver'>(() => {
    if (Capacitor.isNativePlatform()) return 'patient';
    if (urlMode === 'dispatcher' || urlMode === 'dispatch' || urlMode === 'cad') return 'dispatcher';
    if (urlMode === 'driver') return 'driver';
    return 'patient';
  });
  const [authData, setAuthData] = useState<{ token: string; user: any } | null>(null);
  const [showDocsModal, setShowDocsModal] = useState(false);

  const [username, setUsername] = useState('dispatch');
  const [password, setPassword] = useState('dispatch123');
  const [driverUser, setDriverUser] = useState('driver_rahul');
  const [driverPass, setDriverPass] = useState('driver123');
  const [loginError, setLoginError] = useState('');

  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const handleDispatcherLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    try {
      const res = await api.loginStaff({ username, password });
      if (res.token) {
        setAuthData({ token: res.token, user: res });
      } else {
        setLoginError('Invalid username or password');
      }
    } catch (err: any) {
      setLoginError(err.message || 'Unable to connect to C++ backend server');
    }
  };

  const handleDriverLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    try {
      const res = await api.loginDriver({ username: driverUser, password: driverPass });
      if (res.token) {
        setAuthData({ token: res.token, user: res });
      } else {
        setLoginError('Invalid driver username or password');
      }
    } catch (err: any) {
      setLoginError(err.message || 'Unable to connect to C++ backend server');
    }
  };

  const handleLogout = () => {
    setAuthData(null);
    setLoginError('');
  };

  return (
    <div className="flex-1 w-full min-h-screen bg-slate-50 dark:bg-[#070a10] text-slate-900 dark:text-slate-100 flex flex-col font-sans overflow-x-hidden transition-colors duration-200">
      <header className="sticky top-0 z-50 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0a0f19]/95 backdrop-blur-md px-4 sm:px-6 py-3 flex items-center justify-between shadow-xs transition-colors duration-200">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="h-10 w-10 rounded-2xl bg-gradient-to-tr from-[#E53935] to-rose-600 flex items-center justify-center text-white shadow-md shadow-rose-600/30">
              <Siren className="h-5 w-5 animate-pulse" />
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <span className="font-extrabold text-xl tracking-tight text-slate-900 dark:text-white">
                  {isDedicatedPatientApp ? 'Emergency Ambulance Assistance' : (
                    <>ResQ<span className="text-[#E53935]">Grid</span></>
                  )}
                </span>
                <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full font-bold bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                  {isDedicatedPatientApp ? 'Instant SOS 24/7' : 'Emergency Medical CAD'}
                </span>
              </div>
              <div className="hidden sm:flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                <span>PUNE DISPATCH GRID</span>
                <span>·</span>
                <span>NO LOGIN REQUIRED</span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="hidden lg:flex flex-col items-end pr-3 mr-1 border-r border-slate-200 dark:border-slate-800">
            <span className="text-[9px] uppercase tracking-wider text-slate-400 dark:text-slate-500 font-bold">Local time</span>
            <MissionClock />
          </div>

          <ThemeToggle variant="pill" />

          {!isDedicatedPatientApp && (
            <button
              onClick={() => setShowDocsModal(true)}
              className="touch-target-emergency h-9 px-3 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-1.5 transition"
            >
              <BookOpen className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span className="hidden sm:inline">Specs</span>
            </button>
          )}

          {/* Role switcher pill tabs (visible on standard view or toggleable) */}
          {!isDedicatedPatientApp ? (
            <div className="flex items-center bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 p-1 rounded-xl text-xs">
              <button
                onClick={() => {
                  setRole('patient');
                  setAuthData(null);
                }}
                className={`touch-target-emergency px-3 py-1.5 rounded-lg flex items-center gap-1.5 font-bold transition ${
                  role === 'patient'
                    ? 'bg-[#E53935] text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <User className="w-3.5 h-3.5" /> <span>Patient</span>
              </button>
              <button
                onClick={() => {
                  setRole('dispatcher');
                  setAuthData(null);
                }}
                className={`touch-target-emergency px-3 py-1.5 rounded-lg flex items-center gap-1.5 font-bold transition ${
                  role === 'dispatcher'
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Shield className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Dispatch CAD</span>
                <span className="sm:hidden">CAD</span>
              </button>
              <button
                onClick={() => {
                  setRole('driver');
                  setAuthData(null);
                }}
                className={`touch-target-emergency px-3 py-1.5 rounded-lg flex items-center gap-1.5 font-bold transition ${
                  role === 'driver'
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Truck className="w-3.5 h-3.5" /> <span>Driver</span>
              </button>
            </div>
          ) : (
            <a
              href="?mode=dispatch"
              className="text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 underline px-2 py-1"
            >
              Staff Portal
            </a>
          )}

          <a
            href="tel:108"
            className="hidden sm:flex touch-target-emergency items-center gap-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-900/60 px-3.5 py-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 transition shadow-xs"
          >
            <Phone className="h-3.5 w-3.5 text-[#E53935]" /> Call 108
          </a>
        </div>
      </header>

      {showDocsModal && <AlgorithmDocsModal onClose={() => setShowDocsModal(false)} />}

      {!isOnline && (
        <div className="bg-amber-500/20 border-b border-amber-500/40 text-amber-300 text-xs py-1.5 text-center font-mono">
          <span>● Device Offline — Showing Cached App Shell</span>
        </div>
      )}

      <main className="flex-1 w-full flex flex-col pb-16 md:pb-0">
        {role === 'patient' && <PatientPortal />}

        {role === 'dispatcher' &&
          (authData ? (
            <DispatcherDashboard token={authData.token} onLogout={handleLogout} user={authData.user} />
          ) : (
            <AuthScreen
              accent="red"
              kicker="Authorized CAD session"
              title="Dispatcher Sign-in"
              subtitle="Fleet assignment, Dijkstra router queue, and live map command."
              error={loginError}
              onSubmit={handleDispatcherLogin}
              fields={[
                { label: 'Operator ID', type: 'text', value: username, onChange: setUsername },
                { label: 'Passcode', type: 'password', value: password, onChange: setPassword },
              ]}
              submitLabel="Open CAD Console"
              hintLeft="dispatch"
              hintRight="dispatch123"
            />
          ))}

        {role === 'driver' &&
          (authData ? (
            <DriverPortal token={authData.token} onLogout={handleLogout} user={authData.user} />
          ) : (
            <AuthScreen
              accent="cyan"
              kicker="Mobile Data Terminal"
              title="Crew Sign-in"
              subtitle="Telemetry updates, mission cards, and road routing."
              error={loginError}
              onSubmit={handleDriverLogin}
              fields={[
                { label: 'Call sign / Driver ID', type: 'text', value: driverUser, onChange: setDriverUser },
                { label: 'Passcode', type: 'password', value: driverPass, onChange: setDriverPass },
              ]}
              submitLabel="Open MDT Terminal"
              hintLeft="driver_rahul"
              hintRight="driver123"
            />
          ))}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 md:hidden bg-white/95 dark:bg-[#0f172a]/95 backdrop-blur-lg border-t border-slate-200 dark:border-gray-800 flex items-center justify-around px-2 py-2 transition-colors duration-200">
        <button
          onClick={() => {
            setRole('patient');
            setAuthData(null);
          }}
          className={`flex-1 py-1 px-1 flex flex-col items-center justify-center gap-0.5 text-xs transition ${
            role === 'patient' ? 'text-rose-500 font-bold' : 'text-slate-500 dark:text-gray-400 hover:text-slate-900 dark:hover:text-gray-200'
          }`}
        >
          <User className="w-4 h-4" />
          <span className="text-[10px]">PATIENT</span>
        </button>

        <button
          onClick={() => {
            setRole('dispatcher');
            setAuthData(null);
          }}
          className={`flex-1 py-1 px-1 flex flex-col items-center justify-center gap-0.5 text-xs transition ${
            role === 'dispatcher' ? 'text-rose-500 font-bold' : 'text-slate-500 dark:text-gray-400 hover:text-slate-900 dark:hover:text-gray-200'
          }`}
        >
          <Shield className="w-4 h-4" />
          <span className="text-[10px]">DISPATCH</span>
        </button>

        <button
          onClick={() => {
            setRole('driver');
            setAuthData(null);
          }}
          className={`flex-1 py-1 px-1 flex flex-col items-center justify-center gap-0.5 text-xs transition ${
            role === 'driver' ? 'text-rose-500 font-bold' : 'text-slate-500 dark:text-gray-400 hover:text-slate-900 dark:hover:text-gray-200'
          }`}
        >
          <Truck className="w-4 h-4" />
          <span className="text-[10px]">DRIVER</span>
        </button>

        <button
          onClick={() => setShowDocsModal(true)}
          className="flex-1 py-1 px-1 flex flex-col items-center justify-center gap-0.5 text-xs text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-200"
        >
          <BookOpen className="w-4 h-4" />
          <span className="text-[10px]">SPECS</span>
        </button>
      </nav>
    </div>
  );
};

function AuthScreen({
  accent = 'red',
  kicker,
  title,
  subtitle,
  error,
  onSubmit,
  fields,
  submitLabel,
  hintLeft,
  hintRight,
}: {
  accent?: 'red' | 'cyan';
  kicker: string;
  title: string;
  subtitle: string;
  error: string;
  onSubmit: (e: React.FormEvent) => void;
  fields: Array<{ label: string; type: string; value: string; onChange: (v: string) => void }>;
  submitLabel: string;
  hintLeft: string;
  hintRight: string;
}) {
  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center p-6 bg-slate-50 dark:bg-[#070a10] transition-colors duration-200">
      <div className="max-w-md w-full bg-white dark:bg-[#0e1420] border border-slate-200 dark:border-slate-800 rounded-3xl p-8 shadow-xl space-y-6 transition-colors duration-200">
        <div className="border-b border-slate-200 dark:border-slate-800 pb-5">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 text-xs font-bold mb-3">
            <span className={`w-1.5 h-1.5 rounded-full ${accent === 'cyan' ? 'bg-teal-500' : 'bg-[#E53935]'} animate-ping`} />
            <span>{kicker}</span>
          </div>
          <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">{title}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">{subtitle}</p>
        </div>

        {error && (
          <div className="text-xs bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200 p-3 rounded-xl font-medium">
            {error}
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-4">
          {fields.map((field) => (
            <div key={field.label}>
              <label className="block text-xs uppercase tracking-wider text-slate-700 dark:text-slate-300 font-bold mb-1.5">
                {field.label}
              </label>
              <input
                type={field.type}
                value={field.value}
                onChange={(e) => field.onChange(e.target.value)}
                className="w-full h-12 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 font-mono transition"
                required
              />
            </div>
          ))}
          <button
            type="submit"
            className="w-full touch-target-emergency h-12 rounded-xl bg-[#E53935] hover:bg-[#D32F2F] text-white font-bold text-sm tracking-wide uppercase transition shadow-md shadow-rose-600/25 mt-2 cursor-pointer"
          >
            {submitLabel}
          </button>
          <div className="p-3 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl text-[11px] text-slate-500 dark:text-slate-400 font-mono flex justify-between">
            <span>
              Operator: <strong className="text-slate-800 dark:text-slate-200">{hintLeft}</strong>
            </span>
            <span>
              Pass: <strong className="text-slate-800 dark:text-slate-200">{hintRight}</strong>
            </span>
          </div>
        </form>
      </div>
    </div>
  );
}
