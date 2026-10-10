/**
 * EmergencyRequest.h — Represents a single incoming emergency request.
 *
 * OOPS Concepts:
 *   - Composition: contains Patient data
 *   - Encapsulation of request lifecycle state
 *   - Used as element in PriorityQueue and HashTable
 *
 * Priority calculation:
 *   priority = severity_weight * 1000 - waiting_seconds
 *   (Higher severity wins; among equal severity, older request wins)
 */

#ifndef EMERGENCY_REQUEST_H
#define EMERGENCY_REQUEST_H

#include "Patient.h"
#include <string>
#include <chrono>
#include <ctime>

enum class RequestStatus {
    PENDING,           // Just submitted
    AWAITING_DISPATCH, // In dispatcher queue
    ASSIGNED,          // Ambulance assigned
    EN_ROUTE,          // Ambulance en route to patient
    PATIENT_PICKED_UP, // Patient on board
    HOSPITAL_REACHED,  // Arrived at hospital
    COMPLETED,         // Trip closed
    CANCELLED          // Cancelled with reason
};

enum class RequestSource {
    APP,       // Web/mobile app
    HELPLINE   // Dispatcher entered from phone call
};

std::string requestStatusToString(RequestStatus s);
std::string requestSourceToString(RequestSource s);

class EmergencyRequest {
private:
    std::string    emergencyId;      // Unique: "EMG-YYYYMMDD-NNNN"
    Patient        patient;
    RequestStatus  status;
    RequestSource  source;
    std::string    assignedAmbulanceId;
    std::string    assignedDriverId;
    std::string    assignedHospitalId;
    std::string    cancellationReason;
    std::time_t    createdAt;
    std::time_t    assignedAt;
    std::time_t    completedAt;

    // Priority score used by PriorityQueue comparator
    int computePriority() const;

public:
    EmergencyRequest(const std::string& emergencyId,
                     const Patient& patient,
                     RequestSource source = RequestSource::APP);

    // Getters
    std::string    getEmergencyId()        const { return emergencyId;         }
    const Patient& getPatient()            const { return patient;             }
    Patient&       getPatient()                  { return patient;             }
    RequestStatus  getStatus()             const { return status;              }
    RequestSource  getSource()             const { return source;              }
    std::string    getAssignedAmbulanceId()const { return assignedAmbulanceId; }
    std::string    getAssignedDriverId()   const { return assignedDriverId;    }
    std::string    getAssignedHospitalId() const { return assignedHospitalId;  }
    std::time_t    getCreatedAt()          const { return createdAt;           }
    std::time_t    getAssignedAt()         const { return assignedAt;          }
    std::time_t    getCompletedAt()        const { return completedAt;         }
    std::string    getCancellationReason() const { return cancellationReason;  }
    int            getPriority()           const { return computePriority();   }
    long           getWaitingSeconds()     const;

    // Status transitions
    void assign(const std::string& ambulanceId, const std::string& driverId);
    void setStatus(RequestStatus s);
    void setHospital(const std::string& hospitalId) { assignedHospitalId = hospitalId; }
    void cancel(const std::string& reason);

    void display() const;

    // Comparator for PriorityQueue: returns true if this has HIGHER priority
    bool operator>(const EmergencyRequest& other) const {
        return getPriority() > other.getPriority();
    }
    bool operator<(const EmergencyRequest& other) const {
        return getPriority() < other.getPriority();
    }
};

// Pointer comparator for PriorityQueue<EmergencyRequest*>
struct EmergencyRequestPtrComparator {
    bool operator()(const EmergencyRequest* a, const EmergencyRequest* b) const {
        return a->getPriority() > b->getPriority(); // higher priority = true
    }
};

#endif // EMERGENCY_REQUEST_H
