import time
import random
import string
from typing import Optional
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.database.session import get_db
from app.models.entities import (
    EmergencyRequest, Assignment, Ambulance, Driver, Hospital,
    HospitalFacility, EmergencyAuditLog, TripStatusHistory, now_iso
)
from app.schemas.dtos import CreateEmergencyRequest, UpdateEmergencyStatusRequest, CancelEmergencyRequest
from app.services.routing_service import routing_graph
from app.services.sms_service import sms_service
from app.services.assignment_service import AssignmentService
from app.websocket.connection_manager import ws_manager
from app.core.dependencies import require_staff, optional_user, get_current_user

router = APIRouter(prefix="/emergencies", tags=["Emergencies"])

PUNE_BOUNDS = {"lat_min": 18.3, "lat_max": 18.8, "lng_min": 73.6, "lng_max": 74.1}

def generate_emergency_id() -> str:
    ts = int(time.time()) % 100000
    rand_part = "".join(random.choices(string.ascii_uppercase + string.digits, k=6))
    return f"EMS-{ts:05d}-{rand_part}"

@router.post("")
def create_emergency(
    body: CreateEmergencyRequest,
    background_tasks: BackgroundTasks,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Validate geographic service area
    if not (PUNE_BOUNDS["lat_min"] <= body.latitude <= PUNE_BOUNDS["lat_max"]):
        raise HTTPException(status_code=400, detail="Latitude outside Pune emergency service area")
    if not (PUNE_BOUNDS["lng_min"] <= body.longitude <= PUNE_BOUNDS["lng_max"]):
        raise HTTPException(status_code=400, detail="Longitude outside Pune emergency service area")

    eid = generate_emergency_id()
    nearest = routing_graph.find_nearest_node(body.latitude, body.longitude)
    caller = body.patient_name or body.patientName or body.caller_name or "Unknown Patient"
    phone = body.contact_number or body.contactNumber or ""
    addr = body.address or body.location_description or body.locationDescription or ""
    info = body.additional_info or body.additionalInfo or body.notes or ""
    emg_type = body.emergency_type or body.emergencyType or "MEDICAL"

    emergency = EmergencyRequest(
        emergency_id=eid,
        patient_name=caller,
        contact_number=phone,
        latitude=body.latitude,
        longitude=body.longitude,
        address=addr,
        location_from_gps=True,
        nearest_node=nearest,
        emergency_type=emg_type,
        severity=body.severity or "MEDIUM",
        additional_info=info,
        status="AWAITING_DISPATCH",
        source="APP",
        created_at=now_iso()
    )
    db.add(emergency)
    db.commit()
    db.refresh(emergency)

    # Initial trip history
    history = TripStatusHistory(
        emergency_id=eid,
        request_id=emergency.id,
        status="AWAITING_DISPATCH",
        note="Emergency reported by patient",
        updated_by="PATIENT",
        timestamp=now_iso()
    )
    db.add(history)
    db.commit()

    background_tasks.add_task(
        ws_manager.broadcast,
        {
            "event": "NEW_EMERGENCY",
            "emergency_id": emergency.emergency_id,
            "severity": emergency.severity,
            "status": emergency.status,
        },
        "dispatcher",
    )

    # Non-blocking automatic SMS notification for booking confirmation
    if emergency.contact_number:
        background_tasks.add_task(
            sms_service.notify_emergency_event,
            emergency.emergency_id,
            emergency.contact_number,
            "BOOKED",
        )

    return {
        "success": True,
        "message": "Emergency request registered successfully",
        "data": {
            "id": emergency.id,
            "emergency_id": emergency.emergency_id,
            "emergencyId": emergency.emergency_id,
            "patient_name": emergency.patient_name,
            "status": emergency.status,
            "nearest_node": emergency.nearest_node,
            "created_at": emergency.created_at
        }
    }

@router.get("")
def list_emergencies(
    filter: Optional[str] = Query("all"),
    user: Optional[dict] = Depends(optional_user),
    db: Session = Depends(get_db)
):
    query = db.query(EmergencyRequest)
    if filter == "pending":
        query = query.filter(EmergencyRequest.status.in_(["AWAITING_DISPATCH", "PENDING"]))
    elif filter == "active":
        query = query.filter(EmergencyRequest.status.in_([
            "ASSIGNED", "EN_ROUTE", "AT_SCENE", "PATIENT_PICKED_UP", "TRANSPORTING", "HOSPITAL_REACHED"
        ]))
    
    emergencies = query.order_by(EmergencyRequest.id.desc()).all()
    results = []
    for e in emergencies:
        item = {
            "id": e.id,
            "emergency_id": e.emergency_id,
            "patient_name": e.patient_name,
            "latitude": e.latitude,
            "longitude": e.longitude,
            "address": e.address,
            "nearest_node": e.nearest_node,
            "emergency_type": e.emergency_type,
            "severity": e.severity,
            "additional_info": e.additional_info,
            "status": e.status,
            "source": e.source,
            "assigned_ambulance_id": e.assigned_ambulance_id,
            "assigned_hospital_id": e.assigned_hospital_id,
            "created_at": e.created_at,
            "assigned_at": e.assigned_at,
            "completed_at": e.completed_at
        }
        if user:
            item["contact_number"] = e.contact_number
        results.append(item)

    return {
        "success": True,
        "message": f"Retrieved {len(results)} emergency requests",
        "data": results
    }

@router.get("/{req_id}")
def get_emergency(
    req_id: str,
    user: Optional[dict] = Depends(optional_user),
    db: Session = Depends(get_db)
):
    if req_id.isdigit():
        e = db.query(EmergencyRequest).filter(EmergencyRequest.id == int(req_id)).first()
    else:
        e = db.query(EmergencyRequest).filter(EmergencyRequest.emergency_id == req_id).first()
        
    if not e:
        raise HTTPException(status_code=404, detail="Emergency not found")

    res = {
        "id": e.id,
        "emergency_id": e.emergency_id,
        "patient_name": e.patient_name,
        "latitude": e.latitude,
        "longitude": e.longitude,
        "address": e.address,
        "nearest_node": e.nearest_node,
        "emergency_type": e.emergency_type,
        "severity": e.severity,
        "status": e.status,
        "assigned_ambulance_id": e.assigned_ambulance_id,
        "assigned_hospital_id": e.assigned_hospital_id,
        "ambulance_code": None,
        "ambulance_type": None,
        "amb_lat": None,
        "amb_lng": None,
        "driver_name": None,
        "driver_phone": None,
        "hospital_name": None,
        "hospital_address": None,
        "hospital_lat": None,
        "hospital_lng": None,
        "eta_minutes": e.assignment.eta_minutes if e.assignment else None,
        "created_at": e.created_at,
        "assigned_at": e.assigned_at,
        "completed_at": e.completed_at
    }
    if e.assigned_ambulance_id:
        amb = db.query(Ambulance).filter(Ambulance.id == e.assigned_ambulance_id).first()
        if amb:
            res["ambulance_code"] = amb.ambulance_id
            res["ambulance_type"] = amb.type
            res["amb_lat"] = amb.current_lat
            res["amb_lng"] = amb.current_lng
            if amb.driver:
                res["driver_name"] = amb.driver.name
                res["driver_phone"] = amb.driver.phone
    if e.assigned_hospital_id:
        hosp = db.query(Hospital).filter(Hospital.id == e.assigned_hospital_id).first()
        if hosp:
            res["hospital_name"] = hosp.name
            res["hospital_address"] = hosp.address
            res["hospital_lat"] = hosp.latitude
            res["hospital_lng"] = hosp.longitude
    if user:
        res["contact_number"] = e.contact_number
    return {"success": True, "message": "Emergency found", "data": res}

@router.patch("/{req_id}/status")
def update_emergency_status(
    req_id: str,
    body: UpdateEmergencyStatusRequest,
    background_tasks: BackgroundTasks,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    e = db.query(EmergencyRequest).filter(
        (EmergencyRequest.id == int(req_id)) if req_id.isdigit() else (EmergencyRequest.emergency_id == req_id)
    ).first()
    if not e:
        raise HTTPException(status_code=404, detail="Emergency not found")

    old_status = e.status
    e.status = body.status
    if body.status == "COMPLETED":
        e.completed_at = now_iso()
        # Free assigned ambulance if completed
        if e.assigned_ambulance_id:
            amb = db.query(Ambulance).filter(Ambulance.id == e.assigned_ambulance_id).first()
            if amb:
                amb.status = "AVAILABLE"
                if amb.driver:
                    amb.driver.status = "AVAILABLE"
                    amb.driver.total_trips += 1
        if e.assigned_hospital_id:
            AssignmentService.release_hospital_bed(
                db, e.emergency_id, e.assigned_hospital_id, user.get("username", "STAFF")
            )

    history = TripStatusHistory(
        emergency_id=e.emergency_id,
        request_id=e.id,
        status=body.status,
        note=body.notes or f"Status changed to {body.status}",
        updated_by=user.get("username", "STAFF"),
        timestamp=now_iso()
    )
    db.add(history)
    db.commit()
    db.refresh(e)

    # Trigger SMS only on meaningful status transitions (EN_ROUTE -> DISPATCHED, AT_SCENE -> ARRIVED)
    if old_status != body.status and e.contact_number:
        amb_code = ""
        if e.assigned_ambulance_id:
            amb_obj = db.query(Ambulance).filter(Ambulance.id == e.assigned_ambulance_id).first()
            if amb_obj:
                amb_code = amb_obj.ambulance_id
        if body.status == "EN_ROUTE":
            background_tasks.add_task(
                sms_service.notify_emergency_event, e.emergency_id, e.contact_number, "DISPATCHED", amb_code
            )
        elif body.status == "AT_SCENE":
            background_tasks.add_task(
                sms_service.notify_emergency_event, e.emergency_id, e.contact_number, "ARRIVED", amb_code
            )

    background_tasks.add_task(
        ws_manager.broadcast,
        {
            "event": "STATUS_UPDATED",
            "emergency_id": e.emergency_id,
            "status": e.status,
        },
        "dispatcher",
    )

    return {"success": True, "message": f"Status updated to {body.status}", "data": {"id": e.id, "status": e.status}}

@router.post("/{req_id}/cancel")
def cancel_emergency(
    req_id: str,
    body: CancelEmergencyRequest,
    background_tasks: BackgroundTasks,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    e = db.query(EmergencyRequest).filter(
        (EmergencyRequest.id == int(req_id)) if req_id.isdigit() else (EmergencyRequest.emergency_id == req_id)
    ).first()
    if not e:
        raise HTTPException(status_code=404, detail="Emergency not found")

    role = user.get("role")
    if role not in ("STAFF", "DISPATCHER", "ADMIN"):
        if role != "PATIENT":
            raise HTTPException(status_code=403, detail="Forbidden — permission required")
        user_phone = (user.get("phone") or "")[-10:]
        req_phone = (e.contact_number or "")[-10:]
        if user_phone and req_phone and user_phone != req_phone:
            raise HTTPException(status_code=403, detail="Forbidden — you can only cancel your own emergency")

    e.status = "CANCELLED"
    e.cancellation_reason = body.reason
    if e.assigned_ambulance_id:
        amb = db.query(Ambulance).filter(Ambulance.id == e.assigned_ambulance_id).first()
        if amb:
            amb.status = "AVAILABLE"
            if amb.driver:
                amb.driver.status = "AVAILABLE"
    if e.assigned_hospital_id:
        AssignmentService.release_hospital_bed(
            db, e.emergency_id, e.assigned_hospital_id, user.get("username", "STAFF")
        )

    db.commit()
    background_tasks.add_task(
        ws_manager.broadcast,
        {
            "event": "STATUS_UPDATED",
            "emergency_id": e.emergency_id,
            "status": "CANCELLED",
        },
        "dispatcher",
    )
    return {"success": True, "message": "Emergency cancelled successfully"}

@router.delete("/{req_id}")
def delete_emergency(
    req_id: str,
    user: dict = Depends(require_staff),
    db: Session = Depends(get_db)
):
    e = db.query(EmergencyRequest).filter(
        (EmergencyRequest.id == int(req_id)) if req_id.isdigit() else (EmergencyRequest.emergency_id == req_id)
    ).first()
    if not e:
        raise HTTPException(status_code=404, detail="Emergency not found")

    if e.assigned_ambulance_id:
        amb = db.query(Ambulance).filter(Ambulance.id == e.assigned_ambulance_id).first()
        if amb:
            amb.status = "AVAILABLE"
            if amb.driver:
                amb.driver.status = "AVAILABLE"

    db.query(Assignment).filter(Assignment.request_id == e.id).delete()
    db.query(TripStatusHistory).filter(TripStatusHistory.request_id == e.id).delete()
    db.delete(e)
    db.commit()
    return {"success": True, "message": "Emergency record deleted"}
