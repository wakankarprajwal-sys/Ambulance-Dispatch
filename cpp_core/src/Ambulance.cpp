#include "../include/Ambulance.h"
#include <iostream>
#include <algorithm>

std::string ambulanceTypeToString(AmbulanceType t) {
    switch (t) {
        case AmbulanceType::BASIC_LIFE_SUPPORT:    return "BLS";
        case AmbulanceType::ADVANCED_LIFE_SUPPORT: return "ALS";
        case AmbulanceType::MOBILE_ICU:            return "MICU";
        default:                                   return "UNKNOWN";
    }
}

std::string ambulanceStatusToString(AmbulanceStatus s) {
    switch (s) {
        case AmbulanceStatus::AVAILABLE:    return "AVAILABLE";
        case AmbulanceStatus::ASSIGNED:     return "ASSIGNED";
        case AmbulanceStatus::EN_ROUTE:     return "EN_ROUTE";
        case AmbulanceStatus::ON_SCENE:     return "ON_SCENE";
        case AmbulanceStatus::TRANSPORTING: return "TRANSPORTING";
        case AmbulanceStatus::MAINTENANCE:  return "MAINTENANCE";
        case AmbulanceStatus::OFFLINE:      return "OFFLINE";
        default:                            return "UNKNOWN";
    }
}

AmbulanceType stringToAmbulanceType(const std::string& s) {
    if (s == "BLS")  return AmbulanceType::BASIC_LIFE_SUPPORT;
    if (s == "MICU") return AmbulanceType::MOBILE_ICU;
    return AmbulanceType::ADVANCED_LIFE_SUPPORT;
}

// ─── Ambulance Base ─────────────────────────────────────────────────────────
Ambulance::Ambulance(const std::string& id, const std::string& vehicleNum,
                     AmbulanceType type, double lat, double lng,
                     const std::string& nodeId)
    : ambulanceId(id), vehicleNumber(vehicleNum), type(type),
      status(AmbulanceStatus::AVAILABLE),
      currentLat(lat), currentLng(lng), currentNodeId(nodeId) {}

void Ambulance::display() const {
    std::cout << "[Ambulance] " << ambulanceId << " (" << vehicleNumber << ")"
              << " Type=" << ambulanceTypeToString(type)
              << " Status=" << ambulanceStatusToString(status);
    if (!driverId.empty()) std::cout << " Driver=" << driverId;
    std::cout << " Loc=(" << currentLat << "," << currentLng << ")"
              << " Node=" << currentNodeId << "\n";
    std::cout << "  Desc: " << getTypeDescription() << "\n";
}

// ─── BasicLifeSupport ───────────────────────────────────────────────────────
BasicLifeSupport::BasicLifeSupport(const std::string& id, const std::string& vehicleNum,
                                   double lat, double lng, const std::string& nodeId)
    : Ambulance(id, vehicleNum, AmbulanceType::BASIC_LIFE_SUPPORT, lat, lng, nodeId) {
    equipment = {"Oxygen", "First Aid Kit", "Stretcher", "AED", "Pulse Oximeter"};
}

std::string BasicLifeSupport::getTypeDescription() const {
    return "Basic Life Support (BLS) — First aid, oxygen, AED. "
           "Handles trauma, minor cardiac, injuries.";
}

bool BasicLifeSupport::canHandle(const std::string& emergencyType) const {
    // BLS handles most emergencies at basic level
    return (emergencyType == "ACCIDENT" || emergencyType == "INJURY" ||
            emergencyType == "OTHER"    || emergencyType == "BREATHING_DIFFICULTY");
}

// ─── AdvancedLifeSupport ────────────────────────────────────────────────────
AdvancedLifeSupport::AdvancedLifeSupport(const std::string& id, const std::string& vehicleNum,
                                         double lat, double lng, const std::string& nodeId)
    : Ambulance(id, vehicleNum, AmbulanceType::ADVANCED_LIFE_SUPPORT, lat, lng, nodeId) {
    equipment = {"Oxygen", "Defibrillator", "IV Medications", "Ventilator",
                 "12-Lead ECG", "Stretcher", "AED", "Drug Kit"};
}

std::string AdvancedLifeSupport::getTypeDescription() const {
    return "Advanced Life Support (ALS) — Paramedic-level care, IV medications, "
           "defibrillation, advanced airway management.";
}

bool AdvancedLifeSupport::canHandle(const std::string& emergencyType) const {
    // ALS handles all emergency types
    return true;
}

// ─── MobileICU ──────────────────────────────────────────────────────────────
MobileICU::MobileICU(const std::string& id, const std::string& vehicleNum,
                     double lat, double lng, const std::string& nodeId)
    : Ambulance(id, vehicleNum, AmbulanceType::MOBILE_ICU, lat, lng, nodeId) {
    equipment = {"ICU Monitor", "Ventilator", "Infusion Pump", "Defibrillator",
                 "Advanced Drug Kit", "Portable Lab", "IV Lines", "Neonatal Equipment"};
}

std::string MobileICU::getTypeDescription() const {
    return "Mobile ICU (MICU) — Physician-level care, ICU-grade monitoring, "
           "suitable for cardiac, stroke, pregnancy, and critical emergencies.";
}

bool MobileICU::canHandle(const std::string& emergencyType) const {
    return true; // MICU handles everything
}
