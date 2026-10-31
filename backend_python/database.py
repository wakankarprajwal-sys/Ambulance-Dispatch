"""
SQLite Database Layer for Emergency Ambulance Dispatch System (Python Port)
Maintains identical SQLite tables, schema, queries and indexing as C++ Database.cpp.
"""

import sqlite3
import os
import json
from typing import List, Dict, Any, Optional

DB_FILE = os.path.join(os.path.dirname(__file__), "data", "ambulance.db")

class Database:
    def __init__(self, db_path: str = DB_FILE):
        self.db_path = db_path
        os.makedirs(os.path.dirname(self.db_path), exist_ok=True)
        self.init_db()

    def get_connection(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, timeout=10.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode = WAL;")
        conn.execute("PRAGMA foreign_keys = ON;")
        return conn

    def init_db(self):
        conn = self.get_connection()
        cur = conn.cursor()

        # Staff Users
        cur.execute("""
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
        """)

        # Drivers
        cur.execute("""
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
        """)

        # Driver Accounts
        cur.execute("""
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
        """)

        # Ambulances
        cur.execute("""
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
        """)

        # Hospitals
        cur.execute("""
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
        """)

        # Hospital Facilities
        cur.execute("""
            CREATE TABLE IF NOT EXISTS hospital_facilities (
                id             INTEGER PRIMARY KEY AUTOINCREMENT,
                hospital_id    INTEGER NOT NULL,
                facility_name  TEXT NOT NULL,
                available_beds INTEGER DEFAULT 0,
                total_beds     INTEGER DEFAULT 0,
                updated_at     TEXT DEFAULT (datetime('now')),
                FOREIGN KEY (hospital_id) REFERENCES hospitals(id)
            );
        """)

        # Emergency Requests
        cur.execute("""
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
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_er_status  ON emergency_requests(status);")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_er_eid     ON emergency_requests(emergency_id);")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_er_created ON emergency_requests(created_at);")

        # Assignments
        cur.execute("""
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
        """)

        # Trip Status History
        cur.execute("""
            CREATE TABLE IF NOT EXISTS trip_status_history (
                id           INTEGER PRIMARY KEY AUTOINCREMENT,
                emergency_id TEXT NOT NULL,
                request_id   INTEGER,
                status       TEXT NOT NULL,
                timestamp    TEXT DEFAULT (datetime('now')),
                note         TEXT,
                updated_by   TEXT
            );
        """)

        # Maintenance Records
        cur.execute("""
            CREATE TABLE IF NOT EXISTS maintenance_records (
                id             INTEGER PRIMARY KEY AUTOINCREMENT,
                ambulance_id   INTEGER NOT NULL,
                scheduled_date TEXT,
                completed_date TEXT,
                status         TEXT NOT NULL DEFAULT 'PENDING',
                description    TEXT,
                created_at     TEXT DEFAULT (datetime('now')),
                FOREIGN KEY (ambulance_id) REFERENCES ambulances(id)
            );
        """)

        # Audit Logs
        cur.execute("""
            CREATE TABLE IF NOT EXISTS emergency_audit_logs (
                id           INTEGER PRIMARY KEY AUTOINCREMENT,
                emergency_id TEXT,
                action       TEXT NOT NULL,
                performed_by TEXT NOT NULL,
                details      TEXT,
                timestamp    TEXT DEFAULT (datetime('now'))
            );
        """)

        # Location Requests (SMS location sharing)
        cur.execute("""
            CREATE TABLE IF NOT EXISTS location_requests (
                id              INTEGER PRIMARY KEY AUTOINCREMENT,
                request_id      TEXT UNIQUE NOT NULL,
                token_hash      TEXT UNIQUE NOT NULL,
                recipient_phone TEXT NOT NULL,
                emergency_id    TEXT,
                status          TEXT NOT NULL DEFAULT 'SENT',
                latitude        REAL,
                longitude       REAL,
                accuracy        REAL,
                expires_at      TEXT NOT NULL,
                opened_at       TEXT,
                responded_at    TEXT,
                created_at      TEXT DEFAULT (datetime('now')),
                created_by      TEXT
            );
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_loc_token_hash ON location_requests(token_hash);")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_loc_req_id     ON location_requests(request_id);")

        conn.commit()
        conn.close()

    def query(self, sql: str, params: tuple = ()) -> List[Dict[str, Any]]:
        conn = self.get_connection()
        try:
            cur = conn.cursor()
            cur.execute(sql, params)
            rows = [dict(r) for r in cur.fetchall()]
            return rows
        finally:
            conn.close()

    def query_one(self, sql: str, params: tuple = ()) -> Optional[Dict[str, Any]]:
        rows = self.query(sql, params)
        return rows[0] if rows else None

    def execute(self, sql: str, params: tuple = ()) -> int:
        conn = self.get_connection()
        try:
            cur = conn.cursor()
            cur.execute(sql, params)
            conn.commit()
            return cur.lastrowid
        finally:
            conn.close()

    def execute_non_query(self, sql: str, params: tuple = ()) -> int:
        conn = self.get_connection()
        try:
            cur = conn.cursor()
            cur.execute(sql, params)
            conn.commit()
            return cur.rowcount
        finally:
            conn.close()

    # ── Staff Users ──────────────────────────────────────────────────────────
    def create_staff_user(self, username: str, password_hash: str, full_name: str, role: str = "DISPATCHER") -> int:
        return self.execute(
            "INSERT INTO staff_users (username, password_hash, full_name, role) VALUES (?, ?, ?, ?);",
            (username, password_hash, full_name, role)
        )

    def get_staff_user(self, username: str) -> Optional[Dict[str, Any]]:
        return self.query_one(
            "SELECT * FROM staff_users WHERE username=? AND is_active=1;", (username,)
        )

    # ── Drivers ──────────────────────────────────────────────────────────────
    def create_driver(self, name: str, phone: str, license_number: str) -> int:
        return self.execute(
            "INSERT INTO drivers (name, phone, license_number) VALUES (?, ?, ?);",
            (name, phone, license_number)
        )

    def create_driver_account(self, username: str, password_hash: str, driver_id: int) -> int:
        return self.execute(
            "INSERT INTO driver_accounts (username, password_hash, driver_id) VALUES (?, ?, ?);",
            (username, password_hash, driver_id)
        )

    def get_driver_account(self, username: str) -> Optional[Dict[str, Any]]:
        return self.query_one(
            "SELECT da.*, d.name, d.phone, d.status AS driver_status "
            "FROM driver_accounts da JOIN drivers d ON da.driver_id=d.id "
            "WHERE da.username=? AND da.is_active=1;",
            (username,)
        )

    def get_driver_by_id(self, driver_id: int) -> Optional[Dict[str, Any]]:
        return self.query_one(
            "SELECT d.*, a.ambulance_id as assigned_ambulance_code "
            "FROM drivers d LEFT JOIN ambulances a ON d.ambulance_id=a.id WHERE d.id=?;",
            (driver_id,)
        )

    def get_all_drivers(self) -> List[Dict[str, Any]]:
        return self.query(
            "SELECT d.*, a.ambulance_id as assigned_ambulance_code, a.type as ambulance_type "
            "FROM drivers d LEFT JOIN ambulances a ON d.ambulance_id=a.id ORDER BY d.name;"
        )

    def update_driver_status(self, driver_id: int, status: str) -> bool:
        return self.execute_non_query(
            "UPDATE drivers SET status=? WHERE id=?;", (status, driver_id)
        ) > 0

    def update_driver_location(self, driver_id: int, lat: float, lng: float) -> bool:
        return self.execute_non_query(
            "UPDATE drivers SET current_lat=?, current_lng=? WHERE id=?;",
            (lat, lng, driver_id)
        ) > 0

    def assign_ambulance_to_driver(self, driver_id: int, ambulance_id: int) -> bool:
        return self.execute_non_query(
            "UPDATE drivers SET ambulance_id=? WHERE id=?;", (ambulance_id, driver_id)
        ) > 0

    # ── Ambulances ───────────────────────────────────────────────────────────
    def create_ambulance(self, amb_code: str, vehicle_number: str, amb_type: str,
                         lat: float, lng: float, node: str, equipment: str) -> int:
        return self.execute(
            "INSERT INTO ambulances (ambulance_id, vehicle_number, type, current_lat, current_lng, current_node, equipment) "
            "VALUES (?, ?, ?, ?, ?, ?, ?);",
            (amb_code, vehicle_number, amb_type, lat, lng, node, equipment)
        )

    def get_ambulance_by_code(self, amb_code: str) -> Optional[Dict[str, Any]]:
        return self.query_one(
            "SELECT a.*, d.name as driver_name, d.phone as driver_phone, d.id as driver_db_id "
            "FROM ambulances a LEFT JOIN drivers d ON d.ambulance_id=a.id "
            "WHERE a.ambulance_id=?;", (amb_code,)
        )

    def get_all_ambulances(self) -> List[Dict[str, Any]]:
        return self.query(
            "SELECT a.*, d.name as driver_name, d.phone as driver_phone, d.status as driver_status, d.id as driver_db_id "
            "FROM ambulances a LEFT JOIN drivers d ON d.ambulance_id=a.id ORDER BY a.ambulance_id;"
        )

    def get_available_ambulances(self) -> List[Dict[str, Any]]:
        return self.query(
            "SELECT a.*, d.name as driver_name, d.phone as driver_phone, d.id as driver_db_id "
            "FROM ambulances a LEFT JOIN drivers d ON d.ambulance_id=a.id "
            "WHERE a.status='AVAILABLE' AND d.status='AVAILABLE' ORDER BY a.ambulance_id;"
        )

    def update_ambulance_status(self, amb_code: str, status: str) -> bool:
        return self.execute_non_query(
            "UPDATE ambulances SET status=? WHERE ambulance_id=?;", (status, amb_code)
        ) > 0

    def update_ambulance_location(self, amb_code: str, lat: float, lng: float, node: str) -> bool:
        return self.execute_non_query(
            "UPDATE ambulances SET current_lat=?, current_lng=?, current_node=? WHERE ambulance_id=?;",
            (lat, lng, node, amb_code)
        ) > 0

    # ── Hospitals ────────────────────────────────────────────────────────────
    def create_hospital(self, hosp_id: str, name: str, address: str,
                        lat: float, lng: float, node: str, phone: str) -> int:
        return self.execute(
            "INSERT INTO hospitals (hospital_id, name, address, latitude, longitude, node_id, phone) "
            "VALUES (?, ?, ?, ?, ?, ?, ?);",
            (hosp_id, name, address, lat, lng, node, phone)
        )

    def add_hospital_facility(self, hosp_db_id: int, name: str, avail: int, total: int):
        self.execute(
            "INSERT INTO hospital_facilities (hospital_id, facility_name, available_beds, total_beds) "
            "VALUES (?, ?, ?, ?);",
            (hosp_db_id, name, avail, total)
        )

    def get_hospital_by_code(self, hosp_id: str) -> Optional[Dict[str, Any]]:
        h = self.query_one("SELECT * FROM hospitals WHERE hospital_id=?;", (hosp_id,))
        if not h:
            return None
        h["facilities"] = self.query("SELECT * FROM hospital_facilities WHERE hospital_id=?;", (h["id"],))
        return h

    def get_all_hospitals(self) -> List[Dict[str, Any]]:
        hospitals = self.query("SELECT * FROM hospitals ORDER BY name;")
        for h in hospitals:
            h["facilities"] = self.query("SELECT * FROM hospital_facilities WHERE hospital_id=?;", (h["id"],))
        return hospitals

    # ── Emergency Requests ───────────────────────────────────────────────────
    def create_emergency_request(self, eid: str, patient_name: str, contact: str,
                                 lat: float, lng: float, address: str,
                                 from_gps: bool, nearest_node: str,
                                 etype: str, severity: str, additional_info: str,
                                 source: str = "APP") -> int:
        return self.execute(
            "INSERT INTO emergency_requests (emergency_id, patient_name, contact_number, latitude, longitude, "
            "address, location_from_gps, nearest_node, emergency_type, severity, additional_info, source) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);",
            (eid, patient_name, contact, lat, lng, address, 1 if from_gps else 0,
             nearest_node, etype, severity, additional_info, source)
        )

    def get_emergency_by_code(self, eid: str) -> Optional[Dict[str, Any]]:
        row = self.query_one(
            "SELECT er.*, a.ambulance_id as ambulance_code, a.type as ambulance_type, "
            "a.current_lat as amb_lat, a.current_lng as amb_lng, "
            "h.name as hospital_name, h.phone as hospital_phone, "
            "h.latitude as hospital_lat, h.longitude as hospital_lng, "
            "h.address as hospital_address "
            "FROM emergency_requests er "
            "LEFT JOIN ambulances a ON er.assigned_ambulance_id=a.id "
            "LEFT JOIN hospitals h ON er.assigned_hospital_id=h.id "
            "WHERE er.emergency_id=?;", (eid,)
        )
        if not row:
            return None
        row["status_history"] = self.get_status_history(eid)
        return row

    def get_all_emergencies(self) -> List[Dict[str, Any]]:
        rows = self.query(
            "SELECT er.*, a.ambulance_id as ambulance_code, h.name as hospital_name "
            "FROM emergency_requests er "
            "LEFT JOIN ambulances a ON er.assigned_ambulance_id=a.id "
            "LEFT JOIN hospitals h ON er.assigned_hospital_id=h.id "
            "ORDER BY er.created_at DESC;"
        )
        for r in rows:
            r["status_history"] = self.get_status_history(r["emergency_id"])
        return rows

    def get_pending_emergencies(self) -> List[Dict[str, Any]]:
        rows = self.query(
            "SELECT er.*, a.ambulance_id as ambulance_code, h.name as hospital_name "
            "FROM emergency_requests er "
            "LEFT JOIN ambulances a ON er.assigned_ambulance_id=a.id "
            "LEFT JOIN hospitals h ON er.assigned_hospital_id=h.id "
            "WHERE er.status IN ('PENDING', 'AWAITING_DISPATCH') "
            "ORDER BY er.created_at DESC;"
        )
        for r in rows:
            r["status_history"] = self.get_status_history(r["emergency_id"])
        return rows

    def get_active_emergencies(self) -> List[Dict[str, Any]]:
        rows = self.query(
            "SELECT er.*, a.ambulance_id as ambulance_code, h.name as hospital_name "
            "FROM emergency_requests er "
            "LEFT JOIN ambulances a ON er.assigned_ambulance_id=a.id "
            "LEFT JOIN hospitals h ON er.assigned_hospital_id=h.id "
            "WHERE er.status NOT IN ('COMPLETED', 'CANCELLED') "
            "ORDER BY er.created_at DESC;"
        )
        for r in rows:
            r["status_history"] = self.get_status_history(r["emergency_id"])
        return rows

    def update_emergency_status(self, eid: str, status: str) -> bool:
        if status == "COMPLETED":
            return self.execute_non_query(
                "UPDATE emergency_requests SET status=?, completed_at=datetime('now') WHERE emergency_id=?;",
                (status, eid)
            ) > 0
        return self.execute_non_query(
            "UPDATE emergency_requests SET status=? WHERE emergency_id=?;", (status, eid)
        ) > 0

    def cancel_emergency(self, eid: str, reason: str) -> bool:
        return self.execute_non_query(
            "UPDATE emergency_requests SET status='CANCELLED', cancellation_reason=?, completed_at=datetime('now') "
            "WHERE emergency_id=?;", (reason, eid)
        ) > 0

    def delete_emergency(self, eid: str) -> bool:
        req = self.query_one("SELECT id FROM emergency_requests WHERE emergency_id=?;", (eid,))
        if not req:
            return False
        req_db_id = req["id"]
        conn = self.get_connection()
        try:
            cur = conn.cursor()
            cur.execute("DELETE FROM assignments WHERE request_id=?;", (req_db_id,))
            cur.execute("DELETE FROM trip_status_history WHERE request_id=? OR emergency_id=?;", (req_db_id, eid))
            cur.execute("DELETE FROM emergency_audit_logs WHERE emergency_id=?;", (eid,))
            cur.execute("DELETE FROM emergency_requests WHERE id=?;", (req_db_id,))
            conn.commit()
            return True
        finally:
            conn.close()

    def set_emergency_assignment(self, eid: str, amb_db_id: int, hosp_db_id: Optional[int]) -> bool:
        return self.execute_non_query(
            "UPDATE emergency_requests SET assigned_ambulance_id=?, assigned_hospital_id=?, "
            "status='ASSIGNED', assigned_at=datetime('now') WHERE emergency_id=?;",
            (amb_db_id, hosp_db_id, eid)
        ) > 0

    # ── Assignments ──────────────────────────────────────────────────────────
    def create_assignment(self, request_db_id: int, ambulance_db_id: int, driver_db_id: int,
                          hospital_db_id: Optional[int], eta: float, dist_km: float, route_path: str) -> int:
        return self.execute(
            "INSERT INTO assignments (request_id, ambulance_id, driver_id, hospital_id, eta_minutes, distance_km, route_path) "
            "VALUES (?, ?, ?, ?, ?, ?, ?);",
            (request_db_id, ambulance_db_id, driver_db_id, hospital_db_id, eta, dist_km, route_path)
        )

    def complete_assignment(self, request_db_id: int) -> bool:
        return self.execute_non_query(
            "UPDATE assignments SET completed_at=datetime('now') WHERE request_id=?;",
            (request_db_id,)
        ) > 0

    # ── Status History & Audit ───────────────────────────────────────────────
    def add_status_history(self, eid: str, request_db_id: int, status: str, note: str, updated_by: str) -> bool:
        return self.execute(
            "INSERT INTO trip_status_history (emergency_id, request_id, status, note, updated_by) "
            "VALUES (?, ?, ?, ?, ?);",
            (eid, request_db_id, status, note, updated_by)
        ) > 0

    def get_status_history(self, eid: str) -> List[Dict[str, Any]]:
        return self.query(
            "SELECT status, note, updated_by, timestamp FROM trip_status_history "
            "WHERE emergency_id=? ORDER BY timestamp ASC;",
            (eid,)
        )

    def add_audit_log(self, eid: str, action: str, performed_by: str, details: str) -> bool:
        return self.execute(
            "INSERT INTO emergency_audit_logs (emergency_id, action, performed_by, details) "
            "VALUES (?, ?, ?, ?);",
            (eid, action, performed_by, details)
        ) > 0

    # ── Location Requests ────────────────────────────────────────────────────
    def create_location_request(self, req_id: str, token_hash: str, phone: str,
                                emergency_id: str, expires_at: str, created_by: str) -> bool:
        return self.execute(
            "INSERT INTO location_requests (request_id, token_hash, recipient_phone, emergency_id, expires_at, created_by) "
            "VALUES (?, ?, ?, ?, ?, ?);",
            (req_id, token_hash, phone, emergency_id, expires_at, created_by)
        ) > 0

    def get_location_request_by_token_hash(self, token_hash: str) -> Optional[Dict[str, Any]]:
        return self.query_one(
            "SELECT id, request_id, recipient_phone, emergency_id, status, "
            "expires_at, opened_at, responded_at, datetime('now') as now_time "
            "FROM location_requests WHERE token_hash=?;",
            (token_hash,)
        )

    def get_location_request_by_id(self, req_id: str) -> Optional[Dict[str, Any]]:
        return self.query_one(
            "SELECT id, request_id, recipient_phone, emergency_id, status, "
            "latitude, longitude, accuracy, opened_at, responded_at, expires_at, created_at, created_by, "
            "CASE WHEN datetime('now') > expires_at AND status NOT IN ('RECEIVED','FAILED') THEN 1 ELSE 0 END as is_expired "
            "FROM location_requests WHERE request_id=?;",
            (req_id,)
        )

    def get_active_location_requests(self) -> List[Dict[str, Any]]:
        return self.query(
            "SELECT request_id, recipient_phone, emergency_id, status, "
            "latitude, longitude, accuracy, opened_at, responded_at, expires_at, created_at, created_by, "
            "CASE WHEN datetime('now') > expires_at AND status NOT IN ('RECEIVED','FAILED') THEN 'EXPIRED' ELSE status END as display_status "
            "FROM location_requests ORDER BY id DESC LIMIT 50;"
        )

    def record_location_consent(self, req_id: str, lat: float, lng: float, accuracy: float) -> bool:
        return self.execute_non_query(
            "UPDATE location_requests SET status='RECEIVED', latitude=?, longitude=?, accuracy=?, responded_at=datetime('now') "
            "WHERE request_id=?;",
            (lat, lng, accuracy, req_id)
        ) > 0

    def mark_location_request_opened(self, req_id: str) -> bool:
        return self.execute_non_query(
            "UPDATE location_requests SET status=CASE WHEN status='SENT' THEN 'OPENED' ELSE status END, "
            "opened_at=COALESCE(opened_at, datetime('now')) "
            "WHERE request_id=?;",
            (req_id,)
        ) > 0

    def link_emergency_to_location_request(self, req_id: str, eid: str) -> bool:
        return self.execute_non_query(
            "UPDATE location_requests SET emergency_id=? WHERE request_id=?;",
            (eid, req_id)
        ) > 0

    def update_emergency_location(self, eid: str, lat: float, lng: float, nearest_node: str, address: str) -> bool:
        return self.execute_non_query(
            "UPDATE emergency_requests SET latitude=?, longitude=?, location_from_gps=1, "
            "nearest_node=?, address=? WHERE emergency_id=?;",
            (lat, lng, nearest_node, address, eid)
        ) > 0

    # ── System Stats ─────────────────────────────────────────────────────────
    def get_system_stats(self) -> Dict[str, Any]:
        stats = {
            "totalEmergencies": 0,
            "activeEmergencies": 0,
            "pendingEmergencies": 0,
            "completedEmergencies": 0,
            "totalAmbulances": 0,
            "availableAmbulances": 0,
            "busyAmbulances": 0,
            "maintenanceAmbulances": 0,
            "totalHospitals": 0,
            "totalDrivers": 0
        }
        r = self.query_one(
            "SELECT "
            "COUNT(*) as total, "
            "SUM(CASE WHEN status NOT IN ('COMPLETED','CANCELLED') THEN 1 ELSE 0 END) as active, "
            "SUM(CASE WHEN status IN ('PENDING','AWAITING_DISPATCH') THEN 1 ELSE 0 END) as pending, "
            "SUM(CASE WHEN status='COMPLETED' THEN 1 ELSE 0 END) as completed "
            "FROM emergency_requests;"
        )
        if r:
            stats["totalEmergencies"] = r["total"] or 0
            stats["activeEmergencies"] = r["active"] or 0
            stats["pendingEmergencies"] = r["pending"] or 0
            stats["completedEmergencies"] = r["completed"] or 0

        r_amb = self.query_one(
            "SELECT "
            "COUNT(*) as total, "
            "SUM(CASE WHEN status='AVAILABLE' THEN 1 ELSE 0 END) as avail, "
            "SUM(CASE WHEN status IN ('BUSY','ASSIGNED','EN_ROUTE','PATIENT_PICKED_UP','TRANSPORTING','HOSPITAL_REACHED') THEN 1 ELSE 0 END) as busy, "
            "SUM(CASE WHEN status='MAINTENANCE' THEN 1 ELSE 0 END) as maint "
            "FROM ambulances;"
        )
        if r_amb:
            stats["totalAmbulances"] = r_amb["total"] or 0
            stats["availableAmbulances"] = r_amb["avail"] or 0
            stats["busyAmbulances"] = r_amb["busy"] or 0
            stats["maintenanceAmbulances"] = r_amb["maint"] or 0

        r_h = self.query_one("SELECT COUNT(*) as n FROM hospitals;")
        if r_h:
            stats["totalHospitals"] = r_h["n"] or 0

        r_d = self.query_one("SELECT COUNT(*) as n FROM drivers;")
        if r_d:
            stats["totalDrivers"] = r_d["n"] or 0

        return stats
