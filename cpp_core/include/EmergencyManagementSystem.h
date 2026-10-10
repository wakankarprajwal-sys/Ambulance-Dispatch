/**
 * EmergencyManagementSystem.h — Central orchestrator (Facade pattern).
 *
 * OOPS Concepts:
 *   - Singleton pattern (single system instance)
 *   - Composition: owns all ambulances, requests, trips, hospitals
 *   - Facade: hides complexity of DS operations from callers
 *   - Uses ALL data structures: PriorityQueue, HashTable, LinkedList, Graph
 *
 * SOLID:
 *   - Single Responsibility: manages only the core dispatch workflow
 *   - Dependency Inversion: accepts Graph reference for routing
 */

#ifndef EMERGENCY_MANAGEMENT_SYSTEM_H
#define EMERGENCY_MANAGEMENT_SYSTEM_H

#include "EmergencyRequest.h"
#include "Ambulance.h"
#include "Driver.h"
#include "Hospital.h"
#include "Trip.h"
#include "Route.h"
#include "Graph.h"
#include "PriorityQueue.h"
#include "HashTable.h"
#include "LinkedList.h"

#include <vector>
#include <memory>
#include <string>
#include <map>

// ── Dispatch Recommendation ───────────────────────────────────────────────────
struct DispatchRecommendation {
    std::string ambulanceId;
    std::string driverId;
    Route       route;
    double      estimatedArrivalMinutes;
    double      distanceKm;
    std::string reason;   // Why this ambulance was selected
    bool        found;    // false if no ambulance is available

    DispatchRecommendation() : estimatedArrivalMinutes(0), distanceKm(0), found(false) {}
};

// ── Main System Class ─────────────────────────────────────────────────────────
class EmergencyManagementSystem {
private:
    // ── Counters for ID generation ────────────────────────────────────────────
    int requestCounter;
    int tripCounter;

    // ── Data Structures ──────────────────────────────────────────────────────
    // Priority queue: active emergency requests, ordered by urgency
    PriorityQueue<EmergencyRequest*> emergencyQueue;

    // Hash table: O(1) lookup by emergency ID
    HashTable<EmergencyRequest*>     requestIndex;

    // Hash table: ambulance index
    HashTable<Ambulance*>            ambulanceIndex;

    // Linked list: completed trip history (chronological)
    LinkedList<Trip*>                tripHistory;

    // ── Owned Resources ───────────────────────────────────────────────────────
    std::vector<std::unique_ptr<EmergencyRequest>> allRequests;
    std::vector<std::unique_ptr<Ambulance>>        ambulances;
    std::vector<std::unique_ptr<Driver>>           drivers;
    std::vector<std::unique_ptr<Hospital>>         hospitals;
    std::vector<std::unique_ptr<Trip>>             allTrips;

    // ── Routing ───────────────────────────────────────────────────────────────
    Graph roadNetwork;

    // ── Helper methods ────────────────────────────────────────────────────────
    std::string generateEmergencyId();
    std::string generateTripId();
    Ambulance*  findAmbulanceById(const std::string& id);
    Driver*     findDriverById(const std::string& id);
    Hospital*   findHospitalById(const std::string& id);

public:
    EmergencyManagementSystem();
    ~EmergencyManagementSystem() = default;

    // ── Initialisation ────────────────────────────────────────────────────────
    void loadPuneNetwork();        // Load road graph
    void seedSampleData();         // Load fictional Pune ambulances/drivers/hospitals

    // ── Emergency Lifecycle ───────────────────────────────────────────────────
    std::string submitRequest(const Patient& patient,
                               RequestSource source = RequestSource::APP);

    EmergencyRequest* getRequest(const std::string& emergencyId);

    // ── Dispatch Algorithm ────────────────────────────────────────────────────
    // Step 1-6: Find best ambulance for a request
    DispatchRecommendation recommendAmbulance(const std::string& emergencyId);

    // Step 7-10: Confirm assignment and notify driver
    bool confirmAssignment(const std::string& emergencyId,
                           const std::string& ambulanceId,
                           const std::string& hospitalId = "");

    bool reassignRequest(const std::string& emergencyId,
                         const std::string& newAmbulanceId,
                         const std::string& reason = "");

    bool cancelRequest(const std::string& emergencyId,
                       const std::string& reason,
                       const std::string& cancelledBy);

    // ── Status Updates ────────────────────────────────────────────────────────
    bool updateTripStatus(const std::string& emergencyId,
                          const std::string& newStatus,
                          const std::string& updatedBy = "");

    // ── Queries ───────────────────────────────────────────────────────────────
    std::vector<EmergencyRequest*> getPendingRequests()    const;
    std::vector<EmergencyRequest*> getActiveRequests()     const;
    std::vector<Ambulance*>        getAvailableAmbulances() const;
    std::vector<Ambulance*>        getAllAmbulances()       const;
    std::vector<Driver*>           getAllDrivers()          const;
    std::vector<Hospital*>         getAllHospitals()        const;
    std::vector<Trip*>             getCompletedTrips()     const;

    // ── Reporting ─────────────────────────────────────────────────────────────
    void printSystemStats()  const;
    void printPendingQueue() const;
    void printAllAmbulances()const;

    // ── Graph / Routing ───────────────────────────────────────────────────────
    Route calculateRoute(const std::string& fromNodeId,
                         const std::string& toNodeId);

    const Graph& getGraph() const { return roadNetwork; }
};

#endif // EMERGENCY_MANAGEMENT_SYSTEM_H
