/**
 * Trip.h — Represents an active or completed trip.
 *
 * OOPS Concepts:
 *   - Composition: Trip contains references to request, ambulance, driver, hospital
 *   - Linked list used for status history within each trip
 *   - Encapsulation of trip timeline
 */

#ifndef TRIP_H
#define TRIP_H

#include "LinkedList.h"
#include <string>
#include <ctime>
#include <vector>

struct StatusEvent {
    std::string status;
    std::time_t timestamp;
    std::string note;

    StatusEvent(const std::string& s, std::time_t t, const std::string& n = "")
        : status(s), timestamp(t), note(n) {}
};

class Trip {
private:
    std::string  tripId;
    std::string  emergencyId;
    std::string  ambulanceId;
    std::string  driverId;
    std::string  hospitalId;

    // DATA STRUCTURE: Linked list of status events (audit trail)
    LinkedList<StatusEvent> statusHistory;

    std::time_t  createdAt;
    std::time_t  dispatchedAt;
    std::time_t  patientPickedUpAt;
    std::time_t  hospitalReachedAt;
    std::time_t  completedAt;

    double       responseTimeMinutes;  // dispatch → patient pickup
    double       totalTimeMinutes;     // dispatch → completion

public:
    Trip(const std::string& tripId, const std::string& emergencyId,
         const std::string& ambulanceId, const std::string& driverId);

    // Setters / state transitions
    void setHospital(const std::string& hId) { hospitalId = hId; }
    void addStatusEvent(const std::string& status, const std::string& note = "");
    void markDispatched();
    void markPatientPickedUp();
    void markHospitalReached();
    void markCompleted();

    // Getters
    std::string getTripId()       const { return tripId;       }
    std::string getEmergencyId()  const { return emergencyId;  }
    std::string getAmbulanceId()  const { return ambulanceId;  }
    std::string getDriverId()     const { return driverId;     }
    std::string getHospitalId()   const { return hospitalId;   }
    std::time_t getCreatedAt()    const { return createdAt;    }
    std::time_t getCompletedAt()  const { return completedAt;  }
    double getResponseTimeMinutes()const { return responseTimeMinutes; }
    double getTotalTimeMinutes()   const { return totalTimeMinutes;    }
    bool   isCompleted()           const { return completedAt != 0;    }

    const LinkedList<StatusEvent>& getStatusHistory() const { return statusHistory; }

    void display() const;
};

#endif // TRIP_H
