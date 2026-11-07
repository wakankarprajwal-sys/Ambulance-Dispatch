"""
test_heatmap.py — Unit tests for the Predictive Heatmap & Staging feature.

Uses an in-memory SQLite database populated with synthetic EmergencyRequest
records to verify probability computation and staging suggestions.
"""

import pytest
from datetime import datetime, timezone
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database.session import Base
from app.models.entities import Ambulance, EmergencyRequest
from app.services import heatmap_service


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

@pytest.fixture(scope="function")
def db():
    """In-memory SQLite session, rebuilt per test."""
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    SessionLocal = sessionmaker(bind=engine)
    session = SessionLocal()
    yield session
    session.close()
    Base.metadata.drop_all(engine)


def _make_request(db, node: str, hour: int, idx: int):
    """Helper to insert a synthetic emergency at a given node and hour."""
    ts = datetime(2024, 6, 15, hour, 0, 0, tzinfo=timezone.utc).isoformat()
    req = EmergencyRequest(
        emergency_id=f"TEST-{node}-H{hour:02d}-{idx}",
        patient_name="Test Patient",
        latitude=18.5204,
        longitude=73.8567,
        nearest_node=node,
        status="COMPLETED",
        created_at=ts,
    )
    db.add(req)
    db.commit()
    return req


def _make_ambulance(db, amb_id: str, node: str, status: str = "AVAILABLE"):
    """Helper to insert a synthetic ambulance at a node."""
    amb = Ambulance(
        ambulance_id=amb_id,
        vehicle_number=f"MH-{amb_id}",
        type="BLS",
        status=status,
        current_node=node,
        current_lat=18.5204,
        current_lng=73.8567,
    )
    db.add(amb)
    db.commit()
    return amb


# ---------------------------------------------------------------------------
# heatmap_service.compute_node_hourly_probabilities
# ---------------------------------------------------------------------------

class TestComputeNodeHourlyProbabilities:

    def test_empty_db_returns_zero_probabilities(self, db):
        result = heatmap_service.compute_node_hourly_probabilities(db, pure_db=True)
        assert isinstance(result, dict)
        assert len(result) > 0
        for node_id, probs in result.items():
            assert len(probs) == 24
            assert all(p == 0.0 for p in probs), f"Expected all zeros for {node_id}"

    def test_single_node_single_hour_gives_max_probability(self, db):
        _make_request(db, "N01", 10, 1)
        result = heatmap_service.compute_node_hourly_probabilities(db, pure_db=True)
        # N01 hour 10 should be 1.0 (max = 1 incident)
        assert result["N01"][10] == pytest.approx(1.0)
        # All other hours for N01 should be 0
        for h in range(24):
            if h != 10:
                assert result["N01"][h] == pytest.approx(0.0)

    def test_multiple_incidents_normalises_correctly(self, db):
        # N01 gets 4 incidents at hour 8, N02 gets 2 incidents at hour 8
        for i in range(4):
            _make_request(db, "N01", 8, i)
        for i in range(2):
            _make_request(db, "N02", 8, i)

        result = heatmap_service.compute_node_hourly_probabilities(db, pure_db=True)
        # Global max = 4 (N01@8)
        assert result["N01"][8] == pytest.approx(1.0)
        assert result["N02"][8] == pytest.approx(0.5)

    def test_all_nodes_returned(self, db):
        result = heatmap_service.compute_node_hourly_probabilities(db, pure_db=True)
        expected_nodes = set(heatmap_service.NODE_COORDINATES.keys())
        assert expected_nodes == set(result.keys())

    def test_probabilities_are_in_0_1_range(self, db):
        for i in range(5):
            _make_request(db, "N05", i % 24, i)
        result = heatmap_service.compute_node_hourly_probabilities(db, pure_db=True)
        for node_id, probs in result.items():
            for p in probs:
                assert 0.0 <= p <= 1.0, f"{node_id} has out-of-range probability {p}"


# ---------------------------------------------------------------------------
# heatmap_service.get_heatmap_snapshot
# ---------------------------------------------------------------------------

class TestGetHeatmapSnapshot:

    def test_returns_list_with_expected_fields(self, db):
        _make_request(db, "N03", 14, 1)
        snapshot = heatmap_service.get_heatmap_snapshot(db, hour=14)
        assert isinstance(snapshot, list)
        assert len(snapshot) > 0
        entry = snapshot[0]
        for field in ("node_id", "name", "lat", "lng", "probability"):
            assert field in entry, f"Missing field: {field}"

    def test_sorted_descending_by_probability(self, db):
        _make_request(db, "N01", 9, 1)
        _make_request(db, "N01", 9, 2)
        _make_request(db, "N07", 9, 1)
        snapshot = heatmap_service.get_heatmap_snapshot(db, hour=9)
        probs = [e["probability"] for e in snapshot]
        assert probs == sorted(probs, reverse=True)

    def test_top_entry_matches_most_active_node(self, db):
        # N13 gets most incidents at hour 20
        for i in range(5):
            _make_request(db, "N13", 20, i)
        _make_request(db, "N04", 20, 0)
        snapshot = heatmap_service.get_heatmap_snapshot(db, hour=20)
        assert snapshot[0]["node_id"] == "N13"

    def test_hour_clamped_to_valid_range(self, db):
        # Should not raise for boundary values
        heatmap_service.get_heatmap_snapshot(db, hour=0)
        heatmap_service.get_heatmap_snapshot(db, hour=23)


# ---------------------------------------------------------------------------
# heatmap_service.suggest_staging
# ---------------------------------------------------------------------------

class TestSuggestStaging:

    def test_returns_none_or_dict(self, db):
        amb = _make_ambulance(db, "AMB-01", "N01")
        result = heatmap_service.suggest_staging(db, amb.id)
        # With no incident history, may return a node anyway (or None)
        assert result is None or isinstance(result, dict)

    def test_avoids_already_occupied_nodes(self, db):
        # Inject history so N01 is the top-probability node
        for i in range(5):
            _make_request(db, "N01", 10, i)

        # Place a different available ambulance at N01
        _make_ambulance(db, "AMB-99", "N01", status="AVAILABLE")
        # The ambulance we're staging
        amb = _make_ambulance(db, "AMB-01", "N05")

        suggestion = heatmap_service.suggest_staging(db, amb.id, hour=10)
        # Should NOT suggest N01 since another available ambulance is already there
        if suggestion:
            assert suggestion["node_id"] != "N01"

    def test_suggestion_contains_required_fields(self, db):
        for i in range(3):
            _make_request(db, "N06", 15, i)
        amb = _make_ambulance(db, "AMB-02", "N02")
        suggestion = heatmap_service.suggest_staging(db, amb.id, hour=15)
        if suggestion:
            for field in ("node_id", "name", "lat", "lng", "probability"):
                assert field in suggestion


# ---------------------------------------------------------------------------
# heatmap_service.get_node_incident_history
# ---------------------------------------------------------------------------

class TestGetNodeIncidentHistory:

    def test_returns_24_hourly_buckets(self, db):
        history = heatmap_service.get_node_incident_history(db, "N01")
        assert len(history["hourly_counts"]) == 24

    def test_counts_match_inserted_data(self, db):
        _make_request(db, "N02", 7, 1)
        _make_request(db, "N02", 7, 2)
        _make_request(db, "N02", 14, 1)
        history = heatmap_service.get_node_incident_history(db, "N02")
        assert history["hourly_counts"][7] == 2
        assert history["hourly_counts"][14] == 1
        assert history["total_incidents"] == 3

    def test_node_name_populated(self, db):
        history = heatmap_service.get_node_incident_history(db, "N01")
        assert history["name"] == "Swargate Junction"
