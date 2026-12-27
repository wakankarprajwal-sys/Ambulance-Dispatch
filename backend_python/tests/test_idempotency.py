import asyncio
import json
import logging
import time
import uuid

import pytest
from httpx import AsyncClient, ASGITransport

from app.core.logging_config import JsonLogFormatter, sanjivani_logger
from app.core.middleware import rate_limiter
from app.database.session import SessionLocal
from app.main import app
from app.models.entities import (
    Ambulance, Assignment, EmergencyRequest, IdempotencyKey, TripStatusHistory,
)
from app.services import idempotency_service


def _cleanup_requests_and_keys(req_ids: list[int], keys: list[str], amb_codes: list[str]):
    db = SessionLocal()
    try:
        for rid in req_ids:
            db.query(Assignment).filter(Assignment.request_id == rid).delete()
            db.query(TripStatusHistory).filter(TripStatusHistory.request_id == rid).delete()
            db.query(EmergencyRequest).filter(EmergencyRequest.id == rid).delete()
        for code in amb_codes:
            amb = db.query(Ambulance).filter(Ambulance.ambulance_id == code).first()
            if amb:
                amb.status = "AVAILABLE"
                if amb.driver:
                    amb.driver.status = "AVAILABLE"
        for k in keys:
            db.query(IdempotencyKey).filter(IdempotencyKey.key == k).delete()
        db.commit()
    finally:
        db.close()


@pytest.fixture(autouse=True)
def _reset_limiter():
    rate_limiter.reset()
    yield
    rate_limiter.reset()


@pytest.mark.asyncio
async def test_idempotent_sequential_replay_dispatches_once():
    key = f"idem-seq-{uuid.uuid4().hex}"
    body = {"patient_node": "N01", "green_corridor": True, "severity": "CRITICAL"}
    headers = {"Idempotency-Key": key, "X-Forwarded-For": "203.0.113.101"}
    captured: list[str] = []

    class _ListHandler(logging.Handler):
        def emit(self, record: logging.LogRecord):
            captured.append(self.format(record))

    handler = _ListHandler()
    handler.setFormatter(JsonLogFormatter())
    sanjivani_logger.addHandler(handler)

    req_ids, amb_codes = [], []
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r1 = await client.post("/api/dispatch/fastest-ambulance", json=body, headers=headers)
            assert r1.status_code == 200
            d1 = r1.json()["data"]
            req_ids.append(d1["request_id"])
            amb_codes.append(d1["ambulance_code"])
            assert r1.headers.get("X-Idempotent-Replay") is None

            r2 = await client.post("/api/dispatch/fastest-ambulance", json=body, headers=headers)
            assert r2.status_code == 200
            assert r2.headers.get("X-Idempotent-Replay") == "true"
            d2 = r2.json()["data"]
            assert d2["emergency_id"] == d1["emergency_id"]
            assert d2["ambulance_code"] == d1["ambulance_code"]

        events = [json.loads(line).get("event") for line in captured]
        assert "idempotent_replay" in events
    finally:
        sanjivani_logger.removeHandler(handler)
        _cleanup_requests_and_keys(req_ids, [key], amb_codes)


@pytest.mark.asyncio
async def test_idempotent_simultaneous_requests_no_double_dispatch():
    key = f"idem-race-{uuid.uuid4().hex}"
    body = {"patient_node": "N02", "green_corridor": False, "severity": "HIGH"}
    req_ids, amb_codes = [], []
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r1, r2 = await asyncio.gather(
                client.post(
                    "/api/dispatch/fastest-ambulance",
                    json=body,
                    headers={"Idempotency-Key": key, "X-Forwarded-For": "203.0.113.102"},
                ),
                client.post(
                    "/api/dispatch/fastest-ambulance",
                    json=body,
                    headers={"Idempotency-Key": key, "X-Forwarded-For": "203.0.113.103"},
                ),
            )
            statuses = sorted([r1.status_code, r2.status_code])
            assert 200 in statuses
            assert statuses in ([200, 200], [200, 409])

            for r in (r1, r2):
                if r.status_code == 200:
                    d = r.json()["data"]
                    if d.get("request_id") not in req_ids:
                        req_ids.append(d["request_id"])
                    if d.get("ambulance_code") not in amb_codes:
                        amb_codes.append(d["ambulance_code"])

            # Only one unique ambulance and emergency created
            assert len(req_ids) == 1
            assert len(amb_codes) == 1
    finally:
        _cleanup_requests_and_keys(req_ids, [key], amb_codes)


@pytest.mark.asyncio
async def test_idempotent_conflict_returns_422():
    key = f"idem-conflict-{uuid.uuid4().hex}"
    req_ids, amb_codes = [], []
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r1 = await client.post(
                "/api/dispatch/fastest-ambulance",
                json={"patient_node": "N01", "green_corridor": False},
                headers={"Idempotency-Key": key, "X-Forwarded-For": "203.0.113.104"},
            )
            assert r1.status_code == 200
            d1 = r1.json()["data"]
            req_ids.append(d1["request_id"])
            amb_codes.append(d1["ambulance_code"])

            r2 = await client.post(
                "/api/dispatch/fastest-ambulance",
                json={"patient_node": "N05", "green_corridor": False},
                headers={"Idempotency-Key": key, "X-Forwarded-For": "203.0.113.104"},
            )
            assert r2.status_code == 422
            assert r2.json()["error"] == "idempotency_conflict"
    finally:
        _cleanup_requests_and_keys(req_ids, [key], amb_codes)


@pytest.mark.asyncio
async def test_idempotent_key_reusable_after_expiry_and_rollback():
    key = f"idem-exp-{uuid.uuid4().hex}"
    db = SessionLocal()
    req_ids, amb_codes = [], []
    try:
        # Insert an already-expired key
        idempotency_service.ensure_table(db)
        db.add(
            IdempotencyKey(
                key=key,
                request_hash=idempotency_service.compute_request_hash({"old": True}),
                status="completed",
                response_status_code=200,
                response_body='{"stale": true}',
                created_at=time.time() - 600,
                expires_at=time.time() - 60,
            )
        )
        db.commit()

        # Expired key should be pruned and reusable cleanly
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r1 = await client.post(
                "/api/dispatch/fastest-ambulance",
                json={"patient_node": "N01", "green_corridor": False},
                headers={"Idempotency-Key": key, "X-Forwarded-For": "203.0.113.105"},
            )
            assert r1.status_code == 200
            d1 = r1.json()["data"]
            req_ids.append(d1["request_id"])
            amb_codes.append(d1["ambulance_code"])
            assert "stale" not in r1.json()

        # Simulate rollback release of an in_progress key
        key2 = f"idem-rb-{uuid.uuid4().hex}"
        state, _ = idempotency_service.acquire_key(db, key2, "abc123")
        assert state == "proceed"
        idempotency_service.release_key(db, key2)
        state_retry, _ = idempotency_service.acquire_key(db, key2, "abc123")
        assert state_retry == "proceed"
        idempotency_service.release_key(db, key2)
    finally:
        db.close()
        _cleanup_requests_and_keys(req_ids, [key], amb_codes)
