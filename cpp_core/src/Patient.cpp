#include "../include/Patient.h"
#include <iostream>
#include <stdexcept>

std::string emergencyTypeToString(EmergencyType t) {
    switch (t) {
        case EmergencyType::ACCIDENT:             return "ACCIDENT";
        case EmergencyType::CARDIAC:              return "CARDIAC";
        case EmergencyType::BREATHING_DIFFICULTY: return "BREATHING_DIFFICULTY";
        case EmergencyType::INJURY:               return "INJURY";
        case EmergencyType::PREGNANCY:            return "PREGNANCY";
        case EmergencyType::OTHER:                return "OTHER";
        default:                                  return "UNKNOWN";
    }
}

std::string severityToString(Severity s) {
    switch (s) {
        case Severity::LOW:      return "LOW";
        case Severity::MEDIUM:   return "MEDIUM";
        case Severity::HIGH:     return "HIGH";
        case Severity::CRITICAL: return "CRITICAL";
        default:                 return "UNKNOWN";
    }
}

EmergencyType stringToEmergencyType(const std::string& s) {
    if (s == "ACCIDENT")             return EmergencyType::ACCIDENT;
    if (s == "CARDIAC")              return EmergencyType::CARDIAC;
    if (s == "BREATHING_DIFFICULTY") return EmergencyType::BREATHING_DIFFICULTY;
    if (s == "INJURY")               return EmergencyType::INJURY;
    if (s == "PREGNANCY")            return EmergencyType::PREGNANCY;
    return EmergencyType::OTHER;
}

Severity stringToSeverity(const std::string& s) {
    if (s == "CRITICAL") return Severity::CRITICAL;
    if (s == "HIGH")     return Severity::HIGH;
    if (s == "MEDIUM")   return Severity::MEDIUM;
    return Severity::LOW;
}

Patient::Patient(int id, const std::string& name,
                 double lat, double lng,
                 EmergencyType type, Severity sev,
                 const std::string& phone,
                 const std::string& address,
                 bool gpsLocation)
    : Person(id, name, phone),
      latitude(lat), longitude(lng), address(address),
      emergencyType(type), severity(sev),
      locationFromGPS(gpsLocation) {}

void Patient::display() const {
    Person::display();
    std::cout << "  Emergency: " << emergencyTypeToString(emergencyType)
              << " | Severity: " << severityToString(severity)
              << " | Location: (" << latitude << ", " << longitude << ")"
              << " [" << (locationFromGPS ? "GPS" : "Manual") << "]\n";
    if (!address.empty()) std::cout << "  Address: " << address << "\n";
}
