from typing import Optional
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.database.session import get_db
from app.models.entities import EmergencyRequest
from app.schemas.dtos import AssignRequest
from app.services.dispatch_service import dispatch_service
from app.services.hospital_service import hospital_service
from app.services.assignment_service import assignment_service
from app.services.routing_service import routing_graph
from app.services.sms_service import sms_service
from app.core.dependencies import require_staff, get_current_user

router = APIRouter(prefix="/dispatch", tags=["Dispatch & Routing"])

@router.get("/recommend/{req_id}")
def get_recommendation(
    req_id: str,
    user: dict = Depends(require_staff),
    db: Session = Depends(get_db)
):
    e = db.query(EmergencyRequest).filter(
        (EmergencyRequest.id == int(req_id)) if req_id.isdigit() else (EmergencyRequest.emergency_id == req_id)
    ).first()
    if not e:
        raise HTTPException(status_code=404, detail="Emergency request not found")

    candidates = dispatch_service.recommend_ambulances(db, e)
    hospital_candidates = hospital_service.recommend_hospitals(db, e)
    top_hospital = hospital_candidates[0] if hospital_candidates else None

    return {
        "success": True,
        "message": f"Found {len(candidates)} available ambulances and {len(hospital_candidates)} suitable hospitals",
        "data": {
            "emergency_id": e.emergency_id,
            "severity": e.severity,
            "target_node": e.nearest_node,
            "candidates": candidates,
            "recommended_hospital": top_hospital,
            "hospital_candidates": hospital_candidates
        }
    }

@router.post("/assign")
def assign_ambulance(
    body: AssignRequest,
    background_tasks: BackgroundTasks,
    user: dict = Depends(require_staff),
    db: Session = Depends(get_db)
):
    result = assignment_service.assign_ambulance(
        db=db,
        request_id=body.request_id,
        ambulance_id=body.ambulance_id,
        hospital_id=body.hospital_id,
        route_path=body.route_path,
        eta_minutes=body.eta_minutes or 0.0,
        distance_km=body.distance_km or 0.0,
        assigned_by=user.get("username", "DISPATCHER")
    )
    emergency = db.query(EmergencyRequest).filter(EmergencyRequest.id == body.request_id).first()
    if emergency and emergency.contact_number:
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
    result = assignment_service.reassign_ambulance(
        db=db,
        request_id=body.request_id,
        new_ambulance_id=body.ambulance_id,
        hospital_id=body.hospital_id,
        route_path=body.route_path,
        eta_minutes=body.eta_minutes or 0.0,
        distance_km=body.distance_km or 0.0,
        assigned_by=user.get("username", "DISPATCHER")
    )
    emergency = db.query(EmergencyRequest).filter(EmergencyRequest.id == body.request_id).first()
    if emergency and emergency.contact_number:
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
    user: dict = Depends(get_current_user)
):
    if not frm or not to:
        raise HTTPException(status_code=400, detail="Missing 'from' or 'to' node id")

    res = routing_graph.dijkstra(frm, to)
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
            "eta_minutes": round(res.total_travel_time, 1)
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
    user: dict = Depends(require_staff),
    db: Session = Depends(get_db)
):
    """
    Returns multi-factor ranked hospitals for an emergency based on:
    - Transport ETA from patient coordinates
    - Live ICU & Emergency Ward bed availability
    - Emergency classification and specialized trauma/cardiac/NICU equipment
    """
    e = db.query(EmergencyRequest).filter(
        (EmergencyRequest.id == int(req_id)) if req_id.isdigit() else (EmergencyRequest.emergency_id == req_id)
    ).first()
    if not e:
        raise HTTPException(status_code=404, detail="Emergency request not found")

    hospital_candidates = hospital_service.recommend_hospitals(db, e)
    top_hospital = hospital_candidates[0] if hospital_candidates else None

    return {
        "success": True,
        "message": f"Evaluated {len(hospital_candidates)} emergency-capable hospitals",
        "data": {
            "emergency_id": e.emergency_id,
            "emergency_type": e.emergency_type,
            "severity": e.severity,
            "recommended_hospital": top_hospital,
            "hospitals": hospital_candidates
        }
    }
