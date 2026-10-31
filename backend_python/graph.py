"""
Graph algorithms for Pune road network:
- Haversine distance
- Nearest node search
- Dijkstra Shortest Path algorithm (O((V + E) log V))
- 20 Nodes & 35 road segments matching C++ cpp_core/src/Graph.cpp
"""

import math
import heapq
from typing import Dict, List, Optional, Tuple, NamedTuple

class GraphNode(NamedTuple):
    id: str
    name: str
    latitude: float
    longitude: float

class GraphEdge(NamedTuple):
    from_node: str
    to_node: str
    travel_time_min: float
    distance_km: float

class ShortestPathResult(NamedTuple):
    found: bool
    path: List[str]
    total_weight: float
    total_distance_km: float

class PuneGraph:
    def __init__(self):
        self.nodes: Dict[str, GraphNode] = {}
        # node_id -> list of (neighbor_id, travel_time_min, distance_km)
        self.adj: Dict[str, List[Tuple[str, float, float]]] = {}
        self.edge_count_val = 0
        self.load_pune_network()

    @staticmethod
    def haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
        """Haversine formula in kilometers"""
        R = 6371.0
        d_lat = math.radians(lat2 - lat1)
        d_lon = math.radians(lon2 - lon1)
        a = (math.sin(d_lat / 2.0) ** 2 +
             math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) *
             math.sin(d_lon / 2.0) ** 2)
        c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
        return R * c

    @staticmethod
    def estimate_travel_time(distance_km: float) -> float:
        """Estimate travel time in minutes assuming average emergency response speed (30 km/h)"""
        return max(1.0, (distance_km / 30.0) * 60.0)

    def add_node(self, node_id: str, name: str, lat: float, lng: float):
        self.nodes[node_id] = GraphNode(node_id, name, lat, lng)
        if node_id not in self.adj:
            self.adj[node_id] = []

    def add_edge(self, from_id: str, to_id: str, travel_time: float, distance_km: float):
        if from_id not in self.adj:
            self.adj[from_id] = []
        if to_id not in self.adj:
            self.adj[to_id] = []
        self.adj[from_id].append((to_id, travel_time, distance_km))
        self.adj[to_id].append((from_id, travel_time, distance_km))
        self.edge_count_val += 1

    def has_node(self, node_id: str) -> bool:
        return node_id in self.nodes

    def get_node(self, node_id: str) -> Optional[GraphNode]:
        return self.nodes.get(node_id)

    def node_count(self) -> int:
        return len(self.nodes)

    def edge_count(self) -> int:
        return self.edge_count_val

    def find_nearest_node(self, lat: float, lng: float) -> str:
        """Finds closest node in the Pune road network to the given coordinates."""
        best_id = "N01"
        best_dist = float('inf')
        for nid, node in self.nodes.items():
            d = self.haversine_distance(lat, lng, node.latitude, node.longitude)
            if d < best_dist:
                best_dist = d
                best_id = nid
        return best_id

    def dijkstra(self, start_id: str, target_id: str) -> ShortestPathResult:
        """
        Dijkstra's Shortest Path algorithm by travel time (min).
        Returns ShortestPathResult.
        """
        if start_id not in self.nodes or target_id not in self.nodes:
            return ShortestPathResult(False, [], 0.0, 0.0)

        if start_id == target_id:
            return ShortestPathResult(True, [start_id], 0.0, 0.0)

        dist: Dict[str, float] = {nid: float('inf') for nid in self.nodes}
        distance_km_map: Dict[str, float] = {nid: 0.0 for nid in self.nodes}
        parent: Dict[str, Optional[str]] = {nid: None for nid in self.nodes}

        dist[start_id] = 0.0
        pq: List[Tuple[float, str]] = [(0.0, start_id)]

        while pq:
            curr_dist, u = heapq.heappop(pq)
            if curr_dist > dist[u]:
                continue
            if u == target_id:
                break

            for v, weight_time, edge_dist_km in self.adj.get(u, []):
                new_dist = dist[u] + weight_time
                if new_dist < dist[v]:
                    dist[v] = new_dist
                    distance_km_map[v] = distance_km_map[u] + edge_dist_km
                    parent[v] = u
                    heapq.heappush(pq, (new_dist, v))

        if dist[target_id] == float('inf'):
            return ShortestPathResult(False, [], 0.0, 0.0)

        # Reconstruct path
        path = []
        curr: Optional[str] = target_id
        while curr is not None:
            path.append(curr)
            curr = parent[curr]
        path.reverse()

        return ShortestPathResult(
            found=True,
            path=path,
            total_weight=dist[target_id],
            total_distance_km=distance_km_map[target_id]
        )

    def load_pune_network(self):
        # 15 Location nodes
        self.add_node("N01", "Shivajinagar",      18.5308, 73.8475)
        self.add_node("N02", "Deccan Gymkhana",   18.5167, 73.8407)
        self.add_node("N03", "Kothrud",           18.5074, 73.8077)
        self.add_node("N04", "Hadapsar",          18.5089, 73.9260)
        self.add_node("N05", "Baner",             18.5590, 73.7868)
        self.add_node("N06", "Pimpri",            18.6298, 73.7997)
        self.add_node("N07", "Aundh",             18.5589, 73.8077)
        self.add_node("N08", "Wakad",             18.5981, 73.7615)
        self.add_node("N09", "Viman Nagar",       18.5679, 73.9143)
        self.add_node("N10", "Koregaon Park",     18.5362, 73.8946)
        self.add_node("N11", "Magarpatta",        18.5100, 73.9280)
        self.add_node("N12", "Katraj",            18.4530, 73.8611)
        self.add_node("N13", "Warje",             18.4891, 73.7984)
        self.add_node("N14", "Hinjewadi",         18.5912, 73.7381)
        self.add_node("N15", "Yerawada",          18.5521, 73.8969)

        # 5 Hospital nodes
        self.add_node("H01", "KEM Hospital",        18.5179, 73.8553)
        self.add_node("H02", "Sassoon Hospital",    18.5289, 73.8553)
        self.add_node("H03", "Ruby Hall Clinic",    18.5025, 73.9165)
        self.add_node("H04", "Jehangir Hospital",   18.5285, 73.8741)
        self.add_node("H05", "Deenanath Mangeshkar",18.5122, 73.8293)

        # Edges (bidirectional)
        edges = [
            ("N01", "N02",  8.0, 3.5),
            ("N01", "N10", 12.0, 5.2),
            ("N01", "H01",  5.0, 2.0),
            ("N01", "H02",  4.0, 1.5),
            ("N01", "N15", 10.0, 4.0),
            ("N02", "N03", 15.0, 6.0),
            ("N02", "H01",  6.0, 2.5),
            ("N02", "H05",  8.0, 3.2),
            ("N03", "N13", 12.0, 5.0),
            ("N03", "N05", 18.0, 7.5),
            ("N03", "H05", 10.0, 4.0),
            ("N04", "N11",  6.0, 2.5),
            ("N04", "H03", 15.0, 6.0),
            ("N04", "N10", 20.0, 8.0),
            ("N05", "N07", 10.0, 4.2),
            ("N05", "N14", 15.0, 6.5),
            ("N06", "N07", 12.0, 5.0),
            ("N06", "N08", 10.0, 4.0),
            ("N07", "N08", 12.0, 5.0),
            ("N07", "N01", 14.0, 5.8),
            ("N08", "N14",  8.0, 3.5),
            ("N09", "N10", 10.0, 4.0),
            ("N09", "N15",  8.0, 3.2),
            ("N10", "H04",  8.0, 3.0),
            ("N10", "N15",  6.0, 2.5),
            ("N11", "H03",  8.0, 3.2),
            ("N12", "N02", 20.0, 8.0),
            ("N12", "N13", 12.0, 4.8),
            ("N13", "N03", 12.0, 5.0),
            ("N15", "N01", 10.0, 4.0),
            ("N15", "H04",  8.0, 3.5),
            ("H01", "H02",  3.0, 1.0),
            ("H02", "H04",  8.0, 3.2),
            ("H04", "H03", 18.0, 7.0),
            ("H05", "N02",  8.0, 3.2),
        ]
        for u, v, t, d in edges:
            self.add_edge(u, v, t, d)
