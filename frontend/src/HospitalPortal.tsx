import React, { useEffect, useState, useRef } from 'react';
import { api, getApiBaseUrl } from './api';
import { useToast } from './ToastContext';
import { playEmergencyAlertSound } from './soundService';
import {
  Building2,
  BedDouble,
  Ambulance,
  Clock,
  CheckCircle2,
  XCircle,
  Phone,
  RefreshCw,
  ShieldAlert,
  Activity,
  Plus,
  Minus,
  Loader2,
  AlertTriangle,
  MapPin,
} from 'lucide-react';

interface FacilityItem {
  id: number;
  facility: string;
  available: number;
  total: number;
  updated_at?: string;
}

interface IncomingItem {
  id: number;
  emergency_id: string;
  patient_name: string;
  contact_number: string;
  address: string;
  emergency_type: string;
  severity: string;
  additional_info: string;
  status: string;
  hospital_ack: 'PENDING' | 'ACCEPTED' | 'DECLINED';
  ambulance_code?: string | null;
  ambulance_type?: string | null;
  driver_name?: string | null;
  driver_phone?: string | null;
  eta_minutes?: number | null;
  distance_km?: number | null;
  created_at?: string;
  assigned_at?: string;
}

function formatTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
}

export const HospitalPortal: React.FC<{
  token: string;
  user: any;
  onLogout: () => void;
}> = ({ token, user }) => {
  const { toast } = useToast();
  const [hospital, setHospital] = useState<any>(null);
  const [incoming, setIncoming] = useState<IncomingItem[]>([]);
  const [completedCount, setCompletedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [savingBed, setSavingBed] = useState<string | null>(null);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [declineTarget, setDeclineTarget] = useState<IncomingItem | null>(null);
  const [declineReason, setDeclineReason] = useState('All ER / ICU beds currently occupied');
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [lastSynced, setLastSynced] = useState('');
  const prevIncomingCount = useRef(0);

  const loadData = async (silent = false) => {
    try {
      const [meRes, incRes] = await Promise.all([
        api.getHospitalMe(token),
        api.getHospitalIncoming(token),
      ]);
      setHospital(meRes?.data || meRes);
      const list: IncomingItem[] = incRes?.incoming || incRes?.data?.incoming || [];
      setIncoming(list);
      setCompletedCount(incRes?.completed_count ?? incRes?.data?.completed_count ?? 0);
      setLastSynced(new Date().toLocaleTimeString('en-IN', { hour12: false }));

      if (list.length > prevIncomingCount.current && prevIncomingCount.current > 0) {
        playEmergencyAlertSound();
        toast({
          type: 'info',
          title: 'Incoming Emergency Ambulance!',
          message: `A new patient is en route to ${user?.name || 'your ER'}.`,
        });
      }
      prevIncomingCount.current = list.length;
    } catch (err: any) {
      if (!silent) {
        toast({
          type: 'error',
          title: 'Sync Error',
          message: err?.message || 'Could not load hospital ER feed.',
        });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    const timer = window.setInterval(() => void loadData(true), 12000);
    return () => window.clearInterval(timer);
  }, [token]);

  // Real-time WebSocket updates
  const loadDataRef = useRef<() => void>(() => {});
  loadDataRef.current = () => void loadData(true);
  useEffect(() => {
    if (!token) return;
    let ws: WebSocket | null = null;
    try {
      const wsBase = getApiBaseUrl().replace(/\/api$/, '').replace(/^http/, 'ws');
      ws = new WebSocket(`${wsBase}/ws/dispatcher`);
      ws.onmessage = () => loadDataRef.current();
    } catch {
      // Fallback polling remains active
    }
    return () => {
      if (ws && ws.readyState <= WebSocket.OPEN) ws.close();
    };
  }, [token]);

  const handleAdjustBed = async (fac: FacilityItem, delta: number) => {
    const nextAvail = Math.max(0, Math.min(fac.total, fac.available + delta));
    if (nextAvail === fac.available) return;
    setSavingBed(fac.facility);
    try {
      await api.updateHospitalBed(token, {
        facility_name: fac.facility,
        available_beds: nextAvail,
        total_beds: fac.total,
      });
      await loadData(true);
      toast({
        type: 'success',
        title: `${fac.facility} Updated`,
        message: `Available beds set to ${nextAvail} / ${fac.total}.`,
      });
    } catch (err: any) {
      toast({ type: 'error', title: 'Update Failed', message: err?.message || 'Could not update beds.' });
    } finally {
      setSavingBed(null);
    }
  };

  const handleToggleAccepting = async () => {
    if (!hospital) return;
    setTogglingStatus(true);
    const next = !hospital.emergency_capable;
    try {
      await api.updateHospitalStatus(token, next);
      await loadData(true);
      toast({
        type: next ? 'success' : 'info',
        title: next ? 'ER Open — Accepting Patients' : 'ER On Diversion',
        message: next
          ? 'Dispatchers can now route incoming ambulances to your hospital.'
          : 'Your hospital is marked on diversion in dispatch recommendations.',
      });
    } catch (err: any) {
      toast({ type: 'error', title: 'Status Error', message: err?.message || 'Failed to update ER status.' });
    } finally {
      setTogglingStatus(false);
    }
  };

  const handleAccept = async (item: IncomingItem) => {
    setRespondingId(item.emergency_id);
    try {
      await api.respondHospitalRequest(token, item.emergency_id, 'ACCEPT', 'ER bay & medical team ready');
      await loadData(true);
      toast({
        type: 'success',
        title: 'Patient Acknowledged',
        message: `ER bay confirmed ready for #${item.emergency_id}.`,
      });
    } catch (err: any) {
      toast({ type: 'error', title: 'Action Failed', message: err?.message || 'Could not acknowledge patient.' });
    } finally {
      setRespondingId(null);
    }
  };

  const handleConfirmDecline = async () => {
    if (!declineTarget) return;
    setRespondingId(declineTarget.emergency_id);
    try {
      await api.respondHospitalRequest(
        token,
        declineTarget.emergency_id,
        'DECLINE',
        declineReason || 'No ER bed available'
      );
      setDeclineTarget(null);
      await loadData(true);
      toast({
        type: 'info',
        title: 'Request Declined & Diverted',
        message: 'Reserved bed released and Dispatcher alerted to reroute ambulance.',
      });
    } catch (err: any) {
      toast({ type: 'error', title: 'Decline Failed', message: err?.message || 'Could not decline request.' });
    } finally {
      setRespondingId(null);
    }
  };

  const facilities: FacilityItem[] = hospital?.facilities || [];
  const totalAvail = facilities.reduce((s, f) => s + (f.available || 0), 0);
  const totalBeds = facilities.reduce((s, f) => s + (f.total || 0), 0);
  const icuFac = facilities.find((f) => f.facility.toLowerCase().includes('icu'));

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center p-12 text-slate-400 gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
        <span className="text-sm font-medium">Loading Hospital ER Command...</span>
      </div>
    );
  }

  return (
    <div className="flex-1 ops-app-bg p-4 sm:p-6 max-w-7xl mx-auto w-full space-y-5">
      {/* Hospital Banner & ER Toggle */}
      <div className="steel-frame p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center text-white shadow-lg shadow-emerald-600/30 shrink-0">
            <Building2 className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                {hospital?.name || user?.name}
              </h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                {hospital?.hospital_id || user?.hospital_code}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mt-1">
              <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> {hospital?.address || 'Pune'}</span>
              {hospital?.phone && (
                <span className="flex items-center gap-1 font-mono"><Phone className="w-3.5 h-3.5" /> {hospital.phone}</span>
              )}
              {lastSynced && <span className="font-mono text-[11px]">Synced {lastSynced}</span>}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleToggleAccepting}
            disabled={togglingStatus}
            className={`px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider border flex items-center gap-2 transition cursor-pointer ${
              hospital?.emergency_capable
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/25'
                : 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/40 hover:bg-rose-500/25'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${hospital?.emergency_capable ? 'bg-emerald-400 animate-pulse' : 'bg-rose-500'}`} />
            {hospital?.emergency_capable ? 'Accepting Emergencies' : 'ER On Diversion'}
          </button>
          <button
            type="button"
            onClick={() => void loadData()}
            className="ops-btn cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="steel-frame p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-bold flex items-center justify-between">
            Incoming Patients <Ambulance className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-3xl font-extrabold font-mono mt-1.5 text-slate-900 dark:text-white">{incoming.length}</div>
          <div className="text-[11px] text-rose-500 font-medium mt-0.5">
            {incoming.length > 0 ? 'Active arrivals en route' : 'No active arrivals'}
          </div>
        </div>
        <div className="steel-frame p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-bold flex items-center justify-between">
            Total Beds Free <BedDouble className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-3xl font-extrabold font-mono mt-1.5 text-emerald-600 dark:text-emerald-400">
            {totalAvail}<span className="text-base text-slate-400 font-semibold">/{totalBeds}</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Live synced to Dispatch</div>
        </div>
        <div className="steel-frame p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-bold flex items-center justify-between">
            ICU Capacity <Activity className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-3xl font-extrabold font-mono mt-1.5 text-sky-600 dark:text-sky-400">
            {icuFac ? icuFac.available : 0}<span className="text-base text-slate-400 font-semibold">/{icuFac ? icuFac.total : 0}</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Critical care ready</div>
        </div>
        <div className="steel-frame p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-bold flex items-center justify-between">
            Handovers Done <CheckCircle2 className="w-4 h-4 text-teal-500" />
          </div>
          <div className="text-3xl font-extrabold font-mono mt-1.5 text-slate-900 dark:text-white">{completedCount}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Completed ER arrivals</div>
        </div>
      </div>

      {/* Main Split: Incoming Patients (left) + Live Bed Controls (right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Incoming Ambulances Feed */}
        <section className="lg:col-span-7 steel-frame p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-500" /> Incoming Emergency Queue
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Acknowledge arriving patients or decline immediately to divert the ambulance.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-rose-500/15 text-rose-500 border border-rose-500/30">
              {incoming.length} LIVE
            </span>
          </div>

          {incoming.length === 0 ? (
            <div className="py-14 text-center text-slate-500 dark:text-slate-400 space-y-2">
              <Ambulance className="w-10 h-10 mx-auto opacity-30" />
              <div className="text-sm font-semibold">No ambulances currently incoming</div>
              <div className="text-xs">New dispatches assigned to your hospital will appear here instantly.</div>
            </div>
          ) : (
            <div className="space-y-3">
              {incoming.map((item) => {
                const isBusy = respondingId === item.emergency_id;
                const sevColor =
                  item.severity === 'CRITICAL'
                    ? 'bg-rose-500/15 text-rose-500 border-rose-500/40'
                    : item.severity === 'HIGH'
                    ? 'bg-amber-500/15 text-amber-500 border-amber-500/40'
                    : 'bg-sky-500/15 text-sky-500 border-sky-500/40';
                return (
                  <div
                    key={item.emergency_id}
                    className="ops-panel-subtle p-4 space-y-3 border border-slate-200 dark:border-slate-700/70"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">{item.emergency_id}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase ${sevColor}`}>
                            {item.severity}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                            {item.emergency_type}
                          </span>
                        </div>
                        <div className="text-sm font-semibold text-slate-800 dark:text-slate-100 mt-1">
                          {item.patient_name || 'Emergency Patient'}
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/35 text-xs font-mono font-bold">
                          <Clock className="w-3.5 h-3.5" />
                          ETA {item.eta_minutes ? `${Math.round(item.eta_minutes)} min` : 'TBD'}
                        </div>
                        <div className="text-[10px] text-slate-500 mt-1 font-mono">
                          Assigned {formatTime(item.assigned_at || item.created_at)}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-white/60 dark:bg-slate-900/50 rounded-lg p-2.5 border border-slate-200/70 dark:border-slate-800">
                      <div>
                        <span className="text-slate-500">Unit:</span>{' '}
                        <strong className="font-mono text-slate-800 dark:text-white">
                          {item.ambulance_code || 'Unassigned'} {item.ambulance_type ? `(${item.ambulance_type})` : ''}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Status:</span>{' '}
                        <strong className="text-sky-600 dark:text-sky-400">{item.status}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Crew:</span>{' '}
                        <strong className="text-slate-800 dark:text-slate-100">{item.driver_name || 'Assigned Crew'}</strong>
                      </div>
                      <div>
                        {item.driver_phone ? (
                          <a href={`tel:${item.driver_phone}`} className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-mono font-bold hover:underline">
                            <Phone className="w-3 h-3" /> {item.driver_phone}
                          </a>
                        ) : (
                          <span className="text-slate-500">No crew phone</span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      {item.hospital_ack === 'ACCEPTED' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-4 h-4" /> ER Bay Confirmed Ready
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAccept(item)}
                          className="ops-btn ops-btn-cyan text-xs cursor-pointer disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Ready ER Bed (Accept)
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setDeclineTarget(item);
                          setDeclineReason('All ER / ICU beds currently occupied');
                        }}
                        className="ops-btn ops-btn-primary text-xs cursor-pointer disabled:opacity-60"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Cancel / No Bed Available
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Live Bed Management Panel */}
        <section className="lg:col-span-5 steel-frame p-5 space-y-4">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <BedDouble className="w-4 h-4 text-emerald-500" /> Live Bed Availability
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Changes sync instantly to Dispatchers and automatic hospital recommendation.
            </p>
          </div>

          <div className="space-y-3">
            {facilities.map((fac) => {
              const pct = fac.total > 0 ? Math.round(((fac.total - fac.available) / fac.total) * 100) : 0;
              const barColor =
                fac.available === 0 ? 'bg-rose-500' : pct >= 75 ? 'bg-amber-500' : 'bg-emerald-500';
              return (
                <div key={fac.facility} className="ops-panel-subtle p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">{fac.facility}</div>
                      <div className="text-[11px] font-mono text-slate-500">{pct}% occupied</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={savingBed === fac.facility || fac.available <= 0}
                        onClick={() => handleAdjustBed(fac, -1)}
                        className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                        title="Decrease available beds"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-mono text-sm font-extrabold min-w-[52px] text-center text-slate-900 dark:text-white">
                        {fac.available}/{fac.total}
                      </span>
                      <button
                        type="button"
                        disabled={savingBed === fac.facility || fac.available >= fac.total}
                        onClick={() => handleAdjustBed(fac, 1)}
                        className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                        title="Increase available beds"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div className={`h-full ${barColor} transition-all duration-300`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Decline / Divert Confirmation Modal */}
      {declineTarget && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full steel-frame p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-500 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Decline Incoming Patient #{declineTarget.emergency_id}?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  This releases the reserved bed and immediately alerts the Dispatcher to divert the ambulance.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                Reason for Diversion
              </label>
              <select
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
                className="ops-input"
              >
                <option value="All ER / ICU beds currently occupied">All ER / ICU beds currently occupied</option>
                <option value="Specialist surgeon / cath-lab unavailable">Specialist surgeon / cath-lab unavailable</option>
                <option value="Ventilator / equipment capacity reached">Ventilator / equipment capacity reached</option>
                <option value="Temporary ER diversion">Temporary ER diversion</option>
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeclineTarget(null)}
                className="ops-btn cursor-pointer"
              >
                Keep Request
              </button>
              <button
                type="button"
                disabled={respondingId === declineTarget.emergency_id}
                onClick={handleConfirmDecline}
                className="ops-btn ops-btn-primary cursor-pointer"
              >
                Confirm Decline &amp; Alert Dispatch
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
