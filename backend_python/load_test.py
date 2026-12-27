"""
SANJIVANI 200-Request Concurrent Load Test & Double-Booking Verifier

Usage:
  # Against running server (e.g. uvicorn app.main:app --workers 4 --port 8080):
  python load_test.py --url http://127.0.0.1:8080

  # Self-contained in-process test (no external server needed):
  python load_test.py --inprocess
"""

from __future__ import annotations

import argparse
import asyncio
import math
import statistics
import time
from concurrent.futures import ThreadPoolExecutor

import httpx

from app.database.session import SessionLocal, init_sqlite_wal
from app.main import app
from app.models.entities import Ambulance, EmergencyRequest
from app.services.assignment_service import AssignmentService


def percentile(values: list[float], pct: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = max(0, min(len(ordered) - 1, math.ceil((pct / 100.0) * len(ordered)) - 1))
    return ordered[idx]


async def fire_concurrent_requests(base_url: str, inprocess: bool, total: int = 200):
    transport = httpx.ASGITransport(app=app) if inprocess else None
    latencies_ms: list[float] = []
    status_counts: dict[int, int] = {}
    errors: list[str] = []

    async with httpx.AsyncClient(
        transport=transport,
        base_url=base_url,
        timeout=30.0,
    ) as client:
        async def _one(i: int):
            if i % 4 == 0:
                endpoint = "/api/health"
            else:
                green = "true" if i % 2 == 0 else "false"
                endpoint = f"/api/dispatch/fastest-ambulance?patient_node=N01&green_corridor={green}&top_k=3"
            t0 = time.perf_counter()
            try:
                # Spread across realistic client IPs so per-IP rate limiting does not falsely throttle load test
                headers = {"X-Forwarded-For": f"10.0.0.{(i % 25) + 1}"}
                resp = await client.get(endpoint, headers=headers)
                elapsed_ms = (time.perf_counter() - t0) * 1000.0
                latencies_ms.append(elapsed_ms)
                status_counts[resp.status_code] = status_counts.get(resp.status_code, 0) + 1
                if resp.status_code >= 500 or "database is locked" in resp.text.lower():
                    errors.append(f"[{i}] {endpoint} -> {resp.status_code}: {resp.text[:160]}")
            except Exception as exc:
                errors.append(f"[{i}] {endpoint} -> EXCEPTION: {exc}")

        start_all = time.perf_counter()
        await asyncio.gather(*[_one(i) for i in range(total)])
        total_sec = time.perf_counter() - start_all

    avg_ms = statistics.mean(latencies_ms) if latencies_ms else 0.0
    p95_ms = percentile(latencies_ms, 95.0)
    print(f"\n=== Load Test Results ({total} concurrent requests) ===")
    print(f"Elapsed total : {total_sec:.3f}s ({total / max(total_sec, 1e-6):.1f} req/s)")
    print(f"Status counts : {status_counts}")
    print(f"Avg latency   : {avg_ms:.2f} ms")
    print(f"P95 latency   : {p95_ms:.2f} ms")
    print(f"5xx/Lock errs : {len(errors)}")
    if errors:
        for e in errors[:5]:
            print(f"  ERROR: {e}")
    return errors


def verify_no_double_booking(concurrency: int = 12) -> list[str]:
    """
    Create `concurrency` emergency requests and race `concurrency` threads
    against the exact same single target ambulance candidate list to guarantee
    zero double-bookings under BEGIN IMMEDIATE atomic compare-and-swap.
    """
    wal_info = init_sqlite_wal()
    print(f"\n=== SQLite Concurrency Check ===\n{wal_info}")

    db = SessionLocal()
    created_req_ids: list[int] = []
    target_amb_ids: list[int] = []
    try:
        ambs = db.query(Ambulance).filter(Ambulance.status == "AVAILABLE").limit(3).all()
        if not ambs:
            return ["No AVAILABLE ambulances found in database for race test"]
        target_amb_ids = [a.id for a in ambs]
        candidates = [
            {
                "ambulance_id": a.id,
                "route_path": [a.current_node or "N01", "N01"],
                "eta_minutes": 4.0 + i,
                "eta_sec": (4.0 + i) * 60.0,
                "distance_km": 2.0 + i,
            }
            for i, a in enumerate(ambs)
        ]

        for i in range(concurrency):
            req = EmergencyRequest(
                emergency_id=f"LOADTEST-RACE-{int(time.time())}-{i}",
                patient_name=f"Race Test {i}",
                latitude=18.5204,
                longitude=73.8567,
                nearest_node="N01",
                status="AWAITING_DISPATCH",
            )
            db.add(req)
            db.flush()
            created_req_ids.append(req.id)
        db.commit()
    finally:
        db.close()

    def _worker(req_id: int):
        wdb = SessionLocal()
        try:
            return AssignmentService.claim_fastest_available(
                wdb,
                request_id=req_id,
                candidates=candidates,
                hospital_id=None,
                assigned_by="LOAD_TEST",
            )
        finally:
            wdb.close()

    with ThreadPoolExecutor(max_workers=concurrency) as pool:
        results = list(pool.map(_worker, created_req_ids))

    claimed_codes = [r["ambulance_code"] for r in results if r is not None]
    unique_codes = set(claimed_codes)
    race_errors: list[str] = []
    if len(claimed_codes) != len(unique_codes):
        race_errors.append(f"DOUBLE-BOOKING DETECTED: {claimed_codes}")
    if len(claimed_codes) != len(target_amb_ids):
        race_errors.append(
            f"Expected {len(target_amb_ids)} unique claims, got {len(claimed_codes)}: {claimed_codes}"
        )

    print(f"\n=== Atomic Dispatch Race Test ({concurrency} concurrent threads vs {len(target_amb_ids)} units) ===")
    print(f"Claimed units : {claimed_codes}")
    print(f"Double-booked : {len(claimed_codes) - len(unique_codes)}")

    # Clean up test records & restore ambulance statuses
    cdb = SessionLocal()
    try:
        from app.models.entities import Assignment, TripStatusHistory
        for rid in created_req_ids:
            cdb.query(Assignment).filter(Assignment.request_id == rid).delete()
            cdb.query(TripStatusHistory).filter(TripStatusHistory.request_id == rid).delete()
            cdb.query(EmergencyRequest).filter(EmergencyRequest.id == rid).delete()
        for aid in target_amb_ids:
            a = cdb.query(Ambulance).filter(Ambulance.id == aid).first()
            if a:
                a.status = "AVAILABLE"
                if a.driver:
                    a.driver.status = "AVAILABLE"
        cdb.commit()
    finally:
        cdb.close()

    return race_errors


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8080")
    parser.add_argument("--inprocess", action="store_true")
    parser.add_argument("--requests", type=int, default=200)
    args = parser.parse_args()

    http_errors = await fire_concurrent_requests(args.url, args.inprocess, total=args.requests)
    race_errors = verify_no_double_booking(concurrency=12)

    all_errors = http_errors + race_errors
    if all_errors:
        print(f"\nFAILED with {len(all_errors)} errors:")
        for e in all_errors:
            print(f"  - {e}")
        raise SystemExit(1)
    print("\nPASSED: 0 HTTP 500 / lock errors, 0 double-bookings.")


if __name__ == "__main__":
    asyncio.run(main())
