/**
 * Hospital.h — Represents a hospital in the network.
 *
 * OOPS Concepts:
 *   - Encapsulation of hospital data
 *   - Composition: Hospital has facilities and bed availability
 */

#ifndef HOSPITAL_H
#define HOSPITAL_H

#include <string>
#include <vector>
#include <map>
#include <iostream>

struct HospitalFacility {
    std::string name;
    int         availableBeds;
    int         totalBeds;

    HospitalFacility(const std::string& n, int avail, int total)
        : name(n), availableBeds(avail), totalBeds(total) {}
};

class Hospital {
private:
    std::string  hospitalId;
    std::string  name;
    std::string  address;
    double       latitude;
    double       longitude;
    std::string  nodeId;         // Nearest graph node
    std::string  phone;
    bool         emergencyCapable;
    std::vector<HospitalFacility> facilities;

public:
    Hospital(const std::string& id, const std::string& name,
             const std::string& address, double lat, double lng,
             const std::string& nodeId, const std::string& phone,
             bool emergencyCapable = true);

    // Getters
    std::string getHospitalId()     const { return hospitalId;       }
    std::string getName()           const { return name;             }
    std::string getAddress()        const { return address;          }
    double      getLatitude()       const { return latitude;         }
    double      getLongitude()      const { return longitude;        }
    std::string getNodeId()         const { return nodeId;           }
    std::string getPhone()          const { return phone;            }
    bool        isEmergencyCapable() const { return emergencyCapable; }

    const std::vector<HospitalFacility>& getFacilities() const { return facilities; }

    void addFacility(const std::string& name, int avail, int total);
    bool hasAvailableBeds() const;
    int  getTotalAvailableBeds() const;

    void display() const;
};

#endif // HOSPITAL_H
