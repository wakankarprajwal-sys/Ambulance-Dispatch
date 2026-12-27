import secrets
import time
from typing import Optional
from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Query
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session
from app.core.config import settings
from app.database.session import get_db
from app.models.entities import EmergencyRequest, Ambulance, Hospital, now_iso
from app.schemas.dtos import AssignRequest, FastestAmbulanceDispatchRequest
from app.services import idempotency_service
from app.services.dispatch_service import dispatch_service
from app.services.hospital_service import hospital_service
from app.services.assignment_service import assignment_service
from app.services.routing_service import routing_graph
from app.services.sms_service import sms_service
from app.websocket.connection_manager import ws_manager
from app.core.dependencies import require_staff, get_current_user

router = APIRouter(prefix="/dispatch", tags=["Dispatch & Routing"])

@router.get("/fastest-ambulance")
async def fastest_ambulance(
    patient_node: Optional[str] = Query(None),
    lat: Optional[float] = Query(None),
    lng: Optional[float] = Query(None),
    green_corridor: bool = Query(False),
    top_k: int = Query(3, ge=1, le=10),
    db: Session = Depends(get_db),
):
    """
    Non-blocking Reverse Dijkstra endpoint.
    Offloads CPU-bound routing to a threadpool so concurrent requests never stall the event loop.
    """
    def _compute():
        target = patient_node
        if not target:
            if lat is not None and lng is not None:
                target = routing_graph.find_nearest_node(lat, lng)
            else:
                target = "N01"

        available = db.query(Ambulance).filter(Ambulance.status == "AVAILABLE").all()
        if not available:
            return target, []

        node_to_ambs = {}
        for amb in available:
            node = amb.current_node or routing_graph.find_nearest_node(amb.current_lat, amb.current_lng)
            node_to_ambs.setdefault(node, []).append(amb)

        matches = routing_graph.reverse_dijkstra_top_k(
            patient_node=target,
            ambulance_nodes=node_to_ambs,
            k=top_k,
            green_corridor=green_corridor,
        )
        return target, [
            {
                "ambulance_id": m.ambulance.id,
                "ambulance_code": m.ambulance.ambulance_id,
                "type": m.ambulance.type,
                "current_node": m.node_id,
                "eta_sec": round(m.eta_sec, 1),
                "eta_minutes": round(m.eta_sec / 60.0, 1),
                "distance_km": round(m.distance_km, 2),
                "route_path": m.path,
                "green_corridor": green_corridor,
            }
            for m in matches
        ]

    target_node, results = await run_in_threadpool(_compute)
    max_eta = settings.MAX_AMBULANCE_ETA_SEC
    if not results or results[0]["eta_sec"] > max_eta:
        reason = "no_available_ambulance" if not results else "eta_exceeds_threshold"
        fallback = await run_in_threadpool(
            dispatch_service.build_fallback_payload,
            db,
            target_node,
            reason,
            green_corridor,
            False,
        )
        return JSONResponse(
            status_code=202,
            content={
                "success": True,
                "message": "Fallback transport options recommended",
                "data": {
                    "patient_node": target_node,
                    "green_corridor": green_corridor,
                    "candidates": results,
                    **fallback,
                },
            },
        )
    return {
        "success": True,
        "message": f"Found {len(results)} fastest available ambulances",
        "data": {
            "patient_node": target_node,
            "green_corridor": green_corridor,
            "dispatch_status": "ambulance_available",
            "candidates": results,
        },
    }


@router.post("/fastest-ambulance")
async def dispatch_fastest_ambulance(
    body: FastestAmbulanceDispatchRequest,
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
):
    """
    Atomically finds and dispatches the fastest-ETA ambulance using Reverse Dijkstra
    with optional `Idempotency-Key` deduplication to prevent double dispatches.
    """
    clean_key = idempotency_key.strip() if idempotency_key else None
    req_hash = idempotency_service.compute_request_hash(body.model_dump())

    if clean_key:
        state, replay_data = await run_in_threadpool(
            idempotency_service.acquire_key, db, clean_key, req_hash
        )
        if state == "replay" and replay_data is not None:
            code, payload = replay_data
            return JSONResponse(
                status_code=code,
                content=payload,
                headers={"X-Idempotent-Replay": "true"},
            )
        if state == "conflict":
            return JSONResponse(
                status_code=422,
                content={
                    "error": "idempotency_conflict",
                    "message": "Idempotency-Key was already used with a different request payload.",
                },
            )
        if state == "in_progress":
            return JSONResponse(
                status_code=409,
                content={
                    "error": "idempotency_in_progress",
                    "message": "A dispatch request with this Idempotency-Key is already in progress.",
                },
            )

    def _run_dispatch():
        target = body.patient_node
        if not target:
            if body.lat is not None and body.lng is not None:
                target = routing_graph.find_nearest_node(body.lat, body.lng)
            else:
                target = "N01"

        node_obj = routing_graph.nodes.get(target)
        p_lat = body.lat if body.lat is not None else (node_obj.latitude if node_obj else 18.5204)
        p_lng = body.lng if body.lng is not None else (node_obj.longitude if node_obj else 73.8567)

        available = db.query(Ambulance).filter(Ambulance.status == "AVAILABLE").all()
        node_to_ambs = {}
        for amb in available:
            node = amb.current_node or routing_graph.find_nearest_node(amb.current_lat, amb.current_lng)
            node_to_ambs.setdefault(node, []).append(amb)

        matches = routing_graph.reverse_dijkstra_top_k(
            patient_node=target,
            ambulance_nodes=node_to_ambs,
            k=max(1, min(body.top_k, 10)),
            green_corridor=body.green_corridor,
        )

        if not matches or matches[0].eta_sec > settings.MAX_AMBULANCE_ETA_SEC:
            reason = "no_available_ambulance" if not matches else "eta_exceeds_threshold"
            fallback = dispatch_service.build_fallback_payload(
                db=db,
                patient_node=target,
                reason=reason,
                green_corridor=body.green_corridor,
                require_icu=body.require_icu,
            )
            return 202, {
                "success": True,
                "message": "Fallback transport options recommended",
                "data": {"patient_node": target, "green_corridor": body.green_corridor, **fallback},
            }

        eid = f"EMS-{int(time.time()) % 100000:05d}-{secrets.token_hex(3).upper()}"
        req = EmergencyRequest(
            emergency_id=eid,
            patient_name=body.patient_name or "Emergency Caller",
            latitude=p_lat,
            longitude=p_lng,
            nearest_node=target,
            emergency_type=body.emergency_type or "MEDICAL",
            severity=body.severity or "HIGH",
            status="AWAITING_DISPATCH",
            source="AUTO_API",
            created_at=now_iso(),
        )
        db.add(req)
        db.commit()
        db.refresh(req)

        candidates = [
            {
                "ambulance_id": m.ambulance.id,
                "ambulance_code": m.ambulance.ambulance_id,
                "eta_sec": round(m.eta_sec, 1),
                "eta_minutes": round(m.eta_sec / 60.0, 1),
                "distance_km": round(m.distance_km, 2),
                "route_path": m.path,
                "green_corridor": body.green_corridor,
            }
            for m in matches
        ]
        claimed = assignment_service.claim_fastest_available(
            db=db,
            request_id=req.id,
            candidates=candidates,
            hospital_id=None,
            assigned_by="AUTO_DISPATCH",
        )
        if not claimed:
            fallback = dispatch_service.build_fallback_payload(
                db=db,
                patient_node=target,
                reason="no_available_ambulance",
                green_corridor=body.green_corridor,
                require_icu=body.require_icu,
            )
            return 202, {
                "success": True,
                "message": "Fallback transport options recommended",
                "data": {"patient_node": target, "emergency_id": eid, **fallback},
            }

        return 200, {
            "success": True,
            "message": "Fastest ambulance dispatched",
            "data": {
                "dispatch_status": "ambulance_dispatched",
                "emergency_id": eid,
                "request_id": req.id,
                "patient_node": target,
                "ambulance_code": claimed["ambulance_code"],
                "eta_sec": claimed["eta_sec"],
                "eta_minutes": claimed["eta_minutes"],
                "distance_km": claimed["distance_km"],
                "route_path": claimed["route_path"],
                "green_corridor": body.green_corridor,
            },
        }

    try:
        status_code, response_body = await run_in_threadpool(_run_dispatch)
        if clean_key:
            await run_in_threadpool(
                idempotency_service.complete_key, db, clean_key, status_code, response_body
            )
        return JSONResponse(status_code=status_code, content=response_body)
    except BaseException:
        if clean_key:
            await run_in_threadpool(idempotency_service.release_key, db, clean_key)
        raise


@router.get("/recommend/{req_id}")
def get_recommendation(
    req_id: str,
    green_corridor: bool = Query(False, description="Set signal_delay_sec=0 along active ambulance path"),
    require_icu: bool = Query(False, description="Filter hospital recommendations to confirmed ICU availability"),
    user: dict = Depends(require_staff),
    db: Session = Depends(get_db)
):
    e = db.query(EmergencyRequest).filter(
        (EmergencyRequest.id == int(req_id)) if req_id.isdigit() else (EmergencyRequest.emergency_id == req_id)
    ).first()
    if not e:
        raise HTTPException(status_code=404, detail="Emergency request not found")

    candidates = dispatch_service.recommend_ambulances(db, e, green_corridor=green_corridor, top_k=3)
    hospital_candidates = hospital_service.recommend_hospitals(
        db, e, green_corridor=green_corridor, require_icu=require_icu
    )
    top_hospital = hospital_candidates[0] if hospital_candidates else None
    top_amb = candidates[0] if candidates else None
    fallback = None
    if not candidates or (top_amb and top_amb.get("eta_sec", 0.0) > settings.MAX_AMBULANCE_ETA_SEC):
        reason = "no_available_ambulance" if not candidates else "eta_exceeds_threshold"
        fallback = dispatch_service.build_fallback_payload(
            db=db,
            patient_node=e.nearest_node or routing_graph.find_nearest_node(e.latitude, e.longitude),
            reason=reason,
            green_corridor=green_corridor,
            require_icu=require_icu,
        )

    return {
        "success": True,
        "message": f"Found {len(candidates)} available ambulances and {len(hospital_candidates)} suitable hospitals",
        "data": {
            "found": len(candidates) > 0,
            "dispatch_status": fallback["dispatch_status"] if fallback else "ambulance_available",
            "fallback": fallback,
            "emergency_id": e.emergency_id,
            "severity": e.severity,
            "target_node": e.nearest_node,
            "green_corridor": green_corridor,
            "require_icu": require_icu,
            "ambulanceId": top_amb["ambulanceId"] if top_amb else None,
            "ambulanceType": top_amb["type"] if top_amb else None,
            "driverName": top_amb["driverName"] if top_amb else None,
            "distanceKm": top_amb["distanceKm"] if top_amb else 0,
            "etaMinutes": top_amb["etaMinutes"] if top_amb else 0,
            "eta_sec": top_amb["eta_sec"] if top_amb else 0,
            "routePath": top_amb["routePath"] if top_amb else [],
            "reason": (
                f"Fastest {top_amb['type']} unit ({top_amb['distanceKm']} km, ~{top_amb['etaMinutes']} min"
                f"{', green corridor' if green_corridor else ''})"
                if top_amb else "No available units"
            ),
            "candidates": candidates,
            "recommended_hospital": top_hospital,
            "hospital_candidates": hospital_candidates
        }
    }

def _resolve_assign_ids(db: Session, body: AssignRequest):
    req_ref = body.request_id if body.request_id is not None else body.emergencyId
    if isinstance(req_ref, int) or (isinstance(req_ref, str) and req_ref.isdigit()):
        req_obj = db.query(EmergencyRequest).filter(EmergencyRequest.id == int(req_ref)).first()
    else:
        req_obj = db.query(EmergencyRequest).filter(EmergencyRequest.emergency_id == str(req_ref)).first()
    if not req_obj:
        raise HTTPException(status_code=404, detail="Emergency request not found")

    amb_ref = body.ambulance_id if body.ambulance_id is not None else body.ambulanceId
    if isinstance(amb_ref, int) or (isinstance(amb_ref, str) and amb_ref.isdigit()):
        amb_obj = db.query(Ambulance).filter(Ambulance.id == int(amb_ref)).first()
    else:
        amb_obj = db.query(Ambulance).filter(Ambulance.ambulance_id == str(amb_ref)).first()
    if not amb_obj:
        raise HTTPException(status_code=404, detail="Ambulance not found")

    hosp_ref = body.hospital_id if body.hospital_id is not None else body.hospitalId
    hosp_db_id = None
    if hosp_ref is not None and str(hosp_ref).strip() != "":
        if isinstance(hosp_ref, int) or (isinstance(hosp_ref, str) and hosp_ref.isdigit()):
            hosp_obj = db.query(Hospital).filter(Hospital.id == int(hosp_ref)).first()
        else:
            hosp_obj = db.query(Hospital).filter(Hospital.hospital_id == str(hosp_ref)).first()
        hosp_db_id = hosp_obj.id if hosp_obj else None

    route = body.route_path if body.route_path is not None else (body.routePath or [])
    eta = body.eta_minutes if body.eta_minutes is not None else (body.etaMinutes or 0.0)
    dist = body.distance_km if body.distance_km is not None else (body.distanceKm or 0.0)
    return req_obj, amb_obj.id, hosp_db_id, route, eta, dist

@router.post("/assign")
def assign_ambulance(
    body: AssignRequest,
    background_tasks: BackgroundTasks,
    user: dict = Depends(require_staff),
    db: Session = Depends(get_db)
):
    emergency, amb_db_id, hosp_db_id, route, eta, dist = _resolve_assign_ids(db, body)
    result = assignment_service.assign_ambulance(
        db=db,
        request_id=emergency.id,
        ambulance_id=amb_db_id,
        hospital_id=hosp_db_id,
        route_path=route,
        eta_minutes=eta,
        distance_km=dist,
        assigned_by=user.get("username", "DISPATCHER")
    )
    background_tasks.add_task(
        ws_manager.broadcast,
        {
            "event": "AMBULANCE_ASSIGNED",
            "emergency_id": emergency.emergency_id,
            "ambulance_code": result.get("ambulance_code", ""),
            "hospital_id": hosp_db_id,
        },
        "dispatcher",
    )
    if emergency.contact_number:
        background_tasks.add_task(
            sms_service.notify_emergency_event,
            emergency.emergency_id,
            emergency.contact_number,
            "ASSIGNED",
            result.get("ambulance_code", ""),
        )
    return result

@router.post("/reassign")
def reassign_ambulance(
    body: AssignRequest,
    background_tasks: BackgroundTasks,
    user: dict = Depends(require_staff),
    db: Session = Depends(get_db)
):
    emergency, amb_db_id, hosp_db_id, route, eta, dist = _resolve_assign_ids(db, body)
    result = assignment_service.reassign_ambulance(
        db=db,
        request_id=emergency.id,
        new_ambulance_id=amb_db_id,
        hospital_id=hosp_db_id,
        route_path=route,
        eta_minutes=eta,
        distance_km=dist,
        assigned_by=user.get("username", "DISPATCHER")
    )
    background_tasks.add_task(
        ws_manager.broadcast,
        {
            "event": "AMBULANCE_ASSIGNED",
            "emergency_id": emergency.emergency_id,
            "ambulance_code": result.get("ambulance_code", ""),
            "hospital_id": hosp_db_id,
        },
        "dispatcher",
    )
    if emergency.contact_number:
        background_tasks.add_task(
            sms_service.notify_emergency_event,
            emergency.emergency_id,
            emergency.contact_number,
            "ASSIGNED",
            result.get("ambulance_code", ""),
        )
    return result

@router.get("/route")
def get_dijkstra_route(
    frm: Optional[str] = Query(None, alias="from"),
    to: Optional[str] = Query(None),
    green_corridor: bool = Query(False),
    user: dict = Depends(get_current_user)
):
    if not frm or not to:
        raise HTTPException(status_code=400, detail="Missing 'from' or 'to' node id")

    res = routing_graph.dijkstra(frm, to, green_corridor=green_corridor)
    if not res.found:
        raise HTTPException(status_code=404, detail=f"No route found between {frm} and {to}")

    return {
        "success": True,
        "message": "Shortest route calculated",
        "data": {
            "from": frm,
            "to": to,
            "path": res.path,
            "distance_km": round(res.total_distance_km, 2),
            "eta_sec": round(res.total_eta_sec, 1),
            "eta_minutes": round(res.total_travel_time, 1),
            "green_corridor": green_corridor,
        }
    }


# ---------------------------------------------------------------------------
# Fleet Staging Suggestion
# ---------------------------------------------------------------------------

@router.get("/suggest-staging/{ambulance_id}")
def suggest_staging(
    ambulance_id: str,
    hour: Optional[int] = Query(None, ge=0, le=23, description="Hour of day (0-23). Defaults to current UTC hour."),
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    For an idle AVAILABLE ambulance, suggests the highest-probability unoccupied
    node to stage at based on historical incident data.
    Returns node_id, name, lat, lng, and probability score.
    """
    from app.services import heatmap_service as hs
    suggestion = hs.suggest_staging(db, ambulance_id, hour)
    if not suggestion:
        return {"success": False, "message": "No staging suggestion available", "data": None}
    return {
        "success": True,
        "message": f"Suggested staging node: {suggestion['name']}",
        "data": suggestion
    }


@router.get("/recommend-hospital/{req_id}")
def get_hospital_recommendation(
    req_id: str,
    green_corridor: bool = Query(False),
    require_icu: bool = Query(False),
    user: dict = Depends(require_staff),
    db: Session = Depends(get_db)
):
    """
    Returns multi-factor ranked hospitals for an emergency based on:
    - Transport ETA from patient coordinates (via A* with Haversine heuristic)
    - Live ICU & Emergency Ward bed availability
    - Emergency classification and specialized trauma/cardiac/NICU equipment
    """
    e = db.query(EmergencyRequest).filter(
        (EmergencyRequest.id == int(req_id)) if req_id.isdigit() else (EmergencyRequest.emergency_id == req_id)
    ).first()
    if not e:
        raise HTTPException(status_code=404, detail="Emergency request not found")

    hospital_candidates = hospital_service.recommend_hospitals(
        db, e, green_corridor=green_corridor, require_icu=require_icu
    )
    top_hospital = hospital_candidates[0] if hospital_candidates else None

    return {
        "success": True,
        "message": f"Evaluated {len(hospital_candidates)} emergency-capable hospitals",
        "data": {
            "emergency_id": e.emergency_id,
            "emergency_type": e.emergency_type,
            "severity": e.severity,
            "green_corridor": green_corridor,
            "require_icu": require_icu,
            "recommended_hospital": top_hospital,
            "hospitals": hospital_candidates
        }
    }
