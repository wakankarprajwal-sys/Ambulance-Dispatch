#include "../include/Trip.h"
#include <iostream>
#include <iomanip>
#include <ctime>

void Trip::addStatusEvent(const std::string& status, const std::string& note) {
    statusHistory.pushBack(StatusEvent(status, std::time(nullptr), note));
}

Trip::Trip(const std::string& tripId, const std::string& emergencyId,
           const std::string& ambulanceId, const std::string& driverId)
    : tripId(tripId), emergencyId(emergencyId),
      ambulanceId(ambulanceId), driverId(driverId),
      createdAt(std::time(nullptr)),
      dispatchedAt(0), patientPickedUpAt(0),
      hospitalReachedAt(0), completedAt(0),
      responseTimeMinutes(0.0), totalTimeMinutes(0.0) {
    addStatusEvent("ASSIGNED", "Trip created");
}

void Trip::markDispatched() {
    dispatchedAt = std::time(nullptr);
    addStatusEvent("EN_ROUTE", "Ambulance dispatched to patient");
}

void Trip::markPatientPickedUp() {
    patientPickedUpAt = std::time(nullptr);
    if (dispatchedAt > 0) {
        responseTimeMinutes = std::difftime(patientPickedUpAt, dispatchedAt) / 60.0;
    }
    addStatusEvent("PATIENT_PICKED_UP", "Patient on board");
}

void Trip::markHospitalReached() {
    hospitalReachedAt = std::time(nullptr);
    addStatusEvent("HOSPITAL_REACHED", "Arrived at hospital");
}

void Trip::markCompleted() {
    completedAt = std::time(nullptr);
    if (createdAt > 0) {
        totalTimeMinutes = std::difftime(completedAt, createdAt) / 60.0;
    }
    addStatusEvent("COMPLETED", "Trip completed");
}

void Trip::display() const {
    std::cout << "=== Trip " << tripId << " ===\n"
              << "  Emergency: " << emergencyId << "\n"
              << "  Ambulance: " << ambulanceId
              << " | Driver: " << driverId << "\n";
    if (!hospitalId.empty())
        std::cout << "  Hospital: " << hospitalId << "\n";
    if (responseTimeMinutes > 0)
        std::cout << "  Response time: " << std::fixed << std::setprecision(1)
                  << responseTimeMinutes << " min\n";
    if (totalTimeMinutes > 0)
        std::cout << "  Total time: " << totalTimeMinutes << " min\n";

    std::cout << "  Status History (" << statusHistory.size() << " events):\n";
    statusHistory.forEach([](const StatusEvent& e) {
        char buf[32];
        std::strftime(buf, sizeof(buf), "%H:%M:%S", std::localtime(&e.timestamp));
        std::cout << "    [" << buf << "] " << e.status;
        if (!e.note.empty()) std::cout << " — " << e.note;
        std::cout << "\n";
    });
}
