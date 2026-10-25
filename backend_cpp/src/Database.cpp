#include "../include/Database.h"
#include <sstream>
#include <cstring>

// ── Constructor / Destructor ──────────────────────────────────────────────────

Database::Database(const std::string& path) : db(nullptr), dbPath(path) {
    int rc = sqlite3_open(path.c_str(), &db);
    if (rc != SQLITE_OK) {
        std::string err = sqlite3_errmsg(db);
        sqlite3_close(db);
        throw std::runtime_error("Cannot open database '" + path + "': " + err);
    }
    // Enable WAL mode for better concurrent read performance
    exec("PRAGMA journal_mode=WAL;");
    exec("PRAGMA foreign_keys=ON;");
    std::cout << "[DB] Opened: " << path << "\n";
}

Database::~Database() {
    if (db) {
        sqlite3_close(db);
        std::cout << "[DB] Closed.\n";
    }
}

// ── Low-level helpers ─────────────────────────────────────────────────────────

void Database::exec(const std::string& sql) {
    char* errMsg = nullptr;
    int rc = sqlite3_exec(db, sql.c_str(), nullptr, nullptr, &errMsg);
    if (rc != SQLITE_OK) {
        std::string err(errMsg ? errMsg : "unknown error");
        sqlite3_free(errMsg);
        throw std::runtime_error("[DB] exec error: " + err + "\nSQL: " + sql);
    }
}

sqlite3_stmt* Database::prepare(const std::string& sql) {
    sqlite3_stmt* stmt = nullptr;
    int rc = sqlite3_prepare_v2(db, sql.c_str(), -1, &stmt, nullptr);
    if (rc != SQLITE_OK) {
        throw std::runtime_error("[DB] prepare error: " +
                                 std::string(sqlite3_errmsg(db)) + "\nSQL: " + sql);
    }
    return stmt;
}

// Returns array of row-objects for a SELECT query with optional string params
json Database::query(const std::string& sql, const std::vector<std::string>& params) {
    SQLiteStatement stmt(prepare(sql));
    for (int i = 0; i < (int)params.size(); ++i) {
        sqlite3_bind_text(stmt.get(), i + 1, params[i].c_str(), -1, SQLITE_TRANSIENT);
    }
    json rows = json::array();
    int colCount = sqlite3_column_count(stmt.get());
    while (sqlite3_step(stmt.get()) == SQLITE_ROW) {
        json row = json::object();
        for (int c = 0; c < colCount; ++c) {
            const char* colName = sqlite3_column_name(stmt.get(), c);
            int colType = sqlite3_column_type(stmt.get(), c);
            if (colType == SQLITE_INTEGER)
                row[colName] = sqlite3_column_int(stmt.get(), c);
            else if (colType == SQLITE_FLOAT)
                row[colName] = sqlite3_column_double(stmt.get(), c);
            else if (colType == SQLITE_TEXT) {
                const char* val = (const char*)sqlite3_column_text(stmt.get(), c);
                row[colName] = val ? std::string(val) : std::string("");
            } else {
                row[colName] = nullptr;
            }
        }
        rows.push_back(row);
    }
    return rows;
}

// ── Transactions ──────────────────────────────────────────────────────────────
void Database::beginTransaction()  { exec("BEGIN TRANSACTION;"); }
void Database::commitTransaction() { exec("COMMIT;"); }
void Database::rollbackTransaction(){ exec("ROLLBACK;"); }

// ── Schema Creation ───────────────────────────────────────────────────────────
void Database::createTables() {
    exec(R"(
        CREATE TABLE IF NOT EXISTS staff_users (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            username      TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            full_name     TEXT NOT NULL,
            role          TEXT NOT NULL DEFAULT 'DISPATCHER',
            is_active     INTEGER NOT NULL DEFAULT 1,
            created_at    TEXT DEFAULT (datetime('now')),
            last_login    TEXT
        );
    )");

    exec(R"(
        CREATE TABLE IF NOT EXISTS drivers (
            id             INTEGER PRIMARY KEY AUTOINCREMENT,
            name           TEXT NOT NULL,
            phone          TEXT,
            license_number TEXT UNIQUE NOT NULL,
            status         TEXT NOT NULL DEFAULT 'AVAILABLE',
            current_lat    REAL,
            current_lng    REAL,
            total_trips    INTEGER DEFAULT 0,
            ambulance_id   INTEGER,
            created_at     TEXT DEFAULT (datetime('now'))
        );
    )");

    exec(R"(
        CREATE TABLE IF NOT EXISTS driver_accounts (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            username      TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            driver_id     INTEGER UNIQUE,
            is_active     INTEGER DEFAULT 1,
            created_at    TEXT DEFAULT (datetime('now')),
            last_login    TEXT,
            FOREIGN KEY (driver_id) REFERENCES drivers(id)
        );
    )");

    exec(R"(
        CREATE TABLE IF NOT EXISTS ambulances (
            id             INTEGER PRIMARY KEY AUTOINCREMENT,
            ambulance_id   TEXT UNIQUE NOT NULL,
            vehicle_number TEXT UNIQUE NOT NULL,
            type           TEXT NOT NULL,
            status         TEXT NOT NULL DEFAULT 'AVAILABLE',
            current_lat    REAL,
            current_lng    REAL,
            current_node   TEXT,
            equipment      TEXT,
            created_at     TEXT DEFAULT (datetime('now'))
        );
    )");

    exec(R"(
        CREATE TABLE IF NOT EXISTS hospitals (
            id                INTEGER PRIMARY KEY AUTOINCREMENT,
            hospital_id       TEXT UNIQUE NOT NULL,
            name              TEXT NOT NULL,
            address           TEXT,
            latitude          REAL NOT NULL,
            longitude         REAL NOT NULL,
            node_id           TEXT,
            phone             TEXT,
            emergency_capable INTEGER DEFAULT 1,
            created_at        TEXT DEFAULT (datetime('now'))
        );
    )");

    exec(R"(
        CREATE TABLE IF NOT EXISTS hospital_facilities (
            id             INTEGER PRIMARY KEY AUTOINCREMENT,
            hospital_id    INTEGER NOT NULL,
            facility_name  TEXT NOT NULL,
            available_beds INTEGER DEFAULT 0,
            total_beds     INTEGER DEFAULT 0,
            updated_at     TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (hospital_id) REFERENCES hospitals(id)
        );
    )");

    exec(R"(
        CREATE TABLE IF NOT EXISTS emergency_requests (
            id                    INTEGER PRIMARY KEY AUTOINCREMENT,
            emergency_id          TEXT UNIQUE NOT NULL,
            patient_name          TEXT,
            contact_number        TEXT,
            latitude              REAL NOT NULL,
            longitude             REAL NOT NULL,
            address               TEXT,
            location_from_gps     INTEGER DEFAULT 0,
            nearest_node          TEXT,
            emergency_type        TEXT NOT NULL,
            severity              TEXT NOT NULL,
            additional_info       TEXT,
            status                TEXT NOT NULL DEFAULT 'PENDING',
            source                TEXT NOT NULL DEFAULT 'APP',
            assigned_ambulance_id INTEGER,
            assigned_hospital_id  INTEGER,
            cancellation_reason   TEXT,
            created_at            TEXT DEFAULT (datetime('now')),
            assigned_at           TEXT,
            completed_at          TEXT,
            FOREIGN KEY (assigned_ambulance_id) REFERENCES ambulances(id),
            FOREIGN KEY (assigned_hospital_id)  REFERENCES hospitals(id)
        );
        CREATE INDEX IF NOT EXISTS idx_er_status    ON emergency_requests(status);
        CREATE INDEX IF NOT EXISTS idx_er_eid       ON emergency_requests(emergency_id);
        CREATE INDEX IF NOT EXISTS idx_er_created   ON emergency_requests(created_at);
    )");

    exec(R"(
        CREATE TABLE IF NOT EXISTS assignments (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            request_id    INTEGER NOT NULL,
            ambulance_id  INTEGER NOT NULL,
            driver_id     INTEGER NOT NULL,
            hospital_id   INTEGER,
            assigned_at   TEXT DEFAULT (datetime('now')),
            completed_at  TEXT,
            eta_minutes   REAL,
            distance_km   REAL,
            route_path    TEXT,
            is_simulated  INTEGER DEFAULT 1,
            FOREIGN KEY (request_id)   REFERENCES emergency_requests(id),
            FOREIGN KEY (ambulance_id) REFERENCES ambulances(id),
            FOREIGN KEY (driver_id)    REFERENCES drivers(id)
        );
    )");

    exec(R"(
        CREATE TABLE IF NOT EXISTS trip_status_history (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            emergency_id TEXT NOT NULL,
            request_id  INTEGER,
            status      TEXT NOT NULL,
            note        TEXT,
            updated_by  TEXT,
            timestamp   TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (request_id) REFERENCES emergency_requests(id)
        );
        CREATE INDEX IF NOT EXISTS idx_tsh_eid ON trip_status_history(emergency_id);
    )");

    exec(R"(
        CREATE TABLE IF NOT EXISTS maintenance_records (
            id             INTEGER PRIMARY KEY AUTOINCREMENT,
            ambulance_id   INTEGER NOT NULL,
            scheduled_date TEXT,
            completed_date TEXT,
            status         TEXT DEFAULT 'SCHEDULED',
            description    TEXT,
            notes          TEXT,
            created_at     TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (ambulance_id) REFERENCES ambulances(id)
        );
    )");

    exec(R"(
        CREATE TABLE IF NOT EXISTS emergency_audit_logs (
            id                INTEGER PRIMARY KEY AUTOINCREMENT,
            emergency_id      TEXT,
            action            TEXT NOT NULL,
            performed_by      TEXT,
            old_value         TEXT,
            new_value         TEXT,
            details           TEXT,
            timestamp         TEXT DEFAULT (datetime('now'))
        );
        CREATE INDEX IF NOT EXISTS idx_audit_eid ON emergency_audit_logs(emergency_id);
    )");

    exec(R"(
        CREATE TABLE IF NOT EXISTS notification_logs (
            id             INTEGER PRIMARY KEY AUTOINCREMENT,
            emergency_id   TEXT,
            masked_phone   TEXT,
            event_type     TEXT NOT NULL,
            provider       TEXT,
            status         TEXT,
            message_id     TEXT,
            error_message  TEXT,
            created_at     TEXT DEFAULT (datetime('now'))
        );
        CREATE INDEX IF NOT EXISTS idx_nl_eid ON notification_logs(emergency_id);
    )");

    exec(R"(
        CREATE TABLE IF NOT EXISTS location_requests (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            request_id      TEXT UNIQUE NOT NULL,
            token_hash      TEXT UNIQUE NOT NULL,
            recipient_phone TEXT NOT NULL,
            emergency_id    TEXT,
            status          TEXT DEFAULT 'SENT',
            latitude        REAL,
            longitude       REAL,
            accuracy        REAL,
            opened_at       TEXT,
            responded_at    TEXT,
            expires_at      TEXT NOT NULL,
            created_by      TEXT,
            created_at      TEXT DEFAULT (datetime('now'))
        );
        CREATE INDEX IF NOT EXISTS idx_lr_thash ON location_requests(token_hash);
        CREATE INDEX IF NOT EXISTS idx_lr_reqid ON location_requests(request_id);
        CREATE INDEX IF NOT EXISTS idx_lr_status ON location_requests(status);
    )");

    std::cout << "[DB] All tables created/verified.\n";
}

// ── Staff Users ───────────────────────────────────────────────────────────────
bool Database::createStaffUser(const std::string& username, const std::string& passwordHash,
                                const std::string& fullName, const std::string& role) {
    SQLiteStatement stmt(prepare(
        "INSERT OR IGNORE INTO staff_users (username,password_hash,full_name,role) "
        "VALUES (?,?,?,?);"));
    sqlite3_bind_text(stmt.get(),1,username.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),2,passwordHash.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),3,fullName.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),4,role.c_str(),-1,SQLITE_TRANSIENT);
    return sqlite3_step(stmt.get()) == SQLITE_DONE;
}

json Database::getStaffUser(const std::string& username) {
    auto rows = query("SELECT * FROM staff_users WHERE username=? AND is_active=1;", {username});
    return rows.empty() ? json(nullptr) : rows[0];
}

// ── Driver Accounts ───────────────────────────────────────────────────────────
bool Database::createDriverAccount(const std::string& username, const std::string& passwordHash,
                                    int driverId) {
    SQLiteStatement stmt(prepare(
        "INSERT OR IGNORE INTO driver_accounts (username,password_hash,driver_id) VALUES (?,?,?);"));
    sqlite3_bind_text(stmt.get(),1,username.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),2,passwordHash.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt.get(),3,driverId);
    return sqlite3_step(stmt.get()) == SQLITE_DONE;
}

json Database::getDriverAccount(const std::string& username) {
    auto rows = query(
        "SELECT da.*, d.name, d.phone, d.status AS driver_status "
        "FROM driver_accounts da JOIN drivers d ON da.driver_id=d.id "
        "WHERE da.username=? AND da.is_active=1;", {username});
    return rows.empty() ? json(nullptr) : rows[0];
}

// ── Drivers ───────────────────────────────────────────────────────────────────
int Database::createDriver(const std::string& name, const std::string& phone,
                            const std::string& license, const std::string& status) {
    SQLiteStatement stmt(prepare(
        "INSERT OR IGNORE INTO drivers (name,phone,license_number,status) VALUES (?,?,?,?);"));
    sqlite3_bind_text(stmt.get(),1,name.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),2,phone.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),3,license.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),4,status.c_str(),-1,SQLITE_TRANSIENT);
    if (sqlite3_step(stmt.get()) != SQLITE_DONE) return -1;
    return (int)sqlite3_last_insert_rowid(db);
}

json Database::getDriverById(int id) {
    auto rows = query(
        "SELECT d.*, a.ambulance_id as assigned_ambulance_code "
        "FROM drivers d LEFT JOIN ambulances a ON d.ambulance_id=a.id WHERE d.id=?;",
        {std::to_string(id)});
    return rows.empty() ? json(nullptr) : rows[0];
}

json Database::getAllDrivers() {
    return query(
        "SELECT d.*, a.ambulance_id as assigned_ambulance_code, "
        "a.type as ambulance_type "
        "FROM drivers d LEFT JOIN ambulances a ON d.ambulance_id=a.id "
        "ORDER BY d.name;");
}

bool Database::updateDriverStatus(int id, const std::string& status) {
    SQLiteStatement stmt(prepare("UPDATE drivers SET status=? WHERE id=?;"));
    sqlite3_bind_text(stmt.get(),1,status.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt.get(),2,id);
    sqlite3_step(stmt.get());
    return sqlite3_changes(db) > 0;
}

bool Database::updateDriverLocation(int id, double lat, double lng) {
    SQLiteStatement stmt(prepare("UPDATE drivers SET current_lat=?,current_lng=? WHERE id=?;"));
    sqlite3_bind_double(stmt.get(),1,lat);
    sqlite3_bind_double(stmt.get(),2,lng);
    sqlite3_bind_int(stmt.get(),3,id);
    sqlite3_step(stmt.get());
    return sqlite3_changes(db) > 0;
}

bool Database::assignAmbulanceToDriver(int driverId, int ambulanceId) {
    SQLiteStatement stmt(prepare("UPDATE drivers SET ambulance_id=? WHERE id=?;"));
    sqlite3_bind_int(stmt.get(),1,ambulanceId);
    sqlite3_bind_int(stmt.get(),2,driverId);
    sqlite3_step(stmt.get());
    return sqlite3_changes(db) > 0;
}

// ── Ambulances ────────────────────────────────────────────────────────────────
int Database::createAmbulance(const std::string& ambulanceId, const std::string& vehicleNum,
                               const std::string& type, double lat, double lng,
                               const std::string& nodeId, const std::string& equipment) {
    SQLiteStatement stmt(prepare(
        "INSERT OR IGNORE INTO ambulances "
        "(ambulance_id,vehicle_number,type,current_lat,current_lng,current_node,equipment) "
        "VALUES (?,?,?,?,?,?,?);"));
    sqlite3_bind_text(stmt.get(),1,ambulanceId.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),2,vehicleNum.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),3,type.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_double(stmt.get(),4,lat);
    sqlite3_bind_double(stmt.get(),5,lng);
    sqlite3_bind_text(stmt.get(),6,nodeId.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),7,equipment.c_str(),-1,SQLITE_TRANSIENT);
    if (sqlite3_step(stmt.get()) != SQLITE_DONE) return -1;
    return (int)sqlite3_last_insert_rowid(db);
}

json Database::getAmbulanceByCode(const std::string& ambulanceId) {
    auto rows = query(
        "SELECT a.*, d.name as driver_name, d.phone as driver_phone, d.id as driver_db_id "
        "FROM ambulances a LEFT JOIN drivers d ON d.ambulance_id=a.id "
        "WHERE a.ambulance_id=?;", {ambulanceId});
    return rows.empty() ? json(nullptr) : rows[0];
}

json Database::getAmbulanceByDbId(int id) {
    auto rows = query(
        "SELECT a.*, d.name as driver_name, d.id as driver_db_id "
        "FROM ambulances a LEFT JOIN drivers d ON d.ambulance_id=a.id WHERE a.id=?;",
        {std::to_string(id)});
    return rows.empty() ? json(nullptr) : rows[0];
}

json Database::getAllAmbulances() {
    return query(
        "SELECT a.*, d.name as driver_name, d.phone as driver_phone, "
        "d.status as driver_status, d.id as driver_db_id "
        "FROM ambulances a LEFT JOIN drivers d ON d.ambulance_id=a.id "
        "ORDER BY a.ambulance_id;");
}

json Database::getAvailableAmbulances() {
    return query(
        "SELECT a.*, d.name as driver_name, d.phone as driver_phone, d.id as driver_db_id "
        "FROM ambulances a LEFT JOIN drivers d ON d.ambulance_id=a.id "
        "WHERE a.status='AVAILABLE' AND d.status='AVAILABLE' "
        "ORDER BY a.ambulance_id;");
}

bool Database::updateAmbulanceStatus(const std::string& ambulanceId, const std::string& status) {
    SQLiteStatement stmt(prepare("UPDATE ambulances SET status=? WHERE ambulance_id=?;"));
    sqlite3_bind_text(stmt.get(),1,status.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),2,ambulanceId.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_step(stmt.get());
    return sqlite3_changes(db) > 0;
}

bool Database::updateAmbulanceLocation(const std::string& ambulanceId,
                                        double lat, double lng, const std::string& node) {
    SQLiteStatement stmt(prepare(
        "UPDATE ambulances SET current_lat=?,current_lng=?,current_node=? WHERE ambulance_id=?;"));
    sqlite3_bind_double(stmt.get(),1,lat);
    sqlite3_bind_double(stmt.get(),2,lng);
    sqlite3_bind_text(stmt.get(),3,node.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),4,ambulanceId.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_step(stmt.get());
    return sqlite3_changes(db) > 0;
}

// ── Hospitals ─────────────────────────────────────────────────────────────────
int Database::createHospital(const std::string& hospitalId, const std::string& name,
                              const std::string& address, double lat, double lng,
                              const std::string& nodeId, const std::string& phone) {
    SQLiteStatement stmt(prepare(
        "INSERT OR IGNORE INTO hospitals "
        "(hospital_id,name,address,latitude,longitude,node_id,phone) VALUES (?,?,?,?,?,?,?);"));
    sqlite3_bind_text(stmt.get(),1,hospitalId.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),2,name.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),3,address.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_double(stmt.get(),4,lat);
    sqlite3_bind_double(stmt.get(),5,lng);
    sqlite3_bind_text(stmt.get(),6,nodeId.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),7,phone.c_str(),-1,SQLITE_TRANSIENT);
    if (sqlite3_step(stmt.get()) != SQLITE_DONE) return -1;
    return (int)sqlite3_last_insert_rowid(db);
}

bool Database::addHospitalFacility(int hospitalDbId, const std::string& name, int avail, int total) {
    SQLiteStatement stmt(prepare(
        "INSERT INTO hospital_facilities (hospital_id,facility_name,available_beds,total_beds) "
        "VALUES (?,?,?,?);"));
    sqlite3_bind_int(stmt.get(),1,hospitalDbId);
    sqlite3_bind_text(stmt.get(),2,name.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt.get(),3,avail);
    sqlite3_bind_int(stmt.get(),4,total);
    return sqlite3_step(stmt.get()) == SQLITE_DONE;
}

json Database::getAllHospitals() {
    json hospitals = query("SELECT * FROM hospitals ORDER BY name;");
    for (auto& h : hospitals) {
        int hid = h["id"];
        h["facilities"] = query(
            "SELECT * FROM hospital_facilities WHERE hospital_id=?;",
            {std::to_string(hid)});
    }
    return hospitals;
}

json Database::getHospitalByCode(const std::string& hospitalId) {
    auto rows = query("SELECT * FROM hospitals WHERE hospital_id=?;", {hospitalId});
    if (rows.empty()) return json(nullptr);
    json h = rows[0];
    h["facilities"] = query("SELECT * FROM hospital_facilities WHERE hospital_id=?;",
                             {std::to_string((int)h["id"])});
    return h;
}

// ── Emergency Requests ────────────────────────────────────────────────────────
int Database::createEmergencyRequest(
        const std::string& emergencyId, const std::string& patientName,
        const std::string& contact, double lat, double lng,
        const std::string& address, bool gps, const std::string& nearestNode,
        const std::string& emergencyType, const std::string& severity,
        const std::string& additionalInfo, const std::string& source) {
    SQLiteStatement stmt(prepare(
        "INSERT INTO emergency_requests "
        "(emergency_id,patient_name,contact_number,latitude,longitude,address,"
        " location_from_gps,nearest_node,emergency_type,severity,additional_info,"
        " status,source) VALUES (?,?,?,?,?,?,?,?,?,?,?,'PENDING',?);"));
    sqlite3_bind_text(stmt.get(),1,emergencyId.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),2,patientName.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),3,contact.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_double(stmt.get(),4,lat);
    sqlite3_bind_double(stmt.get(),5,lng);
    sqlite3_bind_text(stmt.get(),6,address.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt.get(),7,gps?1:0);
    sqlite3_bind_text(stmt.get(),8,nearestNode.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),9,emergencyType.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),10,severity.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),11,additionalInfo.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),12,source.c_str(),-1,SQLITE_TRANSIENT);
    if (sqlite3_step(stmt.get()) != SQLITE_DONE) return -1;
    return (int)sqlite3_last_insert_rowid(db);
}

json Database::getEmergencyByCode(const std::string& emergencyId) {
    auto rows = query(
        "SELECT er.*, a.ambulance_id as ambulance_code, a.type as ambulance_type, "
        "a.current_lat as amb_lat, a.current_lng as amb_lng, "
        "h.name as hospital_name, h.phone as hospital_phone "
        "FROM emergency_requests er "
        "LEFT JOIN ambulances a ON er.assigned_ambulance_id=a.id "
        "LEFT JOIN hospitals h ON er.assigned_hospital_id=h.id "
        "WHERE er.emergency_id=?;", {emergencyId});
    if (rows.empty()) return json(nullptr);
    json r = rows[0];
    r["status_history"] = getStatusHistory(emergencyId);
    return r;
}

json Database::getAllEmergencies() {
    return query(
        "SELECT er.*, a.ambulance_id as ambulance_code, h.name as hospital_name "
        "FROM emergency_requests er "
        "LEFT JOIN ambulances a ON er.assigned_ambulance_id=a.id "
        "LEFT JOIN hospitals h ON er.assigned_hospital_id=h.id "
        "ORDER BY er.created_at DESC;");
}

json Database::getPendingEmergencies() {
    return query(
        "SELECT er.*, a.ambulance_id as ambulance_code "
        "FROM emergency_requests er "
        "LEFT JOIN ambulances a ON er.assigned_ambulance_id=a.id "
        "WHERE er.status IN ('PENDING','AWAITING_DISPATCH') "
        "ORDER BY CASE er.severity "
        "WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 "
        "WHEN 'MEDIUM' THEN 3 ELSE 4 END, er.created_at ASC;");
}

json Database::getActiveEmergencies() {
    return query(
        "SELECT er.*, a.ambulance_id as ambulance_code, a.current_lat as amb_lat, "
        "a.current_lng as amb_lng, h.name as hospital_name "
        "FROM emergency_requests er "
        "LEFT JOIN ambulances a ON er.assigned_ambulance_id=a.id "
        "LEFT JOIN hospitals h ON er.assigned_hospital_id=h.id "
        "WHERE er.status NOT IN ('COMPLETED','CANCELLED') "
        "ORDER BY er.created_at ASC;");
}

bool Database::updateEmergencyStatus(const std::string& emergencyId, const std::string& status) {
    std::string sql = "UPDATE emergency_requests SET status=?";
    if (status == "ASSIGNED")
        sql += ", assigned_at=datetime('now')";
    if (status == "COMPLETED" || status == "CANCELLED")
        sql += ", completed_at=datetime('now')";
    sql += " WHERE emergency_id=?;";
    SQLiteStatement stmt(prepare(sql));
    sqlite3_bind_text(stmt.get(),1,status.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),2,emergencyId.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_step(stmt.get());
    return sqlite3_changes(db) > 0;
}

bool Database::cancelEmergency(const std::string& emergencyId, const std::string& reason) {
    SQLiteStatement stmt(prepare(
        "UPDATE emergency_requests SET status='CANCELLED', cancellation_reason=?, "
        "completed_at=datetime('now') WHERE emergency_id=?;"));
    sqlite3_bind_text(stmt.get(),1,reason.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),2,emergencyId.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_step(stmt.get());
    return sqlite3_changes(db) > 0;
}

bool Database::deleteEmergency(const std::string& emergencyId) {
    auto rows = query("SELECT id FROM emergency_requests WHERE emergency_id=?;", {emergencyId});
    if (rows.empty()) return false;
    int reqDbId = rows[0]["id"].get<int>();

    beginTransaction();
    try {
        // Delete all child/foreign-key rows referencing this request
        exec("DELETE FROM assignments WHERE request_id=" + std::to_string(reqDbId) + ";");
        exec("DELETE FROM trip_status_history WHERE request_id=" + std::to_string(reqDbId) +
             " OR emergency_id='" + emergencyId + "';");
        exec("DELETE FROM emergency_audit_logs WHERE emergency_id='" + emergencyId + "';");
        exec("DELETE FROM emergency_requests WHERE id=" + std::to_string(reqDbId) + ";");
        commitTransaction();
        return true;
    } catch (const std::exception& e) {
        rollbackTransaction();
        std::cerr << "[DB] deleteEmergency failed for " << emergencyId << ": " << e.what() << "\n";
        throw;
    }
}

bool Database::setEmergencyAssignment(const std::string& emergencyId,
                                       int ambulanceDbId, int hospitalDbId) {
    SQLiteStatement stmt(prepare(
        "UPDATE emergency_requests SET assigned_ambulance_id=?, assigned_hospital_id=?, "
        "status='ASSIGNED', assigned_at=datetime('now') WHERE emergency_id=?;"));
    if (ambulanceDbId > 0)
        sqlite3_bind_int(stmt.get(),1,ambulanceDbId);
    else
        sqlite3_bind_null(stmt.get(),1);
    if (hospitalDbId > 0)
        sqlite3_bind_int(stmt.get(),2,hospitalDbId);
    else
        sqlite3_bind_null(stmt.get(),2);
    sqlite3_bind_text(stmt.get(),3,emergencyId.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_step(stmt.get());
    return sqlite3_changes(db) > 0;
}

// ── Assignments ───────────────────────────────────────────────────────────────
int Database::createAssignment(int requestDbId, int ambulanceDbId, int driverDbId,
                                int hospitalDbId, double eta, double distKm,
                                const std::string& routePath) {
    SQLiteStatement stmt(prepare(
        "INSERT INTO assignments "
        "(request_id,ambulance_id,driver_id,hospital_id,eta_minutes,distance_km,route_path) "
        "VALUES (?,?,?,?,?,?,?);"));
    sqlite3_bind_int(stmt.get(),1,requestDbId);
    sqlite3_bind_int(stmt.get(),2,ambulanceDbId);
    sqlite3_bind_int(stmt.get(),3,driverDbId);
    if (hospitalDbId > 0) sqlite3_bind_int(stmt.get(),4,hospitalDbId);
    else sqlite3_bind_null(stmt.get(),4);
    sqlite3_bind_double(stmt.get(),5,eta);
    sqlite3_bind_double(stmt.get(),6,distKm);
    sqlite3_bind_text(stmt.get(),7,routePath.c_str(),-1,SQLITE_TRANSIENT);
    if (sqlite3_step(stmt.get()) != SQLITE_DONE) return -1;
    return (int)sqlite3_last_insert_rowid(db);
}

bool Database::completeAssignment(int requestDbId) {
    SQLiteStatement stmt(prepare(
        "UPDATE assignments SET completed_at=datetime('now') WHERE request_id=?;"));
    sqlite3_bind_int(stmt.get(),1,requestDbId);
    sqlite3_step(stmt.get());
    return sqlite3_changes(db) > 0;
}

// ── Trip Status History ───────────────────────────────────────────────────────
bool Database::addStatusHistory(const std::string& emergencyId, int requestDbId,
                                 const std::string& status, const std::string& note,
                                 const std::string& updatedBy) {
    SQLiteStatement stmt(prepare(
        "INSERT INTO trip_status_history (emergency_id,request_id,status,note,updated_by) "
        "VALUES (?,?,?,?,?);"));
    sqlite3_bind_text(stmt.get(),1,emergencyId.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt.get(),2,requestDbId);
    sqlite3_bind_text(stmt.get(),3,status.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),4,note.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),5,updatedBy.c_str(),-1,SQLITE_TRANSIENT);
    return sqlite3_step(stmt.get()) == SQLITE_DONE;
}

json Database::getStatusHistory(const std::string& emergencyId) {
    return query(
        "SELECT status,note,updated_by,timestamp FROM trip_status_history "
        "WHERE emergency_id=? ORDER BY timestamp ASC;", {emergencyId});
}

// ── Audit Log ─────────────────────────────────────────────────────────────────
void Database::addAuditLog(const std::string& emergencyId, const std::string& action,
                            const std::string& performedBy, const std::string& details) {
    SQLiteStatement stmt(prepare(
        "INSERT INTO emergency_audit_logs (emergency_id,action,performed_by,details) "
        "VALUES (?,?,?,?);"));
    sqlite3_bind_text(stmt.get(),1,emergencyId.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),2,action.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),3,performedBy.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(),4,details.c_str(),-1,SQLITE_TRANSIENT);
    sqlite3_step(stmt.get());
}

// ── System Stats ──────────────────────────────────────────────────────────────
json Database::getSystemStats() {
    json stats;
    auto r1 = query("SELECT COUNT(*) as n FROM emergency_requests;");
    stats["total_requests"] = r1[0]["n"];
    auto r2 = query("SELECT COUNT(*) as n FROM emergency_requests WHERE status NOT IN ('COMPLETED','CANCELLED');");
    stats["active_requests"] = r2[0]["n"];
    auto r3 = query("SELECT COUNT(*) as n FROM emergency_requests WHERE status='COMPLETED';");
    stats["completed_trips"] = r3[0]["n"];
    auto r4 = query("SELECT COUNT(*) as n FROM ambulances WHERE status='AVAILABLE';");
    stats["available_ambulances"] = r4[0]["n"];
    auto r5 = query("SELECT COUNT(*) as n FROM ambulances;");
    stats["total_ambulances"] = r5[0]["n"];
    auto r6 = query("SELECT COUNT(*) as n FROM drivers WHERE status='AVAILABLE';");
    stats["available_drivers"] = r6[0]["n"];
    auto r7 = query("SELECT COUNT(*) as n FROM emergency_requests WHERE status IN ('PENDING','AWAITING_DISPATCH');");
    stats["pending_requests"] = r7[0]["n"];
    return stats;
}

// ── Location Requests ─────────────────────────────────────────────────────────
bool Database::createLocationRequest(const std::string& requestId,
                                     const std::string& tokenHash,
                                     const std::string& phone,
                                     const std::string& emergencyId,
                                     const std::string& expiresAt,
                                     const std::string& createdBy) {
    SQLiteStatement stmt(prepare(
        "INSERT INTO location_requests (request_id, token_hash, recipient_phone, emergency_id, expires_at, created_by) "
        "VALUES (?, ?, ?, ?, ?, ?);"));
    sqlite3_bind_text(stmt.get(), 1, requestId.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), 2, tokenHash.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), 3, phone.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), 4, emergencyId.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), 5, expiresAt.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), 6, createdBy.c_str(), -1, SQLITE_TRANSIENT);
    return sqlite3_step(stmt.get()) == SQLITE_DONE;
}

json Database::getLocationRequestByTokenHash(const std::string& tokenHash) {
    auto rows = query(
        "SELECT id, request_id, recipient_phone, emergency_id, status, "
        "expires_at, opened_at, responded_at, datetime('now') as now_time "
        "FROM location_requests WHERE token_hash=?;", {tokenHash});
    return rows.empty() ? json(nullptr) : rows[0];
}

json Database::getLocationRequestById(const std::string& requestId) {
    auto rows = query(
        "SELECT id, request_id, recipient_phone, emergency_id, status, "
        "latitude, longitude, accuracy, opened_at, responded_at, expires_at, created_at, created_by, "
        "CASE WHEN datetime('now') > expires_at AND status NOT IN ('RECEIVED','FAILED') THEN 1 ELSE 0 END as is_expired "
        "FROM location_requests WHERE request_id=?;", {requestId});
    return rows.empty() ? json(nullptr) : rows[0];
}

json Database::getActiveLocationRequests() {
    return query(
        "SELECT request_id, recipient_phone, emergency_id, status, "
        "latitude, longitude, accuracy, opened_at, responded_at, expires_at, created_at, created_by, "
        "CASE WHEN datetime('now') > expires_at AND status NOT IN ('RECEIVED','FAILED') THEN 'EXPIRED' ELSE status END as display_status "
        "FROM location_requests ORDER BY id DESC LIMIT 50;");
}

bool Database::recordLocationConsent(const std::string& requestId,
                                     double lat, double lng, double accuracy) {
    SQLiteStatement stmt(prepare(
        "UPDATE location_requests SET status='RECEIVED', latitude=?, longitude=?, accuracy=?, responded_at=datetime('now') "
        "WHERE request_id=?;"));
    sqlite3_bind_double(stmt.get(), 1, lat);
    sqlite3_bind_double(stmt.get(), 2, lng);
    sqlite3_bind_double(stmt.get(), 3, accuracy);
    sqlite3_bind_text(stmt.get(), 4, requestId.c_str(), -1, SQLITE_TRANSIENT);
    return sqlite3_step(stmt.get()) == SQLITE_DONE;
}

bool Database::markLocationRequestOpened(const std::string& requestId) {
    SQLiteStatement stmt(prepare(
        "UPDATE location_requests SET status=CASE WHEN status='SENT' THEN 'OPENED' ELSE status END, "
        "opened_at=COALESCE(opened_at, datetime('now')) "
        "WHERE request_id=?;"));
    sqlite3_bind_text(stmt.get(), 1, requestId.c_str(), -1, SQLITE_TRANSIENT);
    return sqlite3_step(stmt.get()) == SQLITE_DONE;
}

bool Database::linkEmergencyToLocationRequest(const std::string& requestId,
                                              const std::string& emergencyId) {
    SQLiteStatement stmt(prepare(
        "UPDATE location_requests SET emergency_id=? WHERE request_id=?;"));
    sqlite3_bind_text(stmt.get(), 1, emergencyId.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), 2, requestId.c_str(), -1, SQLITE_TRANSIENT);
    return sqlite3_step(stmt.get()) == SQLITE_DONE;
}

bool Database::updateEmergencyLocation(const std::string& emergencyId,
                                       double lat, double lng,
                                       const std::string& nearestNode,
                                       const std::string& address) {
    SQLiteStatement stmt(prepare(
        "UPDATE emergency_requests SET latitude=?, longitude=?, location_from_gps=1, "
        "nearest_node=?, address=? WHERE emergency_id=?;"));
    sqlite3_bind_double(stmt.get(), 1, lat);
    sqlite3_bind_double(stmt.get(), 2, lng);
    sqlite3_bind_text(stmt.get(), 3, nearestNode.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), 4, address.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), 5, emergencyId.c_str(), -1, SQLITE_TRANSIENT);
    return sqlite3_step(stmt.get()) == SQLITE_DONE;
}

