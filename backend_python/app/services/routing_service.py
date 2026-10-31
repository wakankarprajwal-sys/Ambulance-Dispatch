import math
import heapq
from typing import Dict, List, Optional, Tuple, NamedTuple

class GraphNode(NamedTuple):
    id: str
    name: str
    latitude: float
    longitude: float

class ShortestPathResult(NamedTuple):
    found: bool
    path: List[str]
    total_travel_time: float
    total_distance_km: float

class PuneRoutingGraph:
    """
    Port of cpp_core/src/Graph.cpp:
    - 20 Nodes & 35 Bidirectional Edges representing Pune Metro Area
    - Priority-Queue Dijkstra with (V + E) log V complexity
    - Haversine distance and nearest-node spatial lookup
    """
    def __init__(self):
        self.nodes: Dict[str, GraphNode] = {}
        # node_id -> list of (neighbor_id, travel_time_min, distance_km)
        self.adj: Dict[str, List[Tuple[str, float, float]]] = {}
        self._load_network()

    @staticmethod
    def haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
        """Haversine formula calculating distance in kilometers."""
        R = 6371.0
        d_lat = math.radians(lat2 - lat1)
        d_lon = math.radians(lon2 - lon1)
        a = (math.sin(d_lat / 2.0) ** 2 +
             math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) *
             math.sin(d_lon / 2.0) ** 2)
        c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
        return R * c

    def add_node(self, node_id: str, name: str, lat: float, lng: float):
        self.nodes[node_id] = GraphNode(node_id, name, lat, lng)
        if node_id not in self.adj:
            self.adj[node_id] = []

    def add_edge(self, u: str, v: str, time_min: float, dist_km: float):
        if u not in self.adj: self.adj[u] = []
        if v not in self.adj: self.adj[v] = []
        self.adj[u].append((v, time_min, dist_km))
        self.adj[v].append((u, time_min, dist_km))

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

    def dijkstra(self, start_id: str, dest_id: str) -> ShortestPathResult:
        """Runs Dijkstra shortest path minimizing travel time."""
        if start_id not in self.nodes or dest_id not in self.nodes:
            return ShortestPathResult(False, [], 0.0, 0.0)

        times: Dict[str, float] = {nid: float("inf") for nid in self.nodes}
        distances: Dict[str, float] = {nid: 0.0 for nid in self.nodes}
        previous: Dict[str, Optional[str]] = {nid: None for nid in self.nodes}

        times[start_id] = 0.0
        pq: List[Tuple[float, str]] = [(0.0, start_id)]

        while pq:
            curr_time, u = heapq.heappop(pq)
            if curr_time > times[u]:
                continue
            if u == dest_id:
                break

            for v, weight, dist in self.adj.get(u, []):
                new_time = curr_time + weight
                if new_time < times[v]:
                    times[v] = new_time
                    distances[v] = distances[u] + dist
                    previous[v] = u
                    heapq.heappush(pq, (new_time, v))

        if times[dest_id] == float("inf"):
            return ShortestPathResult(False, [], 0.0, 0.0)

        # Reconstruct path
        path: List[str] = []
        curr = dest_id
        while curr:
            path.append(curr)
            curr = previous[curr]
        path.reverse()

        return ShortestPathResult(True, path, times[dest_id], distances[dest_id])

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

        # 35 Bidirectional Arterial Roads matching C++
        self.add_edge("N01", "N02", 12.0, 4.5)
        self.add_edge("N01", "N03", 14.0, 5.2)
        self.add_edge("N01", "N11", 15.0, 5.8)
        self.add_edge("N01", "N12", 18.0, 6.5)
        self.add_edge("N01", "N14", 10.0, 3.2)
        self.add_edge("N01", "H02", 8.0, 2.5)
        self.add_edge("N01", "H04", 11.0, 3.8)

        self.add_edge("N02", "N06", 11.0, 4.2)
        self.add_edge("N02", "N14", 10.0, 3.8)
        self.add_edge("N02", "H01", 9.0, 3.1)
        self.add_edge("N02", "H03", 8.0, 2.9)
        self.add_edge("N02", "H05", 8.0, 2.8)

        self.add_edge("N03", "N07", 13.0, 5.0)
        self.add_edge("N03", "N12", 14.0, 4.8)
        self.add_edge("N03", "H04", 7.0, 2.1)

        self.add_edge("N04", "N05", 16.0, 6.8)
        self.add_edge("N04", "N14", 12.0, 5.1)
        self.add_edge("N04", "H02", 14.0, 5.5)

        self.add_edge("N05", "N13", 8.0, 2.8)
        self.add_edge("N05", "H01", 14.0, 5.4)

        self.add_edge("N06", "N07", 7.0, 2.4)
        self.add_edge("N06", "N09", 15.0, 6.2)

        self.add_edge("N07", "N08", 16.0, 7.1)
        self.add_edge("N07", "N15", 10.0, 4.0)

        self.add_edge("N08", "N15", 9.0, 3.5)
        self.add_edge("N09", "N10", 8.0, 3.0)
        self.add_edge("N10", "N15", 12.0, 4.8)
        self.add_edge("N11", "N12", 13.0, 4.9)
        self.add_edge("N13", "N14", 11.0, 4.1)
        self.add_edge("N13", "H01", 10.0, 3.5)
        self.add_edge("N14", "H02", 6.0, 1.8)
        self.add_edge("N14", "H03", 7.0, 2.2)
        self.add_edge("H01", "H05", 4.0, 0.9)
        self.add_edge("H03", "H05", 4.0, 0.8)
        self.add_edge("H02", "H03", 5.0, 1.1)

routing_graph = PuneRoutingGraph()
