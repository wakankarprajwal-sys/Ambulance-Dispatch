/**
 * Centralized API configuration for Mobile, PWA & Localhost.
 *
 * Automatically resolves the backend host:
 * 1. Checks VITE_API_BASE_URL (if specified in .env)
 * 2. If running in browser and accessed via LAN IP (e.g. 192.168.x.x:5173 or 10.x.x.x:5173),
 *    targets that exact same IP at port 8080.
 * 3. Fallback to http://localhost:8080/api for local desktop dev.
 */

import { Capacitor } from '@capacitor/core';

// Default production Render backend fallback if no environment variable is provided at build time
const DEFAULT_PROD_API_BASE = 'https://ambulance-dispatch-3.onrender.com/api';

export const getApiBaseUrl = (): string => {
  // If running inside Capacitor Android app, ALWAYS target the production Render cloud backend
  if (Capacitor.isNativePlatform()) {
    const envUrl = import.meta.env.VITE_API_BASE_URL;
    if (envUrl && envUrl.trim() !== '' && !envUrl.includes('<') && !envUrl.includes('>')) {
      return envUrl.replace(/\/+$/, '');
    }
    return DEFAULT_PROD_API_BASE;
  }

  const envUrl = import.meta.env.VITE_API_BASE_URL;
  // Ignore unconfigured template placeholders like https://<your-render-service>.onrender.com/api
  if (envUrl && envUrl.trim() !== '' && !envUrl.includes('<') && !envUrl.includes('>')) {
    return envUrl.replace(/\/+$/, '');
  }

  if (typeof window !== 'undefined' && window.location) {
    const hostname = window.location.hostname;

    // Only route to local development server when explicitly on loopback
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return 'http://localhost:8080/api';
    }

    // Remote domain (e.g. Vercel) or mobile device browsing on LAN:
    // ALWAYS use the live Render production backend so operations continue seamlessly
    // even if the laptop or local dev server is powered off.
    return DEFAULT_PROD_API_BASE;
  }

  return DEFAULT_PROD_API_BASE;
};

export const getApiBase = (): string => getApiBaseUrl();

export function resolveUrl(pathOrUrl: string): string {
  if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) {
    return pathOrUrl;
  }
  const base = getApiBaseUrl();
  const cleanPath = pathOrUrl.startsWith('/') ? pathOrUrl.slice(1) : pathOrUrl;
  return `${base}/${cleanPath}`;
}

// Safe fetch wrapper with timeout and connection error normalization
async function safeFetch(pathOrUrl: string, options: RequestInit = {}, timeoutMs = 8000): Promise<any> {
  const url = resolveUrl(pathOrUrl);
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    clearTimeout(id);

    if (!response.ok) {
      let errPayload: any = null;
      try {
        errPayload = await response.json();
      } catch {
        // Not a JSON response
      }
      const message =
        errPayload?.detail ||
        errPayload?.error ||
        errPayload?.message ||
        `HTTP ${response.status}${response.statusText ? ` (${response.statusText})` : ''}`;
      const error = new Error(message);
      (error as any).status = response.status;
      (error as any).payload = errPayload;
      throw error;
    }

    const payload = await response.json();
    // Unwrap Python FastAPI { success, message, data } envelope while preserving .success and .data
    if (payload && typeof payload === 'object' && !Array.isArray(payload) && 'success' in payload && 'data' in payload) {
      if (Array.isArray(payload.data)) {
        return payload.data;
      }
      if (payload.data && typeof payload.data === 'object') {
        return { success: payload.success, message: payload.message, ...payload.data, data: payload.data };
      }
    }
    return payload;
  } catch (err: any) {
    clearTimeout(id);
    if (err.name === 'AbortError') {
      throw new Error(`Connection timed out after ${Math.round(timeoutMs / 1000)}s. Please check backend server.`);
    }
    if (err.message && err.message.includes('Failed to fetch')) {
      const currentBase = getApiBaseUrl();
      throw new Error(`Unable to reach backend server at ${currentBase}. It may be waking up or temporarily rate-limited.`);
    }
    throw err;
  }
}

export const api = {
  // Public
  getHealth: () => safeFetch('/health', {}, 4000),

  createEmergency: (data: any, token?: string) =>
    safeFetch('/emergencies', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(data),
    }),

  trackEmergency: (id: string) =>
    safeFetch(`/emergencies/${id}`),

  // Auth
  loginPatient: (credentials: { phone: string; password: string }) =>
    safeFetch('/auth/patient-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
    }),

  registerPatient: (data: { phone: string; full_name: string; password: string }) =>
    safeFetch('/auth/patient-register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),

  loginStaff: (credentials: any) =>
    safeFetch('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
    }),

  loginDriver: (credentials: any) =>
    safeFetch('/auth/driver-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
    }),

  // Hospital ER Portal
  getHospitalDirectory: () => safeFetch('/auth/hospital-directory'),

  loginHospital: (credentials: { username: string; password: string }) =>
    safeFetch('/auth/hospital-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
    }),

  getHospitalMe: (token: string) =>
    safeFetch('/hospitals/me', {
      headers: { Authorization: `Bearer ${token}` },
    }),

  getHospitalIncoming: (token: string) =>
    safeFetch('/hospitals/me/incoming', {
      headers: { Authorization: `Bearer ${token}` },
    }),

  updateHospitalBed: (token: string, data: { facility_name: string; available_beds: number; total_beds?: number }) =>
    safeFetch('/hospitals/me/beds', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(data),
    }),

  updateHospitalStatus: (token: string, emergency_capable: boolean) =>
    safeFetch('/hospitals/me/status', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ emergency_capable }),
    }),

  respondHospitalRequest: (token: string, reqId: string | number, action: 'ACCEPT' | 'DECLINE', reason?: string) =>
    safeFetch(`/hospitals/me/requests/${reqId}/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action, reason: reason || '' }),
    }),

  // Dispatcher & Staff
  getEmergencies: (token: string, filter?: string) =>
    safeFetch(`/emergencies${filter ? `?filter=${filter}` : ''}`, {
      headers: { Authorization: `Bearer ${token}` },
    }),

  getAmbulances: (token: string, availableOnly = false) =>
    safeFetch(`/ambulances${availableOnly ? '/available' : ''}`, {
      headers: { Authorization: `Bearer ${token}` },
    }),

  createAmbulance: (token: string, data: any) =>
    safeFetch('/ambulances', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(data),
    }),

  getHospitals: (token: string) =>
    safeFetch('/hospitals', {
      headers: { Authorization: `Bearer ${token}` },
    }),

  getStats: (token: string) =>
    safeFetch('/stats', {
      headers: { Authorization: `Bearer ${token}` },
    }),

  getAnalytics: (token: string) =>
    safeFetch('/analytics', {
      headers: { Authorization: `Bearer ${token}` },
    }),

  getHeatmap: (token: string, hour?: number) =>
    safeFetch(`/analytics/heatmap${hour !== undefined ? `?hour=${hour}` : ''}`, {
      headers: { Authorization: `Bearer ${token}` },
    }),

  getHeatmapDemand: (token: string, hour?: number) =>
    safeFetch(`/analytics/heatmap/demand${hour !== undefined ? `?hour=${hour}` : ''}`, {
      headers: { Authorization: `Bearer ${token}` },
    }),

  getHeatmapFull: (token: string) =>
    safeFetch('/analytics/heatmap/full', {
      headers: { Authorization: `Bearer ${token}` },
    }),

  suggestStaging: (token: string, ambulanceId: string | number, hour?: number) =>
    safeFetch(`/dispatch/suggest-staging/${ambulanceId}${hour !== undefined ? `?hour=${hour}` : ''}`, {
      headers: { Authorization: `Bearer ${token}` },
    }),

  getRecommendation: (token: string, emergencyId: string) =>
    safeFetch(`/dispatch/recommend/${emergencyId}`, {
      headers: { Authorization: `Bearer ${token}` },
    }),

  assignAmbulance: (token: string, data: any) =>
    safeFetch('/dispatch/assign', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(data),
    }),

  updateStatus: (token: string, emergencyId: string, status: string, note?: string) =>
    safeFetch(`/emergencies/${emergencyId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status, note }),
    }),

  cancelEmergency: (token: string, emergencyId: string, reason: string) =>
    safeFetch(`/emergencies/${emergencyId}/cancel`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ reason: reason || 'Cancelled by dispatcher' }),
    }),

  deleteEmergency: (token: string, emergencyId: string) =>
    safeFetch(`/emergencies/${emergencyId}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }),

  // Helpline
  simulateIncomingCall: (token: string) =>
    safeFetch('/helpline/simulate-call', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }),

  triggerIncomingCall: (phone: string, callerName = 'Incoming Caller', source = 'PHONE_WEBHOOK') =>
    safeFetch('/calls/incoming', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, callerName, source }),
    }),

  getRecentIncomingCalls: (token: string) =>
    safeFetch('/calls/recent', {
      headers: { Authorization: `Bearer ${token}` },
    }),

  dismissIncomingCall: (token: string, callId: string, status = 'DISMISSED') =>
    safeFetch(`/calls/${callId}/dismiss`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status }),
    }),

  createHelplineRequest: (token: string, data: any) =>
    safeFetch('/helpline/create-request', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(data),
    }),

  // Driver App
  getDriverMe: (token: string) =>
    safeFetch('/drivers/me', {
      headers: { Authorization: `Bearer ${token}` },
    }),

  getDriverAssignment: (token: string) =>
    safeFetch('/drivers/me/assignment', {
      headers: { Authorization: `Bearer ${token}` },
    }),

  updateDriverLocation: (token: string, lat: number, lng: number) =>
    safeFetch('/drivers/me/location', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ latitude: lat, longitude: lng }),
    }),

  updateDriverStatus: (token: string, status: string) =>
    safeFetch('/drivers/me/status', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status }),
    }),

  getDriverTripHistory: (token: string) =>
    safeFetch('/drivers/me/history', {
      headers: { Authorization: `Bearer ${token}` },
    }),

  // Location Sharing (SMS-based)
  sendLocationRequest: (token: string, phone: string, emergencyId?: string) =>
    safeFetch('/location-requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ phone, emergencyId: emergencyId || '' }),
    }),

  getLocationRequests: (token: string) =>
    safeFetch('/location-requests', {
      headers: { Authorization: `Bearer ${token}` },
    }),

  getLocationRequestById: (token: string, requestId: string) =>
    safeFetch(`/location-requests/${requestId}`, {
      headers: { Authorization: `Bearer ${token}` },
    }),

  validateLocationToken: (token: string) =>
    safeFetch(`/location-share/validate?token=${encodeURIComponent(token)}`),

  submitLocationConsent: (data: { token: string; latitude: number; longitude: number; accuracy: number }) =>
    safeFetch('/location-share/consent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
};
