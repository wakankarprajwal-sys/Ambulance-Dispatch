import asyncio
import json
import logging
import time
from datetime import datetime, timedelta, timezone

import pytest
from httpx import AsyncClient, ASGITransport

from app.core.logging_config import JsonLogFormatter, sanjivani_logger
from app.database.session import SessionLocal
from app.main import app
from app.models.entities import Ambulance, Assignment, EmergencyRequest, TripStatusHistory
from app.services.assignment_service import AssignmentService


def test_cancelled_error_rolls_back_ambulance_reservation(monkeypatch):
    db = SessionLocal()
    amb = db.query(Ambulance).filter(Ambulance.status == "AVAILABLE").first()
    assert amb is not None
    amb_id = amb.id
    req = EmergencyRequest(
        emergency_id=f"TEST-ROLLBACK-{int(time.time() * 1000)}",
        patient_name="Rollback Test",
        latitude=18.5204,
        longitude=73.8567,
        nearest_node="N01",
        status="AWAITING_DISPATCH",
    )
    db.add(req)
    db.commit()
    db.refresh(req)
    req_id = req.id

    def _boom(*args, **kwargs):
        raise asyncio.CancelledError("Simulated timeout mid-flight")

    monkeypatch.setattr(AssignmentService, "lock_hospital_bed", _boom)

    try:
        with pytest.raises(asyncio.CancelledError):
            AssignmentService.assign_ambulance(
                db=db,
                request_id=req_id,
                ambulance_id=amb_id,
                hospital_id=1,
                route_path=["N01"],
                eta_minutes=5.0,
                distance_km=2.0,
                assigned_by="TEST",
            )

        # Verify ambulance is still AVAILABLE (rolled back cleanly)
        check_db = SessionLocal()
        try:
            fresh_amb = check_db.query(Ambulance).filter(Ambulance.id == amb_id).first()
            fresh_req = check_db.query(EmergencyRequest).filter(EmergencyRequest.id == req_id).first()
            assert fresh_amb.status == "AVAILABLE"
            assert fresh_req.status == "AWAITING_DISPATCH"
        finally:
            check_db.close()
    finally:
        cdb = SessionLocal()
        try:
            cdb.query(Assignment).filter(Assignment.request_id == req_id).delete()
            cdb.query(TripStatusHistory).filter(TripStatusHistory.request_id == req_id).delete()
            cdb.query(EmergencyRequest).filter(EmergencyRequest.id == req_id).delete()
            cdb.commit()
        finally:
            cdb.close()
        db.close()


@pytest.mark.asyncio
async def test_zero_ambulances_returns_fallback_payload():
    db = SessionLocal()
    prev_statuses = {}
    captured: list[str] = []

    class _ListHandler(logging.Handler):
        def emit(self, record: logging.LogRecord):
            captured.append(self.format(record))

    handler = _ListHandler()
    handler.setFormatter(JsonLogFormatter())
    sanjivani_logger.addHandler(handler)

    try:
        for a in db.query(Ambulance).filter(Ambulance.status == "AVAILABLE").all():
            prev_statuses[a.id] = a.status
            a.status = "MAINTENANCE"
        db.commit()

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res = await client.get(
                "/api/dispatch/fastest-ambulance?patient_node=N01",
                headers={"X-Forwarded-For": "203.0.113.55"},
            )
            assert res.status_code == 202
            data = res.json()["data"]
            assert data["status"] == "fallback_triggered"
            assert data["dispatch_status"] == "fallback_recommended"
            assert data["reason"] == "no_available_ambulance"
            assert data["emergency_helplines"] == ["112", "108"]
            assert len(data["nearest_hospitals"]) >= 1
            assert data["nearest_hospitals"][0]["data_source"] == "local_db_state"
            assert len(data["fallback_options"]) >= 2

        events = [json.loads(line).get("event") for line in captured]
        assert "fallback_triggered" in events
    finally:
        sanjivani_logger.removeHandler(handler)
        for aid, st in prev_statuses.items():
            a = db.query(Ambulance).filter(Ambulance.id == aid).first()
            if a:
                a.status = st
        db.commit()
        db.close()


def test_orphan_recovery_releases_stale_reservation_and_logs():
    db = SessionLocal()
    captured: list[str] = []

    class _ListHandler(logging.Handler):
        def emit(self, record: logging.LogRecord):
            captured.append(self.format(record))

    handler = _ListHandler()
    handler.setFormatter(JsonLogFormatter())
    sanjivani_logger.addHandler(handler)

    amb = db.query(Ambulance).filter(Ambulance.status == "AVAILABLE").first()
    assert amb is not None
    amb_id = amb.id
    amb_code = amb.ambulance_id
    stale_ts = (datetime.now(timezone.utc) - timedelta(seconds=120)).isoformat()

    req = EmergencyRequest(
        emergency_id=f"TEST-ORPHAN-{int(time.time() * 1000)}",
        patient_name="Orphan Test",
        latitude=18.5204,
        longitude=73.8567,
        nearest_node="N01",
        status="PENDING_ACK",
        assigned_ambulance_id=amb_id,
        assigned_at=stale_ts,
    )
    amb.status = "ASSIGNED"
    db.add(req)
    db.commit()
    db.refresh(req)
    req_id = req.id

    try:
        released = AssignmentService.release_orphaned_reservations(db, threshold_sec=60)
        assert amb_code in released

        fresh_amb = db.query(Ambulance).filter(Ambulance.id == amb_id).first()
        fresh_req = db.query(EmergencyRequest).filter(EmergencyRequest.id == req_id).first()
        assert fresh_amb.status == "AVAILABLE"
        assert fresh_req.status == "AWAITING_DISPATCH"
        assert fresh_req.assigned_ambulance_id is None

        events = [json.loads(line).get("event") for line in captured]
        assert "reservation_rolled_back" in events
    finally:
        sanjivani_logger.removeHandler(handler)
        db.query(TripStatusHistory).filter(TripStatusHistory.request_id == req_id).delete()
        db.query(EmergencyRequest).filter(EmergencyRequest.id == req_id).delete()
        a = db.query(Ambulance).filter(Ambulance.id == amb_id).first()
        if a:
            a.status = "AVAILABLE"
        db.commit()
        db.close()
