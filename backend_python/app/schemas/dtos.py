from typing import Optional, List, Any, Union
from pydantic import BaseModel, Field

# ── Generic Response Envelope ────────────────────────────────────────────────
class APIResponse(BaseModel):
    success: bool = True
    message: str = "Success"
    data: Optional[Any] = None

# ── Auth Schemas ─────────────────────────────────────────────────────────────
class LoginRequest(BaseModel):
    username: str
    password: str

class DriverLoginRequest(BaseModel):
    username: str
    password: str

class PatientRegisterRequest(BaseModel):
    phone: str
    full_name: str
    password: str

class PatientLoginRequest(BaseModel):
    phone: str
    password: str

class HospitalLoginRequest(BaseModel):
    username: str
    password: str

class HospitalBedUpdateRequest(BaseModel):
    facility_name: str
    available_beds: int
    total_beds: Optional[int] = None

class HospitalStatusUpdateRequest(BaseModel):
    emergency_capable: bool

class HospitalRequestAction(BaseModel):
    action: str  # ACCEPT | DECLINE
    reason: Optional[str] = ""

# ── Emergency Schemas ────────────────────────────────────────────────────────
class CreateEmergencyRequest(BaseModel):
    caller_name: Optional[str] = "Unknown Caller"
    patient_name: Optional[str] = None
    patientName: Optional[str] = None
    contact_number: Optional[str] = ""
    contactNumber: Optional[str] = ""
    location_description: Optional[str] = ""
    locationDescription: Optional[str] = ""
    address: Optional[str] = None
    latitude: float
    longitude: float
    severity: Optional[str] = "MEDIUM"
    emergency_type: Optional[str] = "MEDICAL"
    emergencyType: Optional[str] = None
    notes: Optional[str] = ""
    additional_info: Optional[str] = None
    additionalInfo: Optional[str] = None

class UpdateEmergencyStatusRequest(BaseModel):
    status: str
    notes: Optional[str] = ""

class CancelEmergencyRequest(BaseModel):
    reason: Optional[str] = "Cancelled by dispatcher"

# ── Dispatch Schemas ─────────────────────────────────────────────────────────
class AssignRequest(BaseModel):
    request_id: Optional[Union[int, str]] = None
    emergencyId: Optional[str] = None
    ambulance_id: Optional[Union[int, str]] = None
    ambulanceId: Optional[str] = None
    hospital_id: Optional[Union[int, str]] = None
    hospitalId: Optional[str] = None
    route_path: Optional[List[str]] = None
    routePath: Optional[List[str]] = None
    eta_minutes: Optional[float] = None
    etaMinutes: Optional[float] = None
    distance_km: Optional[float] = None
    distanceKm: Optional[float] = None
    green_corridor: bool = False
    require_icu: Optional[bool] = False


class FastestAmbulanceDispatchRequest(BaseModel):
    patient_node: Optional[str] = None
    lat: Optional[float] = None
    lng: Optional[float] = None
    patient_name: Optional[str] = "Emergency Caller"
    severity: Optional[str] = "HIGH"
    emergency_type: Optional[str] = "MEDICAL"
    green_corridor: bool = False
    require_icu: bool = False
    top_k: int = 3

# ── Ambulance & Driver Schemas ───────────────────────────────────────────────
class AmbulanceStatusRequest(BaseModel):
    status: str

class CreateAmbulanceRequest(BaseModel):
    ambulance_id: str
    unit_type: str
    registration_number: str
    driver_name: str
    driver_phone: str
    username: str
    password: str

class DriverLocationUpdateRequest(BaseModel):
    latitude: float
    longitude: float
    current_node: Optional[str] = None

class DriverStatusUpdateRequest(BaseModel):
    status: Optional[str] = None
    duty_status: Optional[str] = None

# ── Helpline & SMS Schemas ───────────────────────────────────────────────────
class HelplineSimulateRequest(BaseModel):
    phone_number: str
    message: Optional[str] = ""

class LocationRequestCreate(BaseModel):
    phone: Optional[str] = None
    contact_number: Optional[str] = None
    emergencyId: Optional[str] = None
    emergency_id: Optional[int] = None

class LocationConsentRequest(BaseModel):
    token: str
    latitude: float
    longitude: float
    accuracy: Optional[float] = None
    emergency_id: Optional[int] = None

class AITriageRequest(BaseModel):
    description: str
    caller_info: Optional[str] = ""

class InboundSMSWebhookRequest(BaseModel):
    sender: str = Field(..., description="Sender mobile phone number")
    message: str = Field(..., description="Raw SMS text payload (e.g. RESQ SOS MEDICAL LAT:18.4485 LNG:73.8189)")
    timestamp: Optional[str] = None
    gateway: Optional[str] = "FAST2SMS_WEBHOOK"
