const API_BASE = 'http://localhost:8080/api';

export const api = {
  // Public
  getHealth: () => fetch(`${API_BASE}/health`).then(r => r.json()),
  
  createEmergency: (data: any) =>
    fetch(`${API_BASE}/emergencies`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(r => r.json()),

  trackEmergency: (id: string) =>
    fetch(`${API_BASE}/emergencies/${id}`).then(r => r.json()),

  // Auth
  loginStaff: (credentials: any) =>
    fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
    }).then(r => r.json()),

  loginDriver: (credentials: any) =>
    fetch(`${API_BASE}/auth/driver-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
    }).then(r => r.json()),

  // Dispatcher & Staff
  getEmergencies: (token: string, filter?: string) =>
    fetch(`${API_BASE}/emergencies${filter ? `?filter=${filter}` : ''}`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(r => r.json()),

  getAmbulances: (token: string, availableOnly = false) =>
    fetch(`${API_BASE}/ambulances${availableOnly ? '/available' : ''}`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(r => r.json()),

  createAmbulance: (token: string, data: any) =>
    fetch(`${API_BASE}/ambulances`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(data),
    }).then(r => r.json()),

  getHospitals: (token: string) =>
    fetch(`${API_BASE}/hospitals`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(r => r.json()),

  getStats: (token: string) =>
    fetch(`${API_BASE}/stats`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(r => r.json()),

  getAnalytics: (token: string) =>
    fetch(`${API_BASE}/analytics`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(r => r.json()),

  getRecommendation: (token: string, emergencyId: string) =>
    fetch(`${API_BASE}/dispatch/recommend/${emergencyId}`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(r => r.json()),

  assignAmbulance: (token: string, data: any) =>
    fetch(`${API_BASE}/dispatch/assign`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(data),
    }).then(r => r.json()),

  updateStatus: (token: string, emergencyId: string, status: string, note?: string) =>
    fetch(`${API_BASE}/emergencies/${emergencyId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status, note }),
    }).then(r => r.json()),

  cancelEmergency: (token: string, emergencyId: string, reason: string) =>
    fetch(`${API_BASE}/emergencies/${emergencyId}/cancel`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ reason }),
    }).then(r => r.json()),

  // Helpline
  simulateIncomingCall: (token: string) =>
    fetch(`${API_BASE}/helpline/simulate-call`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }).then(r => r.json()),

  createHelplineRequest: (token: string, data: any) =>
    fetch(`${API_BASE}/helpline/create-request`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(data),
    }).then(r => r.json()),

  // Driver App
  getDriverAssignment: (token: string) =>
    fetch(`${API_BASE}/drivers/me/assignment`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(r => r.json()),

  updateDriverLocation: (token: string, latitude: number, longitude: number) =>
    fetch(`${API_BASE}/drivers/me/location`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ latitude, longitude }),
    }).then(r => r.json()),
};
