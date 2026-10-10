/**
 * Route.h — Result of a routing calculation between two points.
 *
 * Encapsulates path info returned by Dijkstra's algorithm,
 * plus metadata for display and logging.
 */

#ifndef ROUTE_H
#define ROUTE_H

#include <string>
#include <vector>
#include <iostream>

class Route {
private:
    std::string              routeId;
    std::string              fromNodeId;
    std::string              toNodeId;
    std::vector<std::string> pathNodes;   // Ordered list of node IDs
    double                   distanceKm;
    double                   estimatedTimeMinutes;
    bool                     isSimulated; // Always true in prototype

public:
    Route() : distanceKm(0), estimatedTimeMinutes(0), isSimulated(true) {}

    Route(const std::string& id, const std::string& from, const std::string& to,
          const std::vector<std::string>& path,
          double distKm, double timeMin);

    // Getters
    std::string              getRouteId()           const { return routeId;               }
    std::string              getFromNodeId()        const { return fromNodeId;            }
    std::string              getToNodeId()          const { return toNodeId;              }
    const std::vector<std::string>& getPathNodes()  const { return pathNodes;             }
    double                   getDistanceKm()        const { return distanceKm;            }
    double                   getEstimatedTimeMin()  const { return estimatedTimeMinutes;  }
    bool                     getIsSimulated()       const { return isSimulated;           }
    size_t                   getHopCount()          const { return pathNodes.size();      }

    void display() const;
};

#endif // ROUTE_H
