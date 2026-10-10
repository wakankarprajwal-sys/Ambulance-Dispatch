#include "../include/EmergencyRequest.h"
#include <iostream>
#include <iomanip>
#include <stdexcept>

std::string requestStatusToString(RequestStatus s) {
    switch (s) {
        case RequestStatus::PENDING:           return "PENDING";
        case RequestStatus::AWAITING_DISPATCH: return "AWAITING_DISPATCH";
        case RequestStatus::ASSIGNED:          return "ASSIGNED";
        case RequestStatus::EN_ROUTE:          return "EN_ROUTE";
        case RequestStatus::PATIENT_PICKED_UP: return "PATIENT_PICKED_UP";
        case RequestStatus::HOSPITAL_REACHED:  return "HOSPITAL_REACHED";
        case RequestStatus::COMPLETED:         return "COMPLETED";
        case RequestStatus::CANCELLED:         return "CANCELLED";
        default:                               return "UNKNOWN";
    }
}

std::string requestSourceToString(RequestSource s) {
    switch (s) {
        case RequestSource::APP:      return "APP";
        case RequestSource::HELPLINE: return "HELPLINE";
        default:                      return "UNKNOWN";
    }
}

EmergencyRequest::EmergencyRequest(const std::string& emergencyId,
                                   const Patient& patient,
                                   RequestSource source)
    : emergencyId(emergencyId), patient(patient),
      status(RequestStatus::PENDING), source(source),
      createdAt(std::time(nullptr)),
      assignedAt(0), completedAt(0) {}

// Priority = severity_weight * 100000 - waiting_seconds
// Critical=400000, High=300000, Medium=200000, Low=100000
// Subtracting waiting time ensures older critical > newer critical
int EmergencyRequest::computePriority() const {
    int severityWeight = static_cast<int>(patient.getSeverity()) * 100000;
    long waited = getWaitingSeconds();
    // Cap waiting bonus at 3600 seconds (1 hour) to keep priority bounded
    int waitBonus = static_cast<int>(std::min(waited, 3600L));
    return severityWeight + waitBonus;
}

long EmergencyRequest::getWaitingSeconds() const {
    std::time_t now = std::time(nullptr);
    return static_cast<long>(std::difftime(now, createdAt));
}

void EmergencyRequest::assign(const std::string& ambulanceId,
                              const std::string& driverId) {
    if (status != RequestStatus::PENDING &&
        status != RequestStatus::AWAITING_DISPATCH) {
        throw std::runtime_error("Cannot assign: request status is " +
                                 requestStatusToString(status));
    }
    assignedAmbulanceId = ambulanceId;
    assignedDriverId    = driverId;
    status              = RequestStatus::ASSIGNED;
    assignedAt          = std::time(nullptr);
}

void EmergencyRequest::setStatus(RequestStatus s) {
    status = s;
    if (s == RequestStatus::COMPLETED ||
        s == RequestStatus::CANCELLED) {
        completedAt = std::time(nullptr);
    }
}

void EmergencyRequest::cancel(const std::string& reason) {
    cancellationReason = reason;
    status             = RequestStatus::CANCELLED;
    completedAt        = std::time(nullptr);
}

void EmergencyRequest::display() const {
    std::cout << "=== Emergency Request ===\n"
              << "  ID:       " << emergencyId << "\n"
              << "  Status:   " << requestStatusToString(status) << "\n"
              << "  Source:   " << requestSourceToString(source) << "\n"
              << "  Priority: " << getPriority() << "\n"
              << "  Waiting:  " << getWaitingSeconds() << "s\n";
    patient.display();
    if (!assignedAmbulanceId.empty())
        std::cout << "  Assigned: " << assignedAmbulanceId
                  << " (Driver: " << assignedDriverId << ")\n";
    if (!cancellationReason.empty())
        std::cout << "  Cancelled: " << cancellationReason << "\n";
}
