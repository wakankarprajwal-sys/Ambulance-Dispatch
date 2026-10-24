/**
 * Centralized API configuration for Mobile, PWA & Localhost.
 *
 * Automatically resolves the backend host:
 * 1. Checks VITE_API_BASE_URL (if specified in .env)
 * 2. If running in browser and accessed via LAN IP (e.g. 192.168.x.x:5173 or 10.x.x.x:5173),
 *    targets that exact same IP at port 8080.
 * 3. Fallback to http://localhost:8080/api for local desktop dev.
 */

export const getApiBaseUrl = (): string => {
  const envUrl = import.meta.env.VITE_API_BASE_URL;
  if (envUrl) {
    return envUrl.replace(/\/+$/, '');
  }

  if (typeof window !== 'undefined' && window.location) {
    const hostname = window.location.hostname;
    const protocol = window.location.protocol;
    // If accessing via HTTPS in production, can target same origin or custom port
    if (protocol === 'https:') {
      return `${protocol}//${hostname}/api`;
    }
    // Mobile device accessing laptop on LAN or local desktop
    return `http://${hostname || 'localhost'}:8080/api`;
  }

  return 'http://localhost:8080/api';
};

export const API_BASE = getApiBaseUrl();

// Safe fetch wrapper with timeout and connection error normalization
async function safeFetch(url: string, options: RequestInit = {}, timeoutMs = 8000): Promise<any> {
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
      const message = errPayload?.error || `HTTP ${response.status} (${response.statusText})`;
      const error = new Error(message);
      (error as any).status = response.status;
      (error as any).payload = errPayload;
      throw error;
    }

    return await response.json();
  } catch (err: any) {
    clearTimeout(id);
    if (err.name === 'AbortError') {
      throw new Error(`Connection timed out after ${Math.round(timeoutMs / 1000)}s. Please check backend server.`);
    }
    if (err.message && err.message.includes('Failed to fetch')) {
      throw new Error(`Unable to reach C++ server at ${API_BASE}. Ensure device is on the same network.`);
    }
    throw err;
  }
}

export const api = {
  // Public
  getHealth: () => safeFetch(`${API_BASE}/health`, {}, 4000),

  createEmergency: (data: any) =>
    safeFetch(`${API_BASE}/emergencies`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),

  trackEmergency: (id: string) =>
    safeFetch(`${API_BASE}/emergencies/${id}`),

  // Auth
  loginStaff: (credentials: any) =>
    safeFetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
    }),

  loginDriver: (credentials: any) =>
    safeFetch(`${API_BASE}/auth/driver-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
    }),

  // Dispatcher & Staff
  getEmergencies: (token: string, filter?: string) =>
    safeFetch(`${API_BASE}/emergencies${filter ? `?filter=${filter}` : ''}`, {
      headers: { Authorization: `Bearer ${token}` },
    }),

  getAmbulances: (token: string, availableOnly = false) =>
    safeFetch(`${API_BASE}/ambulances${availableOnly ? '/available' : ''}`, {
      headers: { Authorization: `Bearer ${token}` },
    }),

  createAmbulance: (token: string, data: any) =>
    safeFetch(`${API_BASE}/ambulances`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(data),
    }),

  getHospitals: (token: string) =>
    safeFetch(`${API_BASE}/hospitals`, {
      headers: { Authorization: `Bearer ${token}` },
    }),

  getStats: (token: string) =>
    safeFetch(`${API_BASE}/stats`, {
      headers: { Authorization: `Bearer ${token}` },
    }),

  getAnalytics: (token: string) =>
    safeFetch(`${API_BASE}/analytics`, {
      headers: { Authorization: `Bearer ${token}` },
    }),

  getRecommendation: (token: string, emergencyId: string) =>
    safeFetch(`${API_BASE}/dispatch/recommend/${emergencyId}`, {
      headers: { Authorization: `Bearer ${token}` },
    }),

  assignAmbulance: (token: string, data: any) =>
    safeFetch(`${API_BASE}/dispatch/assign`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(data),
    }),

  updateStatus: (token: string, emergencyId: string, status: string, note?: string) =>
    safeFetch(`${API_BASE}/emergencies/${emergencyId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status, note }),
    }),

  cancelEmergency: (token: string, emergencyId: string, reason: string) =>
    safeFetch(`${API_BASE}/emergencies/${emergencyId}/cancel`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ reason: reason || 'Cancelled by dispatcher' }),
    }),

  deleteEmergency: (token: string, emergencyId: string) =>
    safeFetch(`${API_BASE}/emergencies/${emergencyId}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }),

  // Helpline
  simulateIncomingCall: (token: string) =>
    safeFetch(`${API_BASE}/helpline/simulate-call`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }),

  createHelplineRequest: (token: string, data: any) =>
    safeFetch(`${API_BASE}/helpline/create-request`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(data),
    }),

  // Driver App
  getDriverAssignment: (token: string) =>
    safeFetch(`${API_BASE}/drivers/me/assignment`, {
      headers: { Authorization: `Bearer ${token}` },
    }),

  updateDriverLocation: (token: string, latitude: number, longitude: number) =>
    safeFetch(`${API_BASE}/drivers/me/location`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ latitude, longitude }),
    }),
};
