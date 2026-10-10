#include "../include/Hospital.h"
#include <iostream>

Hospital::Hospital(const std::string& id, const std::string& name,
                   const std::string& address, double lat, double lng,
                   const std::string& nodeId, const std::string& phone,
                   bool emergencyCapable)
    : hospitalId(id), name(name), address(address),
      latitude(lat), longitude(lng), nodeId(nodeId),
      phone(phone), emergencyCapable(emergencyCapable) {}

void Hospital::addFacility(const std::string& name, int avail, int total) {
    facilities.emplace_back(name, avail, total);
}

bool Hospital::hasAvailableBeds() const {
    for (const auto& f : facilities) {
        if (f.availableBeds > 0) return true;
    }
    return false;
}

int Hospital::getTotalAvailableBeds() const {
    int total = 0;
    for (const auto& f : facilities) total += f.availableBeds;
    return total;
}

void Hospital::display() const {
    std::cout << "[Hospital] " << hospitalId << " — " << name << "\n"
              << "  Address: " << address << "\n"
              << "  Phone: " << phone
              << " | Emergency: " << (emergencyCapable ? "YES" : "NO") << "\n"
              << "  Node: " << nodeId
              << " | Beds available: " << getTotalAvailableBeds() << "\n";
    for (const auto& f : facilities) {
        std::cout << "    " << f.name << ": "
                  << f.availableBeds << "/" << f.totalBeds << " beds\n";
    }
}
