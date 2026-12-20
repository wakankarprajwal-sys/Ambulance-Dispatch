import React, { useEffect, useState } from 'react';
import { api } from './api';
import { PatientPortal } from './PatientPortal';
import { DispatcherDashboard } from './DispatcherDashboard';
import { DriverPortal } from './DriverPortal';
import { HospitalPortal } from './HospitalPortal';
import { LocationSharePage } from './LocationSharePage';
import { Shield, Truck, Siren, Building2, LogOut } from 'lucide-react';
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

function detectActiveRoute(): 'share-location' | 'dispatcher' | 'driver' | 'hospital' | 'patient' {
  if (typeof window === 'undefined') return 'patient';

  // When running inside the Capacitor native Android Driver app, always open driver portal
  const _cap = (window as any).Capacitor;
  if (_cap && _cap.isNativePlatform && _cap.isNativePlatform()) { return 'driver'; }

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
  if (
    pathname === 'hospital' ||
    pathname === 'hospitals' ||
    pathname === 'er' ||
    mode === 'hospital' ||
    mode === 'er'
  ) {
    return 'hospital';
  }
  return 'patient';
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; errorMsg: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMsg: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, errorMsg: error?.message || 'Unexpected UI error' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#070a10] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-rose-500/40 bg-[#0e1420] p-6 text-center space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-400 flex items-center justify-center mx-auto">
              <Siren className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-white">संजीवनी (SANJIVANI) — Display Recovery</h2>
            <p className="text-xs text-slate-400 font-mono break-words">{this.state.errorMsg}</p>
            <div className="flex gap-2 justify-center pt-2">
              <button
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer transition"
              >
                Reload View
              </button>
              <button
                onClick={() => { window.location.href = '/'; }}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 cursor-pointer transition"
              >
                Patient SOS Home
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export const App: React.FC = () => {
  const [activeRoute, setActiveRoute] = useState<'share-location' | 'dispatcher' | 'driver' | 'hospital' | 'patient'>(() =>
    detectActiveRoute()
  );

  const [patientAuth, setPatientAuth] = useState<{ token: string; user: any } | null>(() => {
    try {
      const saved = localStorage.getItem('sanjivani_patient_auth');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const handlePatientLoginSuccess = (auth: { token: string; user: any }) => {
    setPatientAuth(auth);
    try {
      localStorage.setItem('sanjivani_patient_auth', JSON.stringify(auth));
    } catch {
      // ignore storage errors
    }
  };

  const handlePatientLogout = () => {
    setPatientAuth(null);
    try {
      localStorage.removeItem('sanjivani_patient_auth');
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    const onPopState = () => setActiveRoute(detectActiveRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToRoute = (route: 'patient' | 'dispatcher' | 'driver' | 'hospital') => {
    const targetPath = route === 'patient' ? '/' : `/${route}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setActiveRoute(route);
  };

  // If opening a secure location sharing SMS link, render dedicated recipient consent page
  if (activeRoute === 'share-location') {
    return (
      <AppErrorBoundary>
        <LocationSharePage />
      </AppErrorBoundary>
    );
  }

  // If opening Patient portal, require patient sign-in to prevent SOS abuse
  if (activeRoute === 'patient') {
    return (
      <AppErrorBoundary>
        {patientAuth ? (
          <PatientPortal
            token={patientAuth.token}
            patientUser={patientAuth.user}
            onPatientLogout={handlePatientLogout}
            onNavigateRoute={navigateToRoute}
          />
        ) : (
          <PatientAuthScreen
            onSuccess={handlePatientLoginSuccess}
            onNavigateRoute={navigateToRoute}
          />
        )}
      </AppErrorBoundary>
    );
  }

  const [hospitalAuth, setHospitalAuth] = useState<{ token: string; user: any } | null>(() => {
    try {
      const saved = localStorage.getItem('sanjivani_hospital_auth');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const handleHospitalLoginSuccess = (auth: { token: string; user: any }) => {
    setHospitalAuth(auth);
    try {
      localStorage.setItem('sanjivani_hospital_auth', JSON.stringify(auth));
    } catch {
      // ignore
    }
  };

  const handleHospitalLogout = () => {
    setHospitalAuth(null);
    try {
      localStorage.removeItem('sanjivani_hospital_auth');
    } catch {
      // ignore
    }
  };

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
    <AppErrorBoundary>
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
                : activeRoute === 'hospital'
                ? 'bg-gradient-to-tr from-emerald-600 to-teal-500 shadow-emerald-600/30'
                : 'bg-gradient-to-tr from-[#E53935] to-rose-600 shadow-rose-600/30'
            }`}>
              {activeRoute === 'dispatcher' ? (
                <Shield className="h-5 w-5 text-teal-400" />
              ) : activeRoute === 'driver' ? (
                <Truck className="h-5 w-5 text-white" />
              ) : activeRoute === 'hospital' ? (
                <Building2 className="h-5 w-5 text-white" />
              ) : (
                <Siren className="h-5 w-5 animate-pulse" />
              )}
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <span className="font-extrabold text-xl tracking-tight text-slate-900 dark:text-white">
                  संजीवनी{' '}
                  <span className={activeRoute === 'driver' ? 'text-teal-400' : 'text-[#E53935]'}>
                    SANJIVANI
                  </span>
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Quick Portal Switcher */}
          <nav className="hidden md:inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-0.5 text-xs font-semibold">
            {(['patient', 'dispatcher', 'driver', 'hospital'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => navigateToRoute(r)}
                className={`px-2.5 py-1 rounded-lg capitalize transition cursor-pointer ${
                  activeRoute === r
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {r === 'patient' ? 'Patient SOS' : r === 'dispatcher' ? 'Dispatcher' : r === 'driver' ? 'Driver' : 'Hospital'}
              </button>
            ))}
          </nav>

          <div className="hidden lg:flex flex-col items-end pr-3 mr-1 border-r border-slate-200 dark:border-slate-800">
            <span className="text-[9px] uppercase tracking-wider text-slate-400 dark:text-slate-500 font-bold">CAD Clock</span>
            <MissionClock />
          </div>

          <ThemeToggle variant="pill" />

          {/* Sign Out for Dispatcher / Driver / Hospital if authenticated */}
          {(authData || (activeRoute === 'hospital' && hospitalAuth)) && (
            <button
              onClick={activeRoute === 'hospital' ? handleHospitalLogout : handleLogout}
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
        {activeRoute === 'dispatcher' &&
          (authData ? (
            <DispatcherDashboard token={authData.token} onLogout={handleLogout} user={authData.user} />
          ) : (
            <AuthScreen
              accent="red"
              kicker="Dispatcher"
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
        {activeRoute === 'hospital' &&
          (hospitalAuth ? (
            <HospitalPortal token={hospitalAuth.token} onLogout={handleHospitalLogout} user={hospitalAuth.user} />
          ) : (
            <HospitalAuthScreen onSuccess={handleHospitalLoginSuccess} />
          ))}
      </main>
      </div>
    </AppErrorBoundary>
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

function HospitalAuthScreen({
  onSuccess,
}: {
  onSuccess: (auth: { token: string; user: any }) => void;
}) {
  const [directory, setDirectory] = useState<Array<{ id: number; hospital_id: string; name: string; username: string }>>([]);
  const [username, setUsername] = useState('hosp_h01');
  const [password, setPassword] = useState('hospital123');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.getHospitalDirectory()
      .then((list: any) => {
        if (Array.isArray(list) && list.length > 0) {
          setDirectory(list);
          setUsername(list[0].username);
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.loginHospital({ username, password });
      if (res?.token) {
        onSuccess({ token: res.token, user: res });
      } else {
        setError('Invalid hospital ID or password');
      }
    } catch (err: any) {
      setError(err?.payload?.detail || err?.message || 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center p-6 bg-slate-50 dark:bg-[#050811] transition-colors duration-200">
      <div className="max-w-md w-full steel-frame p-8 space-y-6">
        <div className="border-b border-slate-200 dark:border-slate-800 pb-5">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-600 dark:text-emerald-300 text-xs font-bold mb-3">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
            <span>Hospital ER Command</span>
          </div>
          <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">Hospital Sign-in</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
            Monitor incoming ambulances &amp; live ETAs, update bed availability, or divert requests when ER is full.
          </p>
        </div>

        {error && (
          <div className="text-xs bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200 p-3 rounded-xl font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {directory.length > 0 && (
            <div>
              <label className="block text-xs uppercase tracking-wider text-slate-700 dark:text-slate-300 font-bold mb-1.5">
                Select Hospital
              </label>
              <select
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="ops-input h-12"
              >
                {directory.map((h) => (
                  <option key={h.id} value={h.username}>
                    {h.name} ({h.hospital_id})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs uppercase tracking-wider text-slate-700 dark:text-slate-300 font-bold mb-1.5">
              Hospital Login ID
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="ops-input h-12 font-mono"
              required
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-slate-700 dark:text-slate-300 font-bold mb-1.5">
              Passcode
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="ops-input h-12 font-mono"
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full touch-target-emergency h-12 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-sm tracking-wide uppercase transition shadow-md shadow-emerald-600/25 mt-2 cursor-pointer"
          >
            {loading ? 'Signing in...' : 'Open ER Command Portal'}
          </button>

          <div className="p-3 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl text-[11px] text-slate-500 dark:text-slate-400 font-mono flex justify-between">
            <span>
              ID: <strong className="text-slate-800 dark:text-slate-200">{username}</strong>
            </span>
            <span>
              Pass: <strong className="text-slate-800 dark:text-slate-200">hospital123</strong>
            </span>
          </div>
        </form>
      </div>
    </div>
  );
}

function PatientAuthScreen({
  onSuccess,
  onNavigateRoute,
}: {
  onSuccess: (auth: { token: string; user: any }) => void;
  onNavigateRoute: (route: 'patient' | 'dispatcher' | 'driver' | 'hospital') => void;
}) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [phone, setPhone] = useState('9876543210');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('patient123');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.loginPatient({ phone, password })
          : await api.registerPatient({ phone, full_name: fullName, password });
      if (res?.token) {
        onSuccess({ token: res.token, user: res });
      } else {
        setError(res?.message || 'Authentication failed');
      }
    } catch (err: any) {
      setError(err?.payload?.detail || err?.message || 'Unable to authenticate');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#070a10] text-slate-900 dark:text-slate-100 flex flex-col transition-colors duration-200">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0a0f19]/95 backdrop-blur-md px-4 sm:px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5 font-extrabold text-xl tracking-tight text-slate-900 dark:text-white">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-[#E53935] to-rose-600 flex items-center justify-center text-white shadow-md shadow-rose-600/30">
            <Siren className="h-5 w-5 animate-pulse" />
          </div>
          <span>
            संजीवनी <span className="text-xs font-bold tracking-widest text-[#E53935] ml-1">SANJIVANI</span>
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <nav className="hidden md:inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-0.5 text-xs font-semibold">
            {(['patient', 'dispatcher', 'driver', 'hospital'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onNavigateRoute(r)}
                className={`px-2.5 py-1 rounded-lg capitalize transition cursor-pointer ${
                  r === 'patient'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {r === 'patient' ? 'Patient SOS' : r === 'dispatcher' ? 'Dispatcher' : r === 'driver' ? 'Driver' : 'Hospital'}
              </button>
            ))}
          </nav>
          <ThemeToggle variant="pill" />
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-[#0e1420] border border-slate-200 dark:border-slate-800 rounded-3xl p-8 shadow-xl space-y-6">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-5">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 text-xs font-bold mb-3">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E53935] animate-ping" />
              <span>Verified Citizen Access</span>
            </div>
            <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              {mode === 'login' ? 'Patient Sign-in' : 'Create Patient Account'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
              Sign in with your verified mobile number to prevent false SOS alerts and enable live ambulance tracking.
            </p>
          </div>

          <div className="grid grid-cols-2 rounded-xl bg-slate-100 dark:bg-slate-900 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(''); }}
              className={`py-2 rounded-lg transition cursor-pointer ${
                mode === 'login'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
                if (phone === '9876543210') setPhone('');
                if (password === 'patient123') setPassword('');
              }}
              className={`py-2 rounded-lg transition cursor-pointer ${
                mode === 'register'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Register
            </button>
          </div>

          {error && (
            <div className="text-xs bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200 p-3 rounded-xl font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs uppercase tracking-wider text-slate-700 dark:text-slate-300 font-bold mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Aarav Sharma"
                  className="w-full h-12 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 transition"
                  required
                />
              </div>
            )}

            <div>
              <label className="block text-xs uppercase tracking-wider text-slate-700 dark:text-slate-300 font-bold mb-1.5">
                Mobile Number
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile number"
                className="w-full h-12 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 font-mono transition"
                required
              />
            </div>

            <div>
              <label className="block text-xs uppercase tracking-wider text-slate-700 dark:text-slate-300 font-bold mb-1.5">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'Minimum 6 characters' : 'Enter password'}
                className="w-full h-12 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 font-mono transition"
                required
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full touch-target-emergency h-12 rounded-xl bg-[#E53935] hover:bg-[#D32F2F] disabled:opacity-60 text-white font-bold text-sm tracking-wide uppercase transition shadow-md shadow-rose-600/25 mt-2 cursor-pointer"
            >
              {loading ? 'Please wait...' : mode === 'login' ? 'Access Patient SOS' : 'Register & Continue'}
            </button>

            {mode === 'login' && (
              <div className="p-3 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl text-[11px] text-slate-500 dark:text-slate-400 font-mono flex justify-between">
                <span>
                  Demo Mobile: <strong className="text-slate-800 dark:text-slate-200">9876543210</strong>
                </span>
                <span>
                  Pass: <strong className="text-slate-800 dark:text-slate-200">patient123</strong>
                </span>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
