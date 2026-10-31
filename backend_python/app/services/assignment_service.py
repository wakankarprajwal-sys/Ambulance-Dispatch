import json
from typing import Optional, List, Dict, Any
from sqlalchemy.orm import Session
from fastapi import HTTPException
from app.models.entities import Ambulance, EmergencyRequest, Assignment, TripStatusHistory, Driver
from app.models.entities import now_iso

class AssignmentService:
    """
    Transaction-safe emergency assignment logic.
    Guarantees no race conditions on ambulance dispatch.
    """
    @staticmethod
    def assign_ambulance(
        db: Session,
        request_id: int,
        ambulance_id: int,
        hospital_id: Optional[int] = None,
        route_path: Optional[List[str]] = None,
        eta_minutes: float = 0.0,
        distance_km: float = 0.0,
        assigned_by: str = "DISPATCHER"
    ) -> Dict[str, Any]:
        # Lock ambulance row check
        ambulance = db.query(Ambulance).filter(Ambulance.id == ambulance_id).with_for_update().first()
        if not ambulance:
            raise HTTPException(status_code=404, detail="Ambulance not found")
        if ambulance.status != "AVAILABLE":
            raise HTTPException(status_code=409, detail=f"Ambulance is {ambulance.status}, not AVAILABLE")

        emergency = db.query(EmergencyRequest).filter(EmergencyRequest.id == request_id).with_for_update().first()
        if not emergency:
            raise HTTPException(status_code=404, detail="Emergency request not found")
        if emergency.status not in ("AWAITING_DISPATCH", "PENDING"):
            raise HTTPException(status_code=400, detail=f"Request is in state '{emergency.status}', cannot assign")

        driver_id = ambulance.driver.id if ambulance.driver else None

        # Create Assignment record
        assignment = Assignment(
            request_id=request_id,
            ambulance_id=ambulance_id,
            driver_id=driver_id,
            hospital_id=hospital_id,
            eta_minutes=eta_minutes,
            distance_km=distance_km,
            route_path=json.dumps(route_path or []),
            assigned_at=now_iso()
        )
        db.add(assignment)

        # Update Ambulance & Driver status
        ambulance.status = "ASSIGNED"
        if ambulance.driver:
            ambulance.driver.status = "ON_DUTY"

        # Update Emergency status
        emergency.status = "ASSIGNED"
        emergency.assigned_ambulance_id = ambulance_id
        emergency.assigned_hospital_id = hospital_id
        emergency.assigned_at = now_iso()

        # Log history
        history = TripStatusHistory(
            emergency_id=emergency.emergency_id,
            request_id=emergency.id,
            status="ASSIGNED",
            note=f"Ambulance {ambulance.ambulance_id} dispatched.",
            updated_by=assigned_by,
            timestamp=now_iso()
        )
        db.add(history)

        db.commit()
        db.refresh(emergency)
        return {
            "success": True,
            "message": "Ambulance dispatched successfully",
            "assignment_id": assignment.id,
            "emergency_id": emergency.emergency_id,
            "ambulance_code": ambulance.ambulance_id,
            "status": emergency.status
        }

    @staticmethod
    def reassign_ambulance(
        db: Session,
        request_id: int,
        new_ambulance_id: int,
        hospital_id: Optional[int] = None,
        route_path: Optional[List[str]] = None,
        eta_minutes: float = 0.0,
        distance_km: float = 0.0,
        assigned_by: str = "DISPATCHER"
    ) -> Dict[str, Any]:
        # Free existing assignment if present
        existing_assignment = db.query(Assignment).filter(Assignment.request_id == request_id).first()
        if existing_assignment:
            old_amb = db.query(Ambulance).filter(Ambulance.id == existing_assignment.ambulance_id).first()
            if old_amb:
                old_amb.status = "AVAILABLE"
                if old_amb.driver:
                    old_amb.driver.status = "AVAILABLE"
            db.delete(existing_assignment)

        # Reset emergency state temporarily
        emergency = db.query(EmergencyRequest).filter(EmergencyRequest.id == request_id).first()
        if emergency:
            emergency.status = "AWAITING_DISPATCH"
        db.commit()

        # Assign new ambulance
        return AssignmentService.assign_ambulance(
            db=db,
            request_id=request_id,
            ambulance_id=new_ambulance_id,
            hospital_id=hospital_id,
            route_path=route_path,
            eta_minutes=eta_minutes,
            distance_km=distance_km,
            assigned_by=assigned_by
        )

assignment_service = AssignmentService()
