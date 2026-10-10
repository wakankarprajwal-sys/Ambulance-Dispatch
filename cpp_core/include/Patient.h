/**
 * Patient.h — Represents a person who has requested emergency assistance.
 *
 * OOPS Concepts:
 *   - Inheritance from Person
 *   - Encapsulation of patient-specific data
 *   - Runtime polymorphism via override of getRole()
 */

#ifndef PATIENT_H
#define PATIENT_H

#include "Person.h"
#include <string>

enum class EmergencyType {
    ACCIDENT,
    CARDIAC,
    BREATHING_DIFFICULTY,
    INJURY,
    PREGNANCY,
    OTHER
};

enum class Severity {
    LOW = 1,
    MEDIUM = 2,
    HIGH = 3,
    CRITICAL = 4
};

// Convert enums to strings (used in display and serialisation)
std::string emergencyTypeToString(EmergencyType t);
std::string severityToString(Severity s);
EmergencyType stringToEmergencyType(const std::string& s);
Severity stringToSeverity(const std::string& s);

class Patient : public Person {
private:
    double       latitude;
    double       longitude;
    std::string  address;
    EmergencyType emergencyType;
    Severity     severity;
    bool         locationFromGPS;   // true = GPS, false = manual entry

public:
    Patient(int id, const std::string& name,
            double lat, double lng,
            EmergencyType type, Severity sev,
            const std::string& phone   = "",
            const std::string& address = "",
            bool gpsLocation = false);

    // Overrides
    std::string getRole()    const override { return "Patient"; }
    void        display()    const override;

    // Getters
    double        getLatitude()      const { return latitude;       }
    double        getLongitude()     const { return longitude;      }
    std::string   getAddress()       const { return address;        }
    EmergencyType getEmergencyType() const { return emergencyType;  }
    Severity      getSeverity()      const { return severity;       }
    bool          isGPSLocation()    const { return locationFromGPS;}

    // Setters
    void setSeverity(Severity s)     { severity = s; }
    void setAddress(const std::string& a) { address = a; }
    void setLocation(double lat, double lng, bool gps = false) {
        latitude = lat; longitude = lng; locationFromGPS = gps;
    }
};

#endif // PATIENT_H
