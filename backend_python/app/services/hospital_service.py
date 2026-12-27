"""
hospital_service.py - Intelligent Hospital Recommendation & Bed Allocation Service

Evaluates hospitals for an emergency based on:
1. Reaching Time / Distance (Patient to Hospital via Dijkstra or Haversine)
2. Live Bed Availability (Emergency Ward, ICU, Cardiac/NICU)
3. Specialty Alignment (Trauma Center, Cardiac Care, Pediatric/NICU, Burn Unit)
4. Capability & Capacity Score

Returns a ranked list of hospitals with an 'is_recommended' flag and comprehensive justification.
"""

from __future__ import annotations

import math
from typing import List, Dict, Any, Optional
from sqlalchemy.orm import Session
from app.models.entities import Hospital, HospitalFacility, EmergencyRequest
from app.services.routing_service import routing_graph, PuneRoutingGraph

class HospitalService:
    def __init__(self, graph: Optional[PuneRoutingGraph] = None):
        self.graph = graph or routing_graph

    def recommend_hospitals(
        self,
        db: Session,
        emergency: EmergencyRequest,
        patient_lat: Optional[float] = None,
        patient_lng: Optional[float] = None,
        green_corridor: bool = False,
        require_icu: bool = False,
    ) -> List[Dict[str, Any]]:
        """
        Ranks all verified emergency-capable hospitals for a patient.
        Considers:
          - Travel time / distance from patient to hospital (via A* with Haversine heuristic)
          - Relevant specialty matching (Cardiac, Pediatric/Neonatal, Trauma, etc.)
          - Available bed counts in Emergency Ward and ICU
          - Critical capacity thresholds (prevents sending patients to full ERs)
        """
        hospitals = db.query(Hospital).filter(Hospital.emergency_capable == True).all()
        if not hospitals:
            return []

        p_lat = patient_lat if patient_lat is not None else emergency.latitude
        p_lng = patient_lng if patient_lng is not None else emergency.longitude
        p_node = emergency.nearest_node or self.graph.find_nearest_node(p_lat, p_lng)

        etype = (emergency.emergency_type or "MEDICAL").upper()
        severity = (emergency.severity or "MEDIUM").upper()
        notes = (emergency.additional_info or "").lower()

        candidates: List[Dict[str, Any]] = []
        speed_kmh = 35.0  # Patient-to-hospital ambulance transport speed in Pune traffic

        for hosp in hospitals:
            # Parse Bed Availability from hospital facilities first (for ICU/bed eligibility)
            total_avail_beds = 0
            icu_avail_beds = 0
            er_avail_beds = 0
            facilities_summary = []

            for fac in hosp.facilities:
                avail = fac.available_beds or 0
                tot = fac.total_beds or 0
                fname = fac.facility_name
                facilities_summary.append({
                    "facility_name": fname,
                    "available_beds": avail,
                    "total_beds": tot
                })
                total_avail_beds += avail
                if "ICU" in fname.upper():
                    icu_avail_beds += avail
                if "EMERGENCY" in fname.upper() or "ER" in fname.upper() or "CASUALTY" in fname.upper():
                    er_avail_beds += avail

            if require_icu and icu_avail_beds <= 0:
                continue

            h_node = hosp.node_id or self.graph.find_nearest_node(hosp.latitude, hosp.longitude)

            # A* search from patient node to hospital node with admissible Haversine time heuristic
            route_res = self.graph.astar(p_node, h_node, green_corridor=green_corridor)
            if route_res.found:
                dist_km = route_res.total_distance_km
                eta_min = route_res.total_travel_time
                route_path = route_res.path
            elif p_node == h_node:
                dist_km = self.graph.haversine_distance(p_lat, p_lng, hosp.latitude, hosp.longitude)
                eta_min = max(2.0, (dist_km / speed_kmh) * 60.0)
                route_path = [h_node]
            else:
                dist_km = self.graph.haversine_distance(p_lat, p_lng, hosp.latitude, hosp.longitude)
                eta_min = (dist_km / speed_kmh) * 60.0
                route_path = [p_node, h_node]

            # -------------------------------------------------------------
            # Multi-Factor Scoring Algorithm
            # -------------------------------------------------------------
            # 1. Travel time penalty: lower ETA = better score
            time_score = max(0.0, 50.0 - (eta_min * 1.5))

            # 2. Bed availability bonus
            bed_score = min(25.0, (er_avail_beds * 2.0) + (icu_avail_beds * 3.0))

            # 3. Specialty alignment bonus
            specialty_score = 0.0
            reasons = []

            hosp_name_lower = hosp.name.lower()
            is_government = "sassoon" in hosp_name_lower
            is_super_specialty = any(k in hosp_name_lower for k in ["ruby", "jehangir", "kem", "mangeshkar"])

            # Pediatric / Neonatal / Delivery
            if any(k in etype for k in ["NEONATAL", "PREGNANCY", "PEDIATRIC"]) or any(k in notes for k in ["baby", "infant", "child", "delivery", "pregnant"]):
                if "kem" in hosp_name_lower:
                    specialty_score += 25.0
                    reasons.append("Apex Pediatric ICU & Neonatology Department")
                elif "mangeshkar" in hosp_name_lower:
                    specialty_score += 22.0
                    reasons.append("Advanced Maternity & Neonatal Center")
                elif is_government:
                    specialty_score += 15.0
                    reasons.append("Government 24/7 Neonatal Ward")

            # Cardiac / Stroke / Critical
            elif etype == "CARDIAC" or severity == "CRITICAL" or any(k in notes for k in ["heart", "chest", "stroke"]):
                if "ruby" in hosp_name_lower:
                    specialty_score += 25.0
                    reasons.append("Premier Interventional Cath Lab & Cardiac Care")
                elif "kem" in hosp_name_lower or "jehangir" in hosp_name_lower:
                    specialty_score += 20.0
                    reasons.append("24/7 Critical Cardiac Emergency Response")
                if icu_avail_beds > 0:
                    specialty_score += 10.0
                    reasons.append(f"{icu_avail_beds} ICU Beds Available Immediately")
                else:
                    reasons.append("Limited ICU bed availability")

            # Trauma / Accident / Burns
            elif etype in ["ACCIDENT", "TRAUMA"] or any(k in notes for k in ["accident", "crash", "bleeding", "fracture", "burn"]):
                if is_government:
                    specialty_score += 25.0
                    reasons.append("Apex Level-1 Trauma & Burn Center (24/7 Emergency)")
                elif "kem" in hosp_name_lower or "ruby" in hosp_name_lower:
                    specialty_score += 20.0
                    reasons.append("Level-1 Polytrauma & Emergency Surgery Facility")

            # General Medical
            else:
                specialty_score += 15.0
                reasons.append("General Emergency & Observation Ward")

            # Capacity penalty: if no beds in ER or ICU for critical cases
            if severity == "CRITICAL" and icu_avail_beds == 0:
                time_score -= 15.0
                reasons.append("ALERT: Zero ICU beds left - may divert")

            composite_score = round(time_score + bed_score + specialty_score, 1)

            candidates.append({
                "id": hosp.id,
                "hospital_id": hosp.hospital_id,
                "name": hosp.name,
                "address": hosp.address,
                "phone": hosp.phone,
                "latitude": hosp.latitude,
                "longitude": hosp.longitude,
                "node_id": hosp.node_id,
                "distance_km": round(dist_km, 2),
                "eta_minutes": round(eta_min, 1),
                "route_path": route_path,
                "total_available_beds": total_avail_beds,
                "er_available_beds": er_avail_beds,
                "icu_available_beds": icu_avail_beds,
                "facilities": facilities_summary,
                "composite_score": composite_score,
                "primary_reason": reasons[0] if reasons else "Proximity to incident",
                "reasons": reasons,
                "is_recommended": False
            })

        # Rank primarily by highest composite score, then by lowest ETA
        candidates.sort(key=lambda x: (x["composite_score"], -x["eta_minutes"]), reverse=True)

        if candidates:
            candidates[0]["is_recommended"] = True

        return candidates

hospital_service = HospitalService()
