import pytest
from httpx import AsyncClient, ASGITransport
from app.main import app

@pytest.mark.asyncio
async def test_health():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.get("/api/health")
        assert res.status_code == 200
        data = res.json()
        assert data["status"] in ("ok", "healthy")

@pytest.mark.asyncio
async def test_staff_login_and_stats():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        login_res = await client.post("/api/auth/login", json={"username": "dispatch", "password": "dispatch123"})
        assert login_res.status_code == 200
        login_data = login_res.json()
        assert login_data["success"] is True
        token = login_data["data"]["token"]
        assert token is not None

        # Call stats with bearer token
        headers = {"Authorization": f"Bearer {token}"}
        stats_res = await client.get("/api/stats", headers=headers)
        assert stats_res.status_code == 200
        stats = stats_res.json()["data"]
        assert stats["total_ambulances"] == 70
        assert stats["total_drivers"] == 67
        assert stats["total_hospitals"] == 5

@pytest.mark.asyncio
async def test_driver_login_and_me():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        login_res = await client.post("/api/auth/driver-login", json={"username": "driver_rahul", "password": "driver123"})
        assert login_res.status_code == 200
        token = login_res.json()["data"]["token"]

        headers = {"Authorization": f"Bearer {token}"}
        me_res = await client.get("/api/drivers/me", headers=headers)
        assert me_res.status_code == 200
        driver = me_res.json()["data"]
        assert driver["name"] is not None
        assert driver["ambulance_code"] is not None

@pytest.mark.asyncio
async def test_full_emergency_lifecycle():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # 1. Staff Login
        login_res = await client.post("/api/auth/login", json={"username": "dispatch", "password": "dispatch123"})
        token = login_res.json()["data"]["token"]
        headers = {"Authorization": f"Bearer {token}"}

        # 2. Unauthenticated SOS is blocked (anti-abuse), Patient Login succeeds
        unauth_res = await client.post("/api/emergencies", json={
            "caller_name": "Anon Bot",
            "contact_number": "9876543210",
            "latitude": 18.5204,
            "longitude": 73.8567,
        })
        assert unauth_res.status_code == 401

        p_login = await client.post("/api/auth/patient-login", json={
            "phone": "9876543210",
            "password": "patient123"
        })
        assert p_login.status_code == 200
        p_token = p_login.json()["data"]["token"]
        p_headers = {"Authorization": f"Bearer {p_token}"}

        # Patient creates Emergency SOS with valid token
        create_res = await client.post("/api/emergencies", headers=p_headers, json={
            "caller_name": "Test Patient SOS",
            "contact_number": "9876543210",
            "latitude": 18.5204,
            "longitude": 73.8567,
            "severity": "CRITICAL",
            "emergency_type": "CARDIAC"
        })
        assert create_res.status_code == 200
        created = create_res.json()["data"]
        req_id = created["id"]
        eid = created["emergency_id"]

        # 3. Dispatcher gets recommendation (Dijkstra algorithm)
        rec_res = await client.get(f"/api/dispatch/recommend/{req_id}", headers=headers)
        assert rec_res.status_code == 200
        candidates = rec_res.json()["data"]["candidates"]
        assert len(candidates) > 0
        best_candidate = candidates[0]
        assert best_candidate["is_recommended"] is True
        selected_amb_id = best_candidate["ambulance_id"]

        # Record initial hospital #1 available beds
        hosp_before = await client.get("/api/hospitals/1", headers=headers)
        assert hosp_before.status_code == 200
        beds_before = sum(f["available"] for f in hosp_before.json()["data"]["facilities"])

        # 4. Dispatcher assigns ambulance
        assign_res = await client.post("/api/dispatch/assign", headers=headers, json={
            "request_id": req_id,
            "ambulance_id": selected_amb_id,
            "hospital_id": 1,
            "route_path": best_candidate["route_path"],
            "eta_minutes": best_candidate["eta_minutes"],
            "distance_km": best_candidate["distance_km"]
        })
        assert assign_res.status_code == 200

        # Verify enriched patient tracking telemetry + ER bed lock
        track_res = await client.get(f"/api/emergencies/{req_id}")
        assert track_res.status_code == 200
        track_data = track_res.json()["data"]
        assert track_data["ambulance_code"] is not None
        assert track_data["amb_lat"] is not None
        assert track_data["amb_lng"] is not None
        assert track_data["hospital_name"] is not None
        assert track_data["eta_minutes"] == best_candidate["eta_minutes"]

        hosp_locked = await client.get("/api/hospitals/1", headers=headers)
        beds_locked = sum(f["available"] for f in hosp_locked.json()["data"]["facilities"])
        assert beds_locked == beds_before - 1

        # 5. Verify Driver gets assignment
        driver_login = await client.post("/api/auth/driver-login", json={"username": "driver_rahul", "password": "driver123"})
        d_token = driver_login.json()["data"]["token"]
        driver_headers = {"Authorization": f"Bearer {d_token}"}
        
        # Test driver assignment endpoint
        driver_asgn_res = await client.get("/api/drivers/me/assignment", headers=driver_headers)
        assert driver_asgn_res.status_code == 200

        # 6. Complete emergency
        status_res = await client.patch(f"/api/emergencies/{req_id}/status", headers=headers, json={
            "status": "COMPLETED",
            "notes": "Patient reached hospital safely"
        })
        assert status_res.status_code == 200

        # Verify ER bed released back upon completion
        hosp_after = await client.get("/api/hospitals/1", headers=headers)
        beds_after = sum(f["available"] for f in hosp_after.json()["data"]["facilities"])
        assert beds_after == beds_before

@pytest.mark.asyncio
async def test_ai_triage():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.post("/api/ai/triage", json={
            "description": "Patient experiencing crushing chest pain, sweating, shortness of breath"
        })
        assert res.status_code == 200
        data = res.json()["data"]
        assert data["severity"] == "CRITICAL"
        assert data["emergency_type"] == "CARDIAC"
        assert data["recommended_unit"] == "ALS"

@pytest.mark.asyncio
async def test_hospital_portal_flow():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # 1. Directory lists seeded hospitals
        dir_res = await client.get("/api/auth/hospital-directory")
        assert dir_res.status_code == 200
        directory = dir_res.json()["data"]
        assert len(directory) > 0
        h_user = directory[0]["username"]

        # 2. Hospital Login
        login_res = await client.post("/api/auth/hospital-login", json={
            "username": h_user,
            "password": "hospital123"
        })
        assert login_res.status_code == 200
        h_token = login_res.json()["data"]["token"]
        h_headers = {"Authorization": f"Bearer {h_token}"}

        # 3. Profile & Incoming queue
        me_res = await client.get("/api/hospitals/me", headers=h_headers)
        assert me_res.status_code == 200
        facs = me_res.json()["data"]["facilities"]
        assert len(facs) > 0

        inc_res = await client.get("/api/hospitals/me/incoming", headers=h_headers)
        assert inc_res.status_code == 200
        assert "incoming" in inc_res.json()["data"]

        # 4. Update bed availability and restore
        first_fac = facs[0]
        target_avail = max(0, first_fac["available"] - 1)
        bed_res = await client.patch("/api/hospitals/me/beds", headers=h_headers, json={
            "facility_name": first_fac["facility"],
            "available_beds": target_avail,
            "total_beds": first_fac["total"]
        })
        assert bed_res.status_code == 200
        assert bed_res.json()["data"]["available"] == target_avail

        # Restore original bed count
        await client.patch("/api/hospitals/me/beds", headers=h_headers, json={
            "facility_name": first_fac["facility"],
            "available_beds": first_fac["available"],
            "total_beds": first_fac["total"]
        })

        # 5. Toggle ER diversion status and restore
        st_res = await client.patch("/api/hospitals/me/status", headers=h_headers, json={"emergency_capable": False})
        assert st_res.status_code == 200
        assert st_res.json()["data"]["emergency_capable"] is False
        await client.patch("/api/hospitals/me/status", headers=h_headers, json={"emergency_capable": True})
