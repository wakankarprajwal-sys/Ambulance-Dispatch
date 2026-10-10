#include "../include/Route.h"
#include <iostream>
#include <iomanip>

Route::Route(const std::string& id, const std::string& from, const std::string& to,
             const std::vector<std::string>& path,
             double distKm, double timeMin)
    : routeId(id), fromNodeId(from), toNodeId(to),
      pathNodes(path), distanceKm(distKm),
      estimatedTimeMinutes(timeMin), isSimulated(true) {}

void Route::display() const {
    std::cout << "[Route] " << routeId << "\n"
              << "  From: " << fromNodeId << " -> " << toNodeId << "\n"
              << "  Distance: " << std::fixed << std::setprecision(2)
              << distanceKm << " km"
              << " | ETA: " << std::setprecision(1)
              << estimatedTimeMinutes << " min\n"
              << "  Path (" << pathNodes.size() << " nodes): ";
    for (size_t i = 0; i < pathNodes.size(); ++i) {
        if (i) std::cout << " -> ";
        std::cout << pathNodes[i];
    }
    std::cout << "\n";
    if (isSimulated) std::cout << "  [SIMULATED ROUTE — not real road data]\n";
}
