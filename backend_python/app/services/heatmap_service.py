"""
heatmap_service.py — Predictive Incident Heatmap & Dynamic Fleet Staging

Computes node-level incident probability distributions from historical
EmergencyRequest records. No external ML — pure statistical aggregation.

Algorithm:
  1. Load all non-cancelled emergency records with nearest_node & created_at.
  2. Extract hour-of-day (0–23) from each timestamp.
  3. Count incidents per (node_id, hour) bucket.
  4. Normalize per node so values represent relative probability (0–1).
  5. Return {node_id: [p_hour0, p_hour1, ..., p_hour23]}.

For staging suggestions:
  - Given the current hour, find the node with the highest probability
    that has no AVAILABLE ambulance already staged there.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.models.entities import Ambulance, EmergencyRequest
from app.services.routing_service import PuneRoutingGraph

# ---------------------------------------------------------------------------
# Node coordinate lookup (mirrors routing_service._load_network)
# Built once at import time for fast repeated access.
# ---------------------------------------------------------------------------
_GRAPH = PuneRoutingGraph()

NODE_COORDINATES: Dict[str, Tuple[float, float]] = {
    nid: (node.latitude, node.longitude)
    for nid, node in _GRAPH.nodes.items()
}

NODE_NAMES: Dict[str, str] = {
    nid: node.name
    for nid, node in _GRAPH.nodes.items()
}

# Non-cancelled statuses (hospital nodes excluded from ambulance staging)
ACTIVE_STATUSES = {
    "AWAITING_DISPATCH", "PENDING", "ASSIGNED",
    "EN_ROUTE", "AT_SCENE", "PATIENT_PICKED_UP",
    "TRANSPORTING", "HOSPITAL_REACHED", "COMPLETED"
}

# ---------------------------------------------------------------------------
# Core computation
# ---------------------------------------------------------------------------

def compute_node_hourly_probabilities(db: Session) -> Dict[str, List[float]]:
    """
    Returns {node_id: [prob_hour0, ..., prob_hour23]} for every known node.

    Probabilities are relative to the busiest (node, hour) bucket globally,
    so the value represents "how likely is an incident at this node at this
    hour compared to the most incident-prone slot?"

    If the database has no records yet, every probability is 0.0.
    """
    # Query all non-cancelled requests
    rows = (
        db.query(EmergencyRequest.nearest_node, EmergencyRequest.created_at)
        .filter(EmergencyRequest.status.in_(ACTIVE_STATUSES))
        .all()
    )

    # counts[node_id][hour] = incident count
    counts: Dict[str, List[int]] = defaultdict(lambda: [0] * 24)

    for nearest_node, created_at_str in rows:
        if not nearest_node or not created_at_str:
            continue
        try:
            # Handles both ISO 8601 with/without timezone
            ts = datetime.fromisoformat(created_at_str.replace("Z", "+00:00"))
            hour = ts.hour
        except (ValueError, AttributeError):
            continue
        counts[nearest_node][hour] += 1

    # Find global maximum for normalisation
    global_max = max(
        (max(hourly) for hourly in counts.values()),
        default=1
    )
    if global_max == 0:
        global_max = 1

    # Build output for every known graph node (even those with 0 incidents)
    result: Dict[str, List[float]] = {}
    for node_id in NODE_COORDINATES:
        hourly = counts.get(node_id, [0] * 24)
        result[node_id] = [round(c / global_max, 4) for c in hourly]

    return result


def get_heatmap_snapshot(db: Session, hour: Optional[int] = None) -> List[Dict]:
    """
    Returns a list of {node_id, name, lat, lng, probability} for the given
    hour (defaults to current UTC hour). Used by the frontend overlay.
    """
    if hour is None:
        hour = datetime.now(timezone.utc).hour

    hour = max(0, min(23, hour))
    probs = compute_node_hourly_probabilities(db)

    snapshot = []
    for node_id, hourly_probs in probs.items():
        lat, lng = NODE_COORDINATES.get(node_id, (18.5204, 73.8567))
        snapshot.append({
            "node_id": node_id,
            "name": NODE_NAMES.get(node_id, node_id),
            "lat": lat,
            "lng": lng,
            "probability": hourly_probs[hour],
        })

    # Sort descending so the client can easily pick top-N
    snapshot.sort(key=lambda x: x["probability"], reverse=True)
    return snapshot


# ---------------------------------------------------------------------------
# Fleet Staging Optimizer
# ---------------------------------------------------------------------------

def suggest_staging(
    db: Session,
    ambulance_id: any,
    hour: Optional[int] = None
) -> Optional[Dict]:
    # Resolve id if passed as string (e.g., 'AMB-01' or '1')
    amb_db_id = None
    if isinstance(ambulance_id, int):
        amb_db_id = ambulance_id
    elif isinstance(ambulance_id, str):
        if ambulance_id.isdigit():
            amb_db_id = int(ambulance_id)
        else:
            amb = db.query(Ambulance).filter(Ambulance.ambulance_id == ambulance_id).first()
            if amb:
                amb_db_id = amb.id
    """
    For a given AVAILABLE ambulance, return the highest-probability node
    that does NOT already have an AVAILABLE ambulance stationed there.

    Returns:
        {node_id, name, lat, lng, probability} or None if no suggestion.
    """
    if hour is None:
        hour = datetime.now(timezone.utc).hour
    hour = max(0, min(23, hour))

    # Collect nodes already occupied by available ambulances (excluding this one)
    occupied_nodes = set(
        row[0]
        for row in db.query(Ambulance.current_node)
        .filter(
            Ambulance.status == "AVAILABLE",
            Ambulance.id != amb_db_id if amb_db_id is not None else True
        )
        .all()
        if row[0]
    )

    snapshot = get_heatmap_snapshot(db, hour)

    for entry in snapshot:
        if entry["node_id"] not in occupied_nodes and entry["probability"] > 0:
            return entry

    # Fallback: return the highest-probability unoccupied node (even if 0)
    for entry in snapshot:
        if entry["node_id"] not in occupied_nodes:
            return entry

    return snapshot[0] if snapshot else None


def get_node_incident_history(db: Session, node_id: str) -> Dict:
    """
    Returns hourly incident counts (raw) for a specific node — useful for
    hover-over tooltips on the heatmap.
    """
    rows = (
        db.query(EmergencyRequest.created_at)
        .filter(
            EmergencyRequest.nearest_node == node_id,
            EmergencyRequest.status.in_(ACTIVE_STATUSES)
        )
        .all()
    )

    hourly_counts = [0] * 24
    for (created_at_str,) in rows:
        if not created_at_str:
            continue
        try:
            ts = datetime.fromisoformat(created_at_str.replace("Z", "+00:00"))
            hourly_counts[ts.hour] += 1
        except (ValueError, AttributeError):
            continue

    return {
        "node_id": node_id,
        "name": NODE_NAMES.get(node_id, node_id),
        "lat": NODE_COORDINATES.get(node_id, (18.5204, 73.8567))[0],
        "lng": NODE_COORDINATES.get(node_id, (18.5204, 73.8567))[1],
        "total_incidents": sum(hourly_counts),
        "hourly_counts": hourly_counts,
    }
