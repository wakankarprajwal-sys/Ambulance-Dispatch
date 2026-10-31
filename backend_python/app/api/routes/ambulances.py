from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database.session import get_db
from app.models.entities import Ambulance, Driver, DriverAccount, now_iso
from app.schemas.dtos import AmbulanceStatusRequest, CreateAmbulanceRequest
from app.core.security import djb2_hash
from app.core.dependencies import require_staff, get_current_user

router = APIRouter(prefix="/ambulances", tags=["Ambulances"])

@router.get("")
def list_ambulances(
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    ambulances = db.query(Ambulance).all()
    results = []
    for a in ambulances:
        driver_name = a.driver.name if a.driver else None
        driver_phone = a.driver.phone if a.driver else None
        results.append({
            "id": a.id,
            "ambulance_id": a.ambulance_id,
            "vehicle_number": a.vehicle_number,
            "type": a.type,
            "status": a.status,
            "current_lat": a.current_lat,
            "current_lng": a.current_lng,
            "current_node": a.current_node,
            "equipment": a.equipment,
            "driver_name": driver_name,
            "driver_phone": driver_phone
        })
    return {"success": True, "message": f"Retrieved {len(results)} ambulances", "data": results}

@router.get("/available")
def list_available_ambulances(
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    ambulances = db.query(Ambulance).filter(Ambulance.status == "AVAILABLE").all()
    results = []
    for a in ambulances:
        results.append({
            "id": a.id,
            "ambulance_id": a.ambulance_id,
            "vehicle_number": a.vehicle_number,
            "type": a.type,
            "status": a.status,
            "current_lat": a.current_lat,
            "current_lng": a.current_lng,
            "current_node": a.current_node
        })
    return {"success": True, "message": f"Retrieved {len(results)} available ambulances", "data": results}

@router.get("/{amb_id}")
def get_ambulance(
    amb_id: int,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    a = db.query(Ambulance).filter(Ambulance.id == amb_id).first()
    if not a:
        raise HTTPException(status_code=404, detail="Ambulance not found")
    return {
        "success": True,
        "message": "Ambulance details retrieved",
        "data": {
            "id": a.id,
            "ambulance_id": a.ambulance_id,
            "vehicle_number": a.vehicle_number,
            "type": a.type,
            "status": a.status,
            "current_lat": a.current_lat,
            "current_lng": a.current_lng,
            "current_node": a.current_node,
            "equipment": a.equipment
        }
    }

@router.patch("/{amb_id}/status")
def update_ambulance_status(
    amb_id: int,
    body: AmbulanceStatusRequest,
    user: dict = Depends(require_staff),
    db: Session = Depends(get_db)
):
    a = db.query(Ambulance).filter(Ambulance.id == amb_id).first()
    if not a:
        raise HTTPException(status_code=404, detail="Ambulance not found")

    a.status = body.status
    if body.status == "AVAILABLE" and a.driver:
        a.driver.status = "AVAILABLE"

    db.commit()
    return {"success": True, "message": f"Ambulance status updated to {body.status}", "data": {"id": a.id, "status": a.status}}

@router.post("")
def create_ambulance(
    body: CreateAmbulanceRequest,
    user: dict = Depends(require_staff),
    db: Session = Depends(get_db)
):
    # Check if duplicate ambulance_id exists
    existing = db.query(Ambulance).filter(Ambulance.ambulance_id == body.ambulance_id).first()
    if existing:
        raise HTTPException(status_code=409, detail=f"Ambulance {body.ambulance_id} already exists")

    new_amb = Ambulance(
        ambulance_id=body.ambulance_id,
        vehicle_number=body.registration_number,
        type=body.unit_type,
        status="AVAILABLE",
        created_at=now_iso()
    )
    db.add(new_amb)
    db.flush()

    new_driver = Driver(
        name=body.driver_name,
        phone=body.driver_phone,
        status="AVAILABLE",
        ambulance_id=new_amb.id,
        created_at=now_iso()
    )
    db.add(new_driver)
    db.flush()

    pwd_hash = djb2_hash(body.password)
    driver_acc = DriverAccount(
        username=body.username,
        password_hash=pwd_hash,
        driver_id=new_driver.id,
        created_at=now_iso()
    )
    db.add(driver_acc)
    db.commit()

    return {
        "success": True,
        "message": "Ambulance and driver account registered successfully",
        "data": {
            "ambulance_id": new_amb.id,
            "ambulance_code": new_amb.ambulance_id,
            "driver_id": new_driver.id,
            "username": driver_acc.username
        }
    }
