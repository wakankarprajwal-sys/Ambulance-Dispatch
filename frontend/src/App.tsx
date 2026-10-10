import React, { useState } from 'react';
import { api } from './api';
import { PatientPortal } from './PatientPortal';
import { DispatcherDashboard } from './DispatcherDashboard';
import { DriverPortal } from './DriverPortal';
import { AlgorithmDocsModal } from './AlgorithmDocsModal';
import { Shield, Truck, User, BookOpen, Lock, Activity } from 'lucide-react';

export const App: React.FC = () => {
  const [role, setRole] = useState<'patient' | 'dispatcher' | 'driver'>('patient');
  const [authData, setAuthData] = useState<{ token: string; user: any } | null>(null);
  const [showDocsModal, setShowDocsModal] = useState(false);

  // Login form state
  const [username, setUsername] = useState('dispatch');
  const [password, setPassword] = useState('dispatch123');
  const [driverUser, setDriverUser] = useState('driver_rahul');
  const [driverPass, setDriverPass] = useState('driver123');
  const [loginError, setLoginError] = useState('');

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
    } catch (err) {
      setLoginError('Unable to connect to C++ backend server at http://localhost:8080');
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
    } catch (err) {
      setLoginError('Unable to connect to C++ backend server at http://localhost:8080');
    }
  };

  const handleLogout = () => {
    setAuthData(null);
    setLoginError('');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-rose-500 selection:text-white">
      {/* Sleek Dark Modern Navigation Bar */}
      <nav className="glass-panel px-4 md:px-8 py-3.5 flex justify-between items-center border-b border-white/10 sticky top-0 z-30 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-rose-600 to-red-500 flex items-center justify-center shadow-lg shadow-rose-600/30">
            <Activity className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-black text-sm text-white tracking-wider">
                PUNE DISPATCH
              </span>
              <span className="text-[9px] font-black uppercase tracking-widest bg-rose-500/20 text-rose-300 border border-rose-500/30 px-2 py-0.5 rounded-full">
                C++ CORE
              </span>
            </div>
            <span className="text-[10px] text-slate-400 font-medium hidden sm:inline">
              Data Structures & OOPS Academic Engine
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowDocsModal(true)}
            className="px-3 py-1.5 rounded-xl flex items-center gap-1.5 text-amber-300 hover:text-white glass-card border border-amber-500/30 hover:border-amber-400 text-xs font-bold transition shadow-lg shadow-amber-500/10"
          >
            <BookOpen className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">DS & OOPS Docs</span>
          </button>

          <div className="flex bg-slate-900/90 p-1 rounded-xl border border-white/10 text-xs font-bold">
            <button
              onClick={() => {
                setRole('patient');
                setAuthData(null);
              }}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition ${
                role === 'patient'
                  ? 'bg-rose-600 text-white shadow-md shadow-rose-600/40'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <User className="w-3.5 h-3.5" /> <span className="hidden md:inline">Patient</span> SOS
            </button>
            <button
              onClick={() => {
                setRole('dispatcher');
                setAuthData(null);
              }}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition ${
                role === 'dispatcher'
                  ? 'bg-slate-800 text-white shadow-md border border-white/10'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Shield className="w-3.5 h-3.5" /> Dispatcher
            </button>
            <button
              onClick={() => {
                setRole('driver');
                setAuthData(null);
              }}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition ${
                role === 'driver'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/40'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Truck className="w-3.5 h-3.5" /> Driver Unit
            </button>
          </div>
        </div>
      </nav>

      {/* Docs Modal */}
      {showDocsModal && <AlgorithmDocsModal onClose={() => setShowDocsModal(false)} />}

      {/* Main Role Content */}
      <div className="flex-1">
        {role === 'patient' && <PatientPortal />}

        {role === 'dispatcher' && (
          authData ? (
            <DispatcherDashboard token={authData.token} onLogout={handleLogout} user={authData.user} />
          ) : (
            <div className="max-w-md mx-auto my-16 p-6 animate-in fade-in zoom-in-95 duration-300">
              <div className="glass-panel p-8 rounded-3xl border border-white/10 shadow-2xl space-y-6 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-64 h-64 bg-slate-700/20 rounded-full blur-3xl pointer-events-none" />

                <div className="text-center space-y-1">
                  <div className="w-12 h-12 rounded-2xl bg-slate-800 border border-white/10 flex items-center justify-center mx-auto text-slate-300 shadow-inner">
                    <Shield className="w-6 h-6" />
                  </div>
                  <h2 className="text-xl font-black text-white pt-2">Command Center Login</h2>
                  <p className="text-xs text-slate-400">Dispatcher access to priority queues and C++ routing</p>
                </div>

                {loginError && (
                  <div className="text-xs bg-rose-500/10 text-rose-300 p-3 rounded-xl border border-rose-500/30">
                    {loginError}
                  </div>
                )}

                <form onSubmit={handleDispatcherLogin} className="space-y-4 text-xs">
                  <div>
                    <label className="block text-slate-300 font-bold uppercase tracking-wider text-[10px] mb-1.5">
                      Username
                    </label>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full glass-card border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-hidden focus:ring-2 focus:ring-slate-400"
                    />
                    <span className="text-[10px] text-slate-500 mt-1 block">Default: dispatch</span>
                  </div>

                  <div>
                    <label className="block text-slate-300 font-bold uppercase tracking-wider text-[10px] mb-1.5">
                      Password
                    </label>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full glass-card border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-hidden focus:ring-2 focus:ring-slate-400"
                    />
                    <span className="text-[10px] text-slate-500 mt-1 block">Default: dispatch123</span>
                  </div>

                  <button
                    type="submit"
                    className="w-full bg-slate-100 hover:bg-white text-slate-950 py-3 rounded-xl font-black text-xs uppercase tracking-wider transition shadow-lg hover:shadow-xl flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Lock className="w-4 h-4" /> Sign In to Dispatch
                  </button>
                </form>
              </div>
            </div>
          )
        )}

        {role === 'driver' && (
          authData ? (
            <DriverPortal token={authData.token} onLogout={handleLogout} user={authData.user} />
          ) : (
            <div className="max-w-md mx-auto my-16 p-6 animate-in fade-in zoom-in-95 duration-300">
              <div className="glass-panel p-8 rounded-3xl border border-blue-500/20 shadow-2xl space-y-6 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-64 h-64 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

                <div className="text-center space-y-1">
                  <div className="w-12 h-12 rounded-2xl bg-blue-500/20 border border-blue-500/30 flex items-center justify-center mx-auto text-blue-400 shadow-inner">
                    <Truck className="w-6 h-6" />
                  </div>
                  <h2 className="text-xl font-black text-white pt-2">Ambulance Driver Login</h2>
                  <p className="text-xs text-slate-400">Mobile telemetry & active mission assignments</p>
                </div>

                {loginError && (
                  <div className="text-xs bg-rose-500/10 text-rose-300 p-3 rounded-xl border border-rose-500/30">
                    {loginError}
                  </div>
                )}

                <form onSubmit={handleDriverLogin} className="space-y-4 text-xs">
                  <div>
                    <label className="block text-slate-300 font-bold uppercase tracking-wider text-[10px] mb-1.5">
                      Driver Username
                    </label>
                    <input
                      type="text"
                      value={driverUser}
                      onChange={(e) => setDriverUser(e.target.value)}
                      className="w-full glass-card border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                    />
                    <span className="text-[10px] text-slate-500 mt-1 block">Default: driver_rahul</span>
                  </div>

                  <div>
                    <label className="block text-slate-300 font-bold uppercase tracking-wider text-[10px] mb-1.5">
                      Password
                    </label>
                    <input
                      type="password"
                      value={driverPass}
                      onChange={(e) => setDriverPass(e.target.value)}
                      className="w-full glass-card border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                    />
                    <span className="text-[10px] text-slate-500 mt-1 block">Default: driver123</span>
                  </div>

                  <button
                    type="submit"
                    className="w-full bg-blue-600 hover:bg-blue-500 text-white py-3 rounded-xl font-black text-xs uppercase tracking-wider transition shadow-lg shadow-blue-600/30 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Lock className="w-4 h-4" /> Authenticate Driver Unit
                  </button>
                </form>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
};

export default App;
