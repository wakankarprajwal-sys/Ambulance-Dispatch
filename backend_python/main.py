"""
ResQGrid Emergency Ambulance Dispatch System
Python FastAPI Backend — Full port of C++ server
Author: ResQGrid Team
"""

import os
import json
import time
import random
import string
import hashlib
import secrets
import uuid
from datetime import datetime, timezone
from typing import Optional, List, Any
from contextlib import asynccontextmanager

from fastapi import FastAPI, Header, HTTPException, Query, Depends, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from .database import Database
from .auth import AuthService, TokenInfo
from .graph import PuneGraph
from .seeder import seed_database
from .dispatch_engine import DispatchEngine
from .sms_service import SmsService
from .ai_triage import AITriageService

# ---------------------------------------------------------------------------
# App lifecycle
# ---------------------------------------------------------------------------

db = Database()
graph = PuneGraph()
auth = AuthService()
dispatch = DispatchEngine(db, graph)
sms = SmsService()
ai_triage = AITriageService()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    seed_database(db)
    print("[ResQGrid] Database seeded. Server ready.")
    yield
    # Shutdown
    print("[ResQGrid] Server shutting down.")


app = FastAPI(
    title="ResQGrid Emergency Dispatch System",
    version="1.0.0",
    lifespan=lifespan,
)

# ---------------------------------------------------------------------------
# CORS
# ---------------------------------------------------------------------------

FRONTEND_URL = os.getenv("FRONTEND_URL", "https://ambulance-dispatch-pi.vercel.app")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def generate_eid() -> str:
    rand = "".join(random.choices(string.ascii_uppercase + string.digits, k=6))
    ts = int(time.time()) % 100000
    return f"EMS-{ts:05d}-{rand}"


def sha256_hex(data: str) -> str:
    return hashlib.sha256(data.encode()).hexdigest()


def success(data: Any, message: str = "Success") -> dict:
    return {"success": True, "message": message, "data": data}


def require_auth(authorization: Optional[str] = Header(None)) -> TokenInfo:
    token_str = AuthService.extract_bearer(authorization or "")
    info = auth.validate_token(token_str)
    if not info:
        raise HTTPException(status_code=401, detail="Unauthorized — invalid or expired token")
    return info


def require_staff(authorization: Optional[str] = Header(None)) -> TokenInfo:
    info = require_auth(authorization)
    if info.role != "STAFF":
        raise HTTPException(status_code=403, detail="Forbidden — staff only")
    return info


def require_driver(authorization: Optional[str] = Header(None)) -> TokenInfo:
    info = require_auth(authorization)
    if info.role != "DRIVER":
        raise HTTPException(status_code=403, detail="Forbidden — driver only")
    return info


def optional_auth(authorization: Optional[str] = Header(None)) -> Optional[TokenInfo]:
    token_str = AuthService.extract_bearer(authorization or "")
    return auth.validate_token(token_str)


# ---------------------------------------------------------------------------
# Pydantic models
# ---------------------------------------------------------------------------


class LoginRequest(BaseModel):
    username: str
    password: str


class DriverLoginRequest(BaseModel):
    username: str
    password: str


class CreateEmergencyRequest(BaseModel):
    caller_name: str
    contact_number: str
    location_description: str
    latitude: float
    longitude: float
    severity: Optional[str] = "MEDIUM"
    emergency_type: Optional[str] = "MEDICAL"
    notes: Optional[str] = ""


class UpdateStatusRequest(BaseModel):
    status: str
    notes: Optional[str] = ""


class AssignRequest(BaseModel):
    request_id: int
    ambulance_id: int
    hospital_id: Optional[int] = None
    route_path: Optional[List[str]] = []
    eta_minutes: Optional[float] = 0.0
    distance_km: Optional[float] = 0.0


class ReassignRequest(BaseModel):
    request_id: int
    ambulance_id: int
    hospital_id: Optional[int] = None
    route_path: Optional[List[str]] = []
    eta_minutes: Optional[float] = 0.0
    distance_km: Optional[float] = 0.0


class AmbulanceStatusUpdate(BaseModel):
    status: str


class CreateAmbulanceRequest(BaseModel):
    ambulance_id: str
    unit_type: str
    registration_number: str
    driver_name: str
    driver_phone: str
    username: str
    password: str


class DriverLocationUpdate(BaseModel):
    latitude: float
    longitude: float
    current_node: Optional[str] = None


class DriverStatusUpdate(BaseModel):
    duty_status: str


class HelplineSimulateRequest(BaseModel):
    phone_number: str
    message: Optional[str] = ""


class HelplineCreateRequest(BaseModel):
    caller_name: str
    contact_number: str
    location_description: str
    latitude: float
    longitude: float
    severity: Optional[str] = "MEDIUM"
    emergency_type: Optional[str] = "MEDICAL"
    notes: Optional[str] = ""


class LocationRequestCreate(BaseModel):
    contact_number: str
    emergency_id: Optional[int] = None
    message: Optional[str] = ""


class LocationConsentRequest(BaseModel):
    token: str
    latitude: float
    longitude: float
    accuracy: Optional[float] = None
    emergency_id: Optional[int] = None


class AITriageRequest(BaseModel):
    description: str
    caller_info: Optional[str] = ""


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------


@app.get("/api/health")
def health_check():
    return {
        "status": "healthy",
        "service": "ResQGrid Emergency Dispatch System",
        "version": "1.0.0",
        "timestamp": now_iso(),
        "backend": "Python FastAPI",
    }


# ---------------------------------------------------------------------------
# Auth endpoints
# ---------------------------------------------------------------------------


@app.post("/api/auth/login")
def staff_login(body: LoginRequest):
    user = db.get_staff_user_by_username(body.username)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid credentials")
    if not auth.verify_password(body.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    token = auth.create_token(user["id"], body.username, "STAFF")
    return success(
        {
            "token": token,
            "role": "STAFF",
            "username": body.username,
            "user_id": user["id"],
            "name": user.get("full_name", body.username),
        },
        "Login successful",
    )


@app.post("/api/auth/driver-login")
def driver_login(body: DriverLoginRequest):
    account = db.get_driver_account_by_username(body.username)
    if not account:
        raise HTTPException(status_code=401, detail="Invalid credentials")
    if not auth.verify_password(body.password, account["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    driver = db.get_driver_by_account_id(account["id"])
    if not driver:
        raise HTTPException(status_code=404, detail="Driver profile not found")

    token = auth.create_token(driver["id"], body.username, "DRIVER")
    return success(
        {
            "token": token,
            "role": "DRIVER",
            "username": body.username,
            "driver_id": driver["id"],
            "name": driver.get("name", body.username),
            "ambulance_id": driver.get("ambulance_id"),
        },
        "Driver login successful",
    )


@app.post("/api/auth/logout")
def logout(token_info: TokenInfo = Depends(require_auth)):
    auth.revoke_token_by_user(token_info.user_id)
    return success(None, "Logged out successfully")


# ---------------------------------------------------------------------------
# Emergency endpoints
# ---------------------------------------------------------------------------

VALID_PUNE_LAT = (18.3, 18.8)
VALID_PUNE_LNG = (73.6, 74.1)
VALID_STATUSES = [
    "AWAITING_DISPATCH",
    "ASSIGNED",
    "EN_ROUTE",
    "AT_SCENE",
    "PATIENT_PICKED_UP",
    "TRANSPORTING",
    "HOSPITAL_REACHED",
    "COMPLETED",
    "CANCELLED",
]


@app.post("/api/emergencies")
def create_emergency(body: CreateEmergencyRequest):
    # Validate service area
    if not (VALID_PUNE_LAT[0] <= body.latitude <= VALID_PUNE_LAT[1]):
        raise HTTPException(status_code=400, detail="Location outside Pune service area (latitude)")
    if not (VALID_PUNE_LNG[0] <= body.longitude <= VALID_PUNE_LNG[1]):
        raise HTTPException(status_code=400, detail="Location outside Pune service area (longitude)")

    eid = generate_eid()
    nearest = graph.find_nearest_node(body.latitude, body.longitude)

    req_id = db.create_emergency_request(
        emergency_id_str=eid,
        caller_name=body.caller_name,
        contact_number=body.contact_number,
        location_description=body.location_description,
        latitude=body.latitude,
        longitude=body.longitude,
        severity=body.severity,
        emergency_type=body.emergency_type,
        notes=body.notes or "",
        nearest_node=nearest,
    )

    req = db.get_emergency_request(req_id)
    return success(req, "Emergency request created")


@app.get("/api/emergencies")
def list_emergencies(
    filter: Optional[str] = Query("all"),
    token_info: Optional[TokenInfo] = Depends(optional_auth),
):
    requests = db.get_emergency_requests(filter_type=filter)
    # Strip contact_number if not authenticated
    if not token_info:
        for r in requests:
            r.pop("contact_number", None)
    return success(requests, f"Retrieved {len(requests)} emergency requests")


@app.get("/api/emergencies/{req_id}")
def get_emergency(req_id: int, token_info: Optional[TokenInfo] = Depends(optional_auth)):
    req = db.get_emergency_request(req_id)
    if not req:
        raise HTTPException(status_code=404, detail="Emergency request not found")
    if not token_info:
        req.pop("contact_number", None)
    return success(req, "Emergency request retrieved")


@app.patch("/api/emergencies/{req_id}/status")
def update_emergency_status(
    req_id: int,
    body: UpdateStatusRequest,
    token_info: TokenInfo = Depends(require_auth),
):
    if body.status not in VALID_STATUSES:
        raise HTTPException(status_code=400, detail=f"Invalid status: {body.status}")

    req = db.get_emergency_request(req_id)
    if not req:
        raise HTTPException(status_code=404, detail="Emergency request not found")

    db.update_emergency_status(req_id, body.status, notes=body.notes)
    updated = db.get_emergency_request(req_id)
    return success(updated, f"Status updated to {body.status}")


@app.post("/api/emergencies/{req_id}/cancel")
def cancel_emergency(req_id: int, token_info: TokenInfo = Depends(require_staff)):
    req = db.get_emergency_request(req_id)
    if not req:
        raise HTTPException(status_code=404, detail="Emergency request not found")

    if req["status"] in ("COMPLETED", "CANCELLED"):
        raise HTTPException(status_code=400, detail=f"Cannot cancel a {req['status']} emergency")

    # Free ambulance if assigned
    assignment = db.get_assignment_by_request(req_id)
    if assignment:
        db.update_ambulance_status(assignment["ambulance_id"], "AVAILABLE")
        amb = db.get_ambulance(assignment["ambulance_id"])
        if amb:
            driver = db.get_driver_by_ambulance(amb["id"])
            if driver:
                db.update_driver_status(driver["id"], "AVAILABLE")

    db.update_emergency_status(req_id, "CANCELLED", notes="Cancelled by staff")
    return success(None, "Emergency cancelled")


@app.delete("/api/emergencies/{req_id}")
def delete_emergency(req_id: int, token_info: TokenInfo = Depends(require_staff)):
    req = db.get_emergency_request(req_id)
    if not req:
        raise HTTPException(status_code=404, detail="Emergency request not found")

    # Free ambulance if active
    if req["status"] not in ("COMPLETED", "CANCELLED"):
        assignment = db.get_assignment_by_request(req_id)
        if assignment:
            db.update_ambulance_status(assignment["ambulance_id"], "AVAILABLE")
            amb = db.get_ambulance(assignment["ambulance_id"])
            if amb:
                driver = db.get_driver_by_ambulance(amb["id"])
                if driver:
                    db.update_driver_status(driver["id"], "AVAILABLE")

    db.delete_emergency_request(req_id)
    return success(None, "Emergency request deleted")


# ---------------------------------------------------------------------------
# Dispatch endpoints
# ---------------------------------------------------------------------------


@app.get("/api/dispatch/recommend/{req_id}")
def recommend_dispatch(req_id: int, token_info: TokenInfo = Depends(require_staff)):
    req = db.get_emergency_request(req_id)
    if not req:
        raise HTTPException(status_code=404, detail="Emergency request not found")

    candidates = dispatch.recommend(req)
    return success(
        {"request": req, "candidates": candidates, "count": len(candidates)},
        f"Found {len(candidates)} candidate ambulances",
    )


@app.post("/api/dispatch/assign")
def assign_dispatch(body: AssignRequest, token_info: TokenInfo = Depends(require_staff)):
    req = db.get_emergency_request(body.request_id)
    if not req:
        raise HTTPException(status_code=404, detail="Emergency request not found")

    if req["status"] not in ("AWAITING_DISPATCH",):
        raise HTTPException(
            status_code=400, detail=f"Cannot assign — request status is {req['status']}"
        )

    # Atomic availability check
    amb = db.get_ambulance(body.ambulance_id)
    if not amb:
        raise HTTPException(status_code=404, detail="Ambulance not found")
    if amb["status"] != "AVAILABLE":
        raise HTTPException(status_code=409, detail=f"Ambulance is {amb['status']}, not AVAILABLE")

    route_json = json.dumps(body.route_path or [])
    db.create_assignment(
        request_id=body.request_id,
        ambulance_id=body.ambulance_id,
        hospital_id=body.hospital_id,
        route_path=route_json,
        eta_minutes=body.eta_minutes,
        distance_km=body.distance_km,
    )

    db.update_ambulance_status(body.ambulance_id, "DISPATCHED")
    db.update_emergency_status(body.request_id, "ASSIGNED")

    driver = db.get_driver_by_ambulance(body.ambulance_id)
    if driver:
        db.update_driver_status(driver["id"], "ON_DUTY")

    updated_req = db.get_emergency_request(body.request_id)
    return success(updated_req, "Ambulance assigned successfully")


@app.post("/api/dispatch/reassign")
def reassign_dispatch(body: ReassignRequest, token_info: TokenInfo = Depends(require_staff)):
    req = db.get_emergency_request(body.request_id)
    if not req:
        raise HTTPException(status_code=404, detail="Emergency request not found")

    # Free old ambulance
    old_assignment = db.get_assignment_by_request(body.request_id)
    if old_assignment:
        db.update_ambulance_status(old_assignment["ambulance_id"], "AVAILABLE")
        old_amb = db.get_ambulance(old_assignment["ambulance_id"])
        if old_amb:
            old_driver = db.get_driver_by_ambulance(old_amb["id"])
            if old_driver:
                db.update_driver_status(old_driver["id"], "AVAILABLE")
        db.delete_assignment(old_assignment["id"])

    # Reset request to awaiting
    db.update_emergency_status(body.request_id, "AWAITING_DISPATCH")

    # Assign new ambulance
    new_amb = db.get_ambulance(body.ambulance_id)
    if not new_amb:
        raise HTTPException(status_code=404, detail="New ambulance not found")
    if new_amb["status"] != "AVAILABLE":
        raise HTTPException(status_code=409, detail=f"New ambulance is {new_amb['status']}")

    route_json = json.dumps(body.route_path or [])
    db.create_assignment(
        request_id=body.request_id,
        ambulance_id=body.ambulance_id,
        hospital_id=body.hospital_id,
        route_path=route_json,
        eta_minutes=body.eta_minutes,
        distance_km=body.distance_km,
    )
    db.update_ambulance_status(body.ambulance_id, "DISPATCHED")
    db.update_emergency_status(body.request_id, "ASSIGNED")

    new_driver = db.get_driver_by_ambulance(body.ambulance_id)
    if new_driver:
        db.update_driver_status(new_driver["id"], "ON_DUTY")

    updated = db.get_emergency_request(body.request_id)
    return success(updated, "Ambulance reassigned successfully")


@app.get("/api/dispatch/route")
def get_route(
    frm: Optional[str] = Query(None, alias="from"),
    to: Optional[str] = Query(None),
    token_info: TokenInfo = Depends(require_auth),
):
    if not frm or not to:
        raise HTTPException(status_code=400, detail="Both 'from' and 'to' query params required")

    result = graph.dijkstra(frm, to)
    if not result:
        raise HTTPException(status_code=404, detail=f"No route found from {frm} to {to}")

    path, total_dist = result
    speed_kmh = 40.0
    eta = (total_dist / speed_kmh) * 60.0

    return success(
        {
            "from": frm,
            "to": to,
            "path": path,
            "distance_km": round(total_dist, 2),
            "eta_minutes": round(eta, 1),
        },
        "Route calculated",
    )


# ---------------------------------------------------------------------------
# Ambulance endpoints
# ---------------------------------------------------------------------------


@app.get("/api/ambulances")
def list_ambulances(token_info: TokenInfo = Depends(require_auth)):
    ambulances = db.get_all_ambulances()
    return success(ambulances, f"Retrieved {len(ambulances)} ambulances")


@app.get("/api/ambulances/available")
def list_available_ambulances(token_info: TokenInfo = Depends(require_auth)):
    ambulances = db.get_available_ambulances()
    return success(ambulances, f"Retrieved {len(ambulances)} available ambulances")


@app.get("/api/ambulances/{amb_id}")
def get_ambulance(amb_id: int, token_info: TokenInfo = Depends(require_auth)):
    amb = db.get_ambulance(amb_id)
    if not amb:
        raise HTTPException(status_code=404, detail="Ambulance not found")
    return success(amb, "Ambulance retrieved")


@app.patch("/api/ambulances/{amb_id}/status")
def update_ambulance_status(
    amb_id: int,
    body: AmbulanceStatusUpdate,
    token_info: TokenInfo = Depends(require_staff),
):
    amb = db.get_ambulance(amb_id)
    if not amb:
        raise HTTPException(status_code=404, detail="Ambulance not found")

    db.update_ambulance_status(amb_id, body.status)
    updated = db.get_ambulance(amb_id)
    return success(updated, f"Ambulance status updated to {body.status}")


@app.post("/api/ambulances")
def create_ambulance(body: CreateAmbulanceRequest, token_info: TokenInfo = Depends(require_staff)):
    # Check if ambulance_id already exists
    existing = db.get_ambulance_by_code(body.ambulance_id)
    if existing:
        raise HTTPException(status_code=409, detail=f"Ambulance ID {body.ambulance_id} already exists")

    password_hash = auth.hash_password(body.password)
    amb_db_id = db.create_ambulance_with_driver(
        ambulance_id=body.ambulance_id,
        unit_type=body.unit_type,
        registration_number=body.registration_number,
        driver_name=body.driver_name,
        driver_phone=body.driver_phone,
        username=body.username,
        password_hash=password_hash,
    )

    amb = db.get_ambulance(amb_db_id)
    return success(amb, "Ambulance and driver account created")


# ---------------------------------------------------------------------------
# Driver endpoints
# ---------------------------------------------------------------------------


@app.get("/api/drivers")
def list_drivers(token_info: TokenInfo = Depends(require_staff)):
    drivers = db.get_all_drivers()
    return success(drivers, f"Retrieved {len(drivers)} drivers")


@app.get("/api/drivers/me")
def get_driver_me(token_info: TokenInfo = Depends(require_driver)):
    driver = db.get_driver(token_info.user_id)
    if not driver:
        raise HTTPException(status_code=404, detail="Driver profile not found")
    return success(driver, "Driver profile retrieved")


@app.get("/api/drivers/me/assignment")
def get_driver_assignment(token_info: TokenInfo = Depends(require_driver)):
    assignment = db.get_active_assignment_for_driver(token_info.user_id)
    if not assignment:
        return success(None, "No active assignment")

    # Add live Dijkstra route if we have current node and emergency node
    amb_node = assignment.get("amb_node")
    emergency = db.get_emergency_request(assignment.get("id") or assignment.get("request_id"))
    if emergency and amb_node:
        target_node = emergency.get("nearest_node")
        if target_node and amb_node != target_node:
            route_result = graph.dijkstra(amb_node, target_node)
            if route_result:
                assignment["live_route"], assignment["live_distance_km"] = route_result

    return success(assignment, "Active assignment retrieved")


@app.patch("/api/drivers/me/location")
def update_driver_location_patch(
    body: DriverLocationUpdate,
    token_info: TokenInfo = Depends(require_driver),
):
    nearest = body.current_node or graph.find_nearest_node(body.latitude, body.longitude)
    db.update_driver_location(
        driver_id=token_info.user_id,
        latitude=body.latitude,
        longitude=body.longitude,
        current_node=nearest,
    )

    # Also update linked ambulance node
    driver = db.get_driver(token_info.user_id)
    if driver and driver.get("ambulance_id"):
        db.update_ambulance_node(driver["ambulance_id"], nearest)

    return success({"current_node": nearest}, "Location updated")


@app.post("/api/drivers/me/location")
def update_driver_location_post(
    body: DriverLocationUpdate,
    token_info: TokenInfo = Depends(require_driver),
):
    return update_driver_location_patch(body, token_info)


@app.patch("/api/drivers/me/status")
def update_driver_duty_status(
    body: DriverStatusUpdate,
    token_info: TokenInfo = Depends(require_driver),
):
    driver = db.get_driver(token_info.user_id)
    if not driver:
        raise HTTPException(status_code=404, detail="Driver not found")

    # Guard: cannot go off-duty with active mission
    if body.duty_status == "OFF_DUTY":
        active = db.get_active_assignment_for_driver(token_info.user_id)
        if active:
            raise HTTPException(
                status_code=400,
                detail="Cannot go off-duty with an active mission. Complete the assignment first.",
            )

    # If driver completes a trip
    if body.duty_status == "COMPLETED":
        active = db.get_active_assignment_for_driver(token_info.user_id)
        if active:
            req_id = active.get("request_id") or active.get("id")
            db.complete_assignment(req_id, driver["ambulance_id"], token_info.user_id)
            db.update_driver_total_trips(token_info.user_id)
            return success(None, "Assignment completed, ambulance freed")

    db.update_driver_status(token_info.user_id, body.duty_status)
    return success({"duty_status": body.duty_status}, "Driver status updated")


@app.get("/api/drivers/me/history")
def get_driver_history(token_info: TokenInfo = Depends(require_driver)):
    history = db.get_driver_trip_history(token_info.user_id, limit=30)
    return success(history, f"Retrieved {len(history)} completed trips")


# ---------------------------------------------------------------------------
# Hospital endpoints
# ---------------------------------------------------------------------------


@app.get("/api/hospitals")
def list_hospitals(token_info: TokenInfo = Depends(require_auth)):
    hospitals = db.get_all_hospitals()
    return success(hospitals, f"Retrieved {len(hospitals)} hospitals")


@app.get("/api/hospitals/{hosp_id}")
def get_hospital(hosp_id: int, token_info: TokenInfo = Depends(require_auth)):
    hospital = db.get_hospital(hosp_id)
    if not hospital:
        raise HTTPException(status_code=404, detail="Hospital not found")
    return success(hospital, "Hospital retrieved")


# ---------------------------------------------------------------------------
# Helpline endpoints
# ---------------------------------------------------------------------------


@app.get("/api/helpline/config")
def get_helpline_config():
    return success(
        {
            "emergency_number": "112",
            "helpline_number": "1800-XXX-XXXX",
            "service_name": "ResQGrid Emergency Dispatch",
            "service_area": "Pune Metropolitan Region",
            "operating_hours": "24/7",
            "sms_enabled": os.getenv("SMS_PROVIDER", "MOCK") != "MOCK",
        },
        "Helpline configuration",
    )


@app.post("/api/helpline/simulate-call")
def simulate_helpline_call(body: HelplineSimulateRequest):
    # Normalize phone
    phone = sms.normalize_phone(body.phone_number)
    # Generate a mock call reference
    call_ref = f"CALL-{int(time.time())}-{random.randint(1000, 9999)}"
    sms.send_sms(
        phone,
        f"[ResQGrid] Your emergency call {call_ref} has been received. Help is on the way.",
    )
    return success(
        {"call_reference": call_ref, "phone": phone, "status": "simulated"},
        "Helpline call simulated",
    )


@app.post("/api/helpline/create-request")
def helpline_create_request(body: HelplineCreateRequest):
    if not (VALID_PUNE_LAT[0] <= body.latitude <= VALID_PUNE_LAT[1]):
        raise HTTPException(status_code=400, detail="Location outside Pune service area")
    if not (VALID_PUNE_LNG[0] <= body.longitude <= VALID_PUNE_LNG[1]):
        raise HTTPException(status_code=400, detail="Location outside Pune service area")

    eid = generate_eid()
    nearest = graph.find_nearest_node(body.latitude, body.longitude)
    req_id = db.create_emergency_request(
        emergency_id_str=eid,
        caller_name=body.caller_name,
        contact_number=body.contact_number,
        location_description=body.location_description,
        latitude=body.latitude,
        longitude=body.longitude,
        severity=body.severity,
        emergency_type=body.emergency_type,
        notes=body.notes or "",
        nearest_node=nearest,
    )
    req = db.get_emergency_request(req_id)

    # Notify via SMS
    phone = sms.normalize_phone(body.contact_number)
    sms.send_sms(
        phone,
        f"[ResQGrid] Emergency ID {eid} registered. We are dispatching help to your location. Stay safe.",
    )

    return success(req, "Emergency request created via helpline")


# ---------------------------------------------------------------------------
# Location Request endpoints
# ---------------------------------------------------------------------------


@app.post("/api/location-requests")
def create_location_request(
    body: LocationRequestCreate,
    token_info: TokenInfo = Depends(require_staff),
):
    share_token = secrets.token_hex(16)
    token_hash = sha256_hex(share_token)
    share_url = f"{os.getenv('FRONTEND_URL', '')}/location-share?token={share_token}"
    expires_at = int(time.time()) + 3600  # 1 hour

    loc_req_id = db.create_location_request(
        contact_number=body.contact_number,
        emergency_id=body.emergency_id,
        token_hash=token_hash,
        share_url=share_url,
        expires_at=expires_at,
    )

    # Send SMS to patient
    phone = sms.normalize_phone(body.contact_number)
    msg = body.message or (
        f"[ResQGrid] Please share your location to help us dispatch help faster: {share_url}"
    )
    sms.send_sms(phone, msg)

    loc_req = db.get_location_request(loc_req_id)
    return success(
        {**loc_req, "share_url": share_url, "token": share_token},
        "Location request created and SMS sent",
    )


@app.get("/api/location-requests")
def list_location_requests(token_info: TokenInfo = Depends(require_staff)):
    requests = db.get_all_location_requests()
    return success(requests, f"Retrieved {len(requests)} location requests")


@app.get("/api/location-requests/{lr_id}")
def get_location_request(lr_id: int, token_info: TokenInfo = Depends(require_staff)):
    lr = db.get_location_request(lr_id)
    if not lr:
        raise HTTPException(status_code=404, detail="Location request not found")
    return success(lr, "Location request retrieved")


# ---------------------------------------------------------------------------
# Location Share endpoints (public — used by patient's browser)
# ---------------------------------------------------------------------------


@app.get("/api/location-share/validate")
def validate_location_share(token: str = Query(...)):
    token_hash = sha256_hex(token)
    lr = db.get_location_request_by_token(token_hash)
    if not lr:
        raise HTTPException(status_code=404, detail="Invalid or expired location share token")
    if int(time.time()) > lr.get("expires_at", 0):
        raise HTTPException(status_code=410, detail="Location share link has expired")
    return success(
        {
            "valid": True,
            "emergency_id": lr.get("emergency_id"),
            "contact_number": lr.get("contact_number"),
        },
        "Token is valid",
    )


@app.post("/api/location-share/consent")
def submit_location_consent(body: LocationConsentRequest):
    token_hash = sha256_hex(body.token)
    lr = db.get_location_request_by_token(token_hash)
    if not lr:
        raise HTTPException(status_code=404, detail="Invalid location share token")
    if int(time.time()) > lr.get("expires_at", 0):
        raise HTTPException(status_code=410, detail="Location share link has expired")

    # Update location request with GPS coordinates
    db.update_location_request_coords(lr["id"], body.latitude, body.longitude)

    # Auto-promote: if no emergency_id, create a new emergency from GPS
    eid_result = lr.get("emergency_id") or body.emergency_id
    if not eid_result:
        eid_str = generate_eid()
        nearest = graph.find_nearest_node(body.latitude, body.longitude)

        # Validate coords are in service area
        if (
            VALID_PUNE_LAT[0] <= body.latitude <= VALID_PUNE_LAT[1]
            and VALID_PUNE_LNG[0] <= body.longitude <= VALID_PUNE_LNG[1]
        ):
            new_req_id = db.create_emergency_request(
                emergency_id_str=eid_str,
                caller_name="Location Share (Auto)",
                contact_number=lr.get("contact_number", "Unknown"),
                location_description=f"Auto-promoted from location share. Accuracy: {body.accuracy or 'N/A'}m",
                latitude=body.latitude,
                longitude=body.longitude,
                severity="MEDIUM",
                emergency_type="MEDICAL",
                notes="Created automatically from location share consent.",
                nearest_node=nearest,
            )
            # Link location request to the new emergency
            db.link_location_request_to_emergency(lr["id"], new_req_id)
            eid_result = new_req_id

    return success(
        {
            "received": True,
            "latitude": body.latitude,
            "longitude": body.longitude,
            "emergency_id": eid_result,
        },
        "Location received. Thank you.",
    )


# ---------------------------------------------------------------------------
# Stats & Analytics
# ---------------------------------------------------------------------------


@app.get("/api/stats")
def get_stats(token_info: TokenInfo = Depends(require_auth)):
    stats = db.get_system_stats()
    return success(stats, "System statistics retrieved")


@app.get("/api/analytics")
def get_analytics(token_info: TokenInfo = Depends(require_auth)):
    stats = db.get_system_stats()
    # Build analytics on top of stats
    total = (stats.get("total_ambulances") or 1)
    analytics = {
        "fleet_utilization_pct": round(
            (stats.get("dispatched_ambulances", 0) / total) * 100, 1
        ),
        "resolution_rate_pct": round(
            (
                stats.get("completed_emergencies", 0)
                / max(stats.get("total_emergencies", 1), 1)
            )
            * 100,
            1,
        ),
        **stats,
    }
    return success(analytics, "Analytics data retrieved")


# ---------------------------------------------------------------------------
# AI Triage (hackathon bonus endpoint)
# ---------------------------------------------------------------------------


@app.post("/api/ai/triage")
def ai_triage_endpoint(body: AITriageRequest):
    result = ai_triage.analyze_emergency(body.description, body.caller_info or "")
    return success(result, "AI triage analysis complete")


# ---------------------------------------------------------------------------
# 404 catch-all
# ---------------------------------------------------------------------------


@app.api_route("/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
def catch_all(path: str):
    raise HTTPException(status_code=404, detail=f"Endpoint /{path} not found")
