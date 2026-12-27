from typing import List, Dict, Any, Optional
from sqlalchemy.orm import Session
from app.models.entities import Ambulance, EmergencyRequest, Hospital, Driver
from app.services.routing_service import routing_graph, PuneRoutingGraph

class DispatchService:
    """
    Port of cpp_core/src/EmergencyManagementSystem.cpp dispatch algorithm:
    1. Filters available units (status == 'AVAILABLE')
    2. Runs Dijkstra shortest path from ambulance node to emergency nearest node
    3. Factors severity level for equipment matching (MICU/ALS for CRITICAL, ALS/BLS for HIGH)
    4. Computes ETA based on distance and emergency priority
    5. Returns ranked recommendation list with isRecommended flag
    """
    def __init__(self, graph: Optional[PuneRoutingGraph] = None):
        self.graph = graph or routing_graph

    def recommend_ambulances(
        self,
        db: Session,
        emergency: EmergencyRequest,
        green_corridor: bool = False,
        top_k: int = 3,
    ) -> List[Dict[str, Any]]:
        # Fetch all available ambulances
        available_ambulances = db.query(Ambulance).filter(Ambulance.status == "AVAILABLE").all()
        if not available_ambulances:
            return []

        target_node = emergency.nearest_node or self.graph.find_nearest_node(
            emergency.latitude, emergency.longitude
        )

        # Group available ambulances by their nearest graph node for a single Reverse Dijkstra pass
        node_to_ambulances: Dict[str, List[Ambulance]] = {}
        for amb in available_ambulances:
            amb_node = amb.current_node or self.graph.find_nearest_node(
                amb.current_lat, amb.current_lng
            )
            node_to_ambulances.setdefault(amb_node, []).append(amb)

        # Single outward Reverse Dijkstra from patient_node, stopping at top_k settled ambulances
        matches = self.graph.reverse_dijkstra_top_k(
            patient_node=target_node,
            ambulance_nodes=node_to_ambulances,
            k=top_k,
            green_corridor=green_corridor,
        )

        candidates = []
        speed_kmh = 40.0  # Fallback urban Pune speed if node is disconnected

        for match in matches:
            amb = match.ambulance
            amb_node = match.node_id
            if amb_node == target_node:
                dist = self.graph.haversine_distance(
                    amb.current_lat, amb.current_lng, emergency.latitude, emergency.longitude
                )
                eta_sec = max(60.0, (dist / speed_kmh) * 3600.0)
                path = [amb_node]
            else:
                dist = match.distance_km
                eta_sec = match.eta_sec
                path = match.path

            eta_min = eta_sec / 60.0

            # Equipment suitability bonus (reported alongside ETA ranking)
            suitability_score = 0
            if emergency.emergency_type in ("PREGNANCY", "NEONATAL", "PEDIATRIC") or "baby" in (emergency.additional_info or "").lower() or "infant" in (emergency.additional_info or "").lower() or "newborn" in (emergency.additional_info or "").lower():
                if amb.type == "NEWBORN": suitability_score = 15
                elif amb.type == "ALS": suitability_score = 6
                elif amb.type == "BLS": suitability_score = 2
            elif emergency.severity == "CRITICAL":
                if amb.type == "ALS": suitability_score = 10
                elif amb.type == "NEWBORN": suitability_score = 6
                elif amb.type == "BLS": suitability_score = 2
            elif emergency.severity == "HIGH":
                if amb.type == "ALS": suitability_score = 8
                elif amb.type == "BLS": suitability_score = 4
                elif amb.type == "NEWBORN": suitability_score = 3
            else:
                if amb.type == "BLS": suitability_score = 6
                elif amb.type == "ALS": suitability_score = 3

            driver_info = None
            if amb.driver:
                driver_info = {
                    "id": amb.driver.id,
                    "name": amb.driver.name,
                    "phone": amb.driver.phone,
                    "status": amb.driver.status
                }

            candidates.append({
                "ambulance_id": amb.id,
                "ambulance_code": amb.ambulance_id,
                "ambulanceId": amb.ambulance_id,
                "ambulanceDbId": amb.id,
                "type": amb.type,
                "status": amb.status,
                "current_node": amb_node,
                "currentLat": amb.current_lat,
                "currentLng": amb.current_lng,
                "distance_km": round(dist, 2),
                "distanceKm": round(dist, 2),
                "eta_sec": round(eta_sec, 1),
                "eta_minutes": round(eta_min, 1),
                "etaMinutes": round(eta_min, 1),
                "green_corridor": green_corridor,
                "route_path": path,
                "routePath": path,
                "suitability_score": suitability_score,
                "driver": driver_info,
                "driverName": driver_info["name"] if driver_info else "Assigned Driver",
                "is_recommended": False,
                "isRecommended": False,
            })

        # Ensure sorted strictly by lowest ETA
        candidates.sort(key=lambda x: x["eta_sec"])

        if candidates:
            candidates[0]["is_recommended"] = True
            candidates[0]["isRecommended"] = True

        return candidates

dispatch_service = DispatchService()
