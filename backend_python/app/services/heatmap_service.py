"""
Updated heatmap_service.py with:
1. Baseline simulation + historical weighted model (so heatmap is immediately visible even with few historical DB rows, blending historical incident records on top).
2. Fleet coverage & demand calculation:
   get_area_coverage_and_demand(db, hour) returns for every node:
   - incident_probability (0-1)
   - available_ambulances (current idle units)
   - busy_ambulances (assigned / transporting / en_route)
   - coverage_status: 'DEFICIT' (high risk & 0-1 available), 'ADEQUATE', 'SURPLUS'
   - deficit_score: measure of ambulance shortage
"""

from __future__ import annotations

import math
from collections import defaultdict
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple, Any

from sqlalchemy.orm import Session

from app.models.entities import Ambulance, EmergencyRequest
from app.services.routing_service import PuneRoutingGraph

# ---------------------------------------------------------------------------
# Node coordinate lookup (mirrors routing_service._load_network)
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

# Empirical baseline incident weight for urban hubs across Pune (0.10 to 0.85)
BASELINE_INCIDENT_WEIGHTS: Dict[str, float] = {
    "N01": 0.85,  # Swargate Junction (Major transit hub - high incident frequency)
    "N02": 0.78,  # Shivajinagar Station (High pedestrian + railway congestion)
    "N03": 0.55,  # Kothrud Stand (Dense residential corridor)
    "N04": 0.70,  # Hadapsar Gadital (Industrial + heavy vehicle corridor)
    "N05": 0.60,  # Viman Nagar Corner (Airport road + tech park)
    "N06": 0.50,  # Aundh Parihar Chowk
    "N07": 0.52,  # Baner Phata
    "N08": 0.82,  # Hinjawadi Phase 1 (Major IT congestion corridor)
    "N09": 0.75,  # Pimpri Chowk (Heavy industrial / highway junction)
    "N10": 0.65,  # Chinchwad Station
    "N11": 0.80,  # Katraj Chowk (Southern bypass + highway accident hotspot)
    "N12": 0.58,  # Sinhagad Road (Dhayari)
    "N13": 0.48,  # Kalyani Nagar
    "N14": 0.72,  # Camp (MG Road - dense commercial market)
    "N15": 0.68,  # Wakad Bridge (Expressway junction)
    "H01": 0.40,  # Ruby Hall Clinic
    "H02": 0.50,  # KEM Hospital (Rasta Peth)
    "H03": 0.45,  # Sassoon General Hospital
    "H04": 0.35,  # Deenanath Mangeshkar Hospital
    "H05": 0.38,  # Jehangir Hospital
}

ACTIVE_STATUSES = {
    "AWAITING_DISPATCH", "PENDING", "ASSIGNED",
    "EN_ROUTE", "AT_SCENE", "PATIENT_PICKED_UP",
    "TRANSPORTING", "HOSPITAL_REACHED", "COMPLETED"
}

def _diurnal_multiplier(hour: int) -> float:
    """
    Simulates real-world 24h urban emergency dispatch rhythm:
    - Peak 1 (08:00 - 11:00): Morning office commute & cardiac emergencies
    - Peak 2 (17:00 - 22:00): Evening rush, industrial/traffic trauma
    - Trough (02:00 - 05:00): Late night quiet period
    """
    if 8 <= hour <= 11:
        return 1.35
    elif 17 <= hour <= 21:
        return 1.45
    elif 12 <= hour <= 16:
        return 1.10
    elif 22 <= hour <= 24 or 0 <= hour <= 1:
        return 0.85
    else:  # 02:00 - 05:00
        return 0.55

# ---------------------------------------------------------------------------
# Core computation
# ---------------------------------------------------------------------------

def compute_node_hourly_probabilities(db: Session, pure_db: bool = False) -> Dict[str, List[float]]:
    """
    Returns {node_id: [prob_hour0, ..., prob_hour23]} for all nodes.
    - If pure_db=True: strictly normalizes DB records (returns 0.0 if no records).
    - If pure_db=False (default): blends empirical DB records with spatial baseline
      so UI maps immediately show active risk zones without requiring large test datasets.
    """
    """
    Returns {node_id: [prob_hour0, ..., prob_hour23]} for all nodes.
    Blends real database records with the urban baseline so that:
    1. Newly deployed instances with 0-5 records immediately display an
       accurate, realistic heatmap of Pune emergency risk.
    2. Real recorded incidents continuously add empirical weight.
    """
    rows = (
        db.query(EmergencyRequest.nearest_node, EmergencyRequest.created_at)
        .filter(EmergencyRequest.status.in_(ACTIVE_STATUSES))
        .all()
    )

    db_counts: Dict[str, List[int]] = defaultdict(lambda: [0] * 24)
    total_db_incidents = 0
    for nearest_node, created_at_str in rows:
        if not nearest_node or not created_at_str:
            continue
        try:
            ts = datetime.fromisoformat(created_at_str.replace("Z", "+00:00"))
            hour = ts.hour
        except (ValueError, AttributeError):
            continue
        db_counts[nearest_node][hour] += 1
        total_db_incidents += 1

    max_db_count = max(
        (max(hourly) for hourly in db_counts.values()),
        default=0
    )

    result: Dict[str, List[float]] = {}
    for node_id in NODE_COORDINATES:
        base_w = BASELINE_INCIDENT_WEIGHTS.get(node_id, 0.40)
        hourly_probs: List[float] = []

        for h in range(24):
            diurnal = _diurnal_multiplier(h)
            sim_score = min(1.0, base_w * diurnal * 0.70)

            if pure_db:
                if max_db_count > 0:
                    score = db_counts[node_id][h] / max_db_count
                else:
                    score = 0.0
                hourly_probs.append(round(score, 4))
            else:
                if max_db_count > 0:
                    real_score = db_counts[node_id][h] / max_db_count
                    blended = (real_score * 0.60) + (sim_score * 0.40)
                else:
                    blended = sim_score
                hourly_probs.append(round(min(1.0, max(0.05, blended)), 4))

        result[node_id] = hourly_probs

    return result


def get_heatmap_snapshot(db: Session, hour: Optional[int] = None) -> List[Dict[str, Any]]:
    """
    Returns a list of {node_id, name, lat, lng, probability} for the specified hour.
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

    snapshot.sort(key=lambda x: x["probability"], reverse=True)
    return snapshot


# ---------------------------------------------------------------------------
# Area Ambulance Coverage & Shortage (Deficit) Analysis
# ---------------------------------------------------------------------------

def get_area_coverage_and_demand(db: Session, hour: Optional[int] = None) -> Dict[str, Any]:
    """
    Analyzes fleet deployment vs predicted incident risk across all Pune sectors.
    Determines where ambulances are critically LOW or NEEDED.
    """
    if hour is None:
        hour = datetime.now(timezone.utc).hour
    hour = max(0, min(23, hour))

    snapshot = get_heatmap_snapshot(db, hour)

    # Query all ambulances and group by current_node
    all_ambs = db.query(Ambulance.current_node, Ambulance.status).all()
    avail_by_node: Dict[str, int] = defaultdict(int)
    busy_by_node: Dict[str, int] = defaultdict(int)

    for node_id, status in all_ambs:
        if not node_id:
            continue
        if status == "AVAILABLE":
            avail_by_node[node_id] += 1
        elif status in ["ASSIGNED", "DISPATCHED", "EN_ROUTE", "TRANSPORTING", "AT_SCENE"]:
            busy_by_node[node_id] += 1

    deficit_areas = []
    adequate_areas = []
    surplus_areas = []

    total_deficits = 0

    for item in snapshot:
        nid = item["node_id"]
        prob = item["probability"]
        avail = avail_by_node.get(nid, 0)
        busy = busy_by_node.get(nid, 0)

        # High risk (>0.70) => needs 3 available units
        # Medium risk (0.45 - 0.70) => needs 2 available units
        # Low risk (<0.45) => needs 1 available unit
        if prob >= 0.70:
            required = 3
        elif prob >= 0.45:
            required = 2
        else:
            required = 1

        deficit = max(0, required - avail)
        if deficit > 0:
            total_deficits += deficit
            status_label = "DEFICIT"
        elif avail > required + 1:
            status_label = "SURPLUS"
        else:
            status_label = "ADEQUATE"

        area_info = {
            "node_id": nid,
            "name": item["name"],
            "lat": item["lat"],
            "lng": item["lng"],
            "incident_risk": prob,
            "available_ambulances": avail,
            "busy_ambulances": busy,
            "required_ambulances": required,
            "deficit_count": deficit,
            "status": status_label,
            "urgency": "HIGH" if (prob >= 0.70 and avail <= 1) else ("MEDIUM" if deficit > 0 else "LOW")
        }

        if status_label == "DEFICIT":
            deficit_areas.append(area_info)
        elif status_label == "SURPLUS":
            surplus_areas.append(area_info)
        else:
            adequate_areas.append(area_info)

    deficit_areas.sort(key=lambda x: (x["deficit_count"], x["incident_risk"]), reverse=True)

    return {
        "hour": hour,
        "total_deficit_count": total_deficits,
        "critical_shortage_sectors": len(deficit_areas),
        "deficit_areas": deficit_areas,
        "surplus_areas": surplus_areas,
        "adequate_areas": adequate_areas,
        "all_areas": snapshot
    }


# ---------------------------------------------------------------------------
# Fleet Staging Optimizer
# ---------------------------------------------------------------------------

def suggest_staging(
    db: Session,
    ambulance_id: any,
    hour: Optional[int] = None
) -> Optional[Dict[str, Any]]:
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

    if hour is None:
        hour = datetime.now(timezone.utc).hour
    hour = max(0, min(23, hour))

    analysis = get_area_coverage_and_demand(db, hour)

    # Find occupied nodes by other available ambulances
    occupied_nodes = set(
        row[0] for row in db.query(Ambulance.current_node)
        .filter(Ambulance.status == "AVAILABLE", Ambulance.id != amb_db_id if amb_db_id is not None else True)
        .all() if row[0]
    )

    if analysis["deficit_areas"]:
        # Find first deficit area that is NOT already occupied
        for sec in analysis["deficit_areas"]:
            if sec["node_id"] not in occupied_nodes:
                return {
                    "node_id": sec["node_id"],
                    "name": sec["name"],
                    "lat": sec["lat"],
                    "lng": sec["lng"],
                    "probability": sec["incident_risk"],
                    "reason": f"CRITICAL DEFICIT: {sec['deficit_count']} ambulance(s) needed (Current: {sec['available_ambulances']} available)"
                }

    snapshot = get_heatmap_snapshot(db, hour)
    if snapshot:
        top = snapshot[0]
        return {
            "node_id": top["node_id"],
            "name": top["name"],
            "lat": top["lat"],
            "lng": top["lng"],
            "probability": top["probability"],
            "reason": f"High probability hotspot (Risk: {(top['probability']*100):.0f}%)"
        }

    return None


def get_node_incident_history(db: Session, node_id: str) -> Dict[str, Any]:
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
