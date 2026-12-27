import math
import heapq
from typing import Any, Dict, List, Optional, Set, Tuple, NamedTuple


class GraphNode(NamedTuple):
    id: str
    name: str
    latitude: float
    longitude: float


class GraphEdge(NamedTuple):
    to: str
    distance_km: float
    base_speed_kmh: float
    traffic_multiplier: float = 1.0
    signal_delay_sec: float = 45.0


class ShortestPathResult(NamedTuple):
    found: bool
    path: List[str]
    total_travel_time: float  # minutes (kept for backward compatibility)
    total_distance_km: float
    total_eta_sec: float = 0.0
    green_corridor: bool = False


class ReverseDispatchMatch(NamedTuple):
    ambulance: Any
    node_id: str
    eta_sec: float
    distance_km: float
    path: List[str]


class PuneRoutingGraph:
    """
    Pune Metro Area Routing Graph:
    - 20 Nodes & 35 Bidirectional Edges
    - Time-based ETA edge weights:
      weight(u, v) = (distance_km / current_speed_kmh) * 3600 + signal_delay_sec
      where current_speed_kmh = base_speed_kmh / traffic_multiplier
    - green_corridor=True sets signal_delay_sec = 0 along the active ambulance path
    - Reverse Dijkstra (from patient outward, stopping at top-k available ambulances)
    - A* Search with admissible Haversine travel-time heuristic for hospital leg
    """

    MAX_SPEED_KMH: float = 80.0

    def __init__(self):
        self.nodes: Dict[str, GraphNode] = {}
        self.adj: Dict[str, List[GraphEdge]] = {}
        self._load_network()

    @staticmethod
    def haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
        """Haversine formula calculating distance in kilometers."""
        R = 6371.0
        d_lat = math.radians(lat2 - lat1)
        d_lon = math.radians(lon2 - lon1)
        a = (
            math.sin(d_lat / 2.0) ** 2
            + math.cos(math.radians(lat1))
            * math.cos(math.radians(lat2))
            * math.sin(d_lon / 2.0) ** 2
        )
        c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
        return R * c

    def add_node(self, node_id: str, name: str, lat: float, lng: float):
        self.nodes[node_id] = GraphNode(node_id, name, lat, lng)
        if node_id not in self.adj:
            self.adj[node_id] = []

    def add_edge(
        self,
        u: str,
        v: str,
        time_min: float,
        dist_km: float,
        traffic_multiplier: float = 1.0,
        signal_delay_sec: float = 45.0,
        base_speed_kmh: Optional[float] = None,
    ):
        if u not in self.adj:
            self.adj[u] = []
        if v not in self.adj:
            self.adj[v] = []

        if base_speed_kmh is None:
            # Derive realistic base speed from baseline travel time & distance
            hours = max(time_min / 60.0, 1e-4)
            derived_speed = dist_km / hours
            base_speed_kmh = max(12.0, min(self.MAX_SPEED_KMH, derived_speed))

        self.adj[u].append(
            GraphEdge(v, dist_km, base_speed_kmh, traffic_multiplier, signal_delay_sec)
        )
        self.adj[v].append(
            GraphEdge(u, dist_km, base_speed_kmh, traffic_multiplier, signal_delay_sec)
        )

    def update_edge_traffic(
        self,
        u: str,
        v: str,
        traffic_multiplier: float,
        signal_delay_sec: Optional[float] = None,
    ) -> bool:
        """Update traffic multiplier (and optional signal delay) on bidirectional edge (u, v)."""
        updated = False
        for src, dst in ((u, v), (v, u)):
            edges = self.adj.get(src, [])
            for idx, edge in enumerate(edges):
                if edge.to == dst:
                    edges[idx] = edge._replace(
                        traffic_multiplier=max(0.1, float(traffic_multiplier)),
                        signal_delay_sec=(
                            edge.signal_delay_sec
                            if signal_delay_sec is None
                            else max(0.0, float(signal_delay_sec))
                        ),
                    )
                    updated = True
        return updated

    def edge_weight_sec(self, edge: GraphEdge, green_corridor: bool = False) -> float:
        """
        Time-based edge weight in seconds:
        weight(u, v) = (distance_km / current_speed_kmh) * 3600 + signal_delay_sec
        """
        current_speed_kmh = max(5.0, edge.base_speed_kmh / max(0.1, edge.traffic_multiplier))
        signal_delay = 0.0 if green_corridor else edge.signal_delay_sec
        return (edge.distance_km / current_speed_kmh) * 3600.0 + signal_delay

    def find_nearest_node(self, lat: float, lng: float) -> str:
        """Finds nearest node to coordinate in Pune."""
        best_node = "N01"
        min_dist = float("inf")
        for nid, node in self.nodes.items():
            d = self.haversine_distance(lat, lng, node.latitude, node.longitude)
            if d < min_dist:
                min_dist = d
                best_node = nid
        return best_node

    def _reconstruct_path(
        self, previous: Dict[str, Optional[str]], target_id: str
    ) -> List[str]:
        path: List[str] = []
        curr: Optional[str] = target_id
        while curr is not None:
            path.append(curr)
            curr = previous[curr]
        path.reverse()
        return path

    def dijkstra(
        self, start_id: str, dest_id: str, green_corridor: bool = False
    ) -> ShortestPathResult:
        """Runs Dijkstra shortest path minimizing time-based ETA (seconds)."""
        if start_id not in self.nodes or dest_id not in self.nodes:
            return ShortestPathResult(False, [], 0.0, 0.0, 0.0, green_corridor)

        etas: Dict[str, float] = {nid: float("inf") for nid in self.nodes}
        distances: Dict[str, float] = {nid: 0.0 for nid in self.nodes}
        previous: Dict[str, Optional[str]] = {nid: None for nid in self.nodes}

        etas[start_id] = 0.0
        pq: List[Tuple[float, str]] = [(0.0, start_id)]

        while pq:
            curr_eta, u = heapq.heappop(pq)
            if curr_eta > etas[u]:
                continue
            if u == dest_id:
                break

            for edge in self.adj.get(u, []):
                new_eta = curr_eta + self.edge_weight_sec(edge, green_corridor=green_corridor)
                if new_eta < etas[edge.to]:
                    etas[edge.to] = new_eta
                    distances[edge.to] = distances[u] + edge.distance_km
                    previous[edge.to] = u
                    heapq.heappush(pq, (new_eta, edge.to))

        if etas[dest_id] == float("inf"):
            return ShortestPathResult(False, [], 0.0, 0.0, 0.0, green_corridor)

        path = self._reconstruct_path(previous, dest_id)
        return ShortestPathResult(
            True,
            path,
            etas[dest_id] / 60.0,
            distances[dest_id],
            etas[dest_id],
            green_corridor,
        )

    def reverse_dijkstra_top_k(
        self,
        patient_node: str,
        ambulance_nodes: Dict[str, List[Any]],
        k: int = 3,
        green_corridor: bool = False,
    ) -> List[ReverseDispatchMatch]:
        """
        Single Reverse Dijkstra search expanding outward from patient_node.
        Stops once the top-k available ambulances are settled and returns them
        sorted by lowest ETA (seconds).
        """
        if patient_node not in self.nodes or not ambulance_nodes or k <= 0:
            return []

        etas: Dict[str, float] = {nid: float("inf") for nid in self.nodes}
        distances: Dict[str, float] = {nid: 0.0 for nid in self.nodes}
        previous: Dict[str, Optional[str]] = {nid: None for nid in self.nodes}

        etas[patient_node] = 0.0
        pq: List[Tuple[float, str]] = [(0.0, patient_node)]
        found: List[ReverseDispatchMatch] = []

        while pq and len(found) < k:
            curr_eta, u = heapq.heappop(pq)
            if curr_eta > etas[u]:
                continue

            if u in ambulance_nodes:
                # Path from patient -> amb reversed so it goes amb -> patient
                path = self._reconstruct_path(previous, u)
                path.reverse()
                for amb in ambulance_nodes[u]:
                    found.append(
                        ReverseDispatchMatch(
                            ambulance=amb,
                            node_id=u,
                            eta_sec=curr_eta,
                            distance_km=distances[u],
                            path=path,
                        )
                    )
                    if len(found) >= k:
                        break
                if len(found) >= k:
                    break

            for edge in self.adj.get(u, []):
                new_eta = curr_eta + self.edge_weight_sec(edge, green_corridor=green_corridor)
                if new_eta < etas[edge.to]:
                    etas[edge.to] = new_eta
                    distances[edge.to] = distances[u] + edge.distance_km
                    previous[edge.to] = u
                    heapq.heappush(pq, (new_eta, edge.to))

        found.sort(key=lambda m: m.eta_sec)
        return found[:k]

    def _haversine_time_heuristic_sec(
        self, node_id: str, targets: Set[str], max_speed_kmh: float
    ) -> float:
        """Admissible Haversine travel-time heuristic (seconds) to nearest target node."""
        src = self.nodes[node_id]
        speed = max(1.0, max_speed_kmh)
        best = float("inf")
        for tid in targets:
            dst = self.nodes.get(tid)
            if not dst:
                continue
            d_km = self.haversine_distance(src.latitude, src.longitude, dst.latitude, dst.longitude)
            est_sec = (d_km / speed) * 3600.0
            if est_sec < best:
                best = est_sec
        return 0.0 if best == float("inf") else best

    def astar(
        self,
        start_id: str,
        dest_id: str,
        green_corridor: bool = False,
        max_speed_kmh: Optional[float] = None,
    ) -> ShortestPathResult:
        """A* search minimizing ETA (seconds) using admissible Haversine travel-time heuristic."""
        if start_id not in self.nodes or dest_id not in self.nodes:
            return ShortestPathResult(False, [], 0.0, 0.0, 0.0, green_corridor)
        return self.astar_to_nearest_hospital(
            start_id, {dest_id}, green_corridor=green_corridor, max_speed_kmh=max_speed_kmh
        )

    def astar_to_nearest_hospital(
        self,
        start_node: str,
        hospital_nodes: Set[str],
        green_corridor: bool = False,
        max_speed_kmh: Optional[float] = None,
    ) -> ShortestPathResult:
        """
        A* search from patient node to the nearest eligible hospital node
        using an admissible Haversine travel-time heuristic (distance / max_speed_kmh).
        """
        valid_targets = {nid for nid in hospital_nodes if nid in self.nodes}
        if start_node not in self.nodes or not valid_targets:
            return ShortestPathResult(False, [], 0.0, 0.0, 0.0, green_corridor)

        # Ensure heuristic speed >= max possible edge speed so h(n) is strictly admissible
        max_edge_speed = max(
            (e.base_speed_kmh / max(0.1, e.traffic_multiplier) for edges in self.adj.values() for e in edges),
            default=self.MAX_SPEED_KMH,
        )
        speed_bound = max(max_speed_kmh or self.MAX_SPEED_KMH, max_edge_speed)

        g_scores: Dict[str, float] = {nid: float("inf") for nid in self.nodes}
        distances: Dict[str, float] = {nid: 0.0 for nid in self.nodes}
        previous: Dict[str, Optional[str]] = {nid: None for nid in self.nodes}

        g_scores[start_node] = 0.0
        h0 = self._haversine_time_heuristic_sec(start_node, valid_targets, speed_bound)
        pq: List[Tuple[float, float, str]] = [(h0, 0.0, start_node)]

        reached: Optional[str] = None
        while pq:
            _, curr_g, u = heapq.heappop(pq)
            if curr_g > g_scores[u]:
                continue
            if u in valid_targets:
                reached = u
                break

            for edge in self.adj.get(u, []):
                tentative_g = curr_g + self.edge_weight_sec(edge, green_corridor=green_corridor)
                if tentative_g < g_scores[edge.to]:
                    g_scores[edge.to] = tentative_g
                    distances[edge.to] = distances[u] + edge.distance_km
                    previous[edge.to] = u
                    h_val = self._haversine_time_heuristic_sec(edge.to, valid_targets, speed_bound)
                    heapq.heappush(pq, (tentative_g + h_val, tentative_g, edge.to))

        if reached is None:
            return ShortestPathResult(False, [], 0.0, 0.0, 0.0, green_corridor)

        path = self._reconstruct_path(previous, reached)
        return ShortestPathResult(
            True,
            path,
            g_scores[reached] / 60.0,
            distances[reached],
            g_scores[reached],
            green_corridor,
        )

    def _load_network(self):
        # 15 Major Strategic Nodes across Pune
        self.add_node("N01", "Swargate Junction", 18.5018, 73.8636)
        self.add_node("N02", "Shivajinagar Station", 18.5314, 73.8446)
        self.add_node("N03", "Kothrud Stand", 18.5074, 73.8077)
        self.add_node("N04", "Hadapsar Gadital", 18.5089, 73.9260)
        self.add_node("N05", "Viman Nagar Corner", 18.5679, 73.9143)
        self.add_node("N06", "Aundh Parihar Chowk", 18.5626, 73.8087)
        self.add_node("N07", "Baner Phata", 18.5590, 73.7868)
        self.add_node("N08", "Hinjawadi Phase 1", 18.5913, 73.7389)
        self.add_node("N09", "Pimpri Chowk", 18.6279, 73.8009)
        self.add_node("N10", "Chinchwad Station", 18.6445, 73.7915)
        self.add_node("N11", "Katraj Chowk", 18.4575, 73.8677)
        self.add_node("N12", "Sinhagad Road (Dhayari)", 18.4485, 73.8189)
        self.add_node("N13", "Kalyani Nagar", 18.5463, 73.9033)
        self.add_node("N14", "Camp (MG Road)", 18.5186, 73.8786)
        self.add_node("N15", "Wakad Bridge", 18.5987, 73.7628)

        # 5 Major Hospital Nodes
        self.add_node("H01", "Ruby Hall Clinic (Sangamwadi)", 18.5342, 73.8783)
        self.add_node("H02", "KEM Hospital (Rasta Peth)", 18.5204, 73.8682)
        self.add_node("H03", "Sassoon General Hospital", 18.5264, 73.8735)
        self.add_node("H04", "Deenanath Mangeshkar Hospital", 18.4988, 73.8322)
        self.add_node("H05", "Jehangir Hospital (Station)", 18.5308, 73.8767)

        # 35 Bidirectional Arterial Roads with realistic traffic multipliers & signal delays
        self.add_edge("N01", "N02", 12.0, 4.5, traffic_multiplier=1.25, signal_delay_sec=60.0)
        self.add_edge("N01", "N03", 14.0, 5.2, traffic_multiplier=1.15, signal_delay_sec=50.0)
        self.add_edge("N01", "N11", 15.0, 5.8, traffic_multiplier=1.10, signal_delay_sec=45.0)
        self.add_edge("N01", "N12", 18.0, 6.5, traffic_multiplier=1.20, signal_delay_sec=50.0)
        self.add_edge("N01", "N14", 10.0, 3.2, traffic_multiplier=1.30, signal_delay_sec=55.0)
        self.add_edge("N01", "H02", 8.0, 2.5, traffic_multiplier=1.15, signal_delay_sec=40.0)
        self.add_edge("N01", "H04", 11.0, 3.8, traffic_multiplier=1.10, signal_delay_sec=45.0)

        self.add_edge("N02", "N06", 11.0, 4.2, traffic_multiplier=1.20, signal_delay_sec=50.0)
        self.add_edge("N02", "N14", 10.0, 3.8, traffic_multiplier=1.25, signal_delay_sec=55.0)
        self.add_edge("N02", "H01", 9.0, 3.1, traffic_multiplier=1.15, signal_delay_sec=40.0)
        self.add_edge("N02", "H03", 8.0, 2.9, traffic_multiplier=1.20, signal_delay_sec=45.0)
        self.add_edge("N02", "H05", 8.0, 2.8, traffic_multiplier=1.15, signal_delay_sec=40.0)

        self.add_edge("N03", "N07", 13.0, 5.0, traffic_multiplier=1.10, signal_delay_sec=45.0)
        self.add_edge("N03", "N12", 14.0, 4.8, traffic_multiplier=1.15, signal_delay_sec=45.0)
        self.add_edge("N03", "H04", 7.0, 2.1, traffic_multiplier=1.05, signal_delay_sec=35.0)

        self.add_edge("N04", "N05", 16.0, 6.8, traffic_multiplier=1.20, signal_delay_sec=55.0)
        self.add_edge("N04", "N14", 12.0, 5.1, traffic_multiplier=1.25, signal_delay_sec=50.0)
        self.add_edge("N04", "H02", 14.0, 5.5, traffic_multiplier=1.20, signal_delay_sec=50.0)

        self.add_edge("N05", "N13", 8.0, 2.8, traffic_multiplier=1.15, signal_delay_sec=40.0)
        self.add_edge("N05", "H01", 14.0, 5.4, traffic_multiplier=1.20, signal_delay_sec=50.0)

        self.add_edge("N06", "N07", 7.0, 2.4, traffic_multiplier=1.10, signal_delay_sec=35.0)
        self.add_edge("N06", "N09", 15.0, 6.2, traffic_multiplier=1.20, signal_delay_sec=50.0)

        self.add_edge("N07", "N08", 16.0, 7.1, traffic_multiplier=1.30, signal_delay_sec=60.0)
        self.add_edge("N07", "N15", 10.0, 4.0, traffic_multiplier=1.15, signal_delay_sec=45.0)

        self.add_edge("N08", "N15", 9.0, 3.5, traffic_multiplier=1.20, signal_delay_sec=45.0)
        self.add_edge("N09", "N10", 8.0, 3.0, traffic_multiplier=1.15, signal_delay_sec=40.0)
        self.add_edge("N10", "N15", 12.0, 4.8, traffic_multiplier=1.15, signal_delay_sec=45.0)
        self.add_edge("N11", "N12", 13.0, 4.9, traffic_multiplier=1.10, signal_delay_sec=45.0)
        self.add_edge("N13", "N14", 11.0, 4.1, traffic_multiplier=1.20, signal_delay_sec=45.0)
        self.add_edge("N13", "H01", 10.0, 3.5, traffic_multiplier=1.15, signal_delay_sec=40.0)
        self.add_edge("N14", "H02", 6.0, 1.8, traffic_multiplier=1.20, signal_delay_sec=35.0)
        self.add_edge("N14", "H03", 7.0, 2.2, traffic_multiplier=1.20, signal_delay_sec=40.0)
        self.add_edge("H01", "H05", 4.0, 0.9, traffic_multiplier=1.10, signal_delay_sec=25.0)
        self.add_edge("H03", "H05", 4.0, 0.8, traffic_multiplier=1.10, signal_delay_sec=25.0)
        self.add_edge("H02", "H03", 5.0, 1.1, traffic_multiplier=1.15, signal_delay_sec=30.0)


routing_graph = PuneRoutingGraph()
