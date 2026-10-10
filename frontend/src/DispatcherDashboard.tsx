import React, { useEffect, useState } from 'react';
import { api } from './api';
import { PuneMap } from './PuneMap';
import {
  ShieldAlert,
  PhoneCall,
  CheckCircle,
  RefreshCw,
  LogOut,
  XCircle,
  Truck,
  Building2,
  BarChart3,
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
  const [analyticsData, setAnalyticsData] = useState<any | null>(null);
  const [selectedEmergency, setSelectedEmergency] = useState<any | null>(null);
  const [recommendation, setRecommendation] = useState<any | null>(null);
  const [loadingRec, setLoadingRec] = useState(false);
  const [incomingCall, setIncomingCall] = useState<any | null>(null);
  const [filter, setFilter] = useState<'pending' | 'active' | 'all'>('pending');
  const [activeTab, setActiveTab] = useState<'dispatch' | 'ambulances' | 'hospitals' | 'analytics'>('dispatch');
  const [selectedHospitalId, setSelectedHospitalId] = useState<string>('HSP-001');

  // Cancel dialog state
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('Patient arranged alternate transport');

  // Add new dummy ambulance modal state
  const [showAddAmbModal, setShowAddAmbModal] = useState(false);
  const [newAmbCode, setNewAmbCode] = useState('');
  const [newVehNum, setNewVehNum] = useState('');
  const [newAmbType, setNewAmbType] = useState('ALS');
  const [newDriverName, setNewDriverName] = useState('');
  const [newDriverPhone, setNewDriverPhone] = useState('9823000000');
  const [newDriverUser, setNewDriverUser] = useState('');
  const [newDriverPass, setNewDriverPass] = useState('driver123');
  const [newStationNode, setNewStationNode] = useState('N01');
  const [creatingAmb, setCreatingAmb] = useState(false);

  // Manual helpline registration state
  const [showCallForm, setShowCallForm] = useState(false);
  const [callPatientName, setCallPatientName] = useState('');
  const [callContact, setCallContact] = useState('');
  const [callAddress, setCallAddress] = useState('Swargate, Pune');
  const [callType, setCallType] = useState('CARDIAC');
  const [callSeverity, setCallSeverity] = useState('CRITICAL');

  const refreshData = async () => {
    try {
      const [emg, amb, hosp, st, an] = await Promise.all([
        api.getEmergencies(token, filter),
        api.getAmbulances(token),
        api.getHospitals(token),
        api.getStats(token),
        api.getAnalytics(token),
      ]);
      setEmergencies(emg || []);
      setAmbulances(amb || []);
      setHospitals(hosp || []);
      setStats(st || null);
      setAnalyticsData(an || null);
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
        hospitalId: selectedHospitalId || hospitals[0]?.hospital_id || 'HSP-001',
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

  const handleAssignCandidate = async (cand: any) => {
    if (!selectedEmergency || !cand?.ambulanceId) return;
    try {
      await api.assignAmbulance(token, {
        emergencyId: selectedEmergency.emergency_id,
        ambulanceId: cand.ambulanceId,
        hospitalId: selectedHospitalId || hospitals[0]?.hospital_id || 'HSP-001',
        etaMinutes: cand.etaMinutes,
        distanceKm: cand.distanceKm,
        routePath: cand.routePath,
      });
      alert(`Ambulance ${cand.ambulanceId} successfully assigned via Dijkstra Closest-Distance Dispatch!`);
      setSelectedEmergency(null);
      setRecommendation(null);
      refreshData();
    } catch (err) {
      alert('Failed to assign selected ambulance');
    }
  };

  const handleCancelEmergency = async () => {
    if (!selectedEmergency) return;
    try {
      await api.cancelEmergency(token, selectedEmergency.emergency_id, cancelReason);
      alert(`Emergency ${selectedEmergency.emergency_id} has been cancelled.`);
      setShowCancelModal(false);
      setSelectedEmergency(null);
      refreshData();
    } catch (err) {
      alert('Failed to cancel emergency');
    }
  };

  const handleSimulateCall = async () => {
    try {
      const call = await api.simulateIncomingCall(token);
      setIncomingCall(call);
      setShowCallForm(true);
    } catch (err) {
      console.error(err);
    }
  };

  const handleRegisterCallEmergency = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.createHelplineRequest(token, {
        patientName: callPatientName,
        contactNumber: callContact,
        address: callAddress,
        latitude: 18.5018, // Pune sample coords
        longitude: 73.8636,
        emergencyType: callType,
        severity: callSeverity,
        additionalInfo: 'Registered via simulated helpline phone call',
      });
      alert(`Helpline Emergency Request created: ${res.emergencyId}`);
      setShowCallForm(false);
      setIncomingCall(null);
      setCallPatientName('');
      setCallContact('');
      refreshData();
    } catch (err) {
      alert('Failed to create helpline request');
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col font-sans">
      {/* Top Navbar */}
      <header className="bg-slate-900 text-white px-6 py-3 flex justify-between items-center shadow-md">
        <div className="flex items-center gap-3">
          <ShieldAlert className="w-6 h-6 text-red-500" />
          <div>
            <h1 className="font-bold text-lg leading-tight">Pune Dispatch Command Center</h1>
            <span className="text-xs text-slate-400">DS & OOPS Core Algorithm Engine</span>
          </div>
        </div>

        {/* View Switcher Tabs */}
        <div className="hidden md:flex gap-1 bg-slate-800 p-1 rounded-lg text-xs font-semibold">
          <button
            onClick={() => setActiveTab('dispatch')}
            className={`px-3 py-1.5 rounded transition ${activeTab === 'dispatch' ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            Dispatch & Routing
          </button>
          <button
            onClick={() => setActiveTab('ambulances')}
            className={`px-3 py-1.5 rounded flex items-center gap-1 transition ${activeTab === 'ambulances' ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            <Truck className="w-3.5 h-3.5" /> Fleet & Maintenance
          </button>
          <button
            onClick={() => setActiveTab('hospitals')}
            className={`px-3 py-1.5 rounded flex items-center gap-1 transition ${activeTab === 'hospitals' ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            <Building2 className="w-3.5 h-3.5" /> Hospital Beds
          </button>
          <button
            onClick={() => setActiveTab('analytics')}
            className={`px-3 py-1.5 rounded flex items-center gap-1 transition ${activeTab === 'analytics' ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            <BarChart3 className="w-3.5 h-3.5" /> Analytics & Logs
          </button>
        </div>

        <div className="flex items-center gap-4 text-sm">
          <span className="text-slate-300 text-xs hidden lg:inline">
            Staff: <strong className="text-white">{user?.fullName || 'Dispatcher'}</strong> ({user?.role})
          </span>
          <button
            onClick={handleSimulateCall}
            className="bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded flex items-center gap-1.5 text-xs font-semibold shadow"
          >
            <PhoneCall className="w-3.5 h-3.5 animate-pulse" /> Simulate Helpline Call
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

      {/* Simulated Call Banner & Form Modal */}
      {incomingCall && showCallForm && (
        <div className="bg-amber-500 text-slate-900 px-6 py-3 flex flex-col md:flex-row justify-between items-center text-xs font-medium border-b border-amber-600 gap-2">
          <div className="flex items-center gap-2">
            <PhoneCall className="w-4 h-4 animate-bounce" />
            <span>
              <strong>Simulated Incoming Call (ID {incomingCall.callId}):</strong> Caller on helpline. Enter details to dispatch:
            </span>
          </div>
          <form onSubmit={handleRegisterCallEmergency} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              placeholder="Caller Name"
              value={callPatientName}
              onChange={(e) => setCallPatientName(e.target.value)}
              className="p-1.5 rounded text-xs border bg-white"
              required
            />
            <input
              type="text"
              placeholder="Contact No"
              value={callContact}
              onChange={(e) => setCallContact(e.target.value)}
              className="p-1.5 rounded text-xs border bg-white w-28"
            />
            <input
              type="text"
              placeholder="Pune Address"
              value={callAddress}
              onChange={(e) => setCallAddress(e.target.value)}
              className="p-1.5 rounded text-xs border bg-white w-36"
              required
            />
            <select
              value={callType}
              onChange={(e) => setCallType(e.target.value)}
              className="p-1.5 rounded text-xs border bg-white"
            >
              <option value="CARDIAC">Cardiac</option>
              <option value="ACCIDENT">Accident</option>
              <option value="BREATHING">Breathing</option>
              <option value="PREGNANCY">Pregnancy</option>
              <option value="OTHER">Other</option>
            </select>
            <select
              value={callSeverity}
              onChange={(e) => setCallSeverity(e.target.value)}
              className="p-1.5 rounded text-xs border bg-white font-bold"
            >
              <option value="CRITICAL">CRITICAL</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
            </select>
            <button
              type="submit"
              className="bg-slate-900 hover:bg-slate-800 text-white font-bold px-3 py-1.5 rounded"
            >
              Register Call
            </button>
            <button
              type="button"
              onClick={() => {
                setShowCallForm(false);
                setIncomingCall(null);
              }}
              className="text-slate-800 hover:underline px-2"
            >
              Dismiss
            </button>
          </form>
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

      {/* TAB 1: Dispatch & Routing */}
      {activeTab === 'dispatch' && (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4">
          {/* Left: Queue (4 cols) */}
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

            <div className="flex-1 overflow-y-auto divide-y max-h-[620px]">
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

          {/* Right: Map & Dispatch Recommendation (8 cols) */}
          <div className="lg:col-span-8 space-y-4 flex flex-col">
            <div className="flex-1 min-h-[380px]">
              <PuneMap
                height="400px"
                ambulances={ambulances}
                hospitals={hospitals}
                emergencies={emergencies}
                routePath={recommendation?.routePath || []}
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
                  <div className="flex gap-2">
                    <button
                      onClick={() => setShowCancelModal(true)}
                      className="text-red-600 hover:text-red-800 text-xs font-semibold flex items-center gap-1"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Cancel Request
                    </button>
                    <button
                      onClick={() => setSelectedEmergency(null)}
                      className="text-gray-400 hover:text-gray-600 text-xs"
                    >
                      Close
                    </button>
                  </div>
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

                    {/* Dijkstra Candidates Ranked by Closest Distance */}
                    {recommendation?.candidates && recommendation.candidates.length > 0 && (
                      <div className="space-y-2 pt-2 border-t">
                        <span className="font-bold text-gray-800 text-xs block">
                          All Available Ambulances Ranked by Dijkstra Road Distance:
                        </span>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {recommendation.candidates.map((cand: any) => (
                            <div
                              key={cand.ambulanceId}
                              className={`p-2.5 rounded-lg border text-xs flex justify-between items-center transition ${
                                recommendation.ambulanceId === cand.ambulanceId
                                  ? 'bg-rose-50 border-rose-400 ring-1 ring-rose-400'
                                  : 'bg-gray-50 border-gray-200 hover:bg-gray-100'
                              }`}
                            >
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <strong className="text-gray-900">{cand.ambulanceId}</strong>
                                  <span className="bg-slate-200 text-slate-800 text-[10px] font-bold px-1.5 py-0.2 rounded">
                                    {cand.type}
                                  </span>
                                  {cand.isRecommended && (
                                    <span className="bg-green-100 text-green-700 text-[10px] font-bold px-1.5 py-0.2 rounded">
                                      Primary Best
                                    </span>
                                  )}
                                </div>
                                <span className="text-gray-500 block text-[11px]">Driver: {cand.driverName}</span>
                                <span className="text-rose-700 font-bold block text-[11px]">
                                  {cand.distanceKm} km away • {cand.etaMinutes} mins ETA
                                </span>
                              </div>

                              <div className="flex flex-col gap-1 items-end">
                                <button
                                  onClick={() => {
                                    setRecommendation({
                                      ...recommendation,
                                      ambulanceId: cand.ambulanceId,
                                      ambulanceType: cand.type,
                                      driverName: cand.driverName,
                                      distanceKm: cand.distanceKm,
                                      etaMinutes: cand.etaMinutes,
                                      routePath: cand.routePath,
                                      reason: `Manual selection of ${cand.ambulanceId} (${cand.distanceKm} km Dijkstra distance)`,
                                    });
                                  }}
                                  className="text-[10px] text-blue-600 hover:text-blue-800 font-bold underline"
                                >
                                  Preview Route on Map
                                </button>
                                <button
                                  onClick={() => handleAssignCandidate(cand)}
                                  className="bg-slate-900 hover:bg-slate-800 text-white font-bold text-[10px] px-2.5 py-1 rounded shadow"
                                >
                                  Dispatch This Unit
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Destination Hospital Selection */}
                    <div className="pt-2 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="font-bold text-gray-800 block">Assign Destination Hospital:</span>
                        <span className="text-gray-500 text-[11px]">Select Pune medical facility with available emergency beds</span>
                      </div>
                      <select
                        value={selectedHospitalId}
                        onChange={(e) => setSelectedHospitalId(e.target.value)}
                        className="p-1.5 rounded border border-gray-300 bg-white font-semibold text-xs text-gray-800 focus:outline-hidden"
                      >
                        {hospitals.map((hosp) => (
                          <option key={hosp.hospital_id} value={hosp.hospital_id}>
                            {hosp.name} ({hosp.node_id}) — {hosp.address}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex gap-2 pt-2">
                      <button
                        onClick={handleConfirmAssignment}
                        className="bg-red-600 hover:bg-red-700 text-white font-bold py-2.5 px-4 rounded text-xs shadow flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle className="w-4 h-4" /> Confirm & Dispatch Recommended Ambulance ({recommendation.ambulanceId})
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
      )}

      {/* TAB 2: Fleet & Maintenance Records */}
      {activeTab === 'ambulances' && (
        <div className="p-4 flex-1">
          <div className="bg-white rounded-lg border shadow-sm p-4 space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h2 className="text-base font-bold text-gray-900">Pune Ambulance Fleet & Maintenance Management</h2>
                <p className="text-xs text-gray-500">Track vehicle status, life-support equipment, and maintenance schedules</p>
              </div>
              <button
                onClick={() => {
                  setNewAmbCode(`AMB-00${ambulances.length + 1}`);
                  setNewVehNum(`MH12-EF-${3000 + ambulances.length}`);
                  setNewDriverName(`Driver Unit ${ambulances.length + 1}`);
                  setNewDriverUser(`driver_${ambulances.length + 1}`);
                  setShowAddAmbModal(true);
                }}
                className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs px-3.5 py-2 rounded-lg shadow flex items-center gap-1.5 cursor-pointer"
              >
                <Truck className="w-3.5 h-3.5" /> + Register Dummy Ambulance & Driver
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-gray-600 font-semibold border-b">
                  <tr>
                    <th className="p-3">Vehicle Code</th>
                    <th className="p-3">Plate Number</th>
                    <th className="p-3">Type</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Station Node</th>
                    <th className="p-3">Assigned Driver</th>
                    <th className="p-3">Equipment Suite</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-gray-700">
                  {ambulances.map((amb) => (
                    <tr key={amb.id} className="hover:bg-gray-50">
                      <td className="p-3 font-bold text-gray-900">{amb.ambulance_id}</td>
                      <td className="p-3 font-mono">{amb.vehicle_number}</td>
                      <td className="p-3">
                        <span className="bg-slate-100 text-slate-800 px-2 py-0.5 rounded font-bold">
                          {amb.type}
                        </span>
                      </td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded font-bold ${
                            amb.status === 'AVAILABLE'
                              ? 'bg-green-100 text-green-700'
                              : amb.status === 'ASSIGNED'
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-amber-100 text-amber-700'
                          }`}
                        >
                          {amb.status}
                        </span>
                      </td>
                      <td className="p-3 font-semibold">{amb.current_node || 'N01'}</td>
                      <td className="p-3">
                        {amb.driver_name ? (
                          <span>{amb.driver_name} ({amb.driver_phone})</span>
                        ) : (
                          <span className="text-gray-400">Unassigned</span>
                        )}
                      </td>
                      <td className="p-3 max-w-xs truncate text-gray-500" title={amb.equipment}>
                        {amb.equipment}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Hospital Records & Bed Availability */}
      {activeTab === 'hospitals' && (
        <div className="p-4 flex-1">
          <div className="bg-white rounded-lg border shadow-sm p-4 space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h2 className="text-base font-bold text-gray-900">Pune Hospital Directory & Emergency Bed Availability</h2>
                <p className="text-xs text-gray-500">Live bed count per facility for triage and ambulance route assignment</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {hospitals.map((hosp) => (
                <div key={hosp.id} className="border rounded-lg p-4 bg-gray-50 space-y-3 text-xs">
                  <div className="flex justify-between items-start">
                    <div>
                      <h3 className="font-bold text-gray-900 text-sm">{hosp.name}</h3>
                      <span className="text-gray-500 block">{hosp.address}</span>
                      <span className="text-blue-600 block mt-0.5">Emergency Helpline: {hosp.phone}</span>
                    </div>
                    <span className="bg-green-100 text-green-800 px-2 py-0.5 rounded font-bold text-[10px]">
                      {hosp.node_id}
                    </span>
                  </div>

                  <div className="border-t pt-2 space-y-1.5">
                    <span className="font-semibold text-gray-700 block">Facility Beds (Sample Data):</span>
                    {hosp.facilities && hosp.facilities.length > 0 ? (
                      hosp.facilities.map((fac: any, idx: number) => (
                        <div key={idx} className="flex justify-between bg-white px-2 py-1 rounded border">
                          <span>{fac.facility_name}</span>
                          <span className="font-bold text-green-700">
                            {fac.available_beds} / {fac.total_beds} avail
                          </span>
                        </div>
                      ))
                    ) : (
                      <span className="text-gray-400">Emergency ward operational</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: System Analytics & Audit Logs */}
      {activeTab === 'analytics' && (
        <div className="p-4 flex-1 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Severity Breakdown */}
            <div className="bg-white p-4 rounded-lg border shadow-sm space-y-2 text-xs">
              <h3 className="font-bold text-gray-900 border-b pb-2 flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-red-600" /> Triage Severity Distribution
              </h3>
              <div className="space-y-1.5 pt-1">
                {analyticsData?.severity_breakdown?.map((item: any, i: number) => (
                  <div key={i} className="flex justify-between p-2 rounded bg-gray-50 border">
                    <span className="font-semibold text-gray-700">{item.severity}</span>
                    <span className="font-bold bg-red-100 text-red-700 px-2 py-0.5 rounded">
                      {item.count} cases
                    </span>
                  </div>
                )) || <div className="text-gray-400">No data</div>}
              </div>
            </div>

            {/* Type Breakdown */}
            <div className="bg-white p-4 rounded-lg border shadow-sm space-y-2 text-xs">
              <h3 className="font-bold text-gray-900 border-b pb-2 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-blue-600" /> Emergency Categories
              </h3>
              <div className="space-y-1.5 pt-1">
                {analyticsData?.type_breakdown?.map((item: any, i: number) => (
                  <div key={i} className="flex justify-between p-2 rounded bg-gray-50 border">
                    <span className="font-semibold text-gray-700">{item.emergency_type}</span>
                    <span className="font-bold bg-blue-100 text-blue-700 px-2 py-0.5 rounded">
                      {item.count} cases
                    </span>
                  </div>
                )) || <div className="text-gray-400">No data</div>}
              </div>
            </div>

            {/* Status Breakdown */}
            <div className="bg-white p-4 rounded-lg border shadow-sm space-y-2 text-xs">
              <h3 className="font-bold text-gray-900 border-b pb-2 flex items-center gap-1.5">
                <CheckCircle className="w-4 h-4 text-green-600" /> Lifecycle Status Breakdown
              </h3>
              <div className="space-y-1.5 pt-1">
                {analyticsData?.status_breakdown?.map((item: any, i: number) => (
                  <div key={i} className="flex justify-between p-2 rounded bg-gray-50 border">
                    <span className="font-semibold text-gray-700">{item.status}</span>
                    <span className="font-bold bg-green-100 text-green-700 px-2 py-0.5 rounded">
                      {item.count}
                    </span>
                  </div>
                )) || <div className="text-gray-400">No data</div>}
              </div>
            </div>
          </div>

          {/* Audit Logs Table */}
          <div className="bg-white rounded-lg border shadow-sm p-4 space-y-3">
            <h3 className="font-bold text-sm text-gray-900 border-b pb-2">
              Chronological Audit Trail (Doubly Linked List + SQLite Log)
            </h3>
            <div className="overflow-x-auto max-h-60 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-gray-600 font-semibold border-b">
                  <tr>
                    <th className="p-2.5">Timestamp</th>
                    <th className="p-2.5">Incident ID</th>
                    <th className="p-2.5">Action Executed</th>
                    <th className="p-2.5">Staff / Operator</th>
                    <th className="p-2.5">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-gray-700">
                  {analyticsData?.recent_audits?.map((log: any, idx: number) => (
                    <tr key={idx} className="hover:bg-gray-50">
                      <td className="p-2.5 text-gray-500 font-mono text-[11px]">{log.timestamp}</td>
                      <td className="p-2.5 font-bold text-gray-900">{log.emergency_id || 'SYSTEM'}</td>
                      <td className="p-2.5">
                        <span className="bg-slate-100 text-slate-800 px-2 py-0.5 rounded font-bold text-[10px]">
                          {log.action}
                        </span>
                      </td>
                      <td className="p-2.5 font-medium">{log.performed_by || 'Auto'}</td>
                      <td className="p-2.5 text-gray-600 max-w-sm truncate">{log.details}</td>
                    </tr>
                  )) || <tr><td colSpan={5} className="p-3 text-center text-gray-400">No logs yet</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          {/* Completed Trips History */}
          <div className="bg-white rounded-lg border shadow-sm p-4 space-y-3">
            <h3 className="font-bold text-sm text-gray-900 border-b pb-2">
              Completed Trips & Response Performance History
            </h3>
            <div className="overflow-x-auto max-h-60 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-gray-600 font-semibold border-b">
                  <tr>
                    <th className="p-2.5">Incident Code</th>
                    <th className="p-2.5">Patient</th>
                    <th className="p-2.5">Unit</th>
                    <th className="p-2.5">Simulated ETA</th>
                    <th className="p-2.5">Road Distance</th>
                    <th className="p-2.5">Completed At</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-gray-700">
                  {analyticsData?.completed_trips?.map((trip: any, idx: number) => (
                    <tr key={idx} className="hover:bg-gray-50">
                      <td className="p-2.5 font-bold text-gray-900">{trip.emergency_id}</td>
                      <td className="p-2.5">{trip.patient_name || 'Anonymous'} ({trip.emergency_type})</td>
                      <td className="p-2.5 font-bold text-blue-700">{trip.ambulance_id}</td>
                      <td className="p-2.5">{trip.eta_minutes} mins</td>
                      <td className="p-2.5">{trip.distance_km} km</td>
                      <td className="p-2.5 text-gray-500 font-mono text-[11px]">{trip.completed_at}</td>
                    </tr>
                  )) || <tr><td colSpan={6} className="p-3 text-center text-gray-400">No completed trips yet</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Emergency Modal */}
      {showCancelModal && selectedEmergency && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-sm w-full p-5 space-y-4 shadow-xl">
            <h3 className="font-bold text-gray-900 text-sm">Cancel Emergency {selectedEmergency.emergency_id}</h3>
            <p className="text-xs text-gray-500">
              Please specify a reason for cancellation. This will free any assigned ambulance and record an audit log.
            </p>
            <textarea
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="w-full border rounded p-2 text-xs h-20"
              placeholder="Reason for cancellation..."
            />
            <div className="flex justify-end gap-2 text-xs">
              <button
                onClick={() => setShowCancelModal(false)}
                className="px-3 py-1.5 text-gray-600 hover:bg-gray-100 rounded"
              >
                Go Back
              </button>
              <button
                onClick={handleCancelEmergency}
                className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white font-bold rounded"
              >
                Confirm Cancellation
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Dummy Ambulance & Driver Modal */}
      {showAddAmbModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl text-xs">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h3 className="font-bold text-gray-900 text-sm flex items-center gap-2">
                  <Truck className="w-4 h-4 text-red-600" /> Register Dummy Ambulance & Driver
                </h3>
                <p className="text-[11px] text-gray-500">
                  Instantly creates a new vehicle pin on the Pune map and registers driver credentials in SQLite.
                </p>
              </div>
              <button
                onClick={() => setShowAddAmbModal(false)}
                className="text-gray-400 hover:text-gray-700 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setCreatingAmb(true);
                try {
                  const res = await api.createAmbulance(token, {
                    ambulanceId: newAmbCode,
                    vehicleNumber: newVehNum,
                    type: newAmbType,
                    equipment: 'Oxygen,First Aid Kit,Defibrillator,AED,GPS Unit',
                    driverName: newDriverName,
                    driverPhone: newDriverPhone,
                    driverUsername: newDriverUser,
                    driverPassword: newDriverPass,
                    stationNode: newStationNode,
                  });
                  if (res.success) {
                    alert(`Ambulance ${newAmbCode} & Driver ${newDriverUser} successfully added to database!`);
                    setShowAddAmbModal(false);
                    refreshData();
                  } else {
                    alert(res.error || 'Failed to create ambulance');
                  }
                } catch (err) {
                  alert('Network or server error creating ambulance');
                } finally {
                  setCreatingAmb(false);
                }
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Ambulance Code</label>
                  <input
                    type="text"
                    value={newAmbCode}
                    onChange={(e) => setNewAmbCode(e.target.value)}
                    className="w-full border rounded p-2 text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">License Plate</label>
                  <input
                    type="text"
                    value={newVehNum}
                    onChange={(e) => setNewVehNum(e.target.value)}
                    className="w-full border rounded p-2 text-xs"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Ambulance Type</label>
                  <select
                    value={newAmbType}
                    onChange={(e) => setNewAmbType(e.target.value)}
                    className="w-full border rounded p-2 text-xs"
                  >
                    <option value="ALS">ALS (Advanced Life Support)</option>
                    <option value="BLS">BLS (Basic Life Support)</option>
                    <option value="MICU">MICU (Mobile ICU)</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Station Node in Pune</label>
                  <select
                    value={newStationNode}
                    onChange={(e) => setNewStationNode(e.target.value)}
                    className="w-full border rounded p-2 text-xs"
                  >
                    <option value="N01">N01 - Shivajinagar</option>
                    <option value="N02">N02 - Deccan Gymkhana</option>
                    <option value="N03">N03 - Kothrud</option>
                    <option value="N04">N04 - Hadapsar</option>
                    <option value="N05">N05 - Baner</option>
                    <option value="N06">N06 - Pimpri</option>
                    <option value="N07">N07 - Aundh</option>
                    <option value="N08">N08 - Camp</option>
                    <option value="N09">N09 - Viman Nagar</option>
                    <option value="N10">N10 - Koregaon Park</option>
                    <option value="N11">N11 - Swargate</option>
                    <option value="N12">N12 - Katraj</option>
                  </select>
                </div>
              </div>

              <div className="border-t pt-2 space-y-2">
                <span className="font-bold text-gray-800 block text-[11px] uppercase">
                  Linked Driver & Login Account:
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="font-bold text-gray-700 block mb-1">Driver Full Name</label>
                    <input
                      type="text"
                      value={newDriverName}
                      onChange={(e) => setNewDriverName(e.target.value)}
                      className="w-full border rounded p-2 text-xs"
                      required
                    />
                  </div>
                  <div>
                    <label className="font-bold text-gray-700 block mb-1">Driver Phone</label>
                    <input
                      type="text"
                      value={newDriverPhone}
                      onChange={(e) => setNewDriverPhone(e.target.value)}
                      className="w-full border rounded p-2 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="font-bold text-gray-700 block mb-1">Driver Login Username</label>
                    <input
                      type="text"
                      value={newDriverUser}
                      onChange={(e) => setNewDriverUser(e.target.value)}
                      className="w-full border rounded p-2 text-xs"
                      required
                    />
                  </div>
                  <div>
                    <label className="font-bold text-gray-700 block mb-1">Login Password</label>
                    <input
                      type="password"
                      value={newDriverPass}
                      onChange={(e) => setNewDriverPass(e.target.value)}
                      className="w-full border rounded p-2 text-xs"
                      required
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setShowAddAmbModal(false)}
                  className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingAmb}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold rounded text-xs shadow flex items-center gap-1.5"
                >
                  <Truck className="w-3.5 h-3.5" />
                  {creatingAmb ? 'Saving...' : 'Save to Database & Map'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
