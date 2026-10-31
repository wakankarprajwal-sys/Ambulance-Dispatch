"""
Emergency Dispatcher Recommendation Engine (Python Port)
Calculates Dijkstra Shortest Path, candidate rank by ETA & distance,
and recommends optimal ambulance type matching severity.
"""

from typing import Dict, Any, List
from .database import Database
from .graph import PuneGraph

class DispatchEngine:
    def __init__(self, db: Database, graph: PuneGraph):
        self.db = db
        self.graph = graph

    def recommend(self, emergency_id: str) -> Dict[str, Any]:
        req_data = self.db.get_emergency_by_code(emergency_id)
        if not req_data:
            return {"found": False, "message": f"Emergency {emergency_id} not found", "emergencyId": emergency_id}

        p_lat = req_data.get("latitude", 18.5204)
        p_lng = req_data.get("longitude", 73.8567)
        p_node = req_data.get("nearest_node") or self.graph.find_nearest_node(p_lat, p_lng)
        severity = req_data.get("severity", "MEDIUM")

        avail_ambs = self.db.get_available_ambulances()
        all_candidates: List[Dict[str, Any]] = []

        for amb in avail_ambs:
            amb_code = amb["ambulance_id"]
            a_node = amb.get("current_node") or "N01"
            a_lat = amb.get("current_lat", 18.5308)
            a_lng = amb.get("current_lng", 73.8475)

            dist_km = 0.0
            travel_min = 0.0
            cand_route = []

            if self.graph.has_node(a_node) and self.graph.has_node(p_node):
                sp = self.graph.dijkstra(a_node, p_node)
                if sp.found:
                    dist_km = sp.total_distance_km
                    travel_min = sp.total_weight
                    for nid in sp.path:
                        gn = self.graph.get_node(nid)
                        if gn:
                            cand_route.append({"id": nid, "name": gn.name, "lat": gn.latitude, "lng": gn.longitude})
                else:
                    dist_km = self.graph.haversine_distance(a_lat, a_lng, p_lat, p_lng)
                    travel_min = self.graph.estimate_travel_time(dist_km)
            else:
                dist_km = self.graph.haversine_distance(a_lat, a_lng, p_lat, p_lng)
                travel_min = self.graph.estimate_travel_time(dist_km)

            cand = {
                "ambulanceId": amb_code,
                "type": amb.get("type", "BLS"),
                "driverName": amb.get("driver_name") or "Standby Driver",
                "currentLat": a_lat,
                "currentLng": a_lng,
                "distanceKm": round(dist_km, 2),
                "etaMinutes": round(travel_min, 1),
                "routePath": cand_route,
                "isRecommended": False
            }
            all_candidates.append(cand)

        # Sort candidates primarily by ETA, secondarily by distance
        all_candidates.sort(key=lambda c: (c["etaMinutes"], c["distanceKm"]))

        if not all_candidates:
            return {
                "found": False,
                "message": "No available ambulances currently in service.",
                "emergencyId": emergency_id,
                "isSimulated": True
            }

        # Prefer matching severity: CRITICAL -> MICU/ALS, HIGH -> ALS/BLS
        preferred = all_candidates[0]
        if severity == "CRITICAL":
            critical_match = next((c for c in all_candidates if c["type"] in ("MICU", "ALS")), None)
            if critical_match:
                preferred = critical_match
        elif severity == "HIGH":
            high_match = next((c for c in all_candidates if c["type"] in ("ALS", "BLS")), None)
            if high_match:
                preferred = high_match

        preferred["isRecommended"] = True

        return {
            "found": True,
            "emergencyId": emergency_id,
            "ambulanceId": preferred["ambulanceId"],
            "driverName": preferred["driverName"],
            "ambulanceType": preferred["type"],
            "etaMinutes": preferred["etaMinutes"],
            "distanceKm": preferred["distanceKm"],
            "reason": f"Optimal {preferred['type']} unit closest by road network ({preferred['etaMinutes']} min ETA).",
            "routePath": preferred["routePath"],
            "candidates": all_candidates,
            "isSimulated": True
        }
