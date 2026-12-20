import React, { useEffect, useState } from 'react';
import { api } from './api';
import {
  HeartPulse,
  ShieldCheck,
  Pause,
  Play,
  Eye,
  EyeOff,
  Building2,
  Ambulance,
  BedDouble,
  Clock,
  Lock,
} from 'lucide-react';
import hero0 from './assets/hospital-hero-0.jpg';
import hero1 from './assets/hospital-hero-1.jpg';
import hero2 from './assets/hospital-hero-2.jpg';

const CHAPTERS = [
  {
    id: 0,
    tag: 'Chapter 1 of 3 · Live Dispatch Sync',
    title: 'Incoming ambulances, visible before arrival.',
    desc: 'Track real-time ETAs, patient severity, and assigned crew details the moment an emergency is dispatched to your hospital.',
    image: hero0,
    label: 'ER Arrival Command',
    sub: 'Live ETA & severity alerts',
    kbClass: 'scale-105',
  },
  {
    id: 1,
    tag: 'Chapter 2 of 3 · Bed Management',
    title: 'Instant ICU & Emergency bed control.',
    desc: 'Update available beds with one tap. Changes sync immediately to Sanjivani Dispatch and automated hospital recommendation.',
    image: hero1,
    label: 'Real-Time Bed Board',
    sub: 'ICU, ER & trauma capacity',
    kbClass: 'scale-105',
  },
  {
    id: 2,
    tag: 'Chapter 3 of 3 · Smart Diversion',
    title: 'Zero bottlenecks when capacity is full.',
    desc: 'Acknowledge ready ER bays or decline incoming requests immediately so dispatchers reroute ambulances to the nearest open facility.',
    image: hero2,
    label: 'One-Tap Diversion',
    sub: 'Protect critical response time',
    kbClass: 'scale-105',
  },
];

const SLIDE_DURATION_MS = 6500;

export const HospitalAuthScreen: React.FC<{
  onSuccess: (auth: { token: string; user: any }) => void;
}> = ({ onSuccess }) => {
  const [directory, setDirectory] = useState<Array<{ id: number; hospital_id: string; name: string; username: string }>>([]);
  const [username, setUsername] = useState('hosp_h01');
  const [password, setPassword] = useState('hospital123');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Hero carousel state
  const [activeSlide, setActiveSlide] = useState(0);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);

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

  useEffect(() => {
    if (paused) return;
    const stepMs = 100;
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + (stepMs / SLIDE_DURATION_MS) * 100;
        if (next >= 100) {
          setActiveSlide((s) => (s + 1) % CHAPTERS.length);
          return 0;
        }
        return next;
      });
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [paused]);

  const handleSelectSlide = (idx: number) => {
    setActiveSlide(idx);
    setProgress(0);
  };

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

  const chapter = CHAPTERS[activeSlide];

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 text-slate-900 antialiased">
      {/* LEFT PANEL: Ambient Hospital Hero Reel */}
      <section className="relative lg:w-[56%] xl:w-[60%] min-h-[440px] lg:min-h-screen flex flex-col justify-between overflow-hidden bg-[#042f2e] text-white select-none">
        {/* Background Slides */}
        <div className="absolute inset-0 z-0">
          {CHAPTERS.map((ch, idx) => (
            <img
              key={ch.id}
              src={ch.image}
              alt={ch.label}
              className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-1000 ${
                idx === activeSlide ? 'opacity-100 scale-105' : 'opacity-0 scale-100'
              }`}
              style={{ transitionProperty: 'opacity, transform', transitionDuration: idx === activeSlide ? '1000ms, 7000ms' : '1000ms, 1000ms' }}
            />
          ))}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-[#042f2e]/60 to-slate-950/65" />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950/55 via-transparent to-slate-950/35" />
        </div>

        {/* Top Bar */}
        <header className="relative z-10 flex items-center justify-between px-6 sm:px-8 pt-6 pb-4 gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 backdrop-blur-md border border-white/25 flex items-center justify-center shadow-lg">
              <HeartPulse className="w-5 h-5 text-teal-300" />
            </div>
            <div>
              <div className="font-bold text-lg tracking-tight leading-tight">
                संजीवनी <span className="text-teal-300">SANJIVANI</span>
              </div>
              <div className="text-xs text-teal-200/90 font-medium">Hospital ER Command Portal</div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium bg-emerald-500/20 text-emerald-100 border border-emerald-400/30 rounded-full px-3 py-1 backdrop-blur-md">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Systems Online
            </span>
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              title={paused ? 'Resume background tour' : 'Pause background tour'}
              className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 backdrop-blur-md transition cursor-pointer"
            >
              {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Hero Copy */}
        <div className="relative z-10 px-6 sm:px-8 my-auto py-8 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-teal-300 mb-3">
            <Ambulance className="w-3.5 h-3.5" />
            <span>{chapter.tag}</span>
          </div>
          <h1 className="text-3xl sm:text-4xl xl:text-5xl font-extrabold tracking-tight leading-tight mb-4">
            {chapter.title}
          </h1>
          <p className="text-sm sm:text-base text-slate-200/90 leading-relaxed mb-6 max-w-xl">
            {chapter.desc}
          </p>

          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 bg-white/10 border border-white/20 backdrop-blur-md rounded-full px-3.5 py-2">
              <BedDouble className="w-3.5 h-3.5 text-teal-300" /> Live Bed Sync
            </span>
            <span className="inline-flex items-center gap-1.5 bg-white/10 border border-white/20 backdrop-blur-md rounded-full px-3.5 py-2">
              <Clock className="w-3.5 h-3.5 text-teal-300" /> Real-Time Ambulance ETA
            </span>
            <span className="inline-flex items-center gap-1.5 bg-white/10 border border-white/20 backdrop-blur-md rounded-full px-3.5 py-2">
              <Building2 className="w-3.5 h-3.5 text-teal-300" /> Pune Hospital Network
            </span>
          </div>
        </div>

        {/* Bottom Progress & Chapter Cards */}
        <div className="relative z-10 px-6 sm:px-8 pb-6 pt-3">
          <div className="flex items-center gap-2 mb-4">
            {CHAPTERS.map((ch, idx) => (
              <div key={ch.id} className="flex-1 h-1 rounded-full bg-white/20 overflow-hidden">
                <div
                  className="h-full bg-teal-400 rounded-full transition-all duration-150"
                  style={{ width: idx < activeSlide ? '100%' : idx === activeSlide ? `${progress}%` : '0%' }}
                />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {CHAPTERS.map((ch, idx) => {
              const active = idx === activeSlide;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => handleSelectSlide(idx)}
                  className={`flex items-center gap-3 p-2.5 rounded-xl border text-left transition cursor-pointer backdrop-blur-md ${
                    active
                      ? 'bg-white/20 border-teal-300/70 shadow-lg'
                      : 'bg-white/10 border-white/15 hover:bg-white/15'
                  }`}
                >
                  <img src={ch.image} alt={ch.label} className="w-14 h-10 object-cover rounded-lg shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">{ch.label}</div>
                    <div className="text-[10px] text-teal-200/80 truncate">{ch.sub}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* RIGHT PANEL: Hospital Sign-in Card */}
      <main className="flex-1 flex flex-col justify-between bg-slate-50 px-5 sm:px-10 lg:px-12 py-8 lg:py-10">
        {/* Top Utility Strip */}
        <div className="flex items-center justify-between gap-3 max-w-md w-full mx-auto mb-6">
          <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
            <ShieldCheck className="w-4 h-4 text-teal-600" />
            <span>Encrypted Hospital Portal</span>
          </div>
          <span className="text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 px-2.5 py-1 rounded-full">
            ER Staff Only
          </span>
        </div>

        {/* Center Auth Card */}
        <div className="max-w-md w-full mx-auto my-auto">
          <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/70 border border-slate-200/80 p-6 sm:p-8 space-y-6">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">Sign in to Hospital ER</h2>
              <p className="text-sm text-slate-500 mt-1">
                Manage incoming emergency ambulances, ETAs, and live bed availability.
              </p>
            </div>

            {error && (
              <div className="text-xs bg-rose-50 border border-rose-200 text-rose-700 p-3 rounded-xl font-medium">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {directory.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Select Hospital Facility
                  </label>
                  <select
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20 transition"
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
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Hospital Login ID
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-slate-50 border border-slate-300 text-sm font-mono text-slate-900 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20 transition"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Passcode
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full h-11 pl-10 pr-10 rounded-xl bg-slate-50 border border-slate-300 text-sm font-mono text-slate-900 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20 transition"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-semibold text-sm shadow-md shadow-teal-600/25 transition cursor-pointer"
              >
                {loading ? 'Signing in...' : 'Sign in to ER Command Portal'}
              </button>
            </form>

            <div className="p-3 bg-teal-50/70 border border-teal-100 rounded-xl text-[11px] text-slate-600 font-mono flex justify-between">
              <span>
                ID: <strong className="text-teal-800">{username}</strong>
              </span>
              <span>
                Pass: <strong className="text-teal-800">hospital123</strong>
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="max-w-md w-full mx-auto mt-6 text-center text-[11px] text-slate-400">
          संजीवनी (SANJIVANI) Emergency Response Network · Real-Time Hospital Coordination
        </footer>
      </main>
    </div>
  );
};
