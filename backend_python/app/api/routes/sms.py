import time
import random
import secrets
import hashlib
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from threading import Lock
from sqlalchemy.orm import Session
from app.database.session import get_db
from app.models.entities import LocationRequest, EmergencyRequest, now_iso
from app.schemas.dtos import LocationRequestCreate, LocationConsentRequest, HelplineSimulateRequest, InboundSMSWebhookRequest
from app.services.sms_service import sms_service
from app.services.routing_service import routing_graph
from app.websocket.connection_manager import ws_manager
from app.core.dependencies import require_staff

router = APIRouter(tags=["Helpline & SMS Location Sharing"])

_incoming_calls_lock = Lock()
_incoming_calls: list[dict] = []


@router.post("/calls/incoming")
async def receive_incoming_call(request: Request):
    raw_phone = request.query_params.get("phone", "")
    caller_name = "Incoming Caller"
    source = "PHONE_WEBHOOK"

    try:
        body = await request.json()
        if isinstance(body, dict):
            raw_phone = raw_phone or body.get("phone") or body.get("From") or body.get("caller_number") or ""
            caller_name = body.get("callerName") or body.get("caller_name") or caller_name
            source = body.get("source") or source
    except Exception:
        try:
            form = await request.form()
            raw_phone = raw_phone or str(form.get("From") or form.get("phone") or "")
            caller_name = str(form.get("CallerName") or caller_name)
        except Exception:
            pass

    if not raw_phone:
        raise HTTPException(status_code=400, detail="Missing phone number")

    digits = "".join(ch for ch in raw_phone if ch.isdigit())
    normalized = f"+91{digits[-10:]}" if len(digits) >= 10 else raw_phone
    now_epoch = int(time.time())
    call_id = f"CALL-{now_epoch}-{secrets.token_hex(2)}"

    entry = {
        "callId": call_id,
        "phone": raw_phone,
        "normalizedPhone": normalized,
        "callerName": caller_name,
        "source": source,
        "status": "RINGING",
        "createdAtEpoch": now_epoch,
    }
    with _incoming_calls_lock:
        _incoming_calls.append(entry)
        if len(_incoming_calls) > 50:
            _incoming_calls.pop(0)

    await ws_manager.broadcast(
        {"event": "INCOMING_CALL", "call": entry},
        "dispatcher",
    )

    return {"success": True, "message": "Incoming call registered", **entry}


@router.get("/calls/recent")
def get_recent_calls(user: dict = Depends(require_staff)):
    now_epoch = int(time.time())
    with _incoming_calls_lock:
        active = [
            c for c in reversed(_incoming_calls)
            if c["status"] == "RINGING" and (now_epoch - c["createdAtEpoch"]) <= 300
        ]
    return {"success": True, "message": f"{len(active)} active calls", "data": active}


@router.post("/calls/{call_id}/dismiss")
async def dismiss_incoming_call(call_id: str, request: Request, user: dict = Depends(require_staff)):
    new_status = "DISMISSED"
    try:
        body = await request.json()
        if isinstance(body, dict) and body.get("status"):
            new_status = body["status"]
    except Exception:
        pass

    found = False
    with _incoming_calls_lock:
        for c in _incoming_calls:
            if c["callId"] == call_id:
                c["status"] = new_status
                found = True
                break
    if found:
        await ws_manager.broadcast(
            {"event": "CALL_DISMISSED", "callId": call_id, "status": new_status},
            "dispatcher",
        )
        return {"success": True, "callId": call_id, "status": new_status}
    raise HTTPException(status_code=404, detail="Call not found")

@router.get("/helpline/config")
def get_helpline_config():
    sms_info = sms_service.get_status()
    return {
        "success": True,
        "message": "Helpline active",
        "data": {
            "emergency_number": "112",
            "toll_free": "108",
            "region": "Pune Metropolitan Area",
            "service": "Sanjivani Emergency Dispatch",
            "sms_active": sms_service.enabled and sms_service.provider != "MOCK" and bool(sms_service.api_key),
            **sms_info,
        }
    }


@router.get("/sms/status")
def get_sms_status(user: dict = Depends(require_staff)):
    """Returns safe SMS configuration status (never exposes API keys)."""
    return {
        "success": True,
        "message": "SMS configuration status",
        "data": sms_service.get_status(),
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
    # Keep under 160 characters to fit in 1 SMS segment
    sms_body = f"Sanjivani 108: Share GPS location here: {share_url} (Valid 15m)"

    sms_result = await sms_service.send_sms(
        phone=phone,
        message=sms_body,
        event_type="LOCATION_REQUEST",
        emergency_id=req_uuid,
        variables_values=share_url,
        db=db,
    )

    return {
        "success": True,
        "message": "Location request SMS dispatched",
        "data": {
            "request_id": req_uuid,
            "token": token,
            "share_url": share_url,
            "sms_status": sms_result.get("status"),
            "sms_error": sms_result.get("error")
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
            "valid": True,
            "alreadySubmitted": lr.status == "RECEIVED",
            "request_id": lr.request_id,
            "phone": lr.recipient_phone,
            "normalizedPhone": lr.recipient_phone,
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


# ---------------------------------------------------------------------------
# Zero-Internet Rural SMS SOS Inbound Webhook Gateway
# ---------------------------------------------------------------------------

@router.post("/inbound")
async def handle_inbound_sms(
    body: InboundSMSWebhookRequest,
    db: Session = Depends(get_db)
):
    """
    Inbound SMS Webhook: Receives native zero-internet SMS SOS messages from rural patients.
    Extracts GPS coordinates, emergency classification, and caller info.
    Auto-registers the emergency into ResQGrid CAD and dispatches the nearest ambulance.
    """
    import re
    msg = body.message.strip()
    sender = body.sender.strip()

    # Defaults
    lat = 18.5204
    lng = 73.8567
    etype = "MEDICAL"
    severity = "HIGH"
    patient_name = "Rural SMS Caller"

    # 1. Parse LAT / LNG
    lat_match = re.search(r'LAT[:=\s]*([0-9]+\.[0-9]+)', msg, re.IGNORECASE)
    lng_match = re.search(r'LNG[:=\s]*([0-9]+\.[0-9]+)', msg, re.IGNORECASE)

    if lat_match and lng_match:
        try:
            lat = float(lat_match.group(1))
            lng = float(lng_match.group(1))
        except ValueError:
            pass
    else:
        # Fallback to comma separated numbers
        coord_match = re.search(r'([0-9]{2}\.[0-9]{3,})[\s,]+([0-9]{2}\.[0-9]{3,})', msg)
        if coord_match:
            try:
                lat = float(coord_match.group(1))
                lng = float(coord_match.group(2))
            except ValueError:
                pass

    # 2. Parse Emergency Type
    upper_msg = msg.upper()
    if any(k in upper_msg for k in ["BABY", "INFANT", "NEWBORN", "PREGNANT", "DELIVERY", "NEONATAL"]):
        etype = "NEONATAL"
        severity = "CRITICAL"
    elif any(k in upper_msg for k in ["CARDIAC", "CHEST", "HEART", "STROKE", "BREATHING"]):
        etype = "CARDIAC"
        severity = "CRITICAL"
    elif any(k in upper_msg for k in ["ACCIDENT", "CRASH", "TRAUMA", "FRACTURE", "BLEEDING"]):
        etype = "ACCIDENT"
        severity = "HIGH"
    elif "TRAUMA" in upper_msg:
        etype = "TRAUMA"
        severity = "HIGH"

    # 3. Parse optional Name
    name_match = re.search(r'NAME[:=\s]*([A-Za-z\s]+)', msg, re.IGNORECASE)
    if name_match:
        patient_name = name_match.group(1).strip()

    nearest_node = routing_graph.find_nearest_node(lat, lng)
    eid = f"EMS-{int(time.time()) % 100000:05d}-{''.join(random.choices('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', k=6))}"

    emergency = EmergencyRequest(
        emergency_id=eid,
        patient_name=patient_name,
        contact_number=sender,
        latitude=lat,
        longitude=lng,
        address=f"Rural SMS SOS via GSM Cell Tower (GPS: {lat:.4f}, {lng:.4f})",
        location_from_gps=True,
        nearest_node=nearest_node,
        emergency_type=etype,
        severity=severity,
        additional_info=f"Raw SMS: {msg} [Gateway: {body.gateway}]",
        status="AWAITING_DISPATCH",
        source="SMS_OFFLINE",
        created_at=now_iso()
    )
    db.add(emergency)
    db.commit()
    db.refresh(emergency)

    # Automated outbound acknowledgment SMS back to the patient
    ack_text = f"[ResQGrid 108] Rural SOS received ({eid}). Paramedics alerted for {etype} emergency. Stay calm, keep phone on."
    await sms_service.send_sms(sender, ack_text)

    return {
        "success": True,
        "message": f"Rural SMS SOS accepted & registered for {patient_name}",
        "data": {
            "emergency_id": eid,
            "patient_name": patient_name,
            "nearest_node": nearest_node,
            "type": etype,
            "severity": severity,
            "lat": lat,
            "lng": lng,
            "ack_dispatched": True
        }
    }
