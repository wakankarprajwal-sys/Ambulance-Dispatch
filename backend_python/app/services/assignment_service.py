import json
from datetime import datetime, timezone
from typing import Optional, List, Dict, Any
from sqlalchemy import text
from sqlalchemy.orm import Session
from fastapi import HTTPException
from app.core.config import settings
from app.core.logging_config import sanjivani_logger
from app.database.session import begin_immediate
from app.models.entities import (
    Ambulance, EmergencyRequest, Assignment, TripStatusHistory, Driver,
    HospitalFacility, EmergencyAuditLog, now_iso
)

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
        # Wrap check + atomic conditional claim inside BEGIN IMMEDIATE transaction
        with begin_immediate(db):
            # Atomic compare-and-swap prevents double-booking under SQLite concurrency
            claim_result = db.execute(
                text(
                    "UPDATE ambulances SET status = 'ASSIGNED' "
                    "WHERE id = :amb_id AND status = 'AVAILABLE'"
                ),
                {"amb_id": ambulance_id},
            )
            if claim_result.rowcount == 0:
                exists = db.query(Ambulance.id, Ambulance.status).filter(Ambulance.id == ambulance_id).first()
                if not exists:
                    raise HTTPException(status_code=404, detail="Ambulance not found")
                raise HTTPException(status_code=409, detail=f"Ambulance is {exists.status}, not AVAILABLE")

            ambulance = db.query(Ambulance).filter(Ambulance.id == ambulance_id).first()
            emergency = db.query(EmergencyRequest).filter(EmergencyRequest.id == request_id).first()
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

            # Update Driver status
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

            # Reserve 1 ER/ICU bed at destination hospital if assigned
            if hospital_id:
                AssignmentService.lock_hospital_bed(db, emergency.emergency_id, hospital_id, assigned_by)

        db.refresh(emergency)
        sanjivani_logger.info(
            "ambulance_dispatched",
            extra={
                "event": "ambulance_dispatched",
                "ambulance_id": ambulance.ambulance_id,
                "eta_sec": round(float(eta_minutes or 0.0) * 60.0, 1),
                "green_corridor": False,
            },
        )
        return {
            "success": True,
            "message": "Ambulance dispatched successfully",
            "assignment_id": assignment.id,
            "emergency_id": emergency.emergency_id,
            "ambulance_code": ambulance.ambulance_id,
            "status": emergency.status
        }

    @staticmethod
    def claim_fastest_available(
        db: Session,
        request_id: int,
        candidates: List[Dict[str, Any]],
        hospital_id: Optional[int] = None,
        assigned_by: str = "AUTO_DISPATCH",
    ) -> Optional[Dict[str, Any]]:
        """
        Atomically attempts to claim the fastest-ETA ambulance from ranked
        Reverse Dijkstra candidates. Retries with the next-best candidate
        whenever rowcount == 0 (lost race to another concurrent request).
        """
        for cand in candidates:
            amb_id = cand["ambulance_id"]
            try:
                res = AssignmentService.assign_ambulance(
                    db=db,
                    request_id=request_id,
                    ambulance_id=amb_id,
                    hospital_id=hospital_id,
                    route_path=cand.get("route_path") or [],
                    eta_minutes=cand.get("eta_minutes", 0.0),
                    distance_km=cand.get("distance_km", 0.0),
                    assigned_by=assigned_by,
                )
                res["eta_sec"] = cand.get("eta_sec", 0.0)
                res["eta_minutes"] = cand.get("eta_minutes", 0.0)
                res["distance_km"] = cand.get("distance_km", 0.0)
                res["route_path"] = cand.get("route_path", [])
                return res
            except HTTPException as exc:
                if exc.status_code == 409:
                    sanjivani_logger.info(
                        "dispatch_retry",
                        extra={
                            "event": "dispatch_retry",
                            "ambulance_id": cand.get("ambulance_code") or amb_id,
                            "eta_sec": cand.get("eta_sec", 0.0),
                            "green_corridor": bool(cand.get("green_corridor", False)),
                        },
                    )
                    # Another concurrent request claimed this ambulance first — retry next candidate
                    continue
                raise
        sanjivani_logger.warning(
            "no_ambulance_available",
            extra={
                "event": "no_ambulance_available",
                "ambulance_id": None,
                "eta_sec": None,
                "green_corridor": False,
            },
        )
        return None

    @staticmethod
    def release_orphaned_reservations(
        db: Session,
        threshold_sec: Optional[int] = None,
    ) -> List[str]:
        """
        Releases stale/orphaned PENDING_ACK or unacknowledged ASSIGNED reservations
        older than `threshold_sec` back to AVAILABLE, frees any locked ER bed,
        and emits a `reservation_rolled_back` structured JSON log event.
        """
        max_age = threshold_sec if threshold_sec is not None else settings.ORPHAN_RESERVATION_THRESHOLD_SEC
        now_dt = datetime.now(timezone.utc)
        released_codes: List[str] = []

        stale_requests = (
            db.query(EmergencyRequest)
            .filter(EmergencyRequest.status.in_(("PENDING_ACK", "ASSIGNED")))
            .all()
        )
        with begin_immediate(db):
            for req in stale_requests:
                if not req.assigned_at:
                    continue
                try:
                    assigned_dt = datetime.fromisoformat(req.assigned_at.replace("Z", "+00:00"))
                    if assigned_dt.tzinfo is None:
                        assigned_dt = assigned_dt.replace(tzinfo=timezone.utc)
                except ValueError:
                    continue
                age_sec = (now_dt - assigned_dt).total_seconds()
                if age_sec < max_age:
                    continue

                # Only auto-release PENDING_ACK or unacknowledged ASSIGNED with no active driver progress
                if req.status == "PENDING_ACK" or (req.status == "ASSIGNED" and req.assigned_ambulance_id):
                    amb = db.query(Ambulance).filter(Ambulance.id == req.assigned_ambulance_id).first()
                    if amb and amb.status in ("ASSIGNED", "DISPATCHED", "PENDING_ACK"):
                        amb.status = "AVAILABLE"
                        if amb.driver:
                            amb.driver.status = "AVAILABLE"
                        released_codes.append(amb.ambulance_id)
                        if req.assigned_hospital_id:
                            AssignmentService.release_hospital_bed(
                                db, req.emergency_id, req.assigned_hospital_id, "ORPHAN_RECOVERY"
                            )
                        req.status = "AWAITING_DISPATCH"
                        req.assigned_ambulance_id = None
                        req.assigned_at = None
                        db.add(TripStatusHistory(
                            emergency_id=req.emergency_id,
                            request_id=req.id,
                            status="AWAITING_DISPATCH",
                            note=f"Orphaned reservation released after {int(age_sec)}s timeout",
                            updated_by="ORPHAN_RECOVERY",
                            timestamp=now_iso(),
                        ))
                        sanjivani_logger.warning(
                            "reservation_rolled_back",
                            extra={
                                "event": "reservation_rolled_back",
                                "ambulance_id": amb.ambulance_id,
                                "eta_sec": None,
                                "green_corridor": False,
                                "age_sec": round(age_sec, 1),
                            },
                        )
        return released_codes

    @staticmethod
    def lock_hospital_bed(db: Session, emergency_id: str, hospital_id: int, performed_by: str = "SYSTEM") -> Optional[str]:
        """Reserve 1 available ER/ICU bed for an assigned emergency and log it."""
        already_locked = (
            db.query(EmergencyAuditLog)
            .filter(EmergencyAuditLog.emergency_id == emergency_id, EmergencyAuditLog.action == "ER_BED_LOCKED")
            .first()
        )
        if already_locked:
            return None

        facilities = db.query(HospitalFacility).filter(HospitalFacility.hospital_id == hospital_id).all()
        target = None
        for keyword in ("emergency", "icu", "trauma"):
            for f in facilities:
                if keyword in (f.facility_name or "").lower() and f.available_beds > 0:
                    target = f
                    break
            if target:
                break
        if not target:
            target = next((f for f in facilities if f.available_beds > 0), None)
        if not target:
            return None

        target.available_beds -= 1
        target.updated_at = now_iso()
        db.add(EmergencyAuditLog(
            emergency_id=emergency_id,
            action="ER_BED_LOCKED",
            performed_by=performed_by,
            details=target.facility_name,
            timestamp=now_iso()
        ))
        return target.facility_name

    @staticmethod
    def release_hospital_bed(db: Session, emergency_id: str, hospital_id: int, performed_by: str = "SYSTEM") -> bool:
        """Release a previously locked ER/ICU bed when an emergency completes or is cancelled."""
        lock_log = (
            db.query(EmergencyAuditLog)
            .filter(EmergencyAuditLog.emergency_id == emergency_id, EmergencyAuditLog.action == "ER_BED_LOCKED")
            .first()
        )
        if not lock_log:
            return False

        already_released = (
            db.query(EmergencyAuditLog)
            .filter(EmergencyAuditLog.emergency_id == emergency_id, EmergencyAuditLog.action == "ER_BED_RELEASED")
            .first()
        )
        if already_released:
            return False

        facilities = db.query(HospitalFacility).filter(HospitalFacility.hospital_id == hospital_id).all()
        target = next((f for f in facilities if f.facility_name == lock_log.details and f.available_beds < f.total_beds), None)
        if not target:
            target = next((f for f in facilities if f.available_beds < f.total_beds), None)
        if not target:
            return False

        target.available_beds = min(target.total_beds, target.available_beds + 1)
        target.updated_at = now_iso()
        db.add(EmergencyAuditLog(
            emergency_id=emergency_id,
            action="ER_BED_RELEASED",
            performed_by=performed_by,
            details=target.facility_name,
            timestamp=now_iso()
        ))
        return True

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
