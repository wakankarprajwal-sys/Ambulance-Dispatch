/**
 * dispatch_cli.cpp — CLI interface for backend integration.
 *
 * The FastAPI backend calls this executable via subprocess.
 * Input: JSON on stdin or command-line arguments
 * Output: JSON on stdout
 *
 * Commands:
 *   recommend   <emergency_id> <patient_lat> <patient_lng> <severity> <type>
 *   route       <from_node> <to_node>
 *   info        (print system info)
 *
 * All output is valid JSON for easy parsing by the Python backend.
 *
 * NOTE: This is a stateless CLI — each invocation re-seeds data.
 * The backend is the authoritative state store (SQLite).
 * The C++ engine is used for its routing and ranking algorithms only.
 */

#include "../include/EmergencyManagementSystem.h"
#include <iostream>
#include <string>
#include <sstream>
#include <iomanip>
#include <cmath>

// Simple JSON helpers (no external library dependency)
std::string jsonStr(const std::string& s) {
    std::string out = "\"";
    for (char c : s) {
        if      (c == '"')  out += "\\\"";
        else if (c == '\\') out += "\\\\";
        else if (c == '\n') out += "\\n";
        else                out += c;
    }
    return out + "\"";
}

std::string jsonBool(bool b) { return b ? "true" : "false"; }

std::string jsonDouble(double d, int prec = 2) {
    std::ostringstream oss;
    oss << std::fixed << std::setprecision(prec) << d;
    return oss.str();
}

int main(int argc, char* argv[]) {
    if (argc < 2) {
        std::cout << "{\"error\": \"Usage: dispatch_cli <command> [args]\", "
                     "\"commands\": [\"recommend\", \"route\", \"info\"]}\n";
        return 1;
    }

    std::string command = argv[1];

    EmergencyManagementSystem ems;
    // Redirect EMS log output to stderr so stdout stays clean JSON
    std::streambuf* coutBuf = std::cout.rdbuf();
    std::cout.rdbuf(std::cerr.rdbuf());
    ems.seedSampleData();
    std::cout.rdbuf(coutBuf);

    // ── RECOMMEND command ──────────────────────────────────────────────────────
    if (command == "recommend") {
        // Usage: recommend <lat> <lng> <severity> <emergency_type>
        if (argc < 6) {
            std::cout << "{\"error\": \"recommend requires: lat lng severity type\"}\n";
            return 1;
        }

        double lat       = std::stod(argv[2]);
        double lng       = std::stod(argv[3]);
        std::string sev  = argv[4]; // CRITICAL/HIGH/MEDIUM/LOW
        std::string type = argv[5]; // CARDIAC/ACCIDENT/etc.

        Patient p(999, "CLI Patient", lat, lng,
                  stringToEmergencyType(type), stringToSeverity(sev));
        std::string eid = ems.submitRequest(p, RequestSource::APP);

        // Redirect again for recommendation
        std::cout.rdbuf(std::cerr.rdbuf());
        DispatchRecommendation rec = ems.recommendAmbulance(eid);
        std::cout.rdbuf(coutBuf);

        // Build path JSON array
        std::string pathJson = "[";
        const auto& path = rec.route.getPathNodes();
        for (size_t i = 0; i < path.size(); ++i) {
            if (i) pathJson += ",";
            pathJson += jsonStr(path[i]);
        }
        pathJson += "]";

        std::cout << "{\n"
                  << "  \"found\": " << jsonBool(rec.found) << ",\n"
                  << "  \"ambulanceId\": " << jsonStr(rec.ambulanceId) << ",\n"
                  << "  \"driverId\": " << jsonStr(rec.driverId) << ",\n"
                  << "  \"etaMinutes\": " << jsonDouble(rec.estimatedArrivalMinutes) << ",\n"
                  << "  \"distanceKm\": " << jsonDouble(rec.distanceKm) << ",\n"
                  << "  \"reason\": " << jsonStr(rec.reason) << ",\n"
                  << "  \"routePath\": " << pathJson << ",\n"
                  << "  \"isSimulated\": true\n"
                  << "}\n";
        return 0;
    }

    // ── ROUTE command ──────────────────────────────────────────────────────────
    if (command == "route") {
        if (argc < 4) {
            std::cout << "{\"error\": \"route requires: from_node to_node\"}\n";
            return 1;
        }

        std::string from = argv[2];
        std::string to   = argv[3];

        const Graph& g = ems.getGraph();

        if (!g.hasNode(from) || !g.hasNode(to)) {
            std::cout << "{\"error\": \"Unknown node(s)\", "
                      << "\"from\": " << jsonStr(from) << ", "
                      << "\"to\": " << jsonStr(to) << "}\n";
            return 1;
        }

        ShortestPathResult sp = g.dijkstra(from, to);

        std::string pathJson = "[";
        for (size_t i = 0; i < sp.path.size(); ++i) {
            if (i) pathJson += ",";
            pathJson += jsonStr(sp.path[i]);
        }
        pathJson += "]";

        std::cout << "{\n"
                  << "  \"found\": " << jsonBool(sp.found) << ",\n"
                  << "  \"from\": " << jsonStr(from) << ",\n"
                  << "  \"to\": " << jsonStr(to) << ",\n"
                  << "  \"travelTimeMinutes\": " << jsonDouble(sp.totalWeight) << ",\n"
                  << "  \"distanceKm\": " << jsonDouble(sp.totalDistanceKm) << ",\n"
                  << "  \"path\": " << pathJson << ",\n"
                  << "  \"isSimulated\": true\n"
                  << "}\n";
        return 0;
    }

    // ── INFO command ───────────────────────────────────────────────────────────
    if (command == "info") {
        const Graph& g = ems.getGraph();
        std::cout << "{\n"
                  << "  \"system\": \"Smart Emergency Ambulance Management System\",\n"
                  << "  \"city\": \"Pune, Maharashtra, India\",\n"
                  << "  \"graphNodes\": " << g.nodeCount() << ",\n"
                  << "  \"graphEdges\": " << g.edgeCount() << ",\n"
                  << "  \"ambulances\": " << ems.getAllAmbulances().size() << ",\n"
                  << "  \"hospitals\": " << ems.getAllHospitals().size() << ",\n"
                  << "  \"isSimulated\": true,\n"
                  << "  \"disclaimer\": \"Academic prototype. Not a real emergency service.\"\n"
                  << "}\n";
        return 0;
    }

    std::cout << "{\"error\": \"Unknown command: " << command << "\"}\n";
    return 1;
}
