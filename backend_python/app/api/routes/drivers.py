import json
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database.session import get_db
from app.models.entities import Driver, Ambulance, Assignment, EmergencyRequest, Hospital, TripStatusHistory, now_iso
from app.schemas.dtos import DriverLocationUpdateRequest, DriverStatusUpdateRequest
from app.services.routing_service import routing_graph
from app.websocket.connection_manager import ws_manager
from app.core.dependencies import require_driver, require_staff, get_current_user

router = APIRouter(prefix="/drivers", tags=["Drivers"])

@router.get("")
def list_drivers(
    user: dict = Depends(require_staff),
    db: Session = Depends(get_db)
):
    drivers = db.query(Driver).all()
    results = []
    for d in drivers:
        amb_code = d.ambulance.ambulance_id if d.ambulance else None
        results.append({
            "id": d.id,
            "name": d.name,
            "phone": d.phone,
            "license_number": d.license_number,
            "status": d.status,
            "current_lat": d.current_lat,
            "current_lng": d.current_lng,
            "total_trips": d.total_trips,
            "ambulance_code": amb_code
        })
    return {"success": True, "message": f"Retrieved {len(results)} drivers", "data": results}

@router.get("/me")
def get_driver_me(
    user: dict = Depends(require_driver),
    db: Session = Depends(get_db)
):
    driver_id = user.get("user_id")
    driver = db.query(Driver).filter(Driver.id == driver_id).first()
    if not driver:
        raise HTTPException(status_code=404, detail="Driver profile not found")

    amb_code = driver.ambulance.ambulance_id if driver.ambulance else None
    amb_type = driver.ambulance.type if driver.ambulance else None

    return {
        "success": True,
        "message": "Driver profile found",
        "data": {
            "id": driver.id,
            "name": driver.name,
            "phone": driver.phone,
            "status": driver.status,
            "total_trips": driver.total_trips,
            "ambulance_id": driver.ambulance_id,
            "ambulance_code": amb_code,
            "ambulance_type": amb_type,
            "current_lat": driver.current_lat,
            "current_lng": driver.current_lng
        }
    }

@router.get("/me/assignment")
def get_driver_active_assignment(
    user: dict = Depends(require_driver),
    db: Session = Depends(get_db)
):
    driver_id = user.get("user_id")
    driver = db.query(Driver).filter(Driver.id == driver_id).first()
    if not driver or not driver.ambulance_id:
        return {"success": True, "message": "No active assignment", "data": None}

    # Query active assignment where emergency is not COMPLETED or CANCELLED
    assignment = db.query(Assignment).join(EmergencyRequest).filter(
        Assignment.ambulance_id == driver.ambulance_id,
        EmergencyRequest.status.notin_(["COMPLETED", "CANCELLED"])
    ).order_by(Assignment.id.desc()).first()

    if not assignment:
        return {"success": True, "message": "No active assignment", "data": None}

    req = assignment.request
    hosp = db.query(Hospital).filter(Hospital.id == assignment.hospital_id).first() if assignment.hospital_id else None

    # Calculate live Dijkstra route if at different nodes
    amb_node = driver.ambulance.current_node or "N01"
    target_node = req.nearest_node or "N01"
    live_route = routing_graph.dijkstra(amb_node, target_node)

    return {
        "success": True,
        "message": "Active assignment found",
        "data": {
            "assignment_id": assignment.id,
            "emergency_id": req.emergency_id,
            "patient_name": req.patient_name,
            "contact_number": req.contact_number,
            "address": req.address,
            "latitude": req.latitude,
            "longitude": req.longitude,
            "severity": req.severity,
            "emergency_type": req.emergency_type,
            "status": req.status,
            "eta_minutes": assignment.eta_minutes,
            "distance_km": assignment.distance_km,
            "route_path": json.loads(assignment.route_path) if assignment.route_path else [],
            "live_route": live_route.path if live_route.found else [amb_node, target_node],
            "hospital": {
                "id": hosp.id,
                "name": hosp.name,
                "address": hosp.address,
                "phone": hosp.phone,
                "latitude": hosp.latitude,
                "longitude": hosp.longitude
            } if hosp else None
        }
    }

@router.post("/me/location")
@router.patch("/me/location")
def update_driver_location(
    body: DriverLocationUpdateRequest,
    background_tasks: BackgroundTasks,
    user: dict = Depends(require_driver),
    db: Session = Depends(get_db)
):
    driver_id = user.get("user_id")
    driver = db.query(Driver).filter(Driver.id == driver_id).first()
    if not driver:
        raise HTTPException(status_code=404, detail="Driver not found")

    driver.current_lat = body.latitude
    driver.current_lng = body.longitude

    nearest_node = body.current_node or routing_graph.find_nearest_node(body.latitude, body.longitude)
    ambulance_code = None
    if driver.ambulance:
        driver.ambulance.current_lat = body.latitude
        driver.ambulance.current_lng = body.longitude
        driver.ambulance.current_node = nearest_node
        ambulance_code = driver.ambulance.ambulance_id

    db.commit()
    background_tasks.add_task(
        ws_manager.broadcast,
        {
            "event": "DRIVER_LOCATION",
            "driver_id": driver.id,
            "ambulance_code": ambulance_code,
            "latitude": body.latitude,
            "longitude": body.longitude,
            "nearest_node": nearest_node,
        },
        "dispatcher",
    )
    return {"success": True, "message": "Location updated", "data": {"nearest_node": nearest_node}}

@router.patch("/me/status")
def update_driver_status(
    body: DriverStatusUpdateRequest,
    user: dict = Depends(require_driver),
    db: Session = Depends(get_db)
):
    new_status = body.duty_status or body.status
    if not new_status:
        raise HTTPException(status_code=400, detail="Missing status")

    driver_id = user.get("user_id")
    driver = db.query(Driver).filter(Driver.id == driver_id).first()
    if not driver:
        raise HTTPException(status_code=404, detail="Driver not found")

    # Guard: prevent going off-duty during active mission
    if new_status == "OFF_DUTY":
        active_mission = db.query(Assignment).join(EmergencyRequest).filter(
            Assignment.ambulance_id == driver.ambulance_id,
            EmergencyRequest.status.notin_(["COMPLETED", "CANCELLED"])
        ).first()
        if active_mission:
            raise HTTPException(status_code=400, detail="Cannot go OFF_DUTY during active emergency mission")

    driver.status = new_status
    db.commit()
    return {"success": True, "message": f"Driver duty status updated to {new_status}"}

@router.get("/me/history")
def get_driver_trip_history(
    user: dict = Depends(require_driver),
    db: Session = Depends(get_db)
):
    driver_id = user.get("user_id")
    assignments = db.query(Assignment).filter(
        Assignment.driver_id == driver_id
    ).order_by(Assignment.id.desc()).limit(30).all()

    history = []
    for a in assignments:
        req = a.request
        history.append({
            "assignment_id": a.id,
            "emergency_id": req.emergency_id if req else "N/A",
            "patient_name": req.patient_name if req else "N/A",
            "assigned_at": a.assigned_at,
            "completed_at": a.completed_at,
            "distance_km": a.distance_km,
            "eta_minutes": a.eta_minutes
        })
    return {"success": True, "message": f"Retrieved {len(history)} history records", "data": history}
