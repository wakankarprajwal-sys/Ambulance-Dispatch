import pytest
from httpx import AsyncClient, ASGITransport
from app.main import app
from app.services.routing_service import PuneRoutingGraph


def test_green_corridor_reduces_eta():
    graph = PuneRoutingGraph()
    normal = graph.dijkstra("N01", "H01", green_corridor=False)
    green = graph.dijkstra("N01", "H01", green_corridor=True)

    assert normal.found and green.found
    assert green.green_corridor is True
    assert normal.green_corridor is False
    # Zeroing signal delays along the path must strictly reduce ETA
    assert green.total_eta_sec < normal.total_eta_sec
    assert green.total_travel_time < normal.total_travel_time


def test_reverse_dijkstra_picks_fastest_eta_over_raw_distance():
    g = PuneRoutingGraph()
    # Replace with a minimal controlled graph to isolate distance vs ETA
    g.nodes.clear()
    g.adj.clear()
    g.add_node("P", "Patient", 18.5200, 73.8500)
    g.add_node("A_CLOSE", "Close Congested Ambulance", 18.5220, 73.8500)
    g.add_node("A_FAR", "Far Fast Ambulance", 18.5600, 73.8500)
    g.add_node("A_MID", "Mid Ambulance", 18.5350, 73.8500)
    g.add_node("A_EXTRA", "Extra Ambulance", 18.5900, 73.8500)

    # Physically close (1.0 km) but severely jammed (traffic_multiplier=5.0 + 180s signal delay)
    g.add_edge("P", "A_CLOSE", time_min=2.0, dist_km=1.0, traffic_multiplier=5.0, signal_delay_sec=180.0, base_speed_kmh=30.0)
    # Physically farther (3.5 km) but clear expressway (traffic_multiplier=1.0 + 0s signal delay)
    g.add_edge("P", "A_FAR", time_min=4.0, dist_km=3.5, traffic_multiplier=1.0, signal_delay_sec=0.0, base_speed_kmh=60.0)
    # Medium ETA
    g.add_edge("P", "A_MID", time_min=3.0, dist_km=2.0, traffic_multiplier=1.5, signal_delay_sec=30.0, base_speed_kmh=40.0)
    # Slowest / farthest (should be excluded by k=3)
    g.add_edge("P", "A_EXTRA", time_min=15.0, dist_km=10.0, traffic_multiplier=2.0, signal_delay_sec=60.0, base_speed_kmh=40.0)

    matches = g.reverse_dijkstra_top_k(
        patient_node="P",
        ambulance_nodes={
            "A_CLOSE": ["AMB_CLOSE"],
            "A_FAR": ["AMB_FAR"],
            "A_MID": ["AMB_MID"],
            "A_EXTRA": ["AMB_EXTRA"],
        },
        k=3,
        green_corridor=False,
    )

    assert len(matches) == 3
    # Fastest ETA must be A_FAR even though A_CLOSE has shorter raw distance (1.0 km vs 3.5 km)
    assert matches[0].ambulance == "AMB_FAR"
    assert matches[0].path == ["A_FAR", "P"]
    assert matches[0].eta_sec < matches[1].eta_sec < matches[2].eta_sec
    assert "AMB_EXTRA" not in [m.ambulance for m in matches]


def test_astar_matches_dijkstra_and_selects_nearest_hospital():
    graph = PuneRoutingGraph()
    for green in (False, True):
        dijk = graph.dijkstra("N01", "H01", green_corridor=green)
        astar = graph.astar("N01", "H01", green_corridor=green)
        assert dijk.found and astar.found
        assert pytest.approx(astar.total_eta_sec, rel=1e-6) == dijk.total_eta_sec

    nearest = graph.astar_to_nearest_hospital("N01", {"H01", "H02", "H04"}, green_corridor=True)
    assert nearest.found
    assert nearest.path[0] == "N01"
    assert nearest.path[-1] in {"H01", "H02", "H04"}
    # Compare against Dijkstra to all candidate hospitals
    best_dijk_sec = min(graph.dijkstra("N01", h, green_corridor=True).total_eta_sec for h in ("H01", "H02", "H04"))
    assert pytest.approx(nearest.total_eta_sec, rel=1e-6) == best_dijk_sec


@pytest.mark.asyncio
async def test_dispatch_endpoints_support_green_corridor_and_require_icu():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        login_res = await client.post("/api/auth/login", json={"username": "dispatch", "password": "dispatch123"})
        token = login_res.json()["data"]["token"]
        headers = {"Authorization": f"Bearer {token}"}

        # Route endpoint with green_corridor flag
        r_normal = await client.get("/api/dispatch/route?from=N01&to=H01&green_corridor=false", headers=headers)
        r_green = await client.get("/api/dispatch/route?from=N01&to=H01&green_corridor=true", headers=headers)
        assert r_normal.status_code == 200 and r_green.status_code == 200
        assert r_green.json()["data"]["eta_sec"] < r_normal.json()["data"]["eta_sec"]
        assert r_green.json()["data"]["green_corridor"] is True

        # Create emergency using demo patient account
        p_login = await client.post("/api/auth/patient-login", json={"phone": "9876543210", "password": "patient123"})
        p_token = p_login.json()["data"]["token"]
        create_res = await client.post(
            "/api/emergencies",
            headers={"Authorization": f"Bearer {p_token}"},
            json={
                "caller_name": "Routing Test",
                "contact_number": "9876543210",
                "latitude": 18.5204,
                "longitude": 73.8567,
                "severity": "CRITICAL",
                "emergency_type": "CARDIAC",
            },
        )
        assert create_res.status_code == 200
        req_id = create_res.json()["data"]["id"]

        rec_res = await client.get(
            f"/api/dispatch/recommend/{req_id}?green_corridor=true&require_icu=true",
            headers=headers,
        )
        assert rec_res.status_code == 200
        data = rec_res.json()["data"]
        assert data["green_corridor"] is True
        assert data["require_icu"] is True
        assert len(data["candidates"]) <= 3
        for hosp in data["hospital_candidates"]:
            assert hosp["icu_available_beds"] > 0

        # Cleanup test emergency
        await client.delete(f"/api/emergencies/{req_id}", headers=headers)
