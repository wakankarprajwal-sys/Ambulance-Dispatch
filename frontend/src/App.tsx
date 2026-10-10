import React, { useState } from 'react';
import { api } from './api';
import { PatientPortal } from './PatientPortal';
import { DispatcherDashboard } from './DispatcherDashboard';
import { DriverPortal } from './DriverPortal';
import { AlgorithmDocsModal } from './AlgorithmDocsModal';
import { Shield, Truck, User, BookOpen } from 'lucide-react';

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
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans">
      {/* Global Role Switcher Header */}
      <nav className="bg-slate-800 text-white px-4 py-2 flex justify-between items-center text-xs">
        <div className="font-bold flex items-center gap-2">
          <span className="bg-red-600 text-white px-2 py-0.5 rounded text-[10px] font-black tracking-wider">
            PUNE EMERGENCY DISPATCH
          </span>
          <span className="hidden sm:inline text-slate-400">DS & OOPS Academic Project</span>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => setShowDocsModal(true)}
            className="px-2.5 py-1.5 rounded flex items-center gap-1 text-amber-300 hover:text-white bg-slate-700/80 hover:bg-slate-700 transition"
          >
            <BookOpen className="w-3.5 h-3.5" /> DS & OOPS Docs
          </button>
          <button
            onClick={() => {
              setRole('patient');
              setAuthData(null);
            }}
            className={`px-3 py-1.5 rounded flex items-center gap-1 transition ${
              role === 'patient' ? 'bg-red-600 font-bold' : 'text-slate-300 hover:bg-slate-700'
            }`}
          >
            <User className="w-3.5 h-3.5" /> Patient SOS
          </button>
          <button
            onClick={() => {
              setRole('dispatcher');
              setAuthData(null);
            }}
            className={`px-3 py-1.5 rounded flex items-center gap-1 transition ${
              role === 'dispatcher' ? 'bg-slate-900 font-bold' : 'text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Shield className="w-3.5 h-3.5" /> Dispatcher
          </button>
          <button
            onClick={() => {
              setRole('driver');
              setAuthData(null);
            }}
            className={`px-3 py-1.5 rounded flex items-center gap-1 transition ${
              role === 'driver' ? 'bg-blue-600 font-bold' : 'text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Truck className="w-3.5 h-3.5" /> Driver Unit
          </button>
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
            <div className="max-w-md mx-auto my-12 bg-white p-8 rounded-xl shadow border space-y-4">
              <div className="text-center">
                <Shield className="w-10 h-10 text-slate-800 mx-auto mb-2" />
                <h2 className="text-lg font-bold text-gray-900">Dispatcher Staff Login</h2>
                <p className="text-xs text-gray-500">Access the Pune dispatch and algorithm control room</p>
              </div>

              {loginError && (
                <div className="text-xs bg-red-50 text-red-700 p-2.5 rounded border border-red-200">
                  {loginError}
                </div>
              )}

              <form onSubmit={handleDispatcherLogin} className="space-y-3 text-xs">
                <div>
                  <label className="block text-gray-700 font-semibold mb-1">Username</label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full border rounded p-2 text-sm"
                  />
                  <span className="text-[10px] text-gray-400">Default: dispatch</span>
                </div>
                <div>
                  <label className="block text-gray-700 font-semibold mb-1">Password</label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full border rounded p-2 text-sm"
                  />
                  <span className="text-[10px] text-gray-400">Default: dispatch123</span>
                </div>
                <button
                  type="submit"
                  className="w-full bg-slate-900 hover:bg-slate-800 text-white py-2.5 rounded font-bold transition text-sm"
                >
                  Sign In to Dispatch
                </button>
              </form>
            </div>
          )
        )}

        {role === 'driver' && (
          authData ? (
            <DriverPortal token={authData.token} onLogout={handleLogout} user={authData.user} />
          ) : (
            <div className="max-w-md mx-auto my-12 bg-white p-8 rounded-xl shadow border space-y-4">
              <div className="text-center">
                <Truck className="w-10 h-10 text-blue-600 mx-auto mb-2" />
                <h2 className="text-lg font-bold text-gray-900">Driver Unit Login</h2>
                <p className="text-xs text-gray-500">Mobile interface for on-duty ambulance staff</p>
              </div>

              {loginError && (
                <div className="text-xs bg-red-50 text-red-700 p-2.5 rounded border border-red-200">
                  {loginError}
                </div>
              )}

              <form onSubmit={handleDriverLogin} className="space-y-3 text-xs">
                <div>
                  <label className="block text-gray-700 font-semibold mb-1">Driver Username</label>
                  <input
                    type="text"
                    value={driverUser}
                    onChange={(e) => setDriverUser(e.target.value)}
                    className="w-full border rounded p-2 text-sm"
                  />
                  <span className="text-[10px] text-gray-400">Default: driver_rahul</span>
                </div>
                <div>
                  <label className="block text-gray-700 font-semibold mb-1">Password</label>
                  <input
                    type="password"
                    value={driverPass}
                    onChange={(e) => setDriverPass(e.target.value)}
                    className="w-full border rounded p-2 text-sm"
                  />
                  <span className="text-[10px] text-gray-400">Default: driver123</span>
                </div>
                <button
                  type="submit"
                  className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2.5 rounded font-bold transition text-sm"
                >
                  Sign In to Driver Unit
                </button>
              </form>
            </div>
          )
        )}
      </div>
    </div>
  );
};

export default App;
