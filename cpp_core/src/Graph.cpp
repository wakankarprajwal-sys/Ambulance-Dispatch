#include "../include/Graph.h"
#include <cmath>
#include <stdexcept>
#include <iomanip>
#include <iostream>

// ─── Node / Edge Management ──────────────────────────────────────────────────

void Graph::addNode(const std::string& id, const std::string& name,
                    double lat, double lng) {
    nodes[id]   = GraphNode(id, name, lat, lng);
    adjList[id]; // ensure adjacency list entry exists
}

void Graph::addEdge(const std::string& fromId, const std::string& toId,
                    double travelTimeMinutes, double distanceKm,
                    bool bidirectional) {
    adjList[fromId].emplace_back(toId, travelTimeMinutes, distanceKm);
    if (bidirectional) {
        adjList[toId].emplace_back(fromId, travelTimeMinutes, distanceKm);
    }
}

// ─── Dijkstra's Algorithm ────────────────────────────────────────────────────
// Uses std::priority_queue (min-heap via greater<>) for efficiency.
// Time complexity: O((V + E) log V)

ShortestPathResult Graph::dijkstra(const std::string& srcId,
                                   const std::string& dstId) const {
    ShortestPathResult result;

    if (!hasNode(srcId) || !hasNode(dstId)) return result;
    if (srcId == dstId) {
        result.found = true;
        result.path  = {srcId};
        return result;
    }

    // distance map: nodeId -> min travel time found so far
    std::unordered_map<std::string, double>      dist;
    std::unordered_map<std::string, double>      distKm;
    std::unordered_map<std::string, std::string> prev;

    for (const auto& kv : nodes) {
        dist[kv.first]   = std::numeric_limits<double>::infinity();
        distKm[kv.first] = std::numeric_limits<double>::infinity();
    }
    dist[srcId]   = 0.0;
    distKm[srcId] = 0.0;

    // Min-heap: {travelTime, nodeId}
    using PQEntry = std::pair<double, std::string>;
    std::priority_queue<PQEntry, std::vector<PQEntry>, std::greater<PQEntry>> pq;
    pq.push(std::make_pair(0.0, srcId));

    while (!pq.empty()) {
        PQEntry top = pq.top(); pq.pop();
        double d = top.first;
        std::string u = top.second;

        if (d > dist[u]) continue; // stale entry

        if (u == dstId) break; // shortest path found

        auto it = adjList.find(u);
        if (it == adjList.end()) continue;

        for (const auto& edge : it->second) {
            double newDist = dist[u] + edge.weight;
            if (newDist < dist[edge.toNodeId]) {
                dist[edge.toNodeId]   = newDist;
                distKm[edge.toNodeId] = distKm[u] + edge.distanceKm;
                prev[edge.toNodeId]   = u;
                pq.push(std::make_pair(newDist, edge.toNodeId));
            }
        }
    }

    if (dist[dstId] == std::numeric_limits<double>::infinity()) {
        return result; // no path found
    }

    // Reconstruct path
    result.found          = true;
    result.totalWeight    = dist[dstId];
    result.totalDistanceKm = distKm[dstId];

    std::string cur = dstId;
    while (cur != srcId) {
        result.path.push_back(cur);
        auto it = prev.find(cur);
        if (it == prev.end()) { result.found = false; return result; }
        cur = it->second;
    }
    result.path.push_back(srcId);
    std::reverse(result.path.begin(), result.path.end());

    return result;
}

// ─── Haversine Distance ───────────────────────────────────────────────────────
double Graph::haversineDistance(double lat1, double lng1,
                                double lat2, double lng2) {
    const double R = 6371.0; // Earth radius km
    const double PI = 3.14159265358979323846;

    double dLat = (lat2 - lat1) * PI / 180.0;
    double dLng = (lng2 - lng1) * PI / 180.0;

    double a = std::sin(dLat/2) * std::sin(dLat/2)
             + std::cos(lat1 * PI / 180.0) * std::cos(lat2 * PI / 180.0)
             * std::sin(dLng/2) * std::sin(dLng/2);

    double c = 2 * std::atan2(std::sqrt(a), std::sqrt(1 - a));
    return R * c;
}

double Graph::estimateTravelTime(double distanceKm, double avgSpeedKmh) {
    return (distanceKm / avgSpeedKmh) * 60.0; // minutes
}

// ─── Accessors ────────────────────────────────────────────────────────────────
bool Graph::hasNode(const std::string& id) const {
    return nodes.find(id) != nodes.end();
}

const GraphNode& Graph::getNode(const std::string& id) const {
    auto it = nodes.find(id);
    if (it == nodes.end())
        throw std::runtime_error("Node not found: " + id);
    return it->second;
}

const std::vector<GraphEdge>& Graph::getEdges(const std::string& nodeId) const {
    static const std::vector<GraphEdge> empty;
    auto it = adjList.find(nodeId);
    if (it == adjList.end()) return empty;
    return it->second;
}

size_t Graph::edgeCount() const {
    size_t total = 0;
    for (const auto& kv : adjList) total += kv.second.size();
    return total;
}

void Graph::display() const {
    std::cout << "=== Pune Road Network Graph ===\n"
              << "Nodes: " << nodes.size()
              << " | Edges: " << edgeCount() << "\n\n";
    for (const auto& kv : adjList) {
        const auto& node = nodes.at(kv.first);
        std::cout << std::setw(6) << kv.first << " [" << node.name << "]\n";
        for (const auto& e : kv.second) {
            std::cout << "      -> " << std::setw(6) << e.toNodeId
                      << " (" << std::fixed << std::setprecision(1)
                      << e.weight << " min, " << e.distanceKm << " km)\n";
        }
    }
}

// ─── Simulated Pune Road Network ─────────────────────────────────────────────
// All positions, distances, and travel times are fictional estimates
// for academic demonstration purposes only.
void Graph::loadPuneNetwork() {
    // ── Nodes (location name, approx lat/lng) ──
    addNode("N01", "Shivajinagar",      18.5308, 73.8475);
    addNode("N02", "Deccan Gymkhana",   18.5167, 73.8407);
    addNode("N03", "Kothrud",           18.5074, 73.8077);
    addNode("N04", "Hadapsar",          18.5089, 73.9260);
    addNode("N05", "Baner",             18.5590, 73.7868);
    addNode("N06", "Pimpri",            18.6298, 73.7997);
    addNode("N07", "Aundh",             18.5589, 73.8077);
    addNode("N08", "Wakad",             18.5981, 73.7615);
    addNode("N09", "Viman Nagar",       18.5679, 73.9143);
    addNode("N10", "Koregaon Park",     18.5362, 73.8946);
    addNode("N11", "Magarpatta",        18.5100, 73.9280);
    addNode("N12", "Katraj",            18.4530, 73.8611);
    addNode("N13", "Warje",             18.4891, 73.7984);
    addNode("N14", "Hinjewadi",         18.5912, 73.7381);
    addNode("N15", "Yerawada",          18.5521, 73.8969);

    // Hospital nodes
    addNode("H01", "KEM Hospital",        18.5179, 73.8553);
    addNode("H02", "Sassoon Hospital",    18.5289, 73.8553);
    addNode("H03", "Ruby Hall Clinic",    18.5025, 73.9165);
    addNode("H04", "Jehangir Hospital",   18.5285, 73.8741);
    addNode("H05", "Deenanath Mangeshkar",18.5122, 73.8293);

    // ── Edges (from, to, travel_time_min, distance_km) ──
    // All bidirectional, times are rough estimates for a prototype
    addEdge("N01", "N02",  8.0, 3.5);   // Shivajinagar <-> Deccan
    addEdge("N01", "N10", 12.0, 5.2);   // Shivajinagar <-> Koregaon Park
    addEdge("N01", "H01",  5.0, 2.0);   // Shivajinagar <-> KEM
    addEdge("N01", "H02",  4.0, 1.5);   // Shivajinagar <-> Sassoon
    addEdge("N01", "N15", 10.0, 4.0);   // Shivajinagar <-> Yerawada
    addEdge("N02", "N03", 15.0, 6.0);   // Deccan <-> Kothrud
    addEdge("N02", "H01",  6.0, 2.5);   // Deccan <-> KEM
    addEdge("N02", "H05",  8.0, 3.2);   // Deccan <-> Deenanath
    addEdge("N03", "N13", 12.0, 5.0);   // Kothrud <-> Warje
    addEdge("N03", "N05", 18.0, 7.5);   // Kothrud <-> Baner
    addEdge("N03", "H05", 10.0, 4.0);   // Kothrud <-> Deenanath
    addEdge("N04", "N11",  6.0, 2.5);   // Hadapsar <-> Magarpatta
    addEdge("N04", "H03", 15.0, 6.0);   // Hadapsar <-> Ruby Hall
    addEdge("N04", "N10", 20.0, 8.0);   // Hadapsar <-> Koregaon Park
    addEdge("N05", "N07", 10.0, 4.2);   // Baner <-> Aundh
    addEdge("N05", "N14", 15.0, 6.5);   // Baner <-> Hinjewadi
    addEdge("N06", "N07", 12.0, 5.0);   // Pimpri <-> Aundh
    addEdge("N06", "N08", 10.0, 4.0);   // Pimpri <-> Wakad
    addEdge("N07", "N08", 12.0, 5.0);   // Aundh <-> Wakad
    addEdge("N07", "N01", 14.0, 5.8);   // Aundh <-> Shivajinagar
    addEdge("N08", "N14",  8.0, 3.5);   // Wakad <-> Hinjewadi
    addEdge("N09", "N10", 10.0, 4.0);   // Viman Nagar <-> Koregaon Park
    addEdge("N09", "N15",  8.0, 3.2);   // Viman Nagar <-> Yerawada
    addEdge("N10", "H04",  8.0, 3.0);   // Koregaon Park <-> Jehangir
    addEdge("N10", "N15",  6.0, 2.5);   // Koregaon Park <-> Yerawada
    addEdge("N11", "H03",  8.0, 3.2);   // Magarpatta <-> Ruby Hall
    addEdge("N12", "N02", 20.0, 8.0);   // Katraj <-> Deccan
    addEdge("N12", "N13", 12.0, 4.8);   // Katraj <-> Warje
    addEdge("N13", "N03", 12.0, 5.0);   // Warje <-> Kothrud
    addEdge("N15", "N01", 10.0, 4.0);   // Yerawada <-> Shivajinagar
    addEdge("N15", "H04",  8.0, 3.5);   // Yerawada <-> Jehangir

    // Hospital cross-links
    addEdge("H01", "H02",  3.0, 1.0);   // KEM <-> Sassoon
    addEdge("H02", "H04",  8.0, 3.2);   // Sassoon <-> Jehangir
    addEdge("H04", "H03", 18.0, 7.0);   // Jehangir <-> Ruby Hall
    addEdge("H05", "N02",  8.0, 3.2);   // Deenanath <-> Deccan
}
