/**
 * Seeder.h — Seeds the SQLite database with fictional Pune sample data.
 *
 * Data is clearly fictional and labeled as simulated.
 * Runs once on first startup if tables are empty.
 */

#ifndef SEEDER_H
#define SEEDER_H

#include "Database.h"
#include "AuthService.h"

class Seeder {
public:
    // Returns true if seeding was performed, false if data already exists
    static bool seedIfEmpty(Database& db, AuthService& auth);

    // Idempotently expands fleet to 70 ambulances — safe to call even if already seeded
    static void seedFleetExpansion(Database& db, AuthService& auth);

private:
    static void seedStaffUsers(Database& db, AuthService& auth);
    static void seedDrivers(Database& db, AuthService& auth);
    static void seedAmbulances(Database& db);
    static void seedHospitals(Database& db);
};

#endif // SEEDER_H
