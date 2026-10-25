import React, { useEffect, useState } from 'react';
import { api } from './api';
import { PatientPortal } from './PatientPortal';
import { DispatcherDashboard } from './DispatcherDashboard';
import { DriverPortal } from './DriverPortal';
import { LocationSharePage } from './LocationSharePage';
import { Shield, Truck, Siren, Phone, LogOut } from 'lucide-react';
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

function detectActiveRoute(): 'share-location' | 'dispatcher' | 'driver' | 'patient' {
  if (typeof window === 'undefined') return 'patient';
  const query = new URLSearchParams(window.location.search);
  const mode = (query.get('mode') || query.get('app') || '').toLowerCase();
  const pathname = window.location.pathname.toLowerCase().replace(/^\/+|\/+$/g, '');

  if (pathname === 'share-location' || query.has('token') || mode === 'share-location') {
    return 'share-location';
  }
  if (
    pathname === 'dispatcher' ||
    pathname === 'dispatch' ||
    pathname === 'cad' ||
    mode === 'dispatcher' ||
    mode === 'dispatch' ||
    mode === 'cad'
  ) {
    return 'dispatcher';
  }
  if (
    pathname === 'driver' ||
    pathname === 'crew' ||
    pathname === 'mdt' ||
    mode === 'driver' ||
    mode === 'crew' ||
    mode === 'mdt'
  ) {
    return 'driver';
  }
  return 'patient';
}

export const App: React.FC = () => {
  const activeRoute = detectActiveRoute();

  // If opening a secure location sharing SMS link, render dedicated recipient consent page
  if (activeRoute === 'share-location') {
    return <LocationSharePage />;
  }

  const [authData, setAuthData] = useState<{ token: string; user: any } | null>(null);

  // Dispatcher credentials
  const [username, setUsername] = useState('dispatch');
  const [password, setPassword] = useState('dispatch123');

  // Driver credentials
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
      {/* Role-Specific Header */}
      <header className="sticky top-0 z-50 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0a0f19]/95 backdrop-blur-md px-4 sm:px-6 py-3 flex items-center justify-between shadow-xs transition-colors duration-200">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className={`h-10 w-10 rounded-2xl flex items-center justify-center text-white shadow-md ${
              activeRoute === 'dispatcher'
                ? 'bg-gradient-to-tr from-slate-900 to-slate-700 shadow-slate-900/30'
                : activeRoute === 'driver'
                ? 'bg-gradient-to-tr from-teal-600 to-emerald-600 shadow-teal-600/30'
                : 'bg-gradient-to-tr from-[#E53935] to-rose-600 shadow-rose-600/30'
            }`}>
              {activeRoute === 'dispatcher' ? (
                <Shield className="h-5 w-5 text-teal-400" />
              ) : activeRoute === 'driver' ? (
                <Truck className="h-5 w-5 text-white" />
              ) : (
                <Siren className="h-5 w-5 animate-pulse" />
              )}
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <span className="font-extrabold text-xl tracking-tight text-slate-900 dark:text-white">
                  {activeRoute === 'dispatcher' ? (
                    <>ResQ<span className="text-[#E53935]">Grid</span> CAD Console</>
                  ) : activeRoute === 'driver' ? (
                    <>ResQ<span className="text-teal-400">Grid</span> Crew MDT</>
                  ) : (
                    <>ResQ<span className="text-[#E53935]">Grid</span> Ambulance</>
                  )}
                </span>
                <span className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full font-bold border ${
                  activeRoute === 'dispatcher'
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                    : activeRoute === 'driver'
                    ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border-teal-200 dark:border-teal-800'
                    : 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                }`}>
                  {activeRoute === 'dispatcher'
                    ? 'Command & Dispatch'
                    : activeRoute === 'driver'
                    ? 'Unit Terminal'
                    : 'Instant SOS 24/7'}
                </span>
              </div>
              <div className="hidden sm:flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                {activeRoute === 'dispatcher' ? (
                  <span>CENTRAL DISPATCH AUTHORITY · AUTHORIZED CAD ACCESS</span>
                ) : activeRoute === 'driver' ? (
                  <span>AMBULANCE ONBOARD TELEMETRY · CREW ACCESS ONLY</span>
                ) : (
                  <span>EMERGENCY CITIZEN RESPONSE · NO LOGIN REQUIRED</span>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {activeRoute !== 'patient' && (
            <div className="hidden lg:flex flex-col items-end pr-3 mr-1 border-r border-slate-200 dark:border-slate-800">
              <span className="text-[9px] uppercase tracking-wider text-slate-400 dark:text-slate-500 font-bold">CAD Clock</span>
              <MissionClock />
            </div>
          )}

          <ThemeToggle variant="pill" />

          {/* Quick 108 Call for Patients */}
          {activeRoute === 'patient' && (
            <a
              href="tel:108"
              className="touch-target-emergency flex items-center gap-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-900/60 px-3.5 py-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 transition shadow-xs"
            >
              <Phone className="h-3.5 w-3.5 text-[#E53935]" /> Call 108
            </a>
          )}

          {/* Sign Out for Dispatcher / Driver if authenticated */}
          {authData && activeRoute !== 'patient' && (
            <button
              onClick={handleLogout}
              className="touch-target-emergency flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 transition cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="h-3.5 w-3.5 text-rose-500" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          )}
        </div>
      </header>

      {!isOnline && (
        <div className="bg-amber-500/20 border-b border-amber-500/40 text-amber-300 text-xs py-1.5 text-center font-mono">
          <span>● Device Offline — Showing Cached App Shell</span>
        </div>
      )}

      {/* Main Content Area: Strictly Dedicated to the Active Route */}
      <main className="flex-1 w-full flex flex-col">
        {activeRoute === 'patient' && <PatientPortal />}

        {activeRoute === 'dispatcher' &&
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

        {activeRoute === 'driver' &&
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
