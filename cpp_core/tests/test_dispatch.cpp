/**
 * test_dispatch.cpp — Unit tests for the dispatch system.
 *
 * Tests cover:
 *   - Priority Queue ordering
 *   - Hash Table operations
 *   - Linked List operations
 *   - Dijkstra shortest path correctness
 *   - Emergency request submission and lookup
 *   - Dispatch recommendation
 *   - Assignment and status transitions
 *   - Cancellation
 *   - No-ambulance-available scenario
 *
 * Simple test framework — no external dependencies needed.
 */

#include "../include/EmergencyManagementSystem.h"
#include <iostream>
#include <cassert>
#include <string>
#include <stdexcept>

int testsPassed = 0;
int testsFailed = 0;

// ── Test helper macros ────────────────────────────────────────────────────────
#define TEST(name) \
    do { std::cout << "  TEST: " << (name) << " ... "; } while(0)

#define ASSERT_TRUE(cond) \
    do { \
        if (!(cond)) { \
            std::cout << "FAIL (line " << __LINE__ << ")\n"; \
            ++testsFailed; \
            return; \
        } \
    } while(0)

#define ASSERT_EQ(a, b) ASSERT_TRUE((a) == (b))

#define PASS() \
    do { std::cout << "PASS\n"; ++testsPassed; } while(0)

// ─── Test: Priority Queue ─────────────────────────────────────────────────────
void test_priorityQueue() {
    std::cout << "\n[Priority Queue Tests]\n";

    TEST("Higher priority item extracted first");
    PriorityQueue<int> pq([](const int& a, const int& b){ return a > b; });
    pq.push(10); pq.push(400); pq.push(200); pq.push(300);
    ASSERT_EQ(pq.top(), 400);
    pq.pop();
    ASSERT_EQ(pq.top(), 300);
    PASS();

    TEST("Empty queue throws on top()");
    PriorityQueue<int> pq2;
    bool threw = false;
    try { pq2.top(); } catch (...) { threw = true; }
    ASSERT_TRUE(threw);
    PASS();

    TEST("Size tracking correct");
    PriorityQueue<std::string> pq3;
    ASSERT_EQ(pq3.size(), 0u);
    pq3.push("a"); pq3.push("b");
    ASSERT_EQ(pq3.size(), 2u);
    pq3.pop();
    ASSERT_EQ(pq3.size(), 1u);
    PASS();

    TEST("Emergency comparator: CRITICAL before HIGH");
    PriorityQueue<int> pq4([](const int& a, const int& b){ return a > b; });
    pq4.push(300000); // HIGH
    pq4.push(400000); // CRITICAL
    pq4.push(200000); // MEDIUM
    ASSERT_EQ(pq4.top(), 400000);
    PASS();
}

// ─── Test: Hash Table ─────────────────────────────────────────────────────────
void test_hashTable() {
    std::cout << "\n[Hash Table Tests]\n";

    TEST("Insert and lookup");
    HashTable<std::string> ht;
    ht.insert("EMG-001", "cardiac emergency");
    auto* val = ht.lookup("EMG-001");
    ASSERT_TRUE(val != nullptr);
    ASSERT_EQ(*val, "cardiac emergency");
    PASS();

    TEST("Lookup missing key returns nullptr");
    auto* miss = ht.lookup("NOT-EXIST");
    ASSERT_TRUE(miss == nullptr);
    PASS();

    TEST("Remove decrements size");
    ht.insert("EMG-002", "injury");
    ASSERT_EQ(ht.size(), 2u);
    ht.remove("EMG-001");
    ASSERT_EQ(ht.size(), 1u);
    ASSERT_TRUE(ht.lookup("EMG-001") == nullptr);
    PASS();

    TEST("Contains check");
    ASSERT_TRUE(ht.contains("EMG-002"));
    ASSERT_TRUE(!ht.contains("EMG-001"));
    PASS();

    TEST("Rehash on high load");
    HashTable<int> ht2(4); // Small initial capacity to force rehash
    for (int i = 0; i < 20; ++i) {
        ht2.insert("key" + std::to_string(i), i);
    }
    ASSERT_EQ(ht2.size(), 20u);
    for (int i = 0; i < 20; ++i) {
        ASSERT_TRUE(ht2.lookup("key" + std::to_string(i)) != nullptr);
        ASSERT_EQ(*ht2.lookup("key" + std::to_string(i)), i);
    }
    PASS();

    TEST("Update (re-insert same key)");
    HashTable<std::string> ht3;
    ht3.insert("key1", "value1");
    ht3.insert("key1", "value2"); // update
    ASSERT_EQ(ht3.size(), 1u);
    ASSERT_EQ(*ht3.lookup("key1"), "value2");
    PASS();
}

// ─── Test: Linked List ────────────────────────────────────────────────────────
void test_linkedList() {
    std::cout << "\n[Linked List Tests]\n";

    TEST("pushBack and size");
    LinkedList<int> ll;
    ll.pushBack(1); ll.pushBack(2); ll.pushBack(3);
    ASSERT_EQ(ll.size(), 3u);
    ASSERT_EQ(ll.front(), 1);
    ASSERT_EQ(ll.back(), 3);
    PASS();

    TEST("pushFront");
    ll.pushFront(0);
    ASSERT_EQ(ll.front(), 0);
    ASSERT_EQ(ll.size(), 4u);
    PASS();

    TEST("popBack");
    ll.popBack();
    ASSERT_EQ(ll.back(), 2);
    PASS();

    TEST("find with predicate");
    auto* found = ll.find([](const int& v){ return v == 2; });
    ASSERT_TRUE(found != nullptr);
    ASSERT_EQ(*found, 2);
    PASS();

    TEST("remove with predicate");
    bool removed = ll.remove([](const int& v){ return v == 1; });
    ASSERT_TRUE(removed);
    ASSERT_EQ(ll.size(), 2u);
    PASS();

    TEST("empty throws on front()");
    LinkedList<int> empty;
    bool threw = false;
    try { empty.front(); } catch (...) { threw = true; }
    ASSERT_TRUE(threw);
    PASS();

    TEST("forEach traversal");
    LinkedList<int> ll2;
    ll2.pushBack(10); ll2.pushBack(20); ll2.pushBack(30);
    int sum = 0;
    ll2.forEach([&sum](const int& v){ sum += v; });
    ASSERT_EQ(sum, 60);
    PASS();

    TEST("Iterator-based range");
    int prod = 1;
    for (const auto& v : ll2) prod *= v;
    ASSERT_EQ(prod, 6000);
    PASS();
}

// ─── Test: Graph & Dijkstra ───────────────────────────────────────────────────
void test_graph() {
    std::cout << "\n[Graph & Dijkstra Tests]\n";

    TEST("Load Pune network and check node count");
    Graph g;
    g.loadPuneNetwork();
    ASSERT_TRUE(g.nodeCount() >= 20);
    PASS();

    TEST("Node lookup");
    ASSERT_TRUE(g.hasNode("N01"));
    ASSERT_TRUE(!g.hasNode("NONEXISTENT"));
    PASS();

    TEST("Dijkstra: adjacent nodes");
    auto res = g.dijkstra("N01", "N02");
    ASSERT_TRUE(res.found);
    ASSERT_TRUE(res.totalWeight > 0);
    ASSERT_TRUE(res.path.size() >= 2);
    ASSERT_EQ(res.path.front(), "N01");
    ASSERT_EQ(res.path.back(),  "N02");
    PASS();

    TEST("Dijkstra: multi-hop path");
    auto res2 = g.dijkstra("N06", "H03"); // Pimpri -> Ruby Hall
    ASSERT_TRUE(res2.found);
    ASSERT_TRUE(res2.path.size() > 2);
    PASS();

    TEST("Dijkstra: same node");
    auto res3 = g.dijkstra("N01", "N01");
    ASSERT_TRUE(res3.found);
    ASSERT_EQ(res3.path.size(), 1u);
    ASSERT_EQ(res3.totalWeight, 0.0);
    PASS();

    TEST("Haversine distance positive");
    double d = Graph::haversineDistance(18.5308, 73.8475, 18.5025, 73.9165);
    ASSERT_TRUE(d > 0.0);
    ASSERT_TRUE(d < 20.0); // Both in Pune — should be < 20km
    PASS();

    TEST("Travel time estimate > 0");
    double t = Graph::estimateTravelTime(10.0, 30.0);
    ASSERT_EQ(t, 20.0); // 10 km at 30 km/h = 20 min
    PASS();

    TEST("Dijkstra: known weighted triangle graph shortest path");
    Graph customGraph;
    customGraph.addNode("A", "Node A", 18.50, 73.80);
    customGraph.addNode("B", "Node B", 18.51, 73.81);
    customGraph.addNode("C", "Node C", 18.52, 73.82);
    // Path A -> B -> C = 5 + 3 = 8 min (8 km)
    // Direct edge A -> C = 15 min (15 km)
    customGraph.addEdge("A", "B", 5.0, 5.0, true);
    customGraph.addEdge("B", "C", 3.0, 3.0, true);
    customGraph.addEdge("A", "C", 15.0, 15.0, true);
    auto customRes = customGraph.dijkstra("A", "C");
    ASSERT_TRUE(customRes.found);
    ASSERT_EQ(customRes.totalWeight, 8.0);
    ASSERT_EQ(customRes.totalDistanceKm, 8.0);
    ASSERT_EQ(customRes.path.size(), 3u);
    ASSERT_EQ(customRes.path[0], "A");
    ASSERT_EQ(customRes.path[1], "B");
    ASSERT_EQ(customRes.path[2], "C");
    PASS();

    TEST("Dijkstra: disconnected / unreachable destination handling");
    customGraph.addNode("ISOLATED", "Isolated Node", 18.60, 73.90);
    auto unreachRes = customGraph.dijkstra("A", "ISOLATED");
    ASSERT_TRUE(!unreachRes.found);
    ASSERT_TRUE(unreachRes.path.empty());
    PASS();
}

// ─── Test: EMS Dispatch Workflow ──────────────────────────────────────────────
void test_emsWorkflow() {
    std::cout << "\n[EMS Dispatch Workflow Tests]\n";

    EmergencyManagementSystem ems;
    // Suppress EMS log output
    std::streambuf* cerr_buf = std::cerr.rdbuf();
    std::cerr.rdbuf(std::cout.rdbuf());
    ems.seedSampleData();
    std::cerr.rdbuf(cerr_buf);

    TEST("Submit request returns non-empty ID");
    Patient p(1, "Test Patient", 18.5308, 73.8475,
              EmergencyType::CARDIAC, Severity::CRITICAL, "9900000001");
    std::string eid = ems.submitRequest(p, RequestSource::APP);
    ASSERT_TRUE(!eid.empty());
    ASSERT_TRUE(eid.find("EMG-") == 0);
    PASS();

    TEST("Request retrievable by ID (Hash Table lookup)");
    EmergencyRequest* req = ems.getRequest(eid);
    ASSERT_TRUE(req != nullptr);
    ASSERT_EQ(req->getEmergencyId(), eid);
    ASSERT_EQ(req->getPatient().getSeverity(), Severity::CRITICAL);
    PASS();

    TEST("Recommendation found for valid request");
    DispatchRecommendation rec = ems.recommendAmbulance(eid);
    ASSERT_TRUE(rec.found);
    ASSERT_TRUE(!rec.ambulanceId.empty());
    ASSERT_TRUE(rec.estimatedArrivalMinutes >= 0); // 0 = ambulance already at location
    PASS();

    TEST("Confirm assignment succeeds");
    bool ok = ems.confirmAssignment(eid, rec.ambulanceId, "HSP-001");
    ASSERT_TRUE(ok);
    PASS();

    TEST("Request status is ASSIGNED after confirmation");
    EmergencyRequest* req2 = ems.getRequest(eid);
    ASSERT_EQ(req2->getStatus(), RequestStatus::ASSIGNED);
    PASS();

    TEST("Assigned ambulance is no longer available");
    bool stillAvail = false;
    for (Ambulance* a : ems.getAvailableAmbulances()) {
        if (a->getAmbulanceId() == rec.ambulanceId) { stillAvail = true; break; }
    }
    ASSERT_TRUE(!stillAvail);
    PASS();

    TEST("Status transitions work");
    ASSERT_TRUE(ems.updateTripStatus(eid, "EN_ROUTE",          "driver"));
    ASSERT_TRUE(ems.updateTripStatus(eid, "PATIENT_PICKED_UP", "driver"));
    ASSERT_TRUE(ems.updateTripStatus(eid, "HOSPITAL_REACHED",  "driver"));
    ASSERT_TRUE(ems.updateTripStatus(eid, "COMPLETED",         "driver"));
    EmergencyRequest* req3 = ems.getRequest(eid);
    ASSERT_EQ(req3->getStatus(), RequestStatus::COMPLETED);
    PASS();

    TEST("Completed ambulance is available again");
    bool backAvail = false;
    for (Ambulance* a : ems.getAvailableAmbulances()) {
        if (a->getAmbulanceId() == rec.ambulanceId) { backAvail = true; break; }
    }
    ASSERT_TRUE(backAvail);
    PASS();

    TEST("Cannot assign unavailable ambulance");
    // Find the maintenance ambulance
    std::string maintAmb = "";
    for (Ambulance* a : ems.getAllAmbulances()) {
        if (a->getStatus() == AmbulanceStatus::MAINTENANCE) {
            maintAmb = a->getAmbulanceId(); break;
        }
    }
    if (!maintAmb.empty()) {
        Patient p2(2, "Test2", 18.5308, 73.8475,
                   EmergencyType::ACCIDENT, Severity::HIGH);
        std::string eid2 = ems.submitRequest(p2, RequestSource::APP);
        bool badAssign = ems.confirmAssignment(eid2, maintAmb);
        ASSERT_TRUE(!badAssign);
        PASS();
    } else {
        std::cout << "SKIP (no maintenance ambulance in seed data)\n";
    }

    TEST("No ambulance available scenario");
    for (Ambulance* a : ems.getAllAmbulances()) {
        a->setStatus(AmbulanceStatus::MAINTENANCE);
    }
    Patient p3(3, "Test3", 18.5308, 73.8475,
               EmergencyType::INJURY, Severity::MEDIUM);
    std::string eid3 = ems.submitRequest(p3, RequestSource::HELPLINE);
    DispatchRecommendation rec2 = ems.recommendAmbulance(eid3);
    ASSERT_TRUE(!rec2.found);
    PASS();

    TEST("Cancel request");
    // Restore one ambulance for cancel test
    ems.getAllAmbulances()[0]->setStatus(AmbulanceStatus::AVAILABLE);
    Patient p4(4, "Cancel Test", 18.5308, 73.8475,
               EmergencyType::OTHER, Severity::LOW);
    std::string eid4 = ems.submitRequest(p4, RequestSource::APP);
    bool cancelled = ems.cancelRequest(eid4, "Patient no longer needs help", "dispatcher");
    ASSERT_TRUE(cancelled);
    EmergencyRequest* req4 = ems.getRequest(eid4);
    ASSERT_EQ(req4->getStatus(), RequestStatus::CANCELLED);
    PASS();
}

// ─── Test: Priority ordering with severity ────────────────────────────────────
void test_priorityOrdering() {
    std::cout << "\n[Priority Ordering Tests]\n";

    EmergencyManagementSystem ems;
    std::streambuf* cerr_buf = std::cerr.rdbuf();
    std::cerr.rdbuf(std::cout.rdbuf());
    ems.seedSampleData();
    std::cerr.rdbuf(cerr_buf);

    // Submit in reverse severity order
    Patient pLow(10, "Low",  18.5308, 73.8475, EmergencyType::OTHER,   Severity::LOW);
    Patient pMed(11, "Med",  18.5308, 73.8475, EmergencyType::INJURY,  Severity::MEDIUM);
    Patient pHigh(12, "High",18.5308, 73.8475, EmergencyType::ACCIDENT,Severity::HIGH);
    Patient pCrit(13, "Crit",18.5308, 73.8475, EmergencyType::CARDIAC, Severity::CRITICAL);

    TEST("CRITICAL request has highest priority score");
    EmergencyRequest reqLow  ("E-LOW",  pLow,  RequestSource::APP);
    EmergencyRequest reqMed  ("E-MED",  pMed,  RequestSource::APP);
    EmergencyRequest reqHigh ("E-HIGH", pHigh, RequestSource::APP);
    EmergencyRequest reqCrit ("E-CRIT", pCrit, RequestSource::APP);

    ASSERT_TRUE(reqCrit.getPriority() > reqHigh.getPriority());
    ASSERT_TRUE(reqHigh.getPriority() > reqMed.getPriority());
    ASSERT_TRUE(reqMed.getPriority()  > reqLow.getPriority());
    PASS();
}

// ─── Main ─────────────────────────────────────────────────────────────────────
int main() {
    std::cout << "============================================================\n"
              << "  C++ Dispatch Engine Unit Tests\n"
              << "============================================================\n";

    test_priorityQueue();
    test_hashTable();
    test_linkedList();
    test_graph();
    test_emsWorkflow();
    test_priorityOrdering();

    std::cout << "\n============================================================\n"
              << "  Results: " << testsPassed << " PASSED, "
              << testsFailed << " FAILED\n"
              << "============================================================\n";

    return (testsFailed == 0) ? 0 : 1;
}
