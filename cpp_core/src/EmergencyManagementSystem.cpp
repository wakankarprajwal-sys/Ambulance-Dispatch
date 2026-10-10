#include "../include/EmergencyManagementSystem.h"

#include <iostream>
#include <sstream>
#include <iomanip>
#include <algorithm>
#include <stdexcept>
#include <ctime>
#include <cmath>

// ─── Constructor ──────────────────────────────────────────────────────────────
EmergencyManagementSystem::EmergencyManagementSystem()
    : requestCounter(0), tripCounter(0),
      emergencyQueue([](EmergencyRequest* a, EmergencyRequest* b) {
          return a->getPriority() > b->getPriority();
      }),
      requestIndex(256),
      ambulanceIndex(64) {
    loadPuneNetwork();
}

// ─── ID Generation ────────────────────────────────────────────────────────────
std::string EmergencyManagementSystem::generateEmergencyId() {
    std::time_t now = std::time(nullptr);
    std::tm* lt = std::localtime(&now);
    std::ostringstream oss;
    oss << "EMG-"
        << (1900 + lt->tm_year)
        << std::setw(2) << std::setfill('0') << (lt->tm_mon + 1)
        << std::setw(2) << std::setfill('0') << lt->tm_mday
        << "-"
        << std::setw(4) << std::setfill('0') << (++requestCounter);
    return oss.str();
}

std::string EmergencyManagementSystem::generateTripId() {
    std::ostringstream oss;
    oss << "TRP-" << std::setw(6) << std::setfill('0') << (++tripCounter);
    return oss.str();
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
Ambulance* EmergencyManagementSystem::findAmbulanceById(const std::string& id) {
    Ambulance** ptr = ambulanceIndex.lookup(id);
    return ptr ? *ptr : nullptr;
}

Driver* EmergencyManagementSystem::findDriverById(const std::string& id) {
    for (auto& d : drivers) {
        if (std::to_string(d->getId()) == id) return d.get();
    }
    return nullptr;
}

Hospital* EmergencyManagementSystem::findHospitalById(const std::string& id) {
    for (auto& h : hospitals) {
        if (h->getHospitalId() == id) return h.get();
    }
    return nullptr;
}

// ─── Submit Request ───────────────────────────────────────────────────────────
std::string EmergencyManagementSystem::submitRequest(const Patient& patient,
                                                      RequestSource source) {
    std::string eid = generateEmergencyId();

    auto req = std::make_unique<EmergencyRequest>(eid, patient, source);
    req->setStatus(RequestStatus::AWAITING_DISPATCH);

    EmergencyRequest* rawPtr = req.get();
    allRequests.push_back(std::move(req));

    // Add to Priority Queue (DS: O(log n))
    emergencyQueue.push(rawPtr);

    // Index by ID (DS: Hash Table O(1))
    requestIndex.insert(eid, rawPtr);

    std::cout << "[EMS] New request submitted: " << eid
              << " | Severity: " << severityToString(patient.getSeverity())
              << " | Type: " << emergencyTypeToString(patient.getEmergencyType())
              << "\n";

    return eid;
}

EmergencyRequest* EmergencyManagementSystem::getRequest(const std::string& eid) {
    EmergencyRequest** ptr = requestIndex.lookup(eid);
    return ptr ? *ptr : nullptr;
}

// ─── DISPATCH ALGORITHM ───────────────────────────────────────────────────────
// Steps 1-6: Find and rank available ambulances for a request.
//
// Algorithm:
//   1. Fetch the emergency request.
//   2. Determine patient location (lat/lng → nearest graph node).
//   3. Collect all AVAILABLE ambulances.
//   4. Filter: ambulance must have a driver assigned AND be able to handle
//      the emergency type.
//   5. For each candidate, run Dijkstra from ambulance node to patient node.
//      Fallback: haversine distance estimate if node not in graph.
//   6. Sort candidates by estimated arrival time (ascending).
//   7. Return the best candidate as a DispatchRecommendation.
DispatchRecommendation EmergencyManagementSystem::recommendAmbulance(
        const std::string& emergencyId) {

    DispatchRecommendation rec;

    EmergencyRequest* req = getRequest(emergencyId);
    if (!req) {
        rec.reason = "Emergency request not found: " + emergencyId;
        return rec;
    }

    if (req->getStatus() == RequestStatus::CANCELLED ||
        req->getStatus() == RequestStatus::COMPLETED) {
        rec.reason = "Request is already " +
                     requestStatusToString(req->getStatus());
        return rec;
    }

    const Patient& patient = req->getPatient();
    std::string patientNode = "N01"; // Default: Shivajinagar

    // ── Step 2: Find nearest graph node to patient ──────────────────────────
    double minDist = std::numeric_limits<double>::max();
    for (size_t i = 0; i < roadNetwork.nodeCount(); ++i) {
        // We iterate by checking known node IDs
        // (a production system would use a spatial index)
    }
    // Try to find the closest node using haversine
    // We store node IDs in a map so iterate via the graph's display
    // Simplified: use a predefined lookup based on lat/lng proximity
    const std::vector<std::string> nodeIds = {
        "N01","N02","N03","N04","N05","N06","N07","N08","N09","N10",
        "N11","N12","N13","N14","N15","H01","H02","H03","H04","H05"
    };
    for (const auto& nid : nodeIds) {
        if (!roadNetwork.hasNode(nid)) continue;
        const GraphNode& n = roadNetwork.getNode(nid);
        double d = Graph::haversineDistance(patient.getLatitude(), patient.getLongitude(),
                                            n.latitude, n.longitude);
        if (d < minDist) { minDist = d; patientNode = nid; }
    }

    // ── Step 3: Collect available ambulances ─────────────────────────────────
    struct Candidate {
        Ambulance*  ambulance;
        Driver*     driver;
        Route       route;
        double      eta;   // estimated travel time minutes
        double      distKm;
    };
    std::vector<Candidate> candidates;

    std::string emergencyTypeStr = emergencyTypeToString(patient.getEmergencyType());

    for (auto& ambPtr : ambulances) {
        Ambulance* amb = ambPtr.get();
        if (!amb->isAvailable()) continue;
        if (amb->getDriverId().empty()) continue;

        // ── Step 4: Filter by capability ──────────────────────────────────────
        if (!amb->canHandle(emergencyTypeStr)) continue;

        // Find the driver
        Driver* drv = findDriverById(amb->getDriverId());
        if (!drv || !drv->isAvailable()) continue;

        // ── Step 5: Dijkstra routing ──────────────────────────────────────────
        std::string ambNode = amb->getCurrentNodeId();
        double eta = 0.0;
        double distKm = 0.0;
        Route  route;

        if (!ambNode.empty() && roadNetwork.hasNode(ambNode) &&
            roadNetwork.hasNode(patientNode)) {

            ShortestPathResult sp = roadNetwork.dijkstra(ambNode, patientNode);
            if (sp.found) {
                eta     = sp.totalWeight;
                distKm  = sp.totalDistanceKm;
                route   = Route("R-" + amb->getAmbulanceId(),
                                ambNode, patientNode,
                                sp.path, distKm, eta);
            } else {
                // Fallback: haversine
                distKm = Graph::haversineDistance(
                    amb->getCurrentLat(), amb->getCurrentLng(),
                    patient.getLatitude(), patient.getLongitude());
                eta    = Graph::estimateTravelTime(distKm);
                route  = Route("R-" + amb->getAmbulanceId(),
                               ambNode, patientNode,
                               {ambNode, patientNode}, distKm, eta);
            }
        } else {
            // Fallback: straight-line
            distKm = Graph::haversineDistance(
                amb->getCurrentLat(), amb->getCurrentLng(),
                patient.getLatitude(), patient.getLongitude());
            eta    = Graph::estimateTravelTime(distKm);
        }

        candidates.push_back({amb, drv, route, eta, distKm});
    }

    if (candidates.empty()) {
        rec.reason = "No available ambulances at this time.";
        rec.found  = false;
        return rec;
    }

    // ── Step 6: Sort by ETA (ascending) — DS: std::sort O(n log n) ─────────
    std::sort(candidates.begin(), candidates.end(),
              [](const Candidate& a, const Candidate& b) {
                  return a.eta < b.eta;
              });

    // Best candidate
    const Candidate& best = candidates[0];
    rec.ambulanceId             = best.ambulance->getAmbulanceId();
    rec.driverId                = std::to_string(best.driver->getId());
    rec.route                   = best.route;
    rec.estimatedArrivalMinutes = best.eta;
    rec.distanceKm              = best.distKm;
    rec.found                   = true;
    rec.reason = "Nearest available " +
                 ambulanceTypeToString(best.ambulance->getType()) +
                 " ambulance. ETA: " +
                 std::to_string(static_cast<int>(best.eta)) + " min, " +
                 std::to_string(static_cast<int>(best.distKm * 10) / 10.0).substr(0, 4) +
                 " km.";

    std::cout << "[EMS] Recommendation for " << emergencyId << ": "
              << rec.ambulanceId << " (ETA " << rec.estimatedArrivalMinutes << " min)\n";

    return rec;
}

// ─── Confirm Assignment (Steps 7-10) ─────────────────────────────────────────
bool EmergencyManagementSystem::confirmAssignment(const std::string& emergencyId,
                                                   const std::string& ambulanceId,
                                                   const std::string& hospitalId) {
    EmergencyRequest* req = getRequest(emergencyId);
    if (!req) {
        std::cerr << "[EMS] Request not found: " << emergencyId << "\n";
        return false;
    }

    Ambulance* amb = findAmbulanceById(ambulanceId);
    if (!amb) {
        std::cerr << "[EMS] Ambulance not found: " << ambulanceId << "\n";
        return false;
    }

    // ── Step 8: Atomic assignment — check availability again ──────────────────
    if (!amb->isAvailable()) {
        std::cerr << "[EMS] Ambulance " << ambulanceId << " is not available!\n";
        return false;
    }

    Driver* drv = findDriverById(amb->getDriverId());
    if (!drv || !drv->isAvailable()) {
        std::cerr << "[EMS] Driver not available for " << ambulanceId << "\n";
        return false;
    }

    // ── Step 9: Mark ambulance ASSIGNED ───────────────────────────────────────
    amb->setStatus(AmbulanceStatus::ASSIGNED);
    drv->setStatus(DriverStatus::ON_DUTY);

    // ── Step 10: Update request record ───────────────────────────────────────
    req->assign(ambulanceId, std::to_string(drv->getId()));
    if (!hospitalId.empty()) req->setHospital(hospitalId);

    // Create trip record
    std::string tripId = generateTripId();
    auto trip = std::make_unique<Trip>(tripId, emergencyId, ambulanceId,
                                       std::to_string(drv->getId()));
    if (!hospitalId.empty()) trip->setHospital(hospitalId);
    trip->markDispatched();
    allTrips.push_back(std::move(trip));

    std::cout << "[EMS] Assigned " << ambulanceId << " to " << emergencyId
              << " (Trip: " << tripId << ")\n";
    return true;
}

// ─── Reassign ─────────────────────────────────────────────────────────────────
bool EmergencyManagementSystem::reassignRequest(const std::string& emergencyId,
                                                 const std::string& newAmbulanceId,
                                                 const std::string& reason) {
    EmergencyRequest* req = getRequest(emergencyId);
    if (!req) return false;

    // Free current ambulance
    std::string oldAmbId = req->getAssignedAmbulanceId();
    if (!oldAmbId.empty()) {
        Ambulance* oldAmb = findAmbulanceById(oldAmbId);
        if (oldAmb) oldAmb->setStatus(AmbulanceStatus::AVAILABLE);
        Driver* oldDrv = findDriverById(req->getAssignedDriverId());
        if (oldDrv) oldDrv->setStatus(DriverStatus::AVAILABLE);
    }

    // Reset request to pending
    req->setStatus(RequestStatus::AWAITING_DISPATCH);

    // Assign new ambulance
    return confirmAssignment(emergencyId, newAmbulanceId);
}

// ─── Cancel ──────────────────────────────────────────────────────────────────
bool EmergencyManagementSystem::cancelRequest(const std::string& emergencyId,
                                               const std::string& reason,
                                               const std::string& cancelledBy) {
    EmergencyRequest* req = getRequest(emergencyId);
    if (!req) return false;

    // Free ambulance if assigned
    std::string ambId = req->getAssignedAmbulanceId();
    if (!ambId.empty()) {
        Ambulance* amb = findAmbulanceById(ambId);
        if (amb) amb->setStatus(AmbulanceStatus::AVAILABLE);
        Driver* drv = findDriverById(req->getAssignedDriverId());
        if (drv) drv->setStatus(DriverStatus::AVAILABLE);
    }

    req->cancel(reason);
    std::cout << "[EMS] Cancelled " << emergencyId << " by " << cancelledBy
              << ": " << reason << "\n";
    return true;
}

// ─── Status Update ────────────────────────────────────────────────────────────
bool EmergencyManagementSystem::updateTripStatus(const std::string& emergencyId,
                                                  const std::string& newStatus,
                                                  const std::string& updatedBy) {
    EmergencyRequest* req = getRequest(emergencyId);
    if (!req) return false;

    // Find matching trip
    Trip* trip = nullptr;
    for (auto& t : allTrips) {
        if (t->getEmergencyId() == emergencyId) { trip = t.get(); break; }
    }

    if (newStatus == "EN_ROUTE") {
        req->setStatus(RequestStatus::EN_ROUTE);
        if (trip) trip->markDispatched();
        Ambulance* amb = findAmbulanceById(req->getAssignedAmbulanceId());
        if (amb) amb->setStatus(AmbulanceStatus::EN_ROUTE);
    } else if (newStatus == "PATIENT_PICKED_UP") {
        req->setStatus(RequestStatus::PATIENT_PICKED_UP);
        if (trip) trip->markPatientPickedUp();
        Ambulance* amb = findAmbulanceById(req->getAssignedAmbulanceId());
        if (amb) amb->setStatus(AmbulanceStatus::TRANSPORTING);
    } else if (newStatus == "HOSPITAL_REACHED") {
        req->setStatus(RequestStatus::HOSPITAL_REACHED);
        if (trip) trip->markHospitalReached();
    } else if (newStatus == "COMPLETED") {
        req->setStatus(RequestStatus::COMPLETED);
        if (trip) {
            trip->markCompleted();
            tripHistory.pushBack(trip); // Add to completed trip history (Linked List)
        }
        // Free ambulance and driver
        Ambulance* amb = findAmbulanceById(req->getAssignedAmbulanceId());
        if (amb) { amb->setStatus(AmbulanceStatus::AVAILABLE); }
        Driver* drv = findDriverById(req->getAssignedDriverId());
        if (drv) { drv->setStatus(DriverStatus::AVAILABLE); drv->incrementTrips(); }
    } else {
        std::cerr << "[EMS] Unknown status: " << newStatus << "\n";
        return false;
    }

    std::cout << "[EMS] " << emergencyId << " status -> " << newStatus
              << " (by " << updatedBy << ")\n";
    return true;
}

// ─── Queries ──────────────────────────────────────────────────────────────────
std::vector<EmergencyRequest*> EmergencyManagementSystem::getPendingRequests() const {
    std::vector<EmergencyRequest*> result;
    for (const auto& r : allRequests) {
        if (r->getStatus() == RequestStatus::PENDING ||
            r->getStatus() == RequestStatus::AWAITING_DISPATCH)
            result.push_back(r.get());
    }
    return result;
}

std::vector<EmergencyRequest*> EmergencyManagementSystem::getActiveRequests() const {
    std::vector<EmergencyRequest*> result;
    for (const auto& r : allRequests) {
        auto s = r->getStatus();
        if (s != RequestStatus::COMPLETED && s != RequestStatus::CANCELLED)
            result.push_back(r.get());
    }
    return result;
}

std::vector<Ambulance*> EmergencyManagementSystem::getAvailableAmbulances() const {
    std::vector<Ambulance*> result;
    for (const auto& a : ambulances) {
        if (a->isAvailable()) result.push_back(a.get());
    }
    return result;
}

std::vector<Ambulance*> EmergencyManagementSystem::getAllAmbulances() const {
    std::vector<Ambulance*> result;
    for (const auto& a : ambulances) result.push_back(a.get());
    return result;
}

std::vector<Driver*> EmergencyManagementSystem::getAllDrivers() const {
    std::vector<Driver*> result;
    for (const auto& d : drivers) result.push_back(d.get());
    return result;
}

std::vector<Hospital*> EmergencyManagementSystem::getAllHospitals() const {
    std::vector<Hospital*> result;
    for (const auto& h : hospitals) result.push_back(h.get());
    return result;
}

std::vector<Trip*> EmergencyManagementSystem::getCompletedTrips() const {
    std::vector<Trip*> result;
    tripHistory.forEach([&result](Trip* t) { result.push_back(t); });
    return result;
}

// ─── Routing ──────────────────────────────────────────────────────────────────
Route EmergencyManagementSystem::calculateRoute(const std::string& fromNodeId,
                                                 const std::string& toNodeId) {
    if (!roadNetwork.hasNode(fromNodeId) || !roadNetwork.hasNode(toNodeId)) {
        return Route(); // Empty route
    }
    ShortestPathResult sp = roadNetwork.dijkstra(fromNodeId, toNodeId);
    if (sp.found) {
        return Route("ROUTE-" + fromNodeId + "-" + toNodeId,
                     fromNodeId, toNodeId,
                     sp.path, sp.totalDistanceKm, sp.totalWeight);
    }
    return Route();
}

// ─── Print Helpers ────────────────────────────────────────────────────────────
void EmergencyManagementSystem::printSystemStats() const {
    std::cout << "\n========== SYSTEM STATS ==========\n"
              << "Total Requests:     " << allRequests.size()  << "\n"
              << "Pending Requests:   " << getPendingRequests().size() << "\n"
              << "Active Requests:    " << getActiveRequests().size()  << "\n"
              << "Total Ambulances:   " << ambulances.size()   << "\n"
              << "Available:          " << getAvailableAmbulances().size() << "\n"
              << "Total Trips:        " << allTrips.size()     << "\n"
              << "Completed Trips:    " << getCompletedTrips().size()   << "\n"
              << "Hospitals:          " << hospitals.size()    << "\n"
              << "==================================\n\n";
}

void EmergencyManagementSystem::printPendingQueue() const {
    auto pending = getPendingRequests();
    std::cout << "\n=== Pending Request Queue ("
              << pending.size() << " requests) ===\n";
    for (auto* r : pending) {
        std::cout << "  [Priority " << r->getPriority() << "] "
                  << r->getEmergencyId() << " "
                  << severityToString(r->getPatient().getSeverity())
                  << " " << emergencyTypeToString(r->getPatient().getEmergencyType())
                  << " (waited " << r->getWaitingSeconds() << "s)\n";
    }
}

void EmergencyManagementSystem::printAllAmbulances() const {
    std::cout << "\n=== Ambulances (" << ambulances.size() << ") ===\n";
    for (const auto& a : ambulances) a->display();
}

// ─── Seed Sample Data ─────────────────────────────────────────────────────────
void EmergencyManagementSystem::loadPuneNetwork() {
    roadNetwork.loadPuneNetwork();
    std::cout << "[EMS] Pune road network loaded: "
              << roadNetwork.nodeCount() << " nodes, "
              << roadNetwork.edgeCount() << " edges\n";
}

void EmergencyManagementSystem::seedSampleData() {
    // ── Drivers ────────────────────────────────────────────────────────────────
    auto d1 = std::make_unique<Driver>(1, "Rahul Patil",    "MH12-DRV-001", "9876543201");
    auto d2 = std::make_unique<Driver>(2, "Suresh Jadhav",  "MH12-DRV-002", "9876543202");
    auto d3 = std::make_unique<Driver>(3, "Vijay Kulkarni", "MH12-DRV-003", "9876543203");
    auto d4 = std::make_unique<Driver>(4, "Ganesh Shinde",  "MH12-DRV-004", "9876543204");
    auto d5 = std::make_unique<Driver>(5, "Anil Pawar",     "MH12-DRV-005", "9876543205");
    auto d6 = std::make_unique<Driver>(6, "Manoj Desai",    "MH12-DRV-006", "9876543206");

    d1->assignAmbulance("AMB-001"); d1->updateLocation(18.5308, 73.8475);
    d2->assignAmbulance("AMB-002"); d2->updateLocation(18.5074, 73.8077);
    d3->assignAmbulance("AMB-003"); d3->updateLocation(18.5089, 73.9260);
    d4->assignAmbulance("AMB-004"); d4->updateLocation(18.5590, 73.7868);
    d5->assignAmbulance("AMB-005"); d5->updateLocation(18.6298, 73.7997);
    d6->assignAmbulance("AMB-006"); d6->setStatus(DriverStatus::OFF_DUTY);

    drivers.push_back(std::move(d1)); drivers.push_back(std::move(d2));
    drivers.push_back(std::move(d3)); drivers.push_back(std::move(d4));
    drivers.push_back(std::move(d5)); drivers.push_back(std::move(d6));

    // ── Ambulances ─────────────────────────────────────────────────────────────
    auto a1 = std::make_unique<AdvancedLifeSupport>("AMB-001", "MH12-AB-1001",
                                                     18.5308, 73.8475, "N01");
    auto a2 = std::make_unique<BasicLifeSupport>   ("AMB-002", "MH12-AB-1002",
                                                     18.5074, 73.8077, "N03");
    auto a3 = std::make_unique<AdvancedLifeSupport>("AMB-003", "MH12-AB-1003",
                                                     18.5089, 73.9260, "N04");
    auto a4 = std::make_unique<MobileICU>          ("AMB-004", "MH12-AB-1004",
                                                     18.5590, 73.7868, "N05");
    auto a5 = std::make_unique<BasicLifeSupport>   ("AMB-005", "MH12-AB-1005",
                                                     18.6298, 73.7997, "N06");
    auto a6 = std::make_unique<AdvancedLifeSupport>("AMB-006", "MH12-AB-1006",
                                                     18.5362, 73.8946, "N10");

    a1->assignDriver("1"); a2->assignDriver("2"); a3->assignDriver("3");
    a4->assignDriver("4"); a5->assignDriver("5");
    a6->assignDriver("6");
    a6->setStatus(AmbulanceStatus::MAINTENANCE); // Unavailable

    ambulanceIndex.insert("AMB-001", a1.get()); ambulances.push_back(std::move(a1));
    ambulanceIndex.insert("AMB-002", a2.get()); ambulances.push_back(std::move(a2));
    ambulanceIndex.insert("AMB-003", a3.get()); ambulances.push_back(std::move(a3));
    ambulanceIndex.insert("AMB-004", a4.get()); ambulances.push_back(std::move(a4));
    ambulanceIndex.insert("AMB-005", a5.get()); ambulances.push_back(std::move(a5));
    ambulanceIndex.insert("AMB-006", a6.get()); ambulances.push_back(std::move(a6));

    // ── Hospitals ──────────────────────────────────────────────────────────────
    auto h1 = std::make_unique<Hospital>("HSP-001", "KEM Hospital",
        "489, Rasta Peth, Pune", 18.5179, 73.8553, "H01", "020-26128000");
    h1->addFacility("Emergency Ward",  8, 20);
    h1->addFacility("ICU",             3, 10);
    h1->addFacility("General Ward",   25, 60);

    auto h2 = std::make_unique<Hospital>("HSP-002", "Sassoon General Hospital",
        "Jai Prakash Narayan Rd, Pune", 18.5289, 73.8553, "H02", "020-26128000");
    h2->addFacility("Emergency Ward", 12, 30);
    h2->addFacility("ICU",             5, 15);

    auto h3 = std::make_unique<Hospital>("HSP-003", "Ruby Hall Clinic",
        "40, Sassoon Rd, Pune", 18.5025, 73.9165, "H03", "020-66455555");
    h3->addFacility("Emergency Ward",  6, 15);
    h3->addFacility("Cardiac ICU",     2,  8);

    auto h4 = std::make_unique<Hospital>("HSP-004", "Jehangir Hospital",
        "32, Sassoon Rd, Pune", 18.5285, 73.8741, "H04", "020-66819999");
    h4->addFacility("Emergency Ward",  4, 12);
    h4->addFacility("ICU",             1,  6);

    auto h5 = std::make_unique<Hospital>("HSP-005", "Deenanath Mangeshkar Hospital",
        "Erandwane, Pune", 18.5122, 73.8293, "H05", "020-49156666");
    h5->addFacility("Emergency Ward",  5, 14);
    h5->addFacility("Maternity Ward",  3, 10);

    hospitals.push_back(std::move(h1)); hospitals.push_back(std::move(h2));
    hospitals.push_back(std::move(h3)); hospitals.push_back(std::move(h4));
    hospitals.push_back(std::move(h5));

    std::cout << "[EMS] Seed data loaded: "
              << drivers.size()    << " drivers, "
              << ambulances.size() << " ambulances, "
              << hospitals.size()  << " hospitals\n";
}
