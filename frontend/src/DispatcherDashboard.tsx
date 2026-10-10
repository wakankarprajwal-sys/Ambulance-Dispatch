import React, { useEffect, useState } from 'react';
import { api } from './api';
import { PuneMap } from './PuneMap';
import {
  ShieldAlert,
  PhoneCall,
  CheckCircle,
  RefreshCw,
  LogOut,
} from 'lucide-react';

export const DispatcherDashboard: React.FC<{ token: string; onLogout: () => void; user: any }> = ({
  token,
  onLogout,
  user,
}) => {
  const [emergencies, setEmergencies] = useState<any[]>([]);
  const [ambulances, setAmbulances] = useState<any[]>([]);
  const [hospitals, setHospitals] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [selectedEmergency, setSelectedEmergency] = useState<any | null>(null);
  const [recommendation, setRecommendation] = useState<any | null>(null);
  const [loadingRec, setLoadingRec] = useState(false);
  const [incomingCall, setIncomingCall] = useState<any | null>(null);
  const [filter, setFilter] = useState<'pending' | 'active' | 'all'>('pending');

  const refreshData = async () => {
    try {
      const [emg, amb, hosp, st] = await Promise.all([
        api.getEmergencies(token, filter),
        api.getAmbulances(token),
        api.getHospitals(token),
        api.getStats(token),
      ]);
      setEmergencies(emg || []);
      setAmbulances(amb || []);
      setHospitals(hosp || []);
      setStats(st || null);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    refreshData();
    const interval = setInterval(refreshData, 8000);
    return () => clearInterval(interval);
  }, [filter]);

  const handleSelectEmergency = async (emg: any) => {
    setSelectedEmergency(emg);
    setRecommendation(null);
    if (emg.status === 'PENDING' || emg.status === 'AWAITING_DISPATCH') {
      setLoadingRec(true);
      try {
        const rec = await api.getRecommendation(token, emg.emergency_id);
        setRecommendation(rec);
      } catch (err) {
        console.error(err);
      } finally {
        setLoadingRec(false);
      }
    }
  };

  const handleConfirmAssignment = async () => {
    if (!selectedEmergency || !recommendation?.ambulanceId) return;
    try {
      await api.assignAmbulance(token, {
        emergencyId: selectedEmergency.emergency_id,
        ambulanceId: recommendation.ambulanceId,
        hospitalId: hospitals[0]?.hospital_id || '',
        etaMinutes: recommendation.etaMinutes,
        distanceKm: recommendation.distanceKm,
        routePath: recommendation.routePath,
      });
      alert(`Ambulance ${recommendation.ambulanceId} successfully assigned!`);
      setSelectedEmergency(null);
      setRecommendation(null);
      refreshData();
    } catch (err) {
      alert('Failed to assign ambulance');
    }
  };

  const handleSimulateCall = async () => {
    try {
      const call = await api.simulateIncomingCall(token);
      setIncomingCall(call);
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* Top Navbar */}
      <header className="bg-slate-900 text-white px-6 py-3 flex justify-between items-center shadow-md">
        <div className="flex items-center gap-3">
          <ShieldAlert className="w-6 h-6 text-red-500" />
          <div>
            <h1 className="font-bold text-lg leading-tight">Pune Dispatch Command Center</h1>
            <span className="text-xs text-slate-400">DS & OOPS Core Algorithm Engine</span>
          </div>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <span className="text-slate-300">
            Staff: <strong className="text-white">{user?.fullName || 'Dispatcher'}</strong> ({user?.role})
          </span>
          <button
            onClick={handleSimulateCall}
            className="bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded flex items-center gap-1.5 text-xs font-semibold"
          >
            <PhoneCall className="w-3.5 h-3.5" /> Simulate Helpline Call
          </button>
          <button
            onClick={refreshData}
            className="bg-slate-700 hover:bg-slate-600 text-white p-1.5 rounded"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            onClick={onLogout}
            className="text-slate-400 hover:text-white flex items-center gap-1 text-xs"
          >
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
        </div>
      </header>

      {/* Simulated Call Modal Banner */}
      {incomingCall && (
        <div className="bg-amber-500 text-slate-900 px-6 py-2 flex justify-between items-center text-sm font-medium animate-pulse">
          <div className="flex items-center gap-2">
            <PhoneCall className="w-4 h-4" />
            <span>Simulated Call Received: ID {incomingCall.callId} — Caller entered emergency details manually</span>
          </div>
          <button
            onClick={() => setIncomingCall(null)}
            className="text-xs bg-slate-900 text-white px-2 py-1 rounded"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Stats Bar */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-2 p-4 bg-white border-b text-xs">
        <div className="bg-gray-50 p-2 rounded border">
          <span className="text-gray-500 block">Pending Queue</span>
          <span className="text-lg font-bold text-red-600">{stats?.pending_requests ?? 0}</span>
        </div>
        <div className="bg-gray-50 p-2 rounded border">
          <span className="text-gray-500 block">Active Trips</span>
          <span className="text-lg font-bold text-blue-600">{stats?.active_requests ?? 0}</span>
        </div>
        <div className="bg-gray-50 p-2 rounded border">
          <span className="text-gray-500 block">Available Ambulances</span>
          <span className="text-lg font-bold text-green-600">
            {stats?.available_ambulances ?? 0} / {stats?.total_ambulances ?? 0}
          </span>
        </div>
        <div className="bg-gray-50 p-2 rounded border">
          <span className="text-gray-500 block">Available Drivers</span>
          <span className="text-lg font-bold text-indigo-600">{stats?.available_drivers ?? 0}</span>
        </div>
        <div className="bg-gray-50 p-2 rounded border">
          <span className="text-gray-500 block">Completed Trips</span>
          <span className="text-lg font-bold text-gray-700">{stats?.completed_trips ?? 0}</span>
        </div>
        <div className="bg-gray-50 p-2 rounded border">
          <span className="text-gray-500 block">Road Graph Network</span>
          <span className="text-lg font-bold text-purple-600">
            {stats?.graphNodes ?? 20} nodes / {stats?.graphEdges ?? 70} edges
          </span>
        </div>
      </div>

      {/* Main Workspace */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4">
        {/* Left: Queue & List (4 cols) */}
        <div className="lg:col-span-4 flex flex-col bg-white border rounded-lg shadow-sm overflow-hidden">
          <div className="p-3 border-b bg-gray-50 flex justify-between items-center">
            <h2 className="font-bold text-sm text-gray-800">Emergency Queue (Priority Queue)</h2>
            <div className="flex gap-1 text-xs">
              {(['pending', 'active', 'all'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`px-2 py-1 rounded capitalize ${
                    filter === f ? 'bg-red-600 text-white font-semibold' : 'text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y max-h-[600px]">
            {emergencies.length === 0 ? (
              <div className="p-6 text-center text-gray-400 text-xs">No emergencies in queue</div>
            ) : (
              emergencies.map((emg) => (
                <div
                  key={emg.emergency_id}
                  onClick={() => handleSelectEmergency(emg)}
                  className={`p-3 cursor-pointer hover:bg-gray-50 transition text-xs space-y-1 ${
                    selectedEmergency?.emergency_id === emg.emergency_id ? 'bg-red-50 border-l-4 border-red-600' : ''
                  }`}
                >
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-gray-900">{emg.emergency_id}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        emg.severity === 'CRITICAL'
                          ? 'bg-red-100 text-red-700'
                          : emg.severity === 'HIGH'
                          ? 'bg-orange-100 text-orange-700'
                          : 'bg-yellow-100 text-yellow-800'
                      }`}
                    >
                      {emg.severity}
                    </span>
                  </div>
                  <div className="text-gray-600 font-medium">
                    {emg.patient_name || 'Anonymous'} • {emg.emergency_type}
                  </div>
                  <div className="text-gray-400 flex justify-between">
                    <span>{emg.address || 'Pune'}</span>
                    <span className="uppercase font-semibold text-gray-500">{emg.status}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Center/Right: Map & Dispatch Recommendation (8 cols) */}
        <div className="lg:col-span-8 space-y-4 flex flex-col">
          {/* Map */}
          <div className="flex-1 min-h-[350px]">
            <PuneMap
              height="380px"
              ambulances={ambulances}
              hospitals={hospitals}
              emergencies={emergencies}
              selectedLocation={selectedEmergency ? [selectedEmergency.latitude, selectedEmergency.longitude] : null}
            />
          </div>

          {/* Recommendation Panel */}
          {selectedEmergency && (
            <div className="bg-white border rounded-lg p-4 shadow-sm space-y-3">
              <div className="flex justify-between items-start border-b pb-2">
                <div>
                  <h3 className="font-bold text-sm text-gray-900">
                    Dispatch Recommendation: {selectedEmergency.emergency_id}
                  </h3>
                  <p className="text-xs text-gray-500">
                    Patient: {selectedEmergency.patient_name || 'Anonymous'} • Location: {selectedEmergency.address}
                  </p>
                </div>
                <button
                  onClick={() => setSelectedEmergency(null)}
                  className="text-gray-400 hover:text-gray-600 text-xs"
                >
                  Close
                </button>
              </div>

              {loadingRec ? (
                <div className="text-xs text-gray-500 py-3 flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-red-600" />
                  Running C++ Dijkstra Shortest-Path & Priority Queue algorithm...
                </div>
              ) : recommendation?.found ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-red-50 p-3 rounded-lg border border-red-100 text-xs">
                    <div>
                      <span className="text-gray-500 block">Recommended Ambulance</span>
                      <strong className="text-red-700 text-sm">
                        {recommendation.ambulanceId} ({recommendation.ambulanceType})
                      </strong>
                    </div>
                    <div>
                      <span className="text-gray-500 block">Assigned Driver</span>
                      <strong className="text-gray-800 text-sm">{recommendation.driverName || 'Available'}</strong>
                    </div>
                    <div>
                      <span className="text-gray-500 block">Estimated Travel Time</span>
                      <strong className="text-gray-800 text-sm">{recommendation.etaMinutes} mins</strong>
                    </div>
                    <div>
                      <span className="text-gray-500 block">Road Network Distance</span>
                      <strong className="text-gray-800 text-sm">{recommendation.distanceKm} km</strong>
                    </div>
                  </div>

                  <p className="text-xs text-gray-600 italic">Algorithm: {recommendation.reason}</p>

                  <div className="flex gap-2">
                    <button
                      onClick={handleConfirmAssignment}
                      className="bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-4 rounded text-xs shadow flex items-center gap-1.5"
                    >
                      <CheckCircle className="w-4 h-4" /> Confirm & Dispatch Ambulance
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-gray-500 py-2">
                  {recommendation?.message || 'No automatic recommendation available for this status.'}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
