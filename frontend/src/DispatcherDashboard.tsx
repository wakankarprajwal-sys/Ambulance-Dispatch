import React, { useEffect, useState } from 'react';
import { api } from './api';
import { PuneMap } from './PuneMap';
import { useToast } from './ToastContext';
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
  Search,
  Loader2,
  CheckCircle2,
  Layers,
} from 'lucide-react';

export const DispatcherDashboard: React.FC<{ token: string; onLogout: () => void; user: any }> = ({
  token,
  onLogout,
  user,
}) => {
  const { toast } = useToast();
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
  const [searchFilter, setSearchFilter] = useState('');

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
      console.error('Error refreshing dispatcher data', err);
    }
  };

  useEffect(() => {
    refreshData();
    const interval = setInterval(refreshData, 6000);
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
        console.error('Error calculating recommendation', err);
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
      toast({
        type: 'success',
        title: 'Ambulance Assigned',
        message: `Unit ${recommendation.ambulanceId} assigned to incident ${selectedEmergency.emergency_id}.`,
      });
      setSelectedEmergency(null);
      setRecommendation(null);
      refreshData();
    } catch (err) {
      toast({ type: 'error', title: 'Assignment Failed', message: 'Could not assign ambulance. Unit may be busy.' });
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
      toast({
        type: 'success',
        title: 'Candidate Dispatched',
        message: `Ambulance ${cand.ambulanceId} (${cand.distanceKm} km away) assigned to incident ${selectedEmergency.emergency_id}.`,
      });
      setSelectedEmergency(null);
      setRecommendation(null);
      refreshData();
    } catch (err) {
      toast({ type: 'error', title: 'Assignment Error', message: 'Failed to assign selected ambulance candidate.' });
    }
  };

  const handleCancelEmergency = async () => {
    if (!selectedEmergency) return;
    try {
      await api.cancelEmergency(token, selectedEmergency.emergency_id, cancelReason);
      toast({
        type: 'info',
        title: 'Request Cancelled',
        message: `Incident ${selectedEmergency.emergency_id} has been marked as cancelled.`,
      });
      setShowCancelModal(false);
      setSelectedEmergency(null);
      refreshData();
    } catch (err) {
      toast({ type: 'error', title: 'Cancellation Failed', message: 'Unable to cancel this emergency request.' });
    }
  };

  const handleSimulateCall = async () => {
    try {
      const call = await api.simulateIncomingCall(token);
      setIncomingCall(call);
      setShowCallForm(true);
      toast({ type: 'info', title: 'Incoming Helpline Call', message: `Simulated call ID ${call.callId} received.` });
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
      toast({
        type: 'success',
        title: 'Helpline Call Registered',
        message: `Created emergency ${res.emergencyId} in Pune dispatch queue.`,
      });
      setShowCallForm(false);
      setIncomingCall(null);
      setCallPatientName('');
      setCallContact('');
      refreshData();
    } catch (err) {
      toast({ type: 'error', title: 'Registration Failed', message: 'Could not register helpline call request.' });
    }
  };

  // Filter emergencies with search input
  const filteredEmergencies = emergencies.filter((emg) => {
    if (!searchFilter.trim()) return true;
    const q = searchFilter.toLowerCase();
    return (
      emg.emergency_id.toLowerCase().includes(q) ||
      (emg.patient_name && emg.patient_name.toLowerCase().includes(q)) ||
      (emg.address && emg.address.toLowerCase().includes(q)) ||
      (emg.emergency_type && emg.emergency_type.toLowerCase().includes(q))
    );
  });

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {/* Top Navbar */}
      <header className="glass-panel text-white px-6 py-3.5 flex justify-between items-center border-b border-white/10 sticky top-0 z-30 shadow-2xl backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-rose-600 to-red-500 flex items-center justify-center shadow-lg shadow-rose-600/30">
            <ShieldAlert className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-black text-sm tracking-wide text-white">Pune Dispatch Command Center</h1>
              <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
                LIVE OPS
              </span>
            </div>
            <span className="text-[11px] text-slate-400 font-medium">
              Real C++ Dijkstra Routing & Priority Queue Engine
            </span>
          </div>
        </div>

        {/* View Switcher Tabs */}
        <div className="hidden lg:flex gap-1 bg-slate-900/90 p-1.5 rounded-2xl border border-white/10 text-xs font-bold">
          <button
            onClick={() => setActiveTab('dispatch')}
            className={`px-3.5 py-1.5 rounded-xl transition cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'dispatch' ? 'bg-rose-600 text-white shadow-md shadow-rose-600/40' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" /> Dispatch & Routing
          </button>
          <button
            onClick={() => setActiveTab('ambulances')}
            className={`px-3.5 py-1.5 rounded-xl transition cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'ambulances' ? 'bg-rose-600 text-white shadow-md shadow-rose-600/40' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Truck className="w-3.5 h-3.5" /> Fleet & Maintenance ({ambulances.length})
          </button>
          <button
            onClick={() => setActiveTab('hospitals')}
            className={`px-3.5 py-1.5 rounded-xl transition cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'hospitals' ? 'bg-rose-600 text-white shadow-md shadow-rose-600/40' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" /> Hospital Beds
          </button>
          <button
            onClick={() => setActiveTab('analytics')}
            className={`px-3.5 py-1.5 rounded-xl transition cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'analytics' ? 'bg-rose-600 text-white shadow-md shadow-rose-600/40' : 'text-slate-400 hover:text-white'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" /> Analytics & Logs
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="text-slate-400 hidden xl:inline">
            Dispatcher: <strong className="text-white">{user?.fullName || 'Operator'}</strong>
          </span>

          <button
            onClick={handleSimulateCall}
            className="bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 px-3 py-1.5 rounded-xl flex items-center gap-1.5 font-bold transition shadow-sm cursor-pointer"
          >
            <PhoneCall className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
            <span className="hidden sm:inline">Simulate Helpline Call</span>
          </button>

          <button
            onClick={() => {
              refreshData();
              toast({ type: 'info', title: 'Data Refreshed', message: 'Operational database records updated.' });
            }}
            className="p-2 rounded-xl glass-card text-slate-300 hover:text-white transition border border-white/10 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4" />
          </button>

          <button
            onClick={onLogout}
            className="p-2 rounded-xl glass-card text-slate-400 hover:text-rose-400 transition border border-white/10 cursor-pointer"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Simulated Call Banner */}
      {incomingCall && showCallForm && (
        <div className="bg-amber-500/10 border-b border-amber-500/30 text-amber-200 px-6 py-3 flex flex-col md:flex-row justify-between items-center text-xs font-medium gap-3 animate-in fade-in duration-200">
          <div className="flex items-center gap-2">
            <PhoneCall className="w-4 h-4 text-amber-400 animate-bounce" />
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
              className="p-1.5 rounded-lg text-xs bg-slate-900 border border-white/20 text-white"
              required
            />
            <input
              type="text"
              placeholder="Contact No"
              value={callContact}
              onChange={(e) => setCallContact(e.target.value)}
              className="p-1.5 rounded-lg text-xs bg-slate-900 border border-white/20 text-white w-28"
            />
            <input
              type="text"
              placeholder="Pune Address"
              value={callAddress}
              onChange={(e) => setCallAddress(e.target.value)}
              className="p-1.5 rounded-lg text-xs bg-slate-900 border border-white/20 text-white w-36"
              required
            />
            <select
              value={callType}
              onChange={(e) => setCallType(e.target.value)}
              className="p-1.5 rounded-lg text-xs bg-slate-900 border border-white/20 text-white"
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
              className="p-1.5 rounded-lg text-xs bg-slate-900 border border-white/20 text-white font-bold"
            >
              <option value="CRITICAL">CRITICAL</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
            </select>
            <button
              type="submit"
              className="bg-amber-600 hover:bg-amber-500 text-white font-bold px-3 py-1.5 rounded-lg cursor-pointer"
            >
              Register Call
            </button>
            <button
              type="button"
              onClick={() => {
                setShowCallForm(false);
                setIncomingCall(null);
              }}
              className="text-slate-400 hover:text-white px-2 cursor-pointer"
            >
              Dismiss
            </button>
          </form>
        </div>
      )}

      {/* Operational Overview Stats Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 p-4 glass-panel border-b border-white/5 text-xs">
        <div className="glass-card p-3 rounded-2xl border border-white/5 space-y-0.5">
          <span className="text-slate-400 font-medium block">Pending Requests</span>
          <span className="text-xl font-black text-rose-400">{stats?.pending_requests ?? 0}</span>
          <span className="text-[10px] text-slate-500 block">In Priority Queue</span>
        </div>
        <div className="glass-card p-3 rounded-2xl border border-white/5 space-y-0.5">
          <span className="text-slate-400 font-medium block">Active Trips</span>
          <span className="text-xl font-black text-blue-400">{stats?.active_requests ?? 0}</span>
          <span className="text-[10px] text-slate-500 block">En Route / Transport</span>
        </div>
        <div className="glass-card p-3 rounded-2xl border border-white/5 space-y-0.5">
          <span className="text-slate-400 font-medium block">Available Ambulances</span>
          <span className="text-xl font-black text-emerald-400">
            {stats?.available_ambulances ?? 0} <span className="text-xs text-slate-400 font-normal">/ {stats?.total_ambulances ?? 0}</span>
          </span>
          <span className="text-[10px] text-slate-500 block">Ready in Fleet</span>
        </div>
        <div className="glass-card p-3 rounded-2xl border border-white/5 space-y-0.5">
          <span className="text-slate-400 font-medium block">Available Drivers</span>
          <span className="text-xl font-black text-indigo-400">{stats?.available_drivers ?? 0}</span>
          <span className="text-[10px] text-slate-500 block">On Active Duty</span>
        </div>
        <div className="glass-card p-3 rounded-2xl border border-white/5 space-y-0.5">
          <span className="text-slate-400 font-medium block">Completed Trips</span>
          <span className="text-xl font-black text-slate-200">{stats?.completed_trips ?? 0}</span>
          <span className="text-[10px] text-slate-500 block">Admitted & Logged</span>
        </div>
        <div className="glass-card p-3 rounded-2xl border border-white/5 space-y-0.5">
          <span className="text-slate-400 font-medium block">Graph Topology</span>
          <span className="text-xl font-black text-purple-400">
            {stats?.graphNodes ?? 20} <span className="text-xs text-slate-400 font-normal">nodes</span>
          </span>
          <span className="text-[10px] text-slate-500 block">{stats?.graphEdges ?? 70} weighted edges</span>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: Dispatch & Routing Workspace */}
      {/* ========================================================================= */}
      {activeTab === 'dispatch' && (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 items-start">
          {/* Left: Queue & Search (4 cols) */}
          <div className="lg:col-span-4 flex flex-col glass-panel border border-white/10 rounded-3xl shadow-xl overflow-hidden">
            <div className="p-3.5 border-b border-white/10 space-y-2.5 bg-slate-900/60">
              <div className="flex justify-between items-center">
                <h2 className="font-extrabold text-sm text-white flex items-center gap-2">
                  <span>Incident Queue</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 font-mono font-bold">
                    {filteredEmergencies.length}
                  </span>
                </h2>

                <div className="flex bg-slate-950 p-1 rounded-xl border border-white/10 text-[11px] font-bold">
                  {(['pending', 'active', 'all'] as const).map((f) => (
                    <button
                      key={f}
                      onClick={() => setFilter(f)}
                      className={`px-2.5 py-1 rounded-lg capitalize transition cursor-pointer ${
                        filter === f ? 'bg-rose-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {/* Filter search bar */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Filter by ID, patient, address..."
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  className="w-full glass-card border border-white/10 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-hidden"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-white/5 max-h-[620px]">
              {filteredEmergencies.length === 0 ? (
                <div className="p-8 text-center text-slate-500 text-xs space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-slate-600 mx-auto" />
                  <p className="font-medium text-slate-400">No matching requests in this queue</p>
                  <span className="text-[11px] block">Incoming requests will appear here in real-time.</span>
                </div>
              ) : (
                filteredEmergencies.map((emg) => (
                  <div
                    key={emg.emergency_id}
                    onClick={() => handleSelectEmergency(emg)}
                    className={`p-3.5 cursor-pointer hover:bg-white/5 transition text-xs space-y-1.5 ${
                      selectedEmergency?.emergency_id === emg.emergency_id
                        ? 'bg-rose-500/10 border-l-4 border-rose-500'
                        : ''
                    }`}
                  >
                    <div className="flex justify-between items-center">
                      <span className="font-extrabold text-white">{emg.emergency_id}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          emg.severity === 'CRITICAL'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                            : emg.severity === 'HIGH'
                            ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40'
                            : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        }`}
                      >
                        {emg.severity}
                      </span>
                    </div>

                    <div className="text-slate-300 font-semibold flex items-center justify-between">
                      <span>{emg.patient_name || 'Emergency Patient'}</span>
                      <span className="text-[11px] text-slate-400 font-normal">{emg.emergency_type}</span>
                    </div>

                    <div className="text-slate-400 text-[11px] flex justify-between items-center pt-0.5">
                      <span className="truncate max-w-[200px]">{emg.address || 'Pune Area'}</span>
                      <span
                        className={`uppercase font-bold text-[10px] px-1.5 py-0.2 rounded ${
                          emg.status === 'PENDING'
                            ? 'text-amber-400'
                            : emg.status === 'ASSIGNED'
                            ? 'text-blue-400'
                            : emg.status === 'COMPLETED'
                            ? 'text-emerald-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {emg.status}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Right: Map & Dispatch Workspace (8 cols) */}
          <div className="lg:col-span-8 space-y-4 flex flex-col">
            <div className="flex-1 min-h-[400px]">
              <PuneMap
                height="420px"
                ambulances={ambulances}
                hospitals={hospitals}
                emergencies={emergencies}
                routePath={recommendation?.routePath || []}
                selectedLocation={selectedEmergency ? [selectedEmergency.latitude, selectedEmergency.longitude] : null}
                showServiceBoundary={true}
              />
            </div>

            {/* Recommendation & Assignment Panel */}
            {selectedEmergency && (
              <div className="glass-panel border-2 border-rose-500/40 rounded-3xl p-5 shadow-2xl space-y-4 animate-in fade-in duration-200">
                <div className="flex justify-between items-start border-b border-white/10 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-black uppercase text-rose-400 tracking-wider">
                        INCIDENT SELECTED
                      </span>
                      <h3 className="font-black text-lg text-white">
                        {selectedEmergency.emergency_id}
                      </h3>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Patient: <strong className="text-slate-200">{selectedEmergency.patient_name || 'Patient'}</strong> &bull; Location: {selectedEmergency.address}
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={() => setShowCancelModal(true)}
                      className="text-rose-400 hover:text-rose-300 text-xs font-bold flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-card transition cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Cancel Request
                    </button>
                    <button
                      onClick={() => setSelectedEmergency(null)}
                      className="text-slate-400 hover:text-white text-xs px-2.5 py-1.5 transition cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>

                {loadingRec ? (
                  <div className="text-xs text-slate-300 py-6 flex items-center justify-center gap-2.5">
                    <Loader2 className="w-5 h-5 animate-spin text-rose-500" />
                    <span>Executing C++ Dijkstra Shortest-Path & Priority Queue algorithm...</span>
                  </div>
                ) : recommendation?.found ? (
                  <div className="space-y-4">
                    {/* Primary Candidate Card */}
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3 p-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 text-xs">
                      <div>
                        <span className="text-slate-400 block text-[10px] font-bold uppercase">Recommended Unit</span>
                        <strong className="text-rose-300 text-base font-black">
                          {recommendation.ambulanceId} ({recommendation.ambulanceType})
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] font-bold uppercase">On-Duty Driver</span>
                        <strong className="text-white text-sm">{recommendation.driverName || 'Available'}</strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] font-bold uppercase">Estimated ETA</span>
                        <strong className="text-rose-400 text-base font-black">{recommendation.etaMinutes} mins</strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] font-bold uppercase">Road Distance</span>
                        <strong className="text-white text-base font-black">{recommendation.distanceKm} km</strong>
                      </div>
                    </div>

                    <p className="text-xs text-slate-300 italic">
                      Graph Routing Result: {recommendation.reason}
                    </p>

                    {/* Dijkstra Candidates Ranked by Road Distance */}
                    {recommendation?.candidates && recommendation.candidates.length > 0 && (
                      <div className="space-y-2.5 pt-2 border-t border-white/10">
                        <span className="font-extrabold text-white text-xs block">
                          All Available Ambulances Ranked by Dijkstra Road Distance:
                        </span>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          {recommendation.candidates.map((cand: any) => (
                            <div
                              key={cand.ambulanceId}
                              className={`p-3 rounded-2xl border text-xs flex justify-between items-center transition ${
                                recommendation.ambulanceId === cand.ambulanceId
                                  ? 'bg-rose-500/20 border-rose-500 ring-1 ring-rose-500'
                                  : 'glass-card border-white/10 hover:border-white/20'
                              }`}
                            >
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-1.5">
                                  <strong className="text-white font-extrabold">{cand.ambulanceId}</strong>
                                  <span className="bg-slate-800 text-slate-300 text-[9px] font-bold px-1.5 py-0.2 rounded">
                                    {cand.type}
                                  </span>
                                  {cand.isRecommended && (
                                    <span className="bg-emerald-500/20 text-emerald-300 text-[9px] font-bold px-1.5 py-0.2 rounded border border-emerald-500/30">
                                      Optimal Unit
                                    </span>
                                  )}
                                </div>
                                <span className="text-slate-400 block text-[11px]">Driver: {cand.driverName}</span>
                                <span className="text-rose-400 font-bold block text-[11px]">
                                  {cand.distanceKm} km away &bull; {cand.etaMinutes} mins ETA
                                </span>
                              </div>

                              <div className="flex flex-col gap-1.5 items-end">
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
                                  className="text-[11px] text-blue-400 hover:text-blue-300 font-bold cursor-pointer"
                                >
                                  Preview Route
                                </button>
                                <button
                                  onClick={() => handleAssignCandidate(cand)}
                                  className="bg-slate-800 hover:bg-slate-700 text-white font-bold text-[11px] px-3 py-1.5 rounded-xl border border-white/10 cursor-pointer shadow-md"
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
                    <div className="pt-2 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                      <div>
                        <span className="font-extrabold text-white block">Assign Receiving Hospital:</span>
                        <span className="text-slate-400 text-[11px]">Direct ambulance to facility with available emergency beds</span>
                      </div>
                      <select
                        value={selectedHospitalId}
                        onChange={(e) => setSelectedHospitalId(e.target.value)}
                        className="p-2 rounded-xl border border-white/10 bg-slate-900 font-semibold text-xs text-white focus:outline-hidden"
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
                        className="bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-extrabold py-3 px-5 rounded-2xl text-xs shadow-xl flex items-center gap-2 cursor-pointer sos-glow"
                      >
                        <CheckCircle className="w-4 h-4" /> Confirm & Dispatch Recommended Ambulance ({recommendation.ambulanceId})
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 py-3">
                    {recommendation?.message || 'No automatic recommendation available for this status.'}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: Fleet & Maintenance Records */}
      {/* ========================================================================= */}
      {activeTab === 'ambulances' && (
        <div className="p-4 flex-1">
          <div className="glass-panel rounded-3xl border border-white/10 shadow-2xl p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-white/10 pb-4">
              <div>
                <h2 className="text-lg font-black text-white">Pune Fleet & Driver Registry</h2>
                <p className="text-xs text-slate-400">Track vehicle status, life-support hardware, and driver duty accounts in SQLite</p>
              </div>
              <button
                onClick={() => {
                  setNewAmbCode(`AMB-00${ambulances.length + 1}`);
                  setNewVehNum(`MH12-EF-${3000 + ambulances.length}`);
                  setNewDriverName(`Driver Unit ${ambulances.length + 1}`);
                  setNewDriverUser(`driver_${ambulances.length + 1}`);
                  setShowAddAmbModal(true);
                }}
                className="bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-2 cursor-pointer transition"
              >
                <Truck className="w-4 h-4" /> + Register Dummy Ambulance & Driver
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900/60 text-slate-400 font-extrabold border-b border-white/10">
                  <tr>
                    <th className="p-3">Vehicle Code</th>
                    <th className="p-3">License Plate</th>
                    <th className="p-3">Type</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Station Node</th>
                    <th className="p-3">Assigned Driver</th>
                    <th className="p-3">Life-Support Equipment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-slate-300">
                  {ambulances.map((amb) => (
                    <tr key={amb.id} className="hover:bg-white/5 transition">
                      <td className="p-3 font-extrabold text-white">{amb.ambulance_id}</td>
                      <td className="p-3 font-mono text-slate-400">{amb.vehicle_number}</td>
                      <td className="p-3">
                        <span className="bg-slate-800 text-slate-200 px-2 py-0.5 rounded-md font-bold text-[10px]">
                          {amb.type}
                        </span>
                      </td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded-full font-bold text-[10px] uppercase ${
                            amb.status === 'AVAILABLE'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : amb.status === 'ASSIGNED'
                              ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                              : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                          }`}
                        >
                          {amb.status}
                        </span>
                      </td>
                      <td className="p-3 font-semibold text-slate-200">{amb.current_node || 'N01'}</td>
                      <td className="p-3">
                        {amb.driver_name ? (
                          <span>{amb.driver_name} ({amb.driver_phone})</span>
                        ) : (
                          <span className="text-slate-500">Unassigned</span>
                        )}
                      </td>
                      <td className="p-3 max-w-xs truncate text-slate-400" title={amb.equipment}>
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

      {/* ========================================================================= */}
      {/* TAB 3: Hospital Records & Bed Availability */}
      {/* ========================================================================= */}
      {activeTab === 'hospitals' && (
        <div className="p-4 flex-1">
          <div className="glass-panel rounded-3xl border border-white/10 shadow-2xl p-6 space-y-4">
            <div className="border-b border-white/10 pb-4">
              <h2 className="text-lg font-black text-white">Pune Hospital Network & Bed Capacity</h2>
              <p className="text-xs text-slate-400">Real-time facility capacity for ambulance triage and destination assignment</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {hospitals.map((hosp) => (
                <div key={hosp.id} className="glass-card rounded-2xl p-4 border border-white/10 space-y-3 text-xs">
                  <div className="flex justify-between items-start">
                    <div>
                      <h3 className="font-extrabold text-white text-sm">{hosp.name}</h3>
                      <span className="text-slate-400 block text-[11px]">{hosp.address}</span>
                      <span className="text-blue-400 block mt-1 font-bold">Helpline: {hosp.phone}</span>
                    </div>
                    <span className="bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full font-bold text-[10px] border border-emerald-500/30">
                      {hosp.node_id}
                    </span>
                  </div>

                  <div className="border-t border-white/10 pt-2.5 space-y-1.5">
                    <span className="font-bold text-slate-300 block text-[10px] uppercase">Facility Beds:</span>
                    {hosp.facilities && hosp.facilities.length > 0 ? (
                      hosp.facilities.map((fac: any, idx: number) => (
                        <div key={idx} className="flex justify-between bg-slate-900/60 px-2.5 py-1.5 rounded-xl border border-white/5">
                          <span className="text-slate-300">{fac.facility_name}</span>
                          <span className="font-bold text-emerald-400">
                            {fac.available_beds} / {fac.total_beds} available
                          </span>
                        </div>
                      ))
                    ) : (
                      <span className="text-slate-500">Emergency unit operational</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: System Analytics & Audit Logs */}
      {/* ========================================================================= */}
      {activeTab === 'analytics' && (
        <div className="p-4 flex-1 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="glass-panel p-4 rounded-3xl border border-white/10 shadow-lg space-y-2 text-xs">
              <h3 className="font-extrabold text-white border-b border-white/10 pb-2 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-rose-500" /> Triage Severity Breakdown
              </h3>
              <div className="space-y-1.5 pt-1">
                {analyticsData?.severity_breakdown?.map((item: any, i: number) => (
                  <div key={i} className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-white/5">
                    <span className="font-bold text-slate-300">{item.severity}</span>
                    <span className="font-black bg-rose-500/20 text-rose-300 px-2 py-0.5 rounded-md">
                      {item.count} cases
                    </span>
                  </div>
                )) || <div className="text-slate-500">No data</div>}
              </div>
            </div>

            <div className="glass-panel p-4 rounded-3xl border border-white/10 shadow-lg space-y-2 text-xs">
              <h3 className="font-extrabold text-white border-b border-white/10 pb-2 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-blue-500" /> Emergency Categories
              </h3>
              <div className="space-y-1.5 pt-1">
                {analyticsData?.type_breakdown?.map((item: any, i: number) => (
                  <div key={i} className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-white/5">
                    <span className="font-bold text-slate-300">{item.emergency_type}</span>
                    <span className="font-black bg-blue-500/20 text-blue-300 px-2 py-0.5 rounded-md">
                      {item.count} cases
                    </span>
                  </div>
                )) || <div className="text-slate-500">No data</div>}
              </div>
            </div>

            <div className="glass-panel p-4 rounded-3xl border border-white/10 shadow-lg space-y-2 text-xs">
              <h3 className="font-extrabold text-white border-b border-white/10 pb-2 flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500" /> Lifecycle Status Breakdown
              </h3>
              <div className="space-y-1.5 pt-1">
                {analyticsData?.status_breakdown?.map((item: any, i: number) => (
                  <div key={i} className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-white/5">
                    <span className="font-bold text-slate-300">{item.status}</span>
                    <span className="font-black bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-md">
                      {item.count}
                    </span>
                  </div>
                )) || <div className="text-slate-500">No data</div>}
              </div>
            </div>
          </div>

          {/* Audit Logs Table */}
          <div className="glass-panel rounded-3xl border border-white/10 shadow-lg p-5 space-y-3">
            <h3 className="font-extrabold text-sm text-white border-b border-white/10 pb-2">
              Chronological Audit Trail (Doubly Linked List + SQLite Engine)
            </h3>
            <div className="overflow-x-auto max-h-60 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900/60 text-slate-400 font-bold border-b border-white/10">
                  <tr>
                    <th className="p-2.5">Timestamp</th>
                    <th className="p-2.5">Incident ID</th>
                    <th className="p-2.5">Action Executed</th>
                    <th className="p-2.5">Operator</th>
                    <th className="p-2.5">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-slate-300">
                  {analyticsData?.recent_audits?.map((log: any, idx: number) => (
                    <tr key={idx} className="hover:bg-white/5 transition">
                      <td className="p-2.5 text-slate-500 font-mono text-[11px]">{log.timestamp}</td>
                      <td className="p-2.5 font-bold text-white">{log.emergency_id || 'SYSTEM'}</td>
                      <td className="p-2.5">
                        <span className="bg-slate-800 text-slate-200 px-2 py-0.5 rounded font-bold text-[10px]">
                          {log.action}
                        </span>
                      </td>
                      <td className="p-2.5 font-medium">{log.performed_by || 'Auto'}</td>
                      <td className="p-2.5 text-slate-400 max-w-sm truncate">{log.details}</td>
                    </tr>
                  )) || <tr><td colSpan={5} className="p-3 text-center text-slate-500">No logs yet</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Emergency Modal */}
      {showCancelModal && selectedEmergency && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50 backdrop-blur-xs">
          <div className="glass-panel border border-white/20 rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95">
            <h3 className="font-black text-white text-base">Cancel Incident {selectedEmergency.emergency_id}</h3>
            <p className="text-xs text-slate-400">
              Please specify a reason for cancellation. Any assigned vehicle will be freed in SQLite and the priority queue.
            </p>
            <textarea
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="w-full glass-card border border-white/10 rounded-2xl p-3 text-xs h-24 text-white focus:outline-hidden"
              placeholder="Reason for cancellation..."
            />
            <div className="flex justify-end gap-2 text-xs">
              <button
                onClick={() => setShowCancelModal(false)}
                className="px-4 py-2 text-slate-400 hover:text-white rounded-xl transition cursor-pointer"
              >
                Go Back
              </button>
              <button
                onClick={handleCancelEmergency}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl transition cursor-pointer shadow-lg"
              >
                Confirm Cancellation
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Dummy Ambulance & Driver Modal */}
      {showAddAmbModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50 backdrop-blur-xs">
          <div className="glass-panel border border-white/20 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl text-xs animate-in zoom-in-95">
            <div className="flex justify-between items-center border-b border-white/10 pb-3">
              <div>
                <h3 className="font-black text-white text-base flex items-center gap-2">
                  <Truck className="w-5 h-5 text-rose-500" /> Register Dummy Ambulance & Driver
                </h3>
                <p className="text-[11px] text-slate-400">
                  Instantly creates a new vehicle on the Pune map and registers driver credentials in SQLite.
                </p>
              </div>
              <button
                onClick={() => setShowAddAmbModal(false)}
                className="text-slate-400 hover:text-white text-base font-bold cursor-pointer"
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
                    toast({
                      type: 'success',
                      title: 'Ambulance Registered',
                      message: `Ambulance ${newAmbCode} & Driver ${newDriverUser} successfully added to database!`,
                    });
                    setShowAddAmbModal(false);
                    refreshData();
                  } else {
                    toast({ type: 'error', title: 'Registration Failed', message: res.error || 'Failed to create ambulance' });
                  }
                } catch (err) {
                  toast({ type: 'error', title: 'Server Error', message: 'Network or server error creating ambulance' });
                } finally {
                  setCreatingAmb(false);
                }
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-300 block mb-1">Ambulance Code</label>
                  <input
                    type="text"
                    value={newAmbCode}
                    onChange={(e) => setNewAmbCode(e.target.value)}
                    className="w-full glass-card border border-white/10 rounded-xl p-2.5 text-xs text-white"
                    required
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-300 block mb-1">License Plate</label>
                  <input
                    type="text"
                    value={newVehNum}
                    onChange={(e) => setNewVehNum(e.target.value)}
                    className="w-full glass-card border border-white/10 rounded-xl p-2.5 text-xs text-white"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-300 block mb-1">Ambulance Type</label>
                  <select
                    value={newAmbType}
                    onChange={(e) => setNewAmbType(e.target.value)}
                    className="w-full glass-card border border-white/10 rounded-xl p-2.5 text-xs text-white bg-slate-900"
                  >
                    <option value="ALS">ALS (Advanced Life Support)</option>
                    <option value="BLS">BLS (Basic Life Support)</option>
                    <option value="MICU">MICU (Mobile ICU)</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-300 block mb-1">Station Node in Pune</label>
                  <select
                    value={newStationNode}
                    onChange={(e) => setNewStationNode(e.target.value)}
                    className="w-full glass-card border border-white/10 rounded-xl p-2.5 text-xs text-white bg-slate-900"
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

              <div className="border-t border-white/10 pt-2 space-y-2">
                <span className="font-bold text-rose-400 block text-[11px] uppercase">
                  Linked Driver & Login Account:
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Driver Full Name</label>
                    <input
                      type="text"
                      value={newDriverName}
                      onChange={(e) => setNewDriverName(e.target.value)}
                      className="w-full glass-card border border-white/10 rounded-xl p-2.5 text-xs text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Driver Phone</label>
                    <input
                      type="text"
                      value={newDriverPhone}
                      onChange={(e) => setNewDriverPhone(e.target.value)}
                      className="w-full glass-card border border-white/10 rounded-xl p-2.5 text-xs text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Driver Username</label>
                    <input
                      type="text"
                      value={newDriverUser}
                      onChange={(e) => setNewDriverUser(e.target.value)}
                      className="w-full glass-card border border-white/10 rounded-xl p-2.5 text-xs text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Login Password</label>
                    <input
                      type="password"
                      value={newDriverPass}
                      onChange={(e) => setNewDriverPass(e.target.value)}
                      className="w-full glass-card border border-white/10 rounded-xl p-2.5 text-xs text-white"
                      required
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setShowAddAmbModal(false)}
                  className="px-4 py-2 text-slate-400 hover:text-white rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingAmb}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl text-xs shadow-lg flex items-center gap-1.5 cursor-pointer"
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
