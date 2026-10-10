/**
 * Driver.h — Ambulance driver; inherits from Person.
 *
 * OOPS Concepts:
 *   - Inheritance
 *   - Encapsulation of driver status and location
 *   - Composition: Driver associated with Ambulance (by ID)
 */

#ifndef DRIVER_H
#define DRIVER_H

#include "Person.h"
#include <string>

enum class DriverStatus {
    AVAILABLE,
    ON_DUTY,
    OFF_DUTY,
    ON_BREAK
};

std::string driverStatusToString(DriverStatus s);

class Driver : public Person {
private:
    std::string  licenseNumber;
    std::string  assignedAmbulanceId;  // Composition via ID reference
    DriverStatus status;
    double       currentLat;
    double       currentLng;
    int          totalTripsCompleted;

public:
    Driver(int id, const std::string& name,
           const std::string& licenseNumber,
           const std::string& phone = "",
           const std::string& email = "");

    std::string getRole() const override { return "Driver"; }
    void        display() const override;

    // Getters
    std::string  getLicenseNumber()       const { return licenseNumber;       }
    std::string  getAssignedAmbulanceId() const { return assignedAmbulanceId; }
    DriverStatus getStatus()              const { return status;              }
    double       getCurrentLat()          const { return currentLat;          }
    double       getCurrentLng()          const { return currentLng;          }
    int          getTotalTrips()          const { return totalTripsCompleted; }
    bool         isAvailable()            const { return status == DriverStatus::AVAILABLE; }

    // Setters
    void assignAmbulance(const std::string& ambId) { assignedAmbulanceId = ambId; }
    void setStatus(DriverStatus s) { status = s; }
    void updateLocation(double lat, double lng) { currentLat = lat; currentLng = lng; }
    void incrementTrips() { ++totalTripsCompleted; }
    void unassignAmbulance() { assignedAmbulanceId = ""; }
};

#endif // DRIVER_H
