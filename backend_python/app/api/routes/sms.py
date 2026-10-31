import time
import random
import secrets
import hashlib
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.database.session import get_db
from app.models.entities import LocationRequest, EmergencyRequest, now_iso
from app.schemas.dtos import LocationRequestCreate, LocationConsentRequest, HelplineSimulateRequest
from app.services.sms_service import sms_service
from app.services.routing_service import routing_graph
from app.core.dependencies import require_staff

router = APIRouter(tags=["Helpline & SMS Location Sharing"])

@router.get("/helpline/config")
def get_helpline_config():
    return {
        "success": True,
        "message": "Helpline active",
        "data": {
            "emergency_number": "112",
            "toll_free": "108",
            "region": "Pune Metropolitan Area",
            "service": "ResQGrid Central Dispatch",
            "sms_active": sms_service.provider != "MOCK"
        }
    }

@router.post("/helpline/simulate-call")
def simulate_helpline_call(body: HelplineSimulateRequest):
    call_id = f"CALL-{int(time.time())}-{random.randint(100, 999)}"
    return {
        "success": True,
        "message": "Incoming call registered",
        "data": {
            "call_id": call_id,
            "caller_phone": body.phone_number,
            "channel": "VOIP_HELPLINE"
        }
    }

@router.post("/location-requests")
async def create_location_request(
    body: LocationRequestCreate,
    user: dict = Depends(require_staff),
    db: Session = Depends(get_db)
):
    phone = body.phone or body.contact_number
    if not phone:
        raise HTTPException(status_code=400, detail="Missing phone number")

    token = secrets.token_hex(16)
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    req_uuid = f"LR-{int(time.time())}-{random.randint(1000, 9999)}"
    expires_at = str(int(time.time()) + 3600)  # 1 hour expiration

    loc_req = LocationRequest(
        request_id=req_uuid,
        token_hash=token_hash,
        recipient_phone=phone,
        emergency_id=str(body.emergencyId or body.emergency_id or ""),
        status="SENT",
        expires_at=expires_at,
        created_by=user.get("username", "DISPATCHER"),
        created_at=now_iso()
    )
    db.add(loc_req)
    db.commit()

    share_url = f"https://ambulance-dispatch-pi.vercel.app/location-share?token={token}"
    sms_body = f"[ResQGrid Emergency] Immediate assistance: Please tap to transmit your precise GPS coordinates to the dispatch center: {share_url}"
    
    sms_result = await sms_service.send_sms(phone, sms_body)

    return {
        "success": True,
        "message": "Location request SMS dispatched",
        "data": {
            "request_id": req_uuid,
            "token": token,
            "share_url": share_url,
            "sms_status": sms_result.get("status")
        }
    }

@router.get("/location-requests")
def list_location_requests(
    user: dict = Depends(require_staff),
    db: Session = Depends(get_db)
):
    reqs = db.query(LocationRequest).order_by(LocationRequest.id.desc()).limit(50).all()
    results = []
    for r in reqs:
        results.append({
            "request_id": r.request_id,
            "phone": r.recipient_phone,
            "emergency_id": r.emergency_id,
            "status": r.status,
            "latitude": r.latitude,
            "longitude": r.longitude,
            "created_at": r.created_at,
            "responded_at": r.responded_at
        })
    return {"success": True, "message": f"Retrieved {len(results)} location requests", "data": results}

@router.get("/location-share/validate")
def validate_location_token(
    token: str = Query(...),
    db: Session = Depends(get_db)
):
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    lr = db.query(LocationRequest).filter(LocationRequest.token_hash == token_hash).first()
    if not lr:
        raise HTTPException(status_code=404, detail="Invalid location request token")

    if int(time.time()) > int(lr.expires_at):
        lr.status = "EXPIRED"
        db.commit()
        raise HTTPException(status_code=410, detail="Location request link has expired")

    if lr.status == "SENT":
        lr.status = "OPENED"
        lr.opened_at = now_iso()
        db.commit()

    return {
        "success": True,
        "message": "Token valid",
        "data": {
            "request_id": lr.request_id,
            "phone": lr.recipient_phone,
            "emergency_id": lr.emergency_id
        }
    }

@router.post("/location-share/consent")
def submit_location_consent(
    body: LocationConsentRequest,
    db: Session = Depends(get_db)
):
    token_hash = hashlib.sha256(body.token.encode()).hexdigest()
    lr = db.query(LocationRequest).filter(LocationRequest.token_hash == token_hash).first()
    if not lr:
        raise HTTPException(status_code=404, detail="Invalid token")

    lr.status = "RECEIVED"
    lr.latitude = body.latitude
    lr.longitude = body.longitude
    lr.accuracy = body.accuracy
    lr.responded_at = now_iso()

    # Auto-promote to new emergency request if no emergency_id linked
    promoted_eid = lr.emergency_id
    if not promoted_eid:
        eid = f"EMS-{int(time.time()) % 100000:05d}-AUTO"
        nearest = routing_graph.find_nearest_node(body.latitude, body.longitude)
        new_e = EmergencyRequest(
            emergency_id=eid,
            patient_name="SMS Emergency Caller",
            contact_number=lr.recipient_phone,
            latitude=body.latitude,
            longitude=body.longitude,
            address="Auto-promoted from SMS Location Share",
            location_from_gps=True,
            nearest_node=nearest,
            severity="MEDIUM",
            status="AWAITING_DISPATCH",
            source="SMS_SHARE",
            created_at=now_iso()
        )
        db.add(new_e)
        db.flush()
        lr.emergency_id = eid
        promoted_eid = eid

    db.commit()
    return {
        "success": True,
        "message": "GPS coordinates transmitted and saved",
        "data": {
            "emergency_id": promoted_eid,
            "latitude": body.latitude,
            "longitude": body.longitude
        }
    }
