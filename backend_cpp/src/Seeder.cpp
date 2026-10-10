#include "../include/Seeder.h"
#include <iostream>
#include <cstring>
#include <sstream>

static std::string hashPassword(const std::string& password) {
    unsigned int h = 5381;
    for (unsigned char c : password) h = ((h << 5) + h) + c;
    std::ostringstream oss;
    oss << "DEMOHASH:" << std::hex << h << ":" << password.size();
    return oss.str();
}


bool Seeder::seedIfEmpty(Database& db, AuthService& auth) {
    // Check if already seeded
    auto rows = db.query("SELECT COUNT(*) as n FROM staff_users;");
    if (!rows.empty() && (int)rows[0]["n"] > 0) {
        std::cout << "[Seeder] Data already exists — skipping seed.\n";
        return false;
    }

    std::cout << "[Seeder] Seeding sample data...\n";
    db.beginTransaction();
    try {
        seedStaffUsers(db, auth);
        seedDrivers(db, auth);
        seedAmbulances(db);
        seedHospitals(db);
        db.commitTransaction();
        std::cout << "[Seeder] Seed complete.\n";
        return true;
    } catch (const std::exception& e) {
        db.rollbackTransaction();
        std::cerr << "[Seeder] FAILED: " << e.what() << "\n";
        throw;
    }
}

void Seeder::seedStaffUsers(Database& db, AuthService& /*auth*/) {
    // Credentials (change in production):
    //   admin    / admin123
    //   dispatch / dispatch123
    db.createStaffUser("admin",    hashPassword("admin123"),    "System Admin",       "ADMIN");
    db.createStaffUser("dispatch", hashPassword("dispatch123"), "Dispatcher Kavita",  "DISPATCHER");
    db.createStaffUser("dispatch2",hashPassword("dispatch123"), "Dispatcher Ramesh",  "DISPATCHER");
    std::cout << "[Seeder] Staff users created.\n";
}

void Seeder::seedDrivers(Database& db, AuthService& /*auth*/) {
    struct DriverSeed {
        const char* name; const char* phone; const char* license;
        const char* username; const char* password;
        double lat; double lng;
    };
    DriverSeed drivers[] = {
        {"Rahul Patil",    "9876543201", "MH12-DRV-001", "driver_rahul",   "driver123", 18.5308, 73.8475},
        {"Suresh Jadhav",  "9876543202", "MH12-DRV-002", "driver_suresh",  "driver123", 18.5074, 73.8077},
        {"Vijay Kulkarni", "9876543203", "MH12-DRV-003", "driver_vijay",   "driver123", 18.5089, 73.9260},
        {"Ganesh Shinde",  "9876543204", "MH12-DRV-004", "driver_ganesh",  "driver123", 18.5590, 73.7868},
        {"Anil Pawar",     "9876543205", "MH12-DRV-005", "driver_anil",    "driver123", 18.6298, 73.7997},
        {"Manoj Desai",    "9876543206", "MH12-DRV-006", "driver_manoj",   "driver123", 18.5362, 73.8946},
    };
    for (const auto& d : drivers) {
        int dId = db.createDriver(d.name, d.phone, d.license);
        db.updateDriverLocation(dId, d.lat, d.lng);
        db.createDriverAccount(d.username, hashPassword(d.password), dId);
    }
    std::cout << "[Seeder] 6 drivers + accounts created.\n";
}

void Seeder::seedAmbulances(Database& db) {
    struct AmbSeed {
        const char* code; const char* vehicle; const char* type;
        double lat; double lng; const char* node; const char* equip;
        const char* driverLicense; // to link driver
    };
    AmbSeed ambs[] = {
        {"AMB-001","MH12-AB-1001","ALS",  18.5308,73.8475,"N01",
         "Oxygen,Defibrillator,IV Medications,Ventilator,12-Lead ECG","MH12-DRV-001"},
        {"AMB-002","MH12-AB-1002","BLS",  18.5074,73.8077,"N03",
         "Oxygen,First Aid Kit,Stretcher,AED,Pulse Oximeter","MH12-DRV-002"},
        {"AMB-003","MH12-AB-1003","ALS",  18.5089,73.9260,"N04",
         "Oxygen,Defibrillator,IV Medications,Ventilator","MH12-DRV-003"},
        {"AMB-004","MH12-AB-1004","MICU", 18.5590,73.7868,"N05",
         "ICU Monitor,Ventilator,Infusion Pump,Defibrillator,Drug Kit","MH12-DRV-004"},
        {"AMB-005","MH12-AB-1005","BLS",  18.6298,73.7997,"N06",
         "Oxygen,First Aid Kit,Stretcher,AED","MH12-DRV-005"},
        {"AMB-006","MH12-AB-1006","ALS",  18.5362,73.8946,"N10",
         "Oxygen,Defibrillator,IV Medications","MH12-DRV-006"},
    };

    for (int i = 0; i < 6; ++i) {
        int aId = db.createAmbulance(ambs[i].code, ambs[i].vehicle, ambs[i].type,
                                      ambs[i].lat, ambs[i].lng, ambs[i].node, ambs[i].equip);
        // Link driver to ambulance
        auto drows = db.query("SELECT id FROM drivers WHERE license_number=?;",
                               {ambs[i].driverLicense});
        if (!drows.empty() && aId > 0) {
            int dId = drows[0]["id"];
            db.assignAmbulanceToDriver(dId, aId);
        }
    }
    // Mark AMB-006 as MAINTENANCE
    db.updateAmbulanceStatus("AMB-006", "MAINTENANCE");
    auto d6rows = db.query("SELECT id FROM drivers WHERE license_number='MH12-DRV-006';");
    if (!d6rows.empty()) db.updateDriverStatus((int)d6rows[0]["id"], "OFF_DUTY");

    // Add maintenance record for AMB-006
    auto a6rows = db.query("SELECT id FROM ambulances WHERE ambulance_id='AMB-006';");
    if (!a6rows.empty()) {
        db.exec("INSERT INTO maintenance_records (ambulance_id,status,description) VALUES ("
                + std::to_string((int)a6rows[0]["id"]) +
                ",'IN_PROGRESS','Scheduled 6-month service and brake inspection');");
    }

    std::cout << "[Seeder] 6 ambulances created (AMB-006 in MAINTENANCE).\n";
}

void Seeder::seedHospitals(Database& db) {
    struct HospSeed {
        const char* id; const char* name; const char* address;
        double lat; double lng; const char* node; const char* phone;
        struct { const char* name; int avail; int total; } facilities[3];
        int facCount;
    };
    HospSeed hosps[] = {
        {"HSP-001","KEM Hospital","489 Rasta Peth Pune",18.5179,73.8553,"H01","020-26128000",
         {{"Emergency Ward",8,20},{"ICU",3,10},{"General Ward",25,60}},3},
        {"HSP-002","Sassoon General Hospital","Jai Prakash Narayan Rd Pune",18.5289,73.8553,"H02","020-26128001",
         {{"Emergency Ward",12,30},{"ICU",5,15},{"",0,0}},2},
        {"HSP-003","Ruby Hall Clinic","40 Sassoon Rd Pune",18.5025,73.9165,"H03","020-66455555",
         {{"Emergency Ward",6,15},{"Cardiac ICU",2,8},{"",0,0}},2},
        {"HSP-004","Jehangir Hospital","32 Sassoon Rd Pune",18.5285,73.8741,"H04","020-66819999",
         {{"Emergency Ward",4,12},{"ICU",1,6},{"",0,0}},2},
        {"HSP-005","Deenanath Mangeshkar Hospital","Erandwane Pune",18.5122,73.8293,"H05","020-49156666",
         {{"Emergency Ward",5,14},{"Maternity Ward",3,10},{"",0,0}},2},
    };
    for (const auto& h : hosps) {
        int hId = db.createHospital(h.id, h.name, h.address, h.lat, h.lng, h.node, h.phone);
        for (int f = 0; f < h.facCount; ++f)
            if (strlen(h.facilities[f].name) > 0)
                db.addHospitalFacility(hId, h.facilities[f].name,
                                        h.facilities[f].avail, h.facilities[f].total);
    }
    std::cout << "[Seeder] 5 hospitals created.\n";
}
