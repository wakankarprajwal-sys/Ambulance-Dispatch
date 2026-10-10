#include "../include/Driver.h"
#include <iostream>

std::string driverStatusToString(DriverStatus s) {
    switch (s) {
        case DriverStatus::AVAILABLE: return "AVAILABLE";
        case DriverStatus::ON_DUTY:   return "ON_DUTY";
        case DriverStatus::OFF_DUTY:  return "OFF_DUTY";
        case DriverStatus::ON_BREAK:  return "ON_BREAK";
        default:                      return "UNKNOWN";
    }
}

Driver::Driver(int id, const std::string& name,
               const std::string& licenseNumber,
               const std::string& phone,
               const std::string& email)
    : Person(id, name, phone, email),
      licenseNumber(licenseNumber),
      status(DriverStatus::AVAILABLE),
      currentLat(0.0), currentLng(0.0),
      totalTripsCompleted(0) {}

void Driver::display() const {
    Person::display();
    std::cout << "  License: " << licenseNumber
              << " | Status: " << driverStatusToString(status)
              << " | Trips: " << totalTripsCompleted;
    if (!assignedAmbulanceId.empty())
        std::cout << " | Ambulance: " << assignedAmbulanceId;
    std::cout << "\n";
}
