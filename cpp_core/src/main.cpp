/**
 * main.cpp — Interactive demonstration of the C++ dispatch engine.
 *
 * Demonstrates the full dispatch workflow including:
 *   - Priority queue ordering
 *   - Dijkstra shortest path
 *   - Hash table O(1) lookup
 *   - Linked list trip history
 *   - OOPS polymorphism
 */

#include "../include/EmergencyManagementSystem.h"
#include <iostream>
#include <string>

void printSeparator(const std::string& title = "") {
    std::cout << "\n" << std::string(60, '=') << "\n";
    if (!title.empty()) std::cout << "  " << title << "\n" << std::string(60, '-') << "\n";
}

void demo_dispatchWorkflow(EmergencyManagementSystem& ems) {
    printSeparator("DEMO: Full Dispatch Workflow");

    // Submit a cardiac emergency from Koregaon Park
    Patient p1(101, "Arjun Sharma",
               18.5362, 73.8946,
               EmergencyType::CARDIAC, Severity::CRITICAL,
               "9900001111", "Near Osho Ashram, Koregaon Park", true);

    std::cout << "\n--- Submitting CRITICAL cardiac emergency ---\n";
    std::string eid1 = ems.submitRequest(p1, RequestSource::APP);

    // Submit a medium-severity injury from Kothrud
    Patient p2(102, "Priya Mehta",
               18.5074, 73.8077,
               EmergencyType::INJURY, Severity::MEDIUM,
               "9900002222", "Near Kothrud Depot", false);

    std::cout << "\n--- Submitting MEDIUM injury emergency ---\n";
    std::string eid2 = ems.submitRequest(p2, RequestSource::APP);

    ems.printPendingQueue();

    // Get recommendation for critical case
    printSeparator("Dispatch Recommendation for " + eid1);
    DispatchRecommendation rec = ems.recommendAmbulance(eid1);

    if (rec.found) {
        std::cout << "Recommended:  " << rec.ambulanceId << "\n"
                  << "Driver:       " << rec.driverId    << "\n"
                  << "ETA:          " << rec.estimatedArrivalMinutes << " min\n"
                  << "Distance:     " << rec.distanceKm  << " km\n"
                  << "Reason:       " << rec.reason       << "\n";
        rec.route.display();
    } else {
        std::cout << "No ambulance available: " << rec.reason << "\n";
        return;
    }

    // Confirm assignment
    printSeparator("Confirming Assignment");
    bool ok = ems.confirmAssignment(eid1, rec.ambulanceId, "HSP-004");
    std::cout << "Assignment confirmed: " << (ok ? "YES" : "NO") << "\n";

    // Simulate trip progress

    ems.updateTripStatus(eid1, "EN_ROUTE",          "Dispatcher");
    ems.updateTripStatus(eid1, "PATIENT_PICKED_UP", "Driver");
    ems.updateTripStatus(eid1, "HOSPITAL_REACHED",  "Driver");
    ems.updateTripStatus(eid1, "COMPLETED",         "Driver");

    // Hash table lookup (O(1))
    printSeparator("Hash Table Lookup: " + eid1);
    EmergencyRequest* retrieved = ems.getRequest(eid1);
    if (retrieved) retrieved->display();

    ems.printSystemStats();
}

void demo_noAmbulanceAvailable(EmergencyManagementSystem& ems) {
    printSeparator("DEMO: No Ambulance Available");

    // Mark all ambulances unavailable
    for (Ambulance* a : ems.getAllAmbulances()) {
        if (a->isAvailable()) a->setStatus(AmbulanceStatus::MAINTENANCE);
    }

    Patient p3(103, "Test Patient", 18.5308, 73.8475,
               EmergencyType::ACCIDENT, Severity::HIGH, "9900003333");
    std::string eid = ems.submitRequest(p3, RequestSource::HELPLINE);

    DispatchRecommendation rec = ems.recommendAmbulance(eid);
    if (!rec.found) {
        std::cout << "System correctly reports: " << rec.reason << "\n";
    }

    // Restore one ambulance
    ems.getAllAmbulances()[0]->setStatus(AmbulanceStatus::AVAILABLE);
}

void demo_dijkstra(EmergencyManagementSystem& ems) {
    printSeparator("DEMO: Dijkstra Shortest Path");

    const Graph& g = ems.getGraph();
    std::cout << "Calculating shortest path: Pimpri (N06) -> Ruby Hall Clinic (H03)\n";

    ShortestPathResult result = g.dijkstra("N06", "H03");
    if (result.found) {
        std::cout << "Found! Travel time: " << result.totalWeight << " min\n"
                  << "Road distance: " << result.totalDistanceKm << " km\n"
                  << "Path: ";
        for (size_t i = 0; i < result.path.size(); ++i) {
            if (i) std::cout << " -> ";
            std::cout << result.path[i];
            if (g.hasNode(result.path[i]))
                std::cout << "(" << g.getNode(result.path[i]).name << ")";
        }
        std::cout << "\n[This is a SIMULATED route — not real road data]\n";
    }

    // Compare with haversine
    double straight = Graph::haversineDistance(18.6298, 73.7997, 18.5025, 73.9165);
    double estTime  = Graph::estimateTravelTime(straight);
    std::cout << "\nStraight-line distance: " << straight << " km\n"
              << "Straight-line ETA est:  " << estTime  << " min (at 30 km/h)\n"
              << "Graph route is more realistic (accounts for road topology)\n";
}

void demo_priorityQueue() {
    printSeparator("DEMO: Priority Queue Ordering");

    typedef std::pair<int,std::string> IntStrPair;
    PriorityQueue<IntStrPair> pq(
        [](const IntStrPair& a, const IntStrPair& b) {
            return a.first > b.first;
        });

    pq.push(std::make_pair(200000, std::string("MEDIUM injury (Kothrud)")));
    pq.push(std::make_pair(400000, std::string("CRITICAL cardiac (Shivajinagar)")));
    pq.push(std::make_pair(100000, std::string("LOW ankle pain (Hadapsar)")));
    pq.push(std::make_pair(300000, std::string("HIGH breathing difficulty (Baner)")));

    std::cout << "Dispatch order from Priority Queue:\n";
    int rank = 1;
    while (!pq.empty()) {
        IntStrPair entry = pq.top(); pq.pop();
        std::cout << "  " << rank++ << ". [" << entry.first << "] " << entry.second << "\n";
    }
}

void demo_hashTable() {
    printSeparator("DEMO: Hash Table O(1) Lookup");

    HashTable<std::string> ht;
    ht.insert("EMG-20241009-0001", "CRITICAL cardiac - Shivajinagar");
    ht.insert("EMG-20241009-0002", "HIGH accident - Hadapsar");
    ht.insert("EMG-20241009-0003", "MEDIUM injury - Kothrud");

    ht.printStats();

    std::cout << "Lookup EMG-20241009-0002: ";
    auto* val = ht.lookup("EMG-20241009-0002");
    std::cout << (val ? *val : "NOT FOUND") << "\n";

    std::cout << "Lookup EMG-20241009-9999: ";
    auto* miss = ht.lookup("EMG-20241009-9999");
    std::cout << (miss ? *miss : "NOT FOUND") << "\n";

    ht.remove("EMG-20241009-0001");
    std::cout << "After removing 0001, size=" << ht.size() << "\n";
}

void demo_linkedList() {
    printSeparator("DEMO: Linked List Trip History");

    LinkedList<std::string> history;
    history.pushBack("Trip TRP-000001: Shivajinagar -> KEM (12 min)");
    history.pushBack("Trip TRP-000002: Kothrud -> Deenanath (18 min)");
    history.pushBack("Trip TRP-000003: Hadapsar -> Ruby Hall (22 min)");

    std::cout << "Trip history (chronological):\n";
    history.forEach([](const std::string& s) { std::cout << "  " << s << "\n"; });

    std::cout << "Trip history (reverse — most recent first):\n";
    history.forEachReverse([](const std::string& s) { std::cout << "  " << s << "\n"; });

    std::cout << "List size: " << history.size() << "\n";
}

int main() {
    std::cout << "============================================================\n"
              << "  Smart Emergency Ambulance Management & Dispatch System\n"
              << "  C++ DS/OOPS Demonstration — Pune, Maharashtra\n"
              << "  [ACADEMIC PROTOTYPE — Not a real emergency service]\n"
              << "============================================================\n";

    EmergencyManagementSystem ems;
    ems.seedSampleData();

    // Run all demonstrations
    demo_priorityQueue();
    demo_hashTable();
    demo_linkedList();
    demo_dijkstra(ems);
    demo_dispatchWorkflow(ems);
    demo_noAmbulanceAvailable(ems);

    printSeparator("Final System State");
    ems.printAllAmbulances();
    ems.printSystemStats();

    std::cout << "\n=== All demos completed successfully ===\n";
    return 0;
}
