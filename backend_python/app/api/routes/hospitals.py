from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database.session import get_db
from app.models.entities import (
    Hospital, HospitalFacility, EmergencyRequest, Ambulance,
    EmergencyAuditLog, TripStatusHistory, now_iso
)
from app.schemas.dtos import (
    HospitalBedUpdateRequest, HospitalStatusUpdateRequest, HospitalRequestAction
)
from app.services.assignment_service import AssignmentService
from app.websocket.connection_manager import ws_manager
from app.core.dependencies import get_current_user, require_hospital

router = APIRouter(prefix="/hospitals", tags=["Hospitals"])


def _serialize_hospital(h: Hospital) -> dict:
    facilities = [
        {
            "id": f.id,
            "facility": f.facility_name,
            "available": f.available_count,
            "total": f.total_count,
            "updated_at": f.updated_at,
        }
        for f in h.facilities
    ]
    return {
        "id": h.id,
        "hospital_id": h.hospital_id,
        "name": h.name,
        "address": h.address,
        "latitude": h.latitude,
        "longitude": h.longitude,
        "node_id": h.node_id,
        "phone": h.phone,
        "emergency_capable": bool(h.emergency_capable),
        "facilities": facilities,
    }


@router.get("/me")
def get_hospital_me(
    user: dict = Depends(require_hospital),
    db: Session = Depends(get_db),
):
    h = db.query(Hospital).filter(Hospital.id == user["hospital_id"]).first()
    if not h:
        raise HTTPException(status_code=404, detail="Hospital not found")
    return {"success": True, "message": "Hospital profile loaded", "data": _serialize_hospital(h)}


@router.get("/me/incoming")
def get_hospital_incoming(
    user: dict = Depends(require_hospital),
    db: Session = Depends(get_db),
):
    hosp_id = user["hospital_id"]
    active_statuses = ("AWAITING_DISPATCH", "ASSIGNED", "EN_ROUTE", "AT_SCENE", "TRANSPORTING")
    incoming_reqs = (
        db.query(EmergencyRequest)
        .filter(
            EmergencyRequest.assigned_hospital_id == hosp_id,
            EmergencyRequest.status.in_(active_statuses),
        )
        .order_by(EmergencyRequest.id.desc())
        .all()
    )
    completed_count = (
        db.query(EmergencyRequest)
        .filter(
            EmergencyRequest.assigned_hospital_id == hosp_id,
            EmergencyRequest.status == "COMPLETED",
        )
        .count()
    )

    items = []
    for e in incoming_reqs:
        amb = db.query(Ambulance).filter(Ambulance.id == e.assigned_ambulance_id).first() if e.assigned_ambulance_id else None
        ack_log = (
            db.query(EmergencyAuditLog)
            .filter(
                EmergencyAuditLog.emergency_id == e.emergency_id,
                EmergencyAuditLog.action.in_(("HOSPITAL_ACCEPTED", "HOSPITAL_DECLINED")),
            )
            .order_by(EmergencyAuditLog.id.desc())
            .first()
        )
        hospital_ack = "PENDING"
        if ack_log:
            hospital_ack = "ACCEPTED" if ack_log.action == "HOSPITAL_ACCEPTED" else "DECLINED"

        items.append({
            "id": e.id,
            "emergency_id": e.emergency_id,
            "patient_name": e.patient_name,
            "contact_number": e.contact_number,
            "address": e.address,
            "emergency_type": e.emergency_type,
            "severity": e.severity,
            "additional_info": e.additional_info,
            "status": e.status,
            "hospital_ack": hospital_ack,
            "ambulance_code": amb.ambulance_id if amb else None,
            "ambulance_type": amb.type if amb else None,
            "driver_name": amb.driver.name if (amb and amb.driver) else None,
            "driver_phone": amb.driver.phone if (amb and amb.driver) else None,
            "amb_lat": amb.current_lat if amb else None,
            "amb_lng": amb.current_lng if amb else None,
            "eta_minutes": e.assignment.eta_minutes if e.assignment else None,
            "distance_km": e.assignment.distance_km if e.assignment else None,
            "created_at": e.created_at,
            "assigned_at": e.assigned_at,
        })

    return {
        "success": True,
        "message": f"{len(items)} incoming emergency patients",
        "data": {"incoming": items, "completed_count": completed_count},
    }


@router.patch("/me/beds")
def update_hospital_beds(
    body: HospitalBedUpdateRequest,
    background_tasks: BackgroundTasks,
    user: dict = Depends(require_hospital),
    db: Session = Depends(get_db),
):
    hosp_id = user["hospital_id"]
    fac = (
        db.query(HospitalFacility)
        .filter(
            HospitalFacility.hospital_id == hosp_id,
            HospitalFacility.facility_name == body.facility_name,
        )
        .first()
    )
    if not fac:
        raise HTTPException(status_code=404, detail=f"Facility '{body.facility_name}' not found")

    if body.total_beds is not None:
        fac.total_beds = max(0, body.total_beds)
    fac.available_beds = max(0, min(body.available_beds, fac.total_beds))
    fac.updated_at = now_iso()
    db.commit()
    db.refresh(fac)

    background_tasks.add_task(
        ws_manager.broadcast,
        {
            "event": "HOSPITAL_BEDS_UPDATED",
            "hospital_id": hosp_id,
            "facility": fac.facility_name,
            "available": fac.available_beds,
            "total": fac.total_beds,
        },
        "dispatcher",
    )
    return {
        "success": True,
        "message": f"Updated {fac.facility_name} beds",
        "data": {
            "facility": fac.facility_name,
            "available": fac.available_beds,
            "total": fac.total_beds,
            "updated_at": fac.updated_at,
        },
    }


@router.patch("/me/status")
def update_hospital_status(
    body: HospitalStatusUpdateRequest,
    background_tasks: BackgroundTasks,
    user: dict = Depends(require_hospital),
    db: Session = Depends(get_db),
):
    hosp_id = user["hospital_id"]
    h = db.query(Hospital).filter(Hospital.id == hosp_id).first()
    if not h:
        raise HTTPException(status_code=404, detail="Hospital not found")
    h.emergency_capable = body.emergency_capable
    db.commit()

    background_tasks.add_task(
        ws_manager.broadcast,
        {
            "event": "HOSPITAL_STATUS_UPDATED",
            "hospital_id": hosp_id,
            "emergency_capable": bool(h.emergency_capable),
        },
        "dispatcher",
    )
    return {
        "success": True,
        "message": "Hospital ER status updated",
        "data": {"emergency_capable": bool(h.emergency_capable)},
    }


@router.post("/me/requests/{req_id}/respond")
def respond_to_incoming_request(
    req_id: str,
    body: HospitalRequestAction,
    background_tasks: BackgroundTasks,
    user: dict = Depends(require_hospital),
    db: Session = Depends(get_db),
):
    hosp_id = user["hospital_id"]
    action = (body.action or "").strip().upper()
    if action not in ("ACCEPT", "DECLINE"):
        raise HTTPException(status_code=400, detail="Action must be ACCEPT or DECLINE")

    e = (
        db.query(EmergencyRequest)
        .filter(
            (EmergencyRequest.id == int(req_id))
            if req_id.isdigit()
            else (EmergencyRequest.emergency_id == req_id)
        )
        .first()
    )
    if not e or e.assigned_hospital_id != hosp_id:
        raise HTTPException(status_code=404, detail="Assigned incoming request not found for this hospital")

    reason = (body.reason or "").strip() or ("No ER bed available" if action == "DECLINE" else "ER bay & team ready")
    if action == "ACCEPT":
        db.add(EmergencyAuditLog(
            emergency_id=e.emergency_id,
            action="HOSPITAL_ACCEPTED",
            performed_by=user.get("username", "HOSPITAL"),
            details=reason,
            timestamp=now_iso(),
        ))
        db.add(TripStatusHistory(
            emergency_id=e.emergency_id,
            request_id=e.id,
            status=e.status,
            note=f"Hospital accepted patient: {reason}",
            updated_by=user.get("name", "HOSPITAL"),
            timestamp=now_iso(),
        ))
        db.commit()
        background_tasks.add_task(
            ws_manager.broadcast,
            {"event": "HOSPITAL_ACCEPTED", "emergency_id": e.emergency_id, "hospital_id": hosp_id},
            "dispatcher",
        )
        return {"success": True, "message": "Incoming patient acknowledged & ER bay ready", "data": {"hospital_ack": "ACCEPTED"}}

    # DECLINE: Release locked bed and unassign hospital so Dispatcher can divert ambulance
    AssignmentService.release_hospital_bed(db, e.emergency_id, hosp_id, user.get("username", "HOSPITAL"))
    e.assigned_hospital_id = None
    db.add(EmergencyAuditLog(
        emergency_id=e.emergency_id,
        action="HOSPITAL_DECLINED",
        performed_by=user.get("username", "HOSPITAL"),
        details=reason,
        timestamp=now_iso(),
    ))
    db.add(TripStatusHistory(
        emergency_id=e.emergency_id,
        request_id=e.id,
        status=e.status,
        note=f"Hospital declined — divert needed: {reason}",
        updated_by=user.get("name", "HOSPITAL"),
        timestamp=now_iso(),
    ))
    db.commit()
    background_tasks.add_task(
        ws_manager.broadcast,
        {
            "event": "HOSPITAL_DECLINED",
            "emergency_id": e.emergency_id,
            "hospital_id": hosp_id,
            "reason": reason,
        },
        "dispatcher",
    )
    return {"success": True, "message": "Request declined & reserved bed released. Dispatcher alerted.", "data": {"hospital_ack": "DECLINED"}}


@router.get("")
def list_hospitals(
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    hospitals = db.query(Hospital).all()
    results = [_serialize_hospital(h) for h in hospitals]
    return {"success": True, "message": f"Retrieved {len(results)} hospitals", "data": results}

@router.get("/{hosp_id}")
def get_hospital(
    hosp_id: int,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    h = db.query(Hospital).filter(Hospital.id == hosp_id).first()
    if not h:
        raise HTTPException(status_code=404, detail="Hospital not found")
    return {"success": True, "message": "Hospital details found", "data": _serialize_hospital(h)}
