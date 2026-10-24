#include "../include/Seeder.h"
#include <iostream>
#include <cstring>
#include <sstream>
#include <iomanip>
#include <cctype>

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

// ─────────────────────────────────────────────────────────────────────────────
// seedFleetExpansion — Idempotently grows the fleet from 6 to 70 ambulances.
// Safe to call on every startup; INSERT OR IGNORE prevents duplicates.
// Matches the 70-unit layout in ambulanceSimulation.ts (frontend simulation).
// ─────────────────────────────────────────────────────────────────────────────
void Seeder::seedFleetExpansion(Database& db, AuthService& /*auth*/) {

    // 25 strategic hubs matching ambulanceSimulation.ts STRATEGIC_HUBS
    struct Hub { const char* name; double lat; double lng; };
    static const Hub HUBS[] = {
        {"KEM Hospital, Rasta Peth",           18.5179, 73.8553},
        {"Sassoon Hospital, Pune Station",     18.5289, 73.8553},
        {"Ruby Hall Clinic, Sassoon Rd",       18.5025, 73.9165},
        {"Jehangir Hospital, Bund Garden",     18.5285, 73.8741},
        {"Deenanath Mangeshkar, Erandwane",    18.5122, 73.8293},
        {"Sahyadri Hospital, Deccan",          18.5144, 73.8378},
        {"Poona Hospital, Sadashiv Peth",      18.5108, 73.8465},
        {"Bharati Hospital, Dhankawadi",       18.4575, 73.8508},
        {"Noble Hospital, Hadapsar",           18.5032, 73.9312},
        {"Aundh District Hospital",            18.5627, 73.8058},
        {"Hinjewadi IT Park Hub",              18.5912, 73.7381},
        {"Kothrud Standby Depot",              18.5074, 73.8077},
        {"Shivajinagar Bus Station Hub",       18.5314, 73.8446},
        {"Swargate Bus Terminal Post",         18.5018, 73.8586},
        {"Viman Nagar / Phoenix Hub",          18.5679, 73.9143},
        {"Kharadi EON Free Zone Standby",      18.5516, 73.9535},
        {"Wakad Bridge Chowk Post",            18.5987, 73.7634},
        {"Pimpri YCM Hospital Bay",            18.6279, 73.8009},
        {"Chinchwad Station Trauma Post",      18.6385, 73.7925},
        {"Bhosari MIDC Emergency Hub",         18.6186, 73.8438},
        {"Nigdi Pradhikaran Standby",          18.6534, 73.7712},
        {"Kondhwa Khurd Junction Depot",       18.4682, 73.8895},
        {"Camp East MG Road Post",             18.5167, 73.8791},
        {"Baner Balewadi High St Depot",       18.5590, 73.7788},
        {"Wagholi Highway Trauma Standby",     18.5802, 73.9789}
    };
    static const int HUB_COUNT = 25;

    // Depot positions for maintenance ambulances (AMB-067 to AMB-070)
    struct Depot { double lat; double lng; };
    static const Depot DEPOTS[] = {
        {18.5362, 73.8946}, // Koregaon Park Workshop Depot
        {18.5912, 73.7381}, // Hinjewadi Fleet Depot
        {18.5018, 73.8586}, // Swargate Maintenance Bay
        {18.6279, 73.8009}  // Pimpri Central Service Station
    };

    // Ambulance types rotating pattern
    static const char* TYPES[] = {"ALS","BLS","MICU","ALS","BLS","PATIENT_TRANSPORT"};

    // Equipment by type
    auto equipment = [](const char* t) -> std::string {
        std::string s(t);
        if (s=="MICU")             return "Full ICU Suite, Multipara, Ventilator, Defibrillator";
        if (s=="ALS")              return "Oxygen, Cardiac Defibrillator, 12-Lead ECG, Ventilator";
        if (s=="PATIENT_TRANSPORT")return "En-route Patient Monitoring, Oxygen, Emergency Resuscitation";
        return "Oxygen, First Aid Kit, Stretcher, Splints";
    };

    // Driver name arrays matching frontend FIRST_NAMES / LAST_NAMES arrays
    static const char* FIRST[] = {
        "Rahul","Suresh","Vijay","Ganesh","Anil","Pradeep","Nitin","Sunil","Amol","Sandip",
        "Mahesh","Rohan","Kiran","Deepak","Vikas","Datta","Tanaji","Sachin","Nilesh","Yogesh",
        "Ajit","Pravin","Santosh","Dhananjay","Kailash","Balasaheb","Ashok","Tushar","Mangesh","Omkar",
        "Swapnil","Ravindra","Avinash","Sanjay","Babu","Gorakh","Shrikant","Vinod","Anand","Hemant",
        "Suraj","Chetan","Vishal","Abhijit","Akshay","Sagar","Prashant","Mayur","Rohit","Sumit",
        "Sharad","Dilip","Pramod","Arun","Subhash","Pandurang","Bhagwan","Dattatray","Shankar","Namdeo",
        "Baban","Maruti","Vitthal","Gajanan","Sudhir","Satish","Ramesh","Chandrakant","Popat","Rajendra"
    };
    static const char* LAST[] = {
        "Patil","Jadhav","Kulkarni","Shinde","Pawar","Joshi","More","Gaikwad","Shirole","Salunkhe",
        "Thorat","Tambe","Jagtap","Nalawade","Bhosale","Shelar","Kamble","Daundkar","Chorghe","Ghule",
        "Deshmukh","Chavan","Kale","Wagh","Sawant","Mane","Babar","Kadam","Ghadge","Ingle"
    };
    static const int FIRST_COUNT = 70;
    static const int LAST_COUNT  = 30;

    int added = 0;

    // ── Group A: AMB-007 to AMB-046 — AVAILABLE (stationary at hubs) ──────────
    for (int i = 7; i <= 46; i++) {
        std::ostringstream ambId, vehNum, drvUsr, drvLic, drvPhone, drvName;
        ambId   << "AMB-" << (i < 10 ? "00" : (i < 100 ? "0" : "")) << i;
        vehNum  << "MH12-AB-" << (1000 + i);
        drvUsr  << "driver_" << std::string(FIRST[(i-1) % FIRST_COUNT]);
        // lowercase
        std::string u = drvUsr.str();
        for (char& c : u) c = (char)tolower((unsigned char)c);
        drvLic  << "MH12-DRV-" << std::setw(3) << std::setfill('0') << i;
        drvPhone<< "98765" << std::setw(5) << std::setfill('0') << (43000 + i);
        drvName << FIRST[(i-1) % FIRST_COUNT] << " " << LAST[(i-1) % LAST_COUNT];

        // Hub with small deterministic jitter (matches frontend logic)
        int hi = (i - 1) % HUB_COUNT;
        double latOff = (((i * 7) % 11) - 5) * 0.0006;
        double lngOff = (((i * 13) % 11) - 5) * 0.0006;
        double lat = HUBS[hi].lat + latOff;
        double lng = HUBS[hi].lng + lngOff;

        std::ostringstream nodeId;
        nodeId << "N" << std::setw(2) << std::setfill('0') << (i % 50 + 1);

        const char* t = TYPES[(i-1) % 6];

        // Ambulance — INSERT OR IGNORE (idempotent)
        int aId = db.createAmbulance(ambId.str(), vehNum.str(), std::string(t),
                                     lat, lng, nodeId.str(), equipment(t));
        if (aId > 0) {
            // Create driver account
            int dId = db.createDriver(drvName.str(), drvPhone.str(), drvLic.str());
            db.updateDriverLocation(dId, lat, lng);
            // username could collide — wrap in try/catch
            try {
                db.createDriverAccount(u, hashPassword("driver123"), dId);
            } catch (...) {}
            if (dId > 0) db.assignAmbulanceToDriver(dId, aId);
            added++;
        }
    }

    // ── Group B: AMB-047 to AMB-066 — TRANSPORTING (active missions) ──────────
    // Positions are near hospital corridors; use HUBS for approximate positions
    for (int i = 47; i <= 66; i++) {
        std::ostringstream ambId, vehNum;
        ambId  << "AMB-" << (i < 100 ? (i < 10 ? "00" : "0") : "") << i;
        vehNum << "MH12-AB-" << (1000 + i);

        int hi = (i - 47) % HUB_COUNT;
        double lat = HUBS[hi].lat + ((i * 3) % 7 - 3) * 0.0008;
        double lng = HUBS[hi].lng + ((i * 5) % 7 - 3) * 0.0008;

        std::ostringstream nodeId;
        nodeId << "N" << std::setw(2) << std::setfill('0') << (i % 50 + 1);

        const char* t = (i % 3 == 0) ? "MICU" : (i % 2 == 0) ? "ALS" : "BLS";

        int aId = db.createAmbulance(ambId.str(), vehNum.str(), std::string(t),
                                     lat, lng, nodeId.str(),
                                     "En-route Patient Monitoring, Oxygen, Emergency Resuscitation");
        if (aId > 0) {
            db.updateAmbulanceStatus(ambId.str(), "TRANSPORTING");
            std::ostringstream drvName, drvPhone, drvLic, drvUsr;
            drvName  << FIRST[(i-1) % FIRST_COUNT] << " " << LAST[(i-1) % LAST_COUNT];
            drvPhone << "98765" << std::setw(5) << std::setfill('0') << (43000 + i);
            drvLic   << "MH12-DRV-" << i;
            std::string uname = std::string("driver_sim_") + std::to_string(i);
            int dId = db.createDriver(drvName.str(), drvPhone.str(), drvLic.str());
            db.updateDriverLocation(dId, lat, lng);
            try { db.createDriverAccount(uname, hashPassword("driver123"), dId); } catch (...) {}
            if (dId > 0) {
                db.updateDriverStatus(dId, "ON_DUTY");
                db.assignAmbulanceToDriver(dId, aId);
            }
            added++;
        }
    }

    // ── Group C: AMB-067 to AMB-070 — MAINTENANCE (at depots) ────────────────
    for (int i = 67; i <= 70; i++) {
        std::ostringstream ambId, vehNum;
        ambId  << "AMB-" << (i < 100 ? (i < 10 ? "00" : "0") : "") << i;
        vehNum << "MH12-AB-" << (1000 + i);

        int di = (i - 67) % 4;
        double lat = DEPOTS[di].lat;
        double lng = DEPOTS[di].lng;

        std::ostringstream nodeId;
        nodeId << "N" << std::setw(2) << std::setfill('0') << (i % 50 + 1);

        int aId = db.createAmbulance(ambId.str(), vehNum.str(), "BLS",
                                     lat, lng, nodeId.str(), "Under Maintenance");
        if (aId > 0) {
            db.updateAmbulanceStatus(ambId.str(), "MAINTENANCE");
            // Add maintenance record
            db.exec("INSERT INTO maintenance_records (ambulance_id,status,description) VALUES ("
                    + std::to_string(aId)
                    + ",'IN_PROGRESS','Scheduled Fleet Servicing - Simulation Unit');");
            added++;
        }
    }

    if (added > 0)
        std::cout << "[Seeder] Fleet expansion: " << added << " new ambulances added (total target: 70).\n";
    else
        std::cout << "[Seeder] Fleet expansion: all 70 ambulances already present — no changes.\n";
}

void Seeder::seedHospitals(Database& db) {
    struct HospSeed {
        const char* id; const char* name; const char* address;
        double lat; double lng; const char* node; const char* phone;
        struct { const char* name; int avail; int total; } facilities[3];
        int facCount;
    };
    HospSeed hosps[] = {
        {"HSP-001","KEM Hospital & Research Centre","489 Rasta Peth Pune",18.5179,73.8553,"H01","020-26128000",
         {{"Emergency Ward",8,20},{"ICU",3,12},{"General Ward",25,65}},3},
        {"HSP-002","Sassoon General Hospital","Jai Prakash Narayan Rd Pune",18.5289,73.8553,"H02","020-26128001",
         {{"Emergency Ward",12,35},{"Trauma ICU",5,20},{"General Ward",25,120}},3},
        {"HSP-003","Ruby Hall Clinic","40 Sassoon Rd Pune",18.5025,73.9165,"H03","020-66455555",
         {{"Emergency Ward",6,18},{"Cardiac ICU",4,14},{"General Ward",18,70}},3},
        {"HSP-004","Jehangir Hospital","32 Sassoon Rd Pune",18.5285,73.8741,"H04","020-66819999",
         {{"Emergency Ward",4,15},{"Critical Care ICU",2,10},{"General Ward",15,50}},3},
        {"HSP-005","Deenanath Mangeshkar Hospital","Erandwane Pune",18.5122,73.8293,"H05","020-49156666",
         {{"Emergency Ward",6,22},{"Super Speciality ICU",4,16},{"General Ward",20,80}},3},
        {"HSP-006","Sahyadri Super Speciality Hospital","Karve Rd Deccan Gymkhana Pune",18.5144,73.8378,"H06","020-67213000",
         {{"Emergency Ward",7,16},{"Neuro ICU",3,10},{"General Ward",17,55}},3},
        {"HSP-007","Poona Hospital and Research Centre","27 Sadashiv Peth Alka Talkies Pune",18.5108,73.8465,"H07","020-66096000",
         {{"Emergency Ward",4,14},{"Medical ICU",2,8},{"General Ward",12,45}},3},
        {"HSP-008","Bharati Hospital & Medical College","Pune-Satara Rd Dhankawadi Katraj",18.4575,73.8508,"H08","020-40555555",
         {{"Emergency Ward",10,30},{"Surgical ICU",5,18},{"General Ward",32,110}},3},
        {"HSP-009","Noble Hospital & Research Centre","153 Magarpatta City Rd Hadapsar",18.5032,73.9312,"H09","020-66285000",
         {{"Emergency Ward",6,20},{"Intensive Care ICU",3,12},{"General Ward",18,60}},3},
        {"HSP-010","Aundh District Hospital","Near Ambedkar Chowk Aundh Pune",18.5627,73.8058,"H10","020-27276358",
         {{"Emergency Ward",8,25},{"Civil Hospital ICU",3,10},{"General Ward",24,90}},3},
    };
    for (const auto& h : hosps) {
        int hId = db.createHospital(h.id, h.name, h.address, h.lat, h.lng, h.node, h.phone);
        if (hId > 0) {
            for (int f = 0; f < h.facCount; ++f)
                if (strlen(h.facilities[f].name) > 0)
                    db.addHospitalFacility(hId, h.facilities[f].name,
                                            h.facilities[f].avail, h.facilities[f].total);
        }
    }
    std::cout << "[Seeder] 10 verified ICU-capable hospitals created/verified.\n";
}
