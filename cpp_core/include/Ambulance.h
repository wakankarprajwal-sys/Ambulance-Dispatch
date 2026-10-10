/**
 * Ambulance.h — Represents an ambulance vehicle in the system.
 *
 * OOPS Concepts:
 *   - Class hierarchy: BasicLifeSupport, AdvancedLifeSupport, MobileICU
 *   - Encapsulation of vehicle state
 *   - Abstraction via abstract base
 *   - Composition: Ambulance has a Driver (by reference ID)
 */

#ifndef AMBULANCE_H
#define AMBULANCE_H

#include <string>
#include <vector>
#include <iostream>

enum class AmbulanceType {
    BASIC_LIFE_SUPPORT,       // BLS
    ADVANCED_LIFE_SUPPORT,    // ALS
    MOBILE_ICU                // MICU
};

enum class AmbulanceStatus {
    AVAILABLE,
    ASSIGNED,
    EN_ROUTE,
    ON_SCENE,
    TRANSPORTING,
    MAINTENANCE,
    OFFLINE
};

std::string ambulanceTypeToString(AmbulanceType t);
std::string ambulanceStatusToString(AmbulanceStatus s);
AmbulanceType stringToAmbulanceType(const std::string& s);

// ─── Abstract Base ──────────────────────────────────────────────────────────
class Ambulance {
protected:
    std::string         ambulanceId;
    std::string         vehicleNumber;
    AmbulanceType       type;
    AmbulanceStatus     status;
    std::string         driverId;        // Composition via ID
    double              currentLat;
    double              currentLng;
    std::string         currentNodeId;   // Nearest graph node
    std::vector<std::string> equipment;

public:
    Ambulance(const std::string& id, const std::string& vehicleNum,
              AmbulanceType type, double lat, double lng,
              const std::string& nodeId = "");

    virtual ~Ambulance() = default;

    // Pure virtual — each subclass describes its capabilities
    virtual std::string getTypeDescription() const = 0;
    virtual bool        canHandle(const std::string& emergencyType) const = 0;

    // Common getters
    std::string     getAmbulanceId()    const { return ambulanceId;    }
    std::string     getVehicleNumber()  const { return vehicleNumber;  }
    AmbulanceType   getType()           const { return type;           }
    AmbulanceStatus getStatus()         const { return status;         }
    std::string     getDriverId()       const { return driverId;       }
    double          getCurrentLat()     const { return currentLat;     }
    double          getCurrentLng()     const { return currentLng;     }
    std::string     getCurrentNodeId()  const { return currentNodeId;  }
    bool            isAvailable()       const { return status == AmbulanceStatus::AVAILABLE; }
    const std::vector<std::string>& getEquipment() const { return equipment; }

    // Setters
    void setStatus(AmbulanceStatus s)          { status = s;            }
    void assignDriver(const std::string& dId)  { driverId = dId;        }
    void unassignDriver()                      { driverId = "";          }
    void updateLocation(double lat, double lng, const std::string& nodeId = "") {
        currentLat = lat; currentLng = lng;
        if (!nodeId.empty()) currentNodeId = nodeId;
    }
    void addEquipment(const std::string& eq)   { equipment.push_back(eq); }

    virtual void display() const;

    // Operator overload for comparison (by ambulance ID)
    bool operator==(const Ambulance& other) const { return ambulanceId == other.ambulanceId; }
};

// ─── Concrete Subclasses ────────────────────────────────────────────────────

class BasicLifeSupport : public Ambulance {
public:
    BasicLifeSupport(const std::string& id, const std::string& vehicleNum,
                     double lat, double lng, const std::string& nodeId = "");

    std::string getTypeDescription() const override;
    bool        canHandle(const std::string& emergencyType) const override;
};

class AdvancedLifeSupport : public Ambulance {
public:
    AdvancedLifeSupport(const std::string& id, const std::string& vehicleNum,
                        double lat, double lng, const std::string& nodeId = "");

    std::string getTypeDescription() const override;
    bool        canHandle(const std::string& emergencyType) const override;
};

class MobileICU : public Ambulance {
public:
    MobileICU(const std::string& id, const std::string& vehicleNum,
              double lat, double lng, const std::string& nodeId = "");

    std::string getTypeDescription() const override;
    bool        canHandle(const std::string& emergencyType) const override;
};

#endif // AMBULANCE_H
