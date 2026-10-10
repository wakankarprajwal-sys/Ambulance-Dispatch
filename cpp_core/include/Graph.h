/**
 * Graph.h — Adjacency-list weighted graph for Pune road network.
 *
 * DATA STRUCTURE: Graph (Adjacency List)
 *
 * WHY USED:
 *   Real road networks are graphs — intersections are nodes, roads are
 *   weighted edges (weight = estimated travel time in minutes).
 *   Dijkstra's algorithm on this graph gives the shortest/fastest
 *   path from any ambulance location to any patient location.
 *
 * OPERATIONS:
 *   addNode()    — O(1)
 *   addEdge()    — O(1)
 *   dijkstra()   — O((V+E) log V)  using a priority queue
 *   getPath()    — O(path length)
 *
 * PROJECT USAGE:
 *   DispatchService calls dijkstra(ambulanceNode, patientNode) for
 *   every available ambulance and picks the one with minimum travel time.
 */

#ifndef GRAPH_H
#define GRAPH_H

#include <string>
#include <vector>
#include <unordered_map>
#include <queue>
#include <limits>
#include <algorithm>
#include <iostream>

// ── Node ─────────────────────────────────────────────────────────────────────
struct GraphNode {
    std::string id;
    std::string name;
    double      latitude;
    double      longitude;

    GraphNode() = default;
    GraphNode(const std::string& id, const std::string& name,
              double lat, double lng)
        : id(id), name(name), latitude(lat), longitude(lng) {}
};

// ── Edge ─────────────────────────────────────────────────────────────────────
struct GraphEdge {
    std::string toNodeId;
    double      weight;      // travel time in minutes
    double      distanceKm;  // road distance in km

    GraphEdge(const std::string& to, double w, double dist)
        : toNodeId(to), weight(w), distanceKm(dist) {}
};

// ── Dijkstra Result ───────────────────────────────────────────────────────────
struct ShortestPathResult {
    bool        found;
    double      totalWeight;     // total travel time (minutes)
    double      totalDistanceKm; // total road distance (km)
    std::vector<std::string> path; // node IDs from source to destination

    ShortestPathResult() : found(false), totalWeight(0.0), totalDistanceKm(0.0) {}
};

// ── Graph ─────────────────────────────────────────────────────────────────────
class Graph {
private:
    // adjacency list: nodeId -> list of edges
    std::unordered_map<std::string, GraphNode>              nodes;
    std::unordered_map<std::string, std::vector<GraphEdge>> adjList;

public:
    Graph() = default;

    // Graph construction
    void addNode(const std::string& id, const std::string& name,
                 double lat, double lng);

    // Bidirectional edge by default (undirected road)
    void addEdge(const std::string& fromId, const std::string& toId,
                 double travelTimeMinutes, double distanceKm,
                 bool bidirectional = true);

    // Dijkstra's shortest-path algorithm
    // Returns shortest path (by travel time) from src to dst
    ShortestPathResult dijkstra(const std::string& srcId,
                                const std::string& dstId) const;

    // Haversine straight-line distance (fallback when nodes not in graph)
    static double haversineDistance(double lat1, double lng1,
                                    double lat2, double lng2);

    // Estimate travel time from straight-line distance (rough: 30 km/h avg)
    static double estimateTravelTime(double distanceKm, double avgSpeedKmh = 30.0);

    // Accessors
    bool                    hasNode(const std::string& id) const;
    const GraphNode&        getNode(const std::string& id) const;
    const std::vector<GraphEdge>& getEdges(const std::string& nodeId) const;
    size_t                  nodeCount() const { return nodes.size(); }
    size_t                  edgeCount() const;

    void display() const;
    void loadPuneNetwork(); // Loads the built-in simulated Pune road network
};

#endif // GRAPH_H
