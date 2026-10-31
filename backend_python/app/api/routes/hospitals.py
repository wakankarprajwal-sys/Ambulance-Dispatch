from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database.session import get_db
from app.models.entities import Hospital
from app.core.dependencies import get_current_user

router = APIRouter(prefix="/hospitals", tags=["Hospitals"])

@router.get("")
def list_hospitals(
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    hospitals = db.query(Hospital).all()
    results = []
    for h in hospitals:
        facilities = [{"facility": f.facility_name, "available": f.available_count, "total": f.total_count} for f in h.facilities]
        results.append({
            "id": h.id,
            "hospital_id": h.hospital_id,
            "name": h.name,
            "address": h.address,
            "latitude": h.latitude,
            "longitude": h.longitude,
            "node_id": h.node_id,
            "phone": h.phone,
            "emergency_capable": h.emergency_capable,
            "facilities": facilities
        })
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

    facilities = [{"facility": f.facility_name, "available": f.available_count, "total": f.total_count} for f in h.facilities]
    return {
        "success": True,
        "message": "Hospital details found",
        "data": {
            "id": h.id,
            "hospital_id": h.hospital_id,
            "name": h.name,
            "address": h.address,
            "latitude": h.latitude,
            "longitude": h.longitude,
            "node_id": h.node_id,
            "phone": h.phone,
            "emergency_capable": h.emergency_capable,
            "facilities": facilities
        }
    }
