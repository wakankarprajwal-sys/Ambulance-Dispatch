import React, { useEffect, useState } from 'react';
import { api } from './api';
import { ThemeToggle } from './ThemeToggle';
import {
  Siren,
  Pause,
  Play,
  Route,
  MapPin,
  Activity,
  UserCheck,
  Lock,
  Eye,
  EyeOff,
  Radio,
  KeyRound,
  ChevronDown,
} from 'lucide-react';
import dispatchHero0 from './assets/dispatch-hero-0.jpg';
import dispatchHero1 from './assets/dispatch-hero-1.jpg';

const SCENES = [
  {
    image: dispatchHero0,
    title: 'Every second counts across the city grid.',
    desc: 'Coordinate 70+ ambulance units, trauma centers, Dijkstra optimal routing, and live Pune coverage heatmaps from one unified console.',
  },
  {
    image: dispatchHero1,
    title: 'Real-time command & automated triage.',
    desc: 'Monitor incoming emergency calls, track live driver GPS telemetry, lock hospital ER beds, and dispatch the closest capable unit instantly.',
  },
];

export const DispatcherAuthScreen: React.FC<{
  onSuccess: (auth: { token: string; user: any }) => void;
}> = ({ onSuccess }) => {
  const [username, setUsername] = useState('dispatch');
  const [password, setPassword] = useState('dispatch123');
  const [showPass, setShowPass] = useState(false);
  const [remember, setRemember] = useState(true);
  const [showDemo, setShowDemo] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [sceneIdx, setSceneIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('sanjivani_dispatch_id');
      if (saved) setUsername(saved);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      setSceneIdx((i) => (i + 1) % SCENES.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [paused]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.loginStaff({ username, password });
      if (res?.token) {
        try {
          if (remember) localStorage.setItem('sanjivani_dispatch_id', username);
          else localStorage.removeItem('sanjivani_dispatch_id');
        } catch {
          // ignore
        }
        onSuccess({ token: res.token, user: res });
      } else {
        setError('Invalid username or password');
      }
    } catch (err: any) {
      setError(err?.payload?.detail || err?.message || 'Unable to connect to backend server');
    } finally {
      setLoading(false);
    }
  };

  const scene = SCENES[sceneIdx];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#070a10] text-slate-900 dark:text-slate-100 antialiased">
      {/* Accent Stripe */}
      <div className="h-1 w-full bg-gradient-to-r from-rose-600 via-orange-500 to-sky-500" />

      {/* Login Header */}
      <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl border-b border-slate-200/80 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-[#E53935] to-rose-600 flex items-center justify-center text-white shadow-md shadow-rose-600/30">
            <Siren className="h-5 w-5" />
          </div>
          <div>
            <div className="font-extrabold text-lg tracking-tight leading-tight text-slate-900 dark:text-white">
              संजीवनी <span className="text-[#E53935]">SANJIVANI</span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
              Ambulance Dispatch CAD Console
            </div>
          </div>
        </div>
        <ThemeToggle variant="pill" />
      </header>

      {/* Split Screen Auth */}
      <div className="flex-1 flex flex-col lg:flex-row">
        {/* Left Ambient Showcase */}
        <section className="relative lg:w-[54%] xl:w-[58%] min-h-[300px] lg:min-h-[calc(100vh-4.25rem)] overflow-hidden bg-slate-950 text-white flex flex-col justify-between p-6 sm:p-10 select-none">
          <div className="absolute inset-0 z-0">
            {SCENES.map((s, idx) => (
              <img
                key={idx}
                src={s.image}
                alt="Dispatch command center"
                className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-1000 ${
                  idx === sceneIdx ? 'opacity-100 scale-105' : 'opacity-0 scale-100'
                }`}
                style={{ transitionProperty: 'opacity, transform', transitionDuration: idx === sceneIdx ? '1000ms, 7000ms' : '1000ms, 1000ms' }}
              />
            ))}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/60 to-slate-950/50" />
            <div className="absolute inset-0 bg-gradient-to-r from-slate-950/65 via-transparent to-slate-950/30" />
          </div>

          <div className="relative z-10 flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/20 backdrop-blur-md text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Live CAD Network Active
            </span>
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label="Pause or play ambient background"
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 backdrop-blur-md flex items-center justify-center transition cursor-pointer"
            >
              {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
          </div>

          <div className="relative z-10 max-w-xl mt-auto pt-10">
            <div className="text-xs font-mono uppercase tracking-[0.18em] text-red-400 font-semibold mb-2">
              Emergency Command · Route Optimization
            </div>
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight mb-3">
              {scene.title}
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed mb-6">
              {scene.desc}
            </p>
            <div className="flex flex-wrap gap-2 mb-5">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium bg-white/10 border border-white/15 backdrop-blur-md rounded-lg px-3 py-1.5">
                <Route className="w-3.5 h-3.5 text-red-400" /> Dijkstra Queue
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium bg-white/10 border border-white/15 backdrop-blur-md rounded-lg px-3 py-1.5">
                <MapPin className="w-3.5 h-3.5 text-emerald-400" /> Live Traffic Map
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium bg-white/10 border border-white/15 backdrop-blur-md rounded-lg px-3 py-1.5">
                <Activity className="w-3.5 h-3.5 text-sky-400" /> Real-time Telemetry
              </span>
            </div>
            <div className="flex items-center gap-2">
              {SCENES.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSceneIdx(idx)}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === sceneIdx ? 'w-8 bg-[#E53935]' : 'w-4 bg-white/30 hover:bg-white/60'
                  }`}
                  aria-label={`Show scene ${idx + 1}`}
                />
              ))}
            </div>
          </div>
        </section>

        {/* Right Sign-In Card */}
        <main className="flex-1 flex flex-col justify-center items-center px-5 sm:px-8 py-8">
          <div className="w-full max-w-[420px] bg-white dark:bg-slate-900 rounded-2xl shadow-xl shadow-slate-200/70 dark:shadow-black/40 border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8">
            <div className="flex items-center justify-between gap-3 mb-4">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-xs font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E53935] animate-pulse" />
                Dispatcher
              </span>
              <svg viewBox="0 0 120 26" className="w-24 h-6 text-rose-500" fill="none" aria-hidden="true">
                <path
                  d="M0 14 H28 L35 14 L41 4 L49 24 L56 9 L62 14 H120"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Dispatcher Sign-in
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">
              Fleet assignment, Dijkstra router queue, and live map command.
            </p>
            <div className="h-px bg-slate-200/80 dark:bg-slate-800 my-6" />

            {error && (
              <div className="mb-4 text-xs bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-200 p-3 rounded-xl font-medium">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                  Operator ID
                </label>
                <div className="relative">
                  <UserCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter operator ID (e.g. dispatch)"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-white font-mono text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-[#E53935] transition"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                  Passcode
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your passcode"
                    className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-white font-mono text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-[#E53935] transition"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((s) => !s)}
                    aria-label="Show or hide passcode"
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-0.5">
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-[#E53935] focus:ring-rose-500"
                  />
                  Remember Operator ID
                </label>
                <button
                  type="button"
                  onClick={() => { setUsername('dispatch'); setPassword('dispatch123'); }}
                  className="text-xs font-semibold text-[#E53935] dark:text-red-400 hover:underline cursor-pointer"
                >
                  Auto-fill Demo
                </button>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-rose-600 via-red-600 to-orange-500 hover:from-rose-500 hover:to-orange-400 text-white font-bold text-sm uppercase tracking-wider py-3 rounded-xl shadow-lg shadow-rose-500/30 transition active:scale-[0.99] disabled:opacity-60 cursor-pointer"
              >
                <Radio className="w-4 h-4" />
                <span>{loading ? 'Signing in...' : 'Open CAD Console'}</span>
              </button>
            </form>

            <div className="mt-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowDemo((d) => !d)}
                className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-slate-400" /> Demo access credentials
                </span>
                <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${showDemo ? 'rotate-180' : ''}`} />
              </button>
              {showDemo && (
                <div className="px-3.5 pb-3 pt-1 text-xs font-mono text-slate-600 dark:text-slate-300 border-t border-slate-200/70 dark:border-slate-700/70">
                  Operator: <strong className="text-slate-900 dark:text-white">dispatch</strong> · Pass:{' '}
                  <strong className="text-slate-900 dark:text-white">dispatch123</strong>
                </div>
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};
