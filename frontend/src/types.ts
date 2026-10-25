export interface EmergencyRequest {
  id?: number;
  emergency_id: string;
  patient_name?: string;
  contact_number?: string;
  latitude: number;
  longitude: number;
  address?: string;
  location_from_gps?: number | boolean;
  nearest_node?: string;
  emergency_type: string;
  severity: string;
  additional_info?: string;
  status: string;
  source: string;
  assigned_ambulance_id?: number | null;
  assigned_hospital_id?: number | null;
  ambulance_code?: string | null;
  ambulance_type?: string | null;
  amb_lat?: number | null;
  amb_lng?: number | null;
  hospital_name?: string | null;
  hospital_phone?: string | null;
  created_at?: string;
  assigned_at?: string;
  completed_at?: string;
  status_history?: Array<{
    status: string;
    note: string;
    updated_by: string;
    timestamp: string;
  }>;
}

export interface Ambulance {
  id: number;
  ambulance_id: string;
  vehicle_number: string;
  type: string;
  status: string;
  current_lat: number;
  current_lng: number;
  current_node?: string;
  equipment?: string;
  driver_name?: string;
  driver_phone?: string;
  driver_status?: string;
  driver_db_id?: number;
}

export interface Hospital {
  id: number;
  hospital_id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  node_id: string;
  phone: string;
  emergency_capable: number;
  icu_beds_available?: number;
  total_icu_beds?: number;
  general_beds_available?: number;
  total_general_beds?: number;
}

export interface LocationRequest {
  id?: number;
  request_id: string;
  recipient_phone: string;
  emergency_id?: string | null;
  status: 'SENT' | 'OPENED' | 'RECEIVED' | 'EXPIRED' | 'FAILED';
  display_status?: string;
  latitude?: number | null;
  longitude?: number | null;
  accuracy?: number | null;
  opened_at?: string | null;
  responded_at?: string | null;
  expires_at: string;
  created_at: string;
  created_by?: string | null;
  shareUrl?: string;
}

export interface DispatchRecommendation {
  found: boolean;
  emergencyId: string;
  ambulanceId?: string;
  driverName?: string;
  ambulanceType?: string;
  etaMinutes?: number;
  distanceKm?: number;
  reason?: string;
  routePath?: Array<{
    id: string;
    name: string;
    lat: number;
    lng: number;
  }>;
  message?: string;
  isSimulated?: boolean;
}

export interface SystemStats {
  total_requests: number;
  active_requests: number;
  completed_trips: number;
  available_ambulances: number;
  total_ambulances: number;
  available_drivers: number;
  pending_requests: number;
  graphNodes: number;
  graphEdges: number;
}
