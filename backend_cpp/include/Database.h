/**
 * Database.h — RAII SQLite3 wrapper for the C++ backend.
 *
 * OOPS Concepts:
 *   - Encapsulation: All SQL hidden behind clean methods
 *   - RAII: Constructor opens DB, destructor closes it
 *   - Exception handling: DB errors throw std::runtime_error
 *   - File handling: Manages SQLite .db file
 */

#ifndef DATABASE_H
#define DATABASE_H

#include "../vendor/sqlite3.h"
#include "../vendor/json.hpp"
#include <string>
#include <vector>
#include <stdexcept>
#include <iostream>

using json = nlohmann::json;

// ── RAII SQLite statement wrapper ─────────────────────────────────────────────
class SQLiteStatement {
    sqlite3_stmt* stmt;
public:
    explicit SQLiteStatement(sqlite3_stmt* s) : stmt(s) {}
    ~SQLiteStatement() { if (stmt) sqlite3_finalize(stmt); }
    sqlite3_stmt* get() { return stmt; }
    // Non-copyable
    SQLiteStatement(const SQLiteStatement&) = delete;
    SQLiteStatement& operator=(const SQLiteStatement&) = delete;
};

// ── Main Database class ───────────────────────────────────────────────────────
class Database {
private:
    sqlite3* db;
    std::string dbPath;

    sqlite3_stmt* prepare(const std::string& sql);

public:
    explicit Database(const std::string& path);
    ~Database();

    // Non-copyable (owns a DB connection)
    Database(const Database&) = delete;
    Database& operator=(const Database&) = delete;

    // Raw SQL execution (use sparingly — prefer typed methods below)
    void exec(const std::string& sql);

    // ── Schema ──────────────────────────────────────────────────────────────
    void createTables();

    // ── Transactions ────────────────────────────────────────────────────────
    void beginTransaction();
    void commitTransaction();
    void rollbackTransaction();

    // ── Staff Users ─────────────────────────────────────────────────────────
    bool   createStaffUser(const std::string& username, const std::string& passwordHash,
                           const std::string& fullName, const std::string& role);
    json   getStaffUser(const std::string& username);

    // ── Driver Accounts ─────────────────────────────────────────────────────
    bool   createDriverAccount(const std::string& username, const std::string& passwordHash,
                                int driverId);
    json   getDriverAccount(const std::string& username);

    // ── Drivers ─────────────────────────────────────────────────────────────
    int    createDriver(const std::string& name, const std::string& phone,
                        const std::string& license, const std::string& status = "AVAILABLE");
    json   getDriverById(int id);
    json   getAllDrivers();
    bool   updateDriverStatus(int id, const std::string& status);
    bool   updateDriverLocation(int id, double lat, double lng);
    bool   assignAmbulanceToDriver(int driverId, int ambulanceId);

    // ── Ambulances ───────────────────────────────────────────────────────────
    int    createAmbulance(const std::string& ambulanceId, const std::string& vehicleNum,
                           const std::string& type, double lat, double lng,
                           const std::string& nodeId, const std::string& equipment);
    json   getAmbulanceByCode(const std::string& ambulanceId);
    json   getAmbulanceByDbId(int id);
    json   getAllAmbulances();
    json   getAvailableAmbulances();
    bool   updateAmbulanceStatus(const std::string& ambulanceId, const std::string& status);
    bool   updateAmbulanceLocation(const std::string& ambulanceId, double lat, double lng, const std::string& node);

    // ── Hospitals ────────────────────────────────────────────────────────────
    int    createHospital(const std::string& hospitalId, const std::string& name,
                          const std::string& address, double lat, double lng,
                          const std::string& nodeId, const std::string& phone);
    bool   addHospitalFacility(int hospitalDbId, const std::string& name, int avail, int total);
    json   getAllHospitals();
    json   getHospitalByCode(const std::string& hospitalId);

    // ── Emergency Requests ───────────────────────────────────────────────────
    int    createEmergencyRequest(const std::string& emergencyId,
                                  const std::string& patientName, const std::string& contact,
                                  double lat, double lng, const std::string& address,
                                  bool gps, const std::string& nearestNode,
                                  const std::string& emergencyType, const std::string& severity,
                                  const std::string& additionalInfo, const std::string& source);
    json   getEmergencyByCode(const std::string& emergencyId);
    json   getAllEmergencies();
    json   getPendingEmergencies();
    json   getActiveEmergencies();
    bool   updateEmergencyStatus(const std::string& emergencyId, const std::string& status);
    bool   cancelEmergency(const std::string& emergencyId, const std::string& reason);
    bool   deleteEmergency(const std::string& emergencyId);
    bool   setEmergencyAssignment(const std::string& emergencyId,
                                  int ambulanceDbId, int hospitalDbId);

    // ── Assignments ──────────────────────────────────────────────────────────
    int    createAssignment(int requestDbId, int ambulanceDbId, int driverDbId,
                            int hospitalDbId, double eta, double distKm,
                            const std::string& routePath);
    bool   completeAssignment(int requestDbId);

    // ── Trip Status History ───────────────────────────────────────────────────
    bool   addStatusHistory(const std::string& emergencyId, int requestDbId,
                            const std::string& status, const std::string& note,
                            const std::string& updatedBy);
    json   getStatusHistory(const std::string& emergencyId);

    // ── Audit Log ────────────────────────────────────────────────────────────
    void   addAuditLog(const std::string& emergencyId, const std::string& action,
                       const std::string& performedBy, const std::string& details);

    // ── Location Requests ─────────────────────────────────────────────────────
    bool   createLocationRequest(const std::string& requestId,
                                 const std::string& tokenHash,
                                 const std::string& phone,
                                 const std::string& emergencyId,
                                 const std::string& expiresAt,
                                 const std::string& createdBy);
    json   getLocationRequestByTokenHash(const std::string& tokenHash);
    json   getLocationRequestById(const std::string& requestId);
    json   getActiveLocationRequests();
    bool   recordLocationConsent(const std::string& requestId,
                                 double lat, double lng, double accuracy);
    bool   markLocationRequestOpened(const std::string& requestId);
    bool   linkEmergencyToLocationRequest(const std::string& requestId,
                                         const std::string& emergencyId);
    bool   updateEmergencyLocation(const std::string& emergencyId,
                                   double lat, double lng,
                                   const std::string& nearestNode,
                                   const std::string& address);

    // ── Stats ────────────────────────────────────────────────────────────────
    json   getSystemStats();

    // ── Low-level query helper ────────────────────────────────────────────────
    // Returns array of row objects for SELECT queries
    json   query(const std::string& sql,
                 const std::vector<std::string>& params = {});
};

#endif // DATABASE_H
