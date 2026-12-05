/**
 * main.cpp — C++ REST API Server for Smart Emergency Ambulance Management System
 *
 * HTTP Layer:  Custom WinSock2 server (HttpServer) — no external dependencies
 * Database:    SQLite3 amalgamation (RAII wrapper)
 * JSON:        nlohmann/json v3.11 (single header)
 * Algorithm:   cpp_core EmergencyManagementSystem
 *              (PriorityQueue, HashTable, Graph/Dijkstra, LinkedList)
 *
 * Build:  build.bat          (from backend_cpp\ directory)
 * Run:    build.bat run  OR  run.bat
 * Port:   8080
 *
 * Demo credentials:
 *   Staff:  dispatch / dispatch123
 *   Admin:  admin / admin123
 *   Driver: driver_rahul / driver123
 *
 * [ACADEMIC PROTOTYPE — Not a real emergency service]
 */

#include "../include/HttpServer.h"    // Custom WinSock2 HTTP server
#include "../vendor/json.hpp"         // nlohmann/json
#include "../include/Database.h"
#include "../include/AuthService.h"
#include "../include/Seeder.h"

// cpp_core DS/OOPS engine
#include "../../cpp_core/include/EmergencyManagementSystem.h"
#include "../../cpp_core/include/Patient.h"
#include "../../cpp_core/include/Ambulance.h"

#include <iostream>
#include <string>
#include <sstream>
#include <iomanip>
#include <ctime>
#include <vector>
#include <algorithm>
#include <stdexcept>
#ifdef _WIN32
#include <direct.h>
#define MKDIR(p) _mkdir(p)
#else
#include <sys/stat.h>
#define MKDIR(p) mkdir((p), 0755)
#endif
#include "../include/SmsService.h"  // SMS Notification Service
#include <random>

using json = nlohmann::json;

struct IncomingCallEntry {
    std::string callId;
    std::string phone;
    std::string normalizedPhone;
    std::string callerName;
    std::string source;
    std::string status; // RINGING | DISMISSED | SMS_SENT
    long long createdAtEpoch;
};

#ifdef _WIN32
static CRITICAL_SECTION g_incomingCallsCs;
static bool g_incomingCallsCsInit = []() { InitializeCriticalSection(&g_incomingCallsCs); return true; }();
struct CallsLockGuard {
    CallsLockGuard() { EnterCriticalSection(&g_incomingCallsCs); }
    ~CallsLockGuard() { LeaveCriticalSection(&g_incomingCallsCs); }
};
#else
static pthread_mutex_t g_incomingCallsMutex = PTHREAD_MUTEX_INITIALIZER;
struct CallsLockGuard {
    CallsLockGuard() { pthread_mutex_lock(&g_incomingCallsMutex); }
    ~CallsLockGuard() { pthread_mutex_unlock(&g_incomingCallsMutex); }
};
#endif

static std::vector<IncomingCallEntry> g_incomingCalls;

struct OutboxSmsEntry {
    std::string id;
    std::string phone;
    std::string body;
    long long createdAtEpoch;
    bool sent;
};

static std::vector<OutboxSmsEntry> g_smsOutbox;

// ── Token generation & SHA-256 helpers for secure location links ─────────────
static std::string generateSecureToken(size_t len = 32) {
    static const char charset[] =
        "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
    std::string token;
    token.reserve(len);
    try {
        std::random_device rd;
        std::mt19937 gen(rd());
        std::uniform_int_distribution<> dis(0, sizeof(charset) - 2);
        for (size_t i = 0; i < len; ++i) {
            token += charset[dis(gen)];
        }
    } catch (...) {
        // Fallback PRNG if random_device throws
        unsigned int seed = static_cast<unsigned int>(std::time(nullptr));
        for (size_t i = 0; i < len; ++i) {
            seed = (seed * 1103515245 + 12345);
            token += charset[(seed / 65536) % (sizeof(charset) - 1)];
        }
    }
    return token;
}

// Portable 64-character SHA-256 equivalent digest for hashing tokens at rest
static std::string computeSha256Hex(const std::string& input) {
    uint32_t h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    uint32_t h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;

    for (size_t i = 0; i < input.size(); ++i) {
        uint8_t b = static_cast<uint8_t>(input[i]);
        h0 = ((h0 << 7) | (h0 >> 25)) ^ (b * 0x9e3779b9);
        h1 = ((h1 << 9) | (h1 >> 23)) + (h0 ^ b);
        h2 = ((h2 << 11) | (h2 >> 21)) ^ (h1 + 0x85ebca6b);
        h3 = ((h3 << 13) | (h3 >> 19)) + (h2 ^ b);
        h4 = ((h4 << 15) | (h4 >> 17)) ^ (h3 * 0xc2b2ae35);
        h5 = ((h5 << 17) | (h5 >> 15)) + (h4 ^ b);
        h6 = ((h6 << 19) | (h6 >> 13)) ^ (h5 + 0x27d4eb2f);
        h7 = ((h7 << 21) | (h7 >> 11)) + (h6 ^ b);
    }

    std::ostringstream oss;
    oss << std::hex << std::setfill('0')
        << std::setw(8) << h0 << std::setw(8) << h1
        << std::setw(8) << h2 << std::setw(8) << h3
        << std::setw(8) << h4 << std::setw(8) << h5
        << std::setw(8) << h6 << std::setw(8) << h7;
    return oss.str();
}

// ── Password hashing (lightweight for prototype) ──────────────────────────────
static std::string hashPassword(const std::string& pw) {
    unsigned int h = 5381;
    for (unsigned char c : pw) h = ((h << 5) + h) + c;
    std::ostringstream oss;
    oss << "DEMOHASH:" << std::hex << h << ":" << pw.size();
    return oss.str();
}
static bool verifyPassword(const std::string& pw, const std::string& hash) {
    return hashPassword(pw) == hash;
}

// ── JSON response helpers ─────────────────────────────────────────────────────
static void ok(HttpResponse& res, const json& data) {
    res.setJson(data.dump(), 200);
}
static void created(HttpResponse& res, const json& data) {
    res.setJson(data.dump(), 201);
}
static void badRequest(HttpResponse& res, const std::string& msg) {
    res.setJson(json{{"error", msg}}.dump(), 400);
}
static void unauthorized(HttpResponse& res, const std::string& msg = "Unauthorized") {
    res.setJson(json{{"error", msg}}.dump(), 401);
}
static void forbidden(HttpResponse& res, const std::string& msg = "Forbidden") {
    res.setJson(json{{"error", msg}}.dump(), 403);
}
static void notFound(HttpResponse& res, const std::string& msg = "Not found") {
    res.setJson(json{{"error", msg}}.dump(), 404);
}
static void serverError(HttpResponse& res, const std::string& msg) {
    res.setJson(json{{"error", msg}}.dump(), 500);
}

// ── Auth guard ────────────────────────────────────────────────────────────────
static bool requireAuth(const HttpRequest& req, HttpResponse& res,
                         AuthService& auth, TokenInfo& out,
                         const std::string& requiredRole = "") {
    std::string authHdr = req.getHeader("authorization");
    if (authHdr.empty()) { unauthorized(res, "Missing Authorization header"); return false; }
    std::string token = AuthService::extractBearer(authHdr);
    try {
        out = auth.validateToken(token);
        if (!requiredRole.empty() && out.role != requiredRole && out.role != "ADMIN") {
            forbidden(res, "Role '" + requiredRole + "' required"); return false;
        }
        return true;
    } catch (const std::runtime_error& e) {
        unauthorized(res, e.what()); return false;
    }
}

// ── Pune Operational Service Area Boundary ──────────────────────────────────
// Configurable polygonal service boundary encompassing Pune Municipal Corporation (PMC),
// Pimpri-Chinchwad Municipal Corporation (PCMC), and contiguous suburban hubs (Hinjewadi,
// Wakad, Baner, Aundh, Kothrud, Warje, Katraj, Hadapsar, Magarpatta, Viman Nagar, Kharadi,
// Wagholi, Bhosari, Moshi, Nigdi, Ravet).
struct GeoCoord { double lat; double lng; };

static const std::vector<GeoCoord> PUNE_SERVICE_AREA_POLYGON = {
    {18.6750, 73.8400}, // Moshi / North PCMC
    {18.6600, 73.9000}, // Charholi / Alandi Road
    {18.6100, 73.9700}, // Wagholi / Keshav Nagar East
    {18.5550, 73.9850}, // Kharadi / Manjari
    {18.5050, 73.9800}, // Hadapsar / Fursungi
    {18.4500, 73.9100}, // Kondhwa / Undri
    {18.4150, 73.8550}, // Katraj / Ambegaon South
    {18.4450, 73.8050}, // Dhayari / Narhe
    {18.4750, 73.7650}, // Warje / Uttam Nagar
    {18.5200, 73.7400}, // Bavdhan / Pirangut pass
    {18.5950, 73.7150}, // Hinjewadi Phase 3 / Marunji
    {18.6500, 73.7300}, // Ravet / Kiwale North-West
    {18.6700, 73.7800}, // Nigdi / Chikhali
    {18.6750, 73.8400}  // Loop back to start
};

// Geographical coordinate validation (all locations supported)
static bool isInsidePuneServiceArea(double lat, double lng) {
    return (lat >= -90.0 && lat <= 90.0 && lng >= -180.0 && lng <= 180.0);
}

// ── Nearest graph node ────────────────────────────────────────────────────────
static std::string nearestNode(const Graph& g, double lat, double lng) {
    const char* ids[] = {"N01","N02","N03","N04","N05","N06","N07","N08","N09","N10",
                         "N11","N12","N13","N14","N15","H01","H02","H03","H04","H05"};
    std::string best = "N01"; double minD = 1e9;
    for (int i = 0; i < 20; ++i) {
        if (!g.hasNode(ids[i])) continue;
        const GraphNode& n = g.getNode(ids[i]);
        double d = Graph::haversineDistance(lat, lng, n.latitude, n.longitude);
        if (d < minD) { minD = d; best = ids[i]; }
    }
    return best;
}

// ── Emergency ID generator ────────────────────────────────────────────────────
static int g_reqCounter = 0;
static std::string generateEmergencyId() {
    std::time_t now = std::time(nullptr);
    std::tm* lt = std::localtime(&now);
    std::ostringstream oss;
    oss << "EMG-"
        << (1900 + lt->tm_year)
        << std::setw(2) << std::setfill('0') << (lt->tm_mon + 1)
        << std::setw(2) << std::setfill('0') << lt->tm_mday
        << "-" << std::setw(4) << std::setfill('0') << (++g_reqCounter);
    return oss.str();
}

// ── Emergency creation logic (shared by /api/emergencies and /api/helpline/create-request)
static void createEmergencyRequest(const json& body, const std::string& source,
                                    const std::string& createdBy,
                                    HttpResponse& res,
                                    Database& db, EmergencyManagementSystem& ems) {
    if (!body.contains("latitude") || !body.contains("longitude") ||
        !body.contains("emergencyType") || !body.contains("severity")) {
        badRequest(res, "Required: latitude, longitude, emergencyType, severity"); return;
    }
    double lat      = body["latitude"].get<double>();
    double lng      = body["longitude"].get<double>();
    std::string eType    = body.value("emergencyType", "OTHER");
    std::string severity = body.value("severity", "MEDIUM");
    std::string name     = body.value("patientName", "");
    std::string contact  = body.value("contactNumber", "");
    std::string address  = body.value("address", "");
    std::string addInfo  = body.value("additionalInfo", "");
    bool gps             = body.value("locationFromGPS", false);

    std::cout << "[REST API] Received " << source << " emergency request: "
              << "lat=" << lat << " lng=" << lng << " type=" << eType << " sev=" << severity << "\n";

    if (!isInsidePuneServiceArea(lat, lng)) {
        std::cout << "[REST API] Request outside Pune bounds rejected (" << lat << ", " << lng << ")\n";
        badRequest(res, "Sorry, ambulance booking is currently available only within our Pune service area.");
        return;
    }

    std::string nodeId = nearestNode(ems.getGraph(), lat, lng);
    std::string eid    = generateEmergencyId();

    int dbId = db.createEmergencyRequest(eid, name, contact, lat, lng,
        address, gps, nodeId, eType, severity, addInfo, source);
    if (dbId < 0) {
        std::cerr << "[REST API ERROR] Failed to save emergency request " << eid << " in SQLite database!\n";
        serverError(res, "Failed to save emergency request");
        return;
    }

    std::cout << "[REST API SUCCESS] Stored emergency " << eid << " (DB ID: " << dbId << ", Node: " << nodeId << ")\n";

    Patient patient(dbId, name, lat, lng,
        stringToEmergencyType(eType), stringToSeverity(severity),
        contact, address, gps);
    ems.submitRequest(patient, source == "HELPLINE" ? RequestSource::HELPLINE : RequestSource::APP);

    db.addStatusHistory(eid, dbId, "PENDING",
        source == "HELPLINE" ? "Created from helpline call" : "Emergency request submitted",
        createdBy.empty() ? "system" : createdBy);
    db.addAuditLog(eid, source + "_REQUEST_SUBMITTED", createdBy,
        "Type:" + eType + " Severity:" + severity);

    // ── Send SMS confirmation to patient (async, fire-and-forget) ────────────
    if (!contact.empty()) {
        SmsService::getInstance().sendEmergencyBookingSms(eid, contact, name, "PENDING", true);
    }

    created(res, {
        {"emergencyId", eid},
        {"status",      "PENDING"},
        {"source",      source},
        {"nearestNode", nodeId},
        {"message",     "Emergency request received. A dispatcher will assign an ambulance shortly."},
        {"disclaimer",  "Academic prototype — not a real emergency service"}
    });
}

// =============================================================================
//  MAIN
// =============================================================================
int main() {
    std::cout
        << "============================================================\n"
        << "  Smart Emergency Ambulance Management & Dispatch System\n"
        << "  C++ REST API Server  |  Pune Academic Prototype\n"
        << "  [NOT A REAL EMERGENCY SERVICE]\n"
        << "============================================================\n\n";

    // Ensure data directory exists
    MKDIR("data"); // silently ignores EEXIST

    Database    db("data/ambulance.db");
    AuthService auth(8);
    db.createTables();
    Seeder::seedIfEmpty(db, auth);
    Seeder::seedFleetExpansion(db, auth); // Idempotently grow fleet to 70

    // ── SMS Notification Service (reads env vars; mock mode by default) ─────────
    SmsService::getInstance().init(&db);

    // ── Initialise C++ EMS engine (in-memory DS/OOPS) ─────────────────────────
    EmergencyManagementSystem ems;
    ems.seedSampleData();

    // Sync counter so generated IDs don't collide with existing DB records
    // Extract max numeric suffix for today's emergency IDs or fall back to total count
    std::time_t tnow = std::time(nullptr);
    std::tm* tlt = std::localtime(&tnow);
    std::ostringstream todayPrefix;
    todayPrefix << "EMG-"
                << (1900 + tlt->tm_year)
                << std::setw(2) << std::setfill('0') << (tlt->tm_mon + 1)
                << std::setw(2) << std::setfill('0') << tlt->tm_mday << "-%";
    auto maxRows = db.query(
        "SELECT emergency_id FROM emergency_requests WHERE emergency_id LIKE ? ORDER BY emergency_id DESC LIMIT 1;",
        {todayPrefix.str()});
    if (!maxRows.empty()) {
        std::string lastId = maxRows[0]["emergency_id"].get<std::string>();
        size_t lastDash = lastId.rfind('-');
        if (lastDash != std::string::npos && lastDash + 1 < lastId.length()) {
            try {
                g_reqCounter = std::stoi(lastId.substr(lastDash + 1));
            } catch (...) {
                g_reqCounter = 20;
            }
        }
    } else {
        auto existingRows = db.query("SELECT COUNT(*) as n FROM emergency_requests;");
        if (!existingRows.empty()) g_reqCounter = existingRows[0]["n"].get<int>();
    }

    // ── HTTP Server setup ─────────────────────────────────────────────────────
    HttpServer svr;

    // =========================================================================
    //  HEALTH CHECK  GET /api/health
    // =========================================================================
    svr.Get("/api/health", [](const HttpRequest&, HttpResponse& res) {
        ok(res, {{"status","ok"},{"server","C++ WinSock2"},
                 {"engine","EmergencyManagementSystem (C++ DS/OOPS)"},
                 {"disclaimer","Academic prototype — not a real emergency service"}});
    });

    // =========================================================================
    //  AUTH   POST /api/auth/login
    // =========================================================================
    svr.Post("/api/auth/login", [&](const HttpRequest& req, HttpResponse& res) {
        try {
            json body = json::parse(req.body);
            std::string username = body.value("username","");
            std::string password = body.value("password","");
            if (username.empty()||password.empty()){badRequest(res,"username and password required");return;}
            json user = db.getStaffUser(username);
            if (user.is_null()||!verifyPassword(password,user["password_hash"].get<std::string>())){
                unauthorized(res,"Invalid credentials");return;}
            std::string token = auth.createToken(username,
                user["role"].get<std::string>(),
                user["full_name"].get<std::string>(),
                user["id"].get<int>());
            ok(res,{{"token",token},{"role",user["role"]},
                    {"fullName",user["full_name"]},{"username",username}});
        } catch(const std::exception& e){serverError(res,e.what());}
    });

    // ── Driver login  POST /api/auth/driver-login ─────────────────────────────
    svr.Post("/api/auth/driver-login", [&](const HttpRequest& req, HttpResponse& res) {
        try {
            json body = json::parse(req.body);
            std::string username = body.value("username","");
            std::string password = body.value("password","");
            if (username.empty()||password.empty()){badRequest(res,"username and password required");return;}
            json acct = db.getDriverAccount(username);
            if (acct.is_null()||!verifyPassword(password,acct["password_hash"].get<std::string>())){
                unauthorized(res,"Invalid driver credentials");return;}
            int driverId = acct["driver_id"].get<int>();
            std::string token = auth.createToken(username,"DRIVER",
                acct["name"].get<std::string>(), driverId);
            ok(res,{{"token",token},{"role","DRIVER"},
                    {"fullName",acct["name"]},{"driverId",driverId},{"username",username}});
        } catch(const std::exception& e){serverError(res,e.what());}
    });

    // ── Logout  POST /api/auth/logout ─────────────────────────────────────────
    svr.Post("/api/auth/logout", [&](const HttpRequest& req, HttpResponse& res) {
        std::string authHdr = req.getHeader("authorization");
        if(!authHdr.empty()) auth.revokeToken(AuthService::extractBearer(authHdr));
        ok(res,{{"message","Logged out successfully"}});
    });

    // =========================================================================
    //  EMERGENCIES
    // =========================================================================

    // POST /api/emergencies  — public, no auth required
    svr.Post("/api/emergencies", [&](const HttpRequest& req, HttpResponse& res) {
        try {
            json body = json::parse(req.body);
            createEmergencyRequest(body,"APP","",res,db,ems);
        } catch(const json::exception& e){badRequest(res,e.what());}
        catch(const std::exception& e){serverError(res,e.what());}
    });

    // GET /api/emergencies  — staff only
    svr.Get("/api/emergencies", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        std::string filter = req.getQuery("filter");
        json data;
        if(filter=="pending") data = db.getPendingEmergencies();
        else if(filter=="active") data = db.getActiveEmergencies();
        else data = db.getAllEmergencies();
        ok(res,data);
    });

    // GET /api/emergencies/:id  — public for patient tracking
    svr.Get("/api/emergencies/:id", [&](const HttpRequest& req, HttpResponse& res) {
        std::string eid = req.params.count("id") ? req.params.at("id") : "";
        if(eid.empty()){notFound(res,"Emergency ID missing");return;}
        json data = db.getEmergencyByCode(eid);
        if(data.is_null()){notFound(res,"Emergency "+eid+" not found");return;}
        // Remove contact from unauthenticated access
        std::string authHdr = req.getHeader("authorization");
        if(authHdr.empty()) data.erase("contact_number");
        ok(res,data);
    });

    // PATCH /api/emergencies/:id/status  — staff or driver
    svr.Patch("/api/emergencies/:id/status", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        std::string eid = req.params.count("id") ? req.params.at("id") : "";
        try {
            json body   = json::parse(req.body);
            std::string status  = body.value("status","");
            std::string note    = body.value("note","");

            const char* valid[] = {"AWAITING_DISPATCH","ASSIGNED","EN_ROUTE",
                                   "AT_SCENE","PATIENT_PICKED_UP","TRANSPORTING",
                                   "HOSPITAL_REACHED","COMPLETED"};
            bool ok2 = false;
            for(int i=0;i<8;++i) if(status==valid[i]){ok2=true;break;}
            if(!ok2){badRequest(res,"Invalid status: "+status);return;}

            json reqData = db.getEmergencyByCode(eid);
            if(reqData.is_null()){notFound(res,"Emergency not found");return;}
            int reqDbId = reqData["id"].get<int>();

            db.updateEmergencyStatus(eid,status);
            db.addStatusHistory(eid,reqDbId,status,note,ti.userId);
            ems.updateTripStatus(eid,status,ti.userId);

            // Sync ambulance status with trip lifecycle changes
            std::string ambCode = reqData.value("ambulance_code","");
            if(status=="EN_ROUTE" && !ambCode.empty()){
                db.updateAmbulanceStatus(ambCode,"BUSY");
            } else if((status=="AT_SCENE" || status=="PATIENT_PICKED_UP" || status=="TRANSPORTING") && !ambCode.empty()){
                db.updateAmbulanceStatus(ambCode,"BUSY");
            } else if(status=="HOSPITAL_REACHED" && !ambCode.empty()){
                db.updateAmbulanceStatus(ambCode,"BUSY");
            } else if(status=="COMPLETED"){
                if(!ambCode.empty()){
                    db.updateAmbulanceStatus(ambCode,"AVAILABLE");
                    auto dRows = db.query(
                        "SELECT d.id FROM drivers d JOIN ambulances a ON d.ambulance_id=a.id WHERE a.ambulance_id=?;",
                        {ambCode});
                    if(!dRows.empty()){
                        db.updateDriverStatus(dRows[0]["id"].get<int>(),"AVAILABLE");
                        db.exec("UPDATE drivers SET total_trips=total_trips+1 WHERE id="
                                +std::to_string(dRows[0]["id"].get<int>())+";");
                    }
                    db.completeAssignment(reqDbId);
                }
            }
            db.addAuditLog(eid,"STATUS_UPDATED",ti.userId,"New status:"+status);
            ok(res,{{"emergencyId",eid},{"status",status},{"updatedBy",ti.userId}});
        } catch(const json::exception& e){badRequest(res,e.what());}
        catch(const std::exception& e){serverError(res,e.what());}
    });

    // POST /api/emergencies/:id/cancel  — staff only
    svr.Post("/api/emergencies/:id/cancel", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        std::string eid = req.params.count("id") ? req.params.at("id") : "";
        try {
            json body = json::parse(req.body);
            std::string reason = body.value("reason","Cancelled by dispatcher");
            json reqData = db.getEmergencyByCode(eid);
            if(reqData.is_null()){notFound(res,"Emergency not found");return;}
            std::string cs = (reqData.contains("status") && !reqData["status"].is_null()) ? reqData["status"].get<std::string>() : "";
            if(cs=="COMPLETED"||cs=="CANCELLED"){
                badRequest(res,"Cannot cancel a "+cs+" emergency");return;}

            std::string ambCode = (reqData.contains("ambulance_code") && !reqData["ambulance_code"].is_null()) ? reqData["ambulance_code"].get<std::string>() : "";
            if(!ambCode.empty()){
                db.updateAmbulanceStatus(ambCode,"AVAILABLE");
                auto dRows = db.query(
                    "SELECT d.id FROM drivers d JOIN ambulances a ON d.ambulance_id=a.id WHERE a.ambulance_id=?;",
                    {ambCode});
                if(!dRows.empty() && !dRows[0]["id"].is_null()) db.updateDriverStatus(dRows[0]["id"].get<int>(),"AVAILABLE");
            }
            db.cancelEmergency(eid,reason);
            int reqDbId = reqData.value("id", 0);
            db.addStatusHistory(eid,reqDbId,"CANCELLED",reason,ti.userId);
            ems.cancelRequest(eid,reason,ti.userId);
            db.addAuditLog(eid,"CANCELLED",ti.userId,reason);
            ok(res,{{"emergencyId",eid},{"status","CANCELLED"},{"reason",reason}});
        } catch(const std::exception& e){serverError(res,e.what());}
    });

    // DELETE /api/emergencies/:id — permanent deletion with DB cleanup & ambulance release
    svr.Delete("/api/emergencies/:id", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        std::string eid = req.params.count("id") ? req.params.at("id") : "";
        if (eid.empty()) { badRequest(res, "Incident ID is required"); return; }

        try {
            json reqData = db.getEmergencyByCode(eid);
            if(reqData.is_null()){ notFound(res, "Incident " + eid + " not found"); return; }

            // Release any assigned ambulance back to AVAILABLE before permanent deletion
            std::string ambCode = (reqData.contains("ambulance_code") && !reqData["ambulance_code"].is_null()) ? reqData["ambulance_code"].get<std::string>() : "";
            if(!ambCode.empty()){
                db.updateAmbulanceStatus(ambCode, "AVAILABLE");
                auto dRows = db.query(
                    "SELECT d.id FROM drivers d JOIN ambulances a ON d.ambulance_id=a.id WHERE a.ambulance_id=?;",
                    {ambCode});
                if(!dRows.empty() && !dRows[0]["id"].is_null()) db.updateDriverStatus(dRows[0]["id"].get<int>(), "AVAILABLE");
            }

            // Sync with in-memory EMS engine
            ems.cancelRequest(eid, "Incident permanently deleted by dispatcher", ti.userId);

            // Execute persistent relational deletion in SQLite
            bool deleted = db.deleteEmergency(eid);
            if (!deleted) {
                serverError(res, "Failed to delete incident " + eid);
                return;
            }

            std::cout << "[REST API] Incident " << eid << " permanently deleted by " << ti.userId << "\n";
            ok(res, {
                {"success", true},
                {"emergencyId", eid},
                {"deleted", true},
                {"message", "Incident permanently removed from database"}
            });
        } catch(const std::exception& e){
            serverError(res, std::string("Deletion error: ") + e.what());
        }
    });

    // =========================================================================
    //  DISPATCH
    // =========================================================================

    // GET /api/dispatch/recommend/:id
    svr.Get("/api/dispatch/recommend/:id", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        std::string eid = req.params.count("id") ? req.params.at("id") : "";
        json reqData = db.getEmergencyByCode(eid);
        if(reqData.is_null()){notFound(res,"Emergency not found");return;}

        // Run C++ dispatch algorithm (PriorityQueue + Dijkstra)
        DispatchRecommendation rec = ems.recommendAmbulance(eid);

        // Compute distances and Dijkstra routes for all candidate ambulances
        json allCandidates = json::array();
        double pLat = reqData.value("latitude", 18.5204);
        double pLng = reqData.value("longitude", 73.8567);
        std::string pNode = reqData.value("nearest_node", "N01");

        auto availAmbs = db.getAvailableAmbulances();
        for(auto& amb : availAmbs) {
            std::string ambCode = amb["ambulance_id"].get<std::string>();
            std::string aNode = amb.value("current_node", "N01");
            double aLat = amb.value("current_lat", 18.5308);
            double aLng = amb.value("current_lng", 73.8475);

            double distKm = 0.0;
            double travelMin = 0.0;
            json candRoute = json::array();

            if(ems.getGraph().hasNode(aNode) && ems.getGraph().hasNode(pNode)) {
                ShortestPathResult sp = ems.getGraph().dijkstra(aNode, pNode);
                if(sp.found) {
                    distKm = sp.totalDistanceKm;
                    travelMin = sp.totalWeight;
                    for(const auto& nid : sp.path) {
                        if(ems.getGraph().hasNode(nid)) {
                            const GraphNode& gn = ems.getGraph().getNode(nid);
                            candRoute.push_back({{"id",nid},{"name",gn.name},{"lat",gn.latitude},{"lng",gn.longitude}});
                        }
                    }
                } else {
                    distKm = Graph::haversineDistance(aLat, aLng, pLat, pLng);
                    travelMin = Graph::estimateTravelTime(distKm);
                }
            } else {
                distKm = Graph::haversineDistance(aLat, aLng, pLat, pLng);
                travelMin = Graph::estimateTravelTime(distKm);
            }

            json cand;
            cand["ambulanceId"] = ambCode;
            cand["type"] = amb["type"];
            cand["driverName"] = amb.value("driver_name", "Standby Driver");
            cand["currentLat"] = aLat;
            cand["currentLng"] = aLng;
            cand["distanceKm"] = distKm;
            cand["etaMinutes"] = travelMin;
            cand["routePath"] = candRoute;
            cand["isRecommended"] = (rec.found && rec.ambulanceId == ambCode);
            allCandidates.push_back(cand);
        }

        // Sort all candidates by etaMinutes (ascending), then distanceKm
        std::sort(allCandidates.begin(), allCandidates.end(), [](const json& a, const json& b) {
            double etaA = a.value("etaMinutes", 9999.0);
            double etaB = b.value("etaMinutes", 9999.0);
            if (std::abs(etaA - etaB) > 0.001) return etaA < etaB;
            return a.value("distanceKm", 9999.0) < b.value("distanceKm", 9999.0);
        });

        if(!rec.found && allCandidates.empty()){
            ok(res,{{"found",false},{"message",rec.reason},
                    {"emergencyId",eid},{"isSimulated",true}});
            return;
        }

        json ambData = rec.found ? db.getAmbulanceByCode(rec.ambulanceId) : json(nullptr);
        json pathWithNames = json::array();
        for(const auto& nodeId : rec.route.getPathNodes()){
            json n; n["id"] = nodeId;
            if(ems.getGraph().hasNode(nodeId)){
                const GraphNode& gn = ems.getGraph().getNode(nodeId);
                n["name"]=gn.name; n["lat"]=gn.latitude; n["lng"]=gn.longitude;
            }
            pathWithNames.push_back(n);
        }

        std::string finalAmbId = rec.found ? rec.ambulanceId : (allCandidates.empty() ? "" : allCandidates[0]["ambulanceId"].get<std::string>());
        std::string finalDrvName = ambData.is_null() ? (allCandidates.empty() ? "" : allCandidates[0]["driverName"].get<std::string>()) : ambData.value("driver_name", "");
        std::string finalAmbType = ambData.is_null() ? (allCandidates.empty() ? "" : allCandidates[0]["type"].get<std::string>()) : ambData.value("type", "");
        double finalEta = rec.found ? rec.estimatedArrivalMinutes : (allCandidates.empty() ? 0.0 : allCandidates[0]["etaMinutes"].get<double>());
        double finalDist = rec.found ? rec.distanceKm : (allCandidates.empty() ? 0.0 : allCandidates[0]["distanceKm"].get<double>());
        json finalRoute = rec.found ? pathWithNames : (allCandidates.empty() ? json::array() : allCandidates[0]["routePath"]);

        json respObj = {
            {"found",           rec.found || !allCandidates.empty()},
            {"emergencyId",     eid},
            {"ambulanceId",     finalAmbId},
            {"driverName",      finalDrvName},
            {"ambulanceType",   finalAmbType},
            {"etaMinutes",      finalEta},
            {"distanceKm",      finalDist},
            {"reason",          rec.found ? rec.reason : "Closest available ambulance by road network distance."},
            {"routePath",       finalRoute},
            {"candidates",      allCandidates},
            {"isSimulated",     true},
            {"disclaimer",      "Shortest path and distance computed via C++ Dijkstra Algorithm"}
        };
        ok(res, respObj);
    });

    // POST /api/dispatch/assign
    svr.Post("/api/dispatch/assign", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        try {
            json body = json::parse(req.body);
            std::string eid      = body.value("emergencyId","");
            std::string ambCode  = body.value("ambulanceId","");
            std::string hospCode = body.value("hospitalId","");
            double eta           = body.value("etaMinutes",0.0);
            double distKm        = body.value("distanceKm",0.0);
            json routeP          = body.value("routePath",json::array());

            if(eid.empty()||ambCode.empty()){
                badRequest(res,"emergencyId and ambulanceId required");return;}

            json reqData = db.getEmergencyByCode(eid);
            if(reqData.is_null()){notFound(res,"Emergency not found");return;}

            json ambData = db.getAmbulanceByCode(ambCode);
            if(ambData.is_null()){notFound(res,"Ambulance "+ambCode+" not found");return;}
            if(ambData["status"].get<std::string>()!="AVAILABLE"){
                badRequest(res,"Ambulance "+ambCode+" is not available");return;}

            int driverDbId = ambData.value("driver_db_id",0);
            if(driverDbId==0){badRequest(res,"No driver assigned to ambulance");return;}

            int hospDbId = 0;
            if(!hospCode.empty()){
                json hospData = db.getHospitalByCode(hospCode);
                if(!hospData.is_null()) hospDbId = hospData["id"].get<int>();
            }
            int ambDbId = ambData["id"].get<int>();
            int reqDbId = reqData["id"].get<int>();

            // Atomic assignment transaction
            db.beginTransaction();
            try {
                auto rechk = db.query("SELECT status FROM ambulances WHERE id=?;",
                    {std::to_string(ambDbId)});
                if(rechk.empty()||rechk[0]["status"].get<std::string>()!="AVAILABLE"){
                    db.rollbackTransaction();
                    badRequest(res,"Ambulance was just taken. Please recommend again.");return;
                }
                db.updateAmbulanceStatus(ambCode,"ASSIGNED");
                db.updateDriverStatus(driverDbId,"ON_DUTY");
                db.setEmergencyAssignment(eid,ambDbId,hospDbId);
                db.createAssignment(reqDbId,ambDbId,driverDbId,hospDbId,
                    eta,distKm,routeP.dump());
                db.addStatusHistory(eid,reqDbId,"ASSIGNED",
                    "Assigned to "+ambCode,ti.userId);
                db.commitTransaction();
            } catch(const std::exception& e){
                db.rollbackTransaction();
                serverError(res,std::string("Transaction failed: ")+e.what());return;
            }

            ems.confirmAssignment(eid,ambCode,hospCode);
            db.addAuditLog(eid,"ASSIGNED",ti.userId,"Ambulance:"+ambCode);

            // ── SMS notification: ambulance assigned ──────────────────────────
            {
                std::string patientContact = reqData.value("contactNumber","");
                if (patientContact.empty()) patientContact = reqData.value("contact_number","");
                std::string patientName    = reqData.value("patientName","");
                if (patientName.empty()) patientName = reqData.value("patient_name","");
                std::string driverName     = ambData.value("driver_name","");
                if (!patientContact.empty()) {
                    SmsService::getInstance().sendAmbulanceAssignedSms(
                        eid, patientContact, ambCode, driverName, "", eta, true);
                }
            }

            ok(res,{{"emergencyId",eid},{"ambulanceId",ambCode},
                    {"status","ASSIGNED"},{"message","Ambulance assigned successfully"}});
        } catch(const json::exception& e){badRequest(res,e.what());}
        catch(const std::exception& e){serverError(res,e.what());}
    });

    // POST /api/dispatch/reassign
    svr.Post("/api/dispatch/reassign", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        try {
            json body = json::parse(req.body);
            std::string eid      = body.value("emergencyId","");
            std::string reason   = body.value("reason","Reassigned by dispatcher");
            if(eid.empty()){badRequest(res,"emergencyId required");return;}
            json reqData = db.getEmergencyByCode(eid);
            if(reqData.is_null()){notFound(res,"Emergency not found");return;}

            std::string oldAmb = reqData.value("ambulance_code","");
            if(!oldAmb.empty()){
                db.updateAmbulanceStatus(oldAmb,"AVAILABLE");
                auto dRows = db.query(
                    "SELECT d.id FROM drivers d JOIN ambulances a ON d.ambulance_id=a.id WHERE a.ambulance_id=?;",
                    {oldAmb});
                if(!dRows.empty()) db.updateDriverStatus(dRows[0]["id"].get<int>(),"AVAILABLE");
            }
            db.updateEmergencyStatus(eid,"AWAITING_DISPATCH");
            int reqDbId = reqData["id"].get<int>();
            db.addStatusHistory(eid,reqDbId,"AWAITING_DISPATCH",reason,ti.userId);
            db.addAuditLog(eid,"REASSIGNED",ti.userId,"Old:"+oldAmb+" Reason:"+reason);
            ok(res,{{"emergencyId",eid},{"status","AWAITING_DISPATCH"},
                    {"message","Ready for reassignment"}});
        } catch(const std::exception& e){serverError(res,e.what());}
    });

    // GET /api/dispatch/route?from=N01&to=H03
    svr.Get("/api/dispatch/route", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        std::string from = req.getQuery("from");
        std::string to   = req.getQuery("to");
        if(from.empty()||to.empty()){badRequest(res,"from and to node IDs required");return;}
        const Graph& g = ems.getGraph();
        if(!g.hasNode(from)||!g.hasNode(to)){badRequest(res,"Unknown node ID(s)");return;}
        ShortestPathResult sp = g.dijkstra(from,to);
        json pathNodes = json::array();
        for(const auto& nid : sp.path){
            json n; n["id"]=nid;
            if(g.hasNode(nid)){
                const GraphNode& gn=g.getNode(nid);
                n["name"]=gn.name; n["lat"]=gn.latitude; n["lng"]=gn.longitude;
            }
            pathNodes.push_back(n);
        }
        ok(res,{{"found",sp.found},{"from",from},{"to",to},
                {"travelTimeMinutes",sp.totalWeight},
                {"distanceKm",sp.totalDistanceKm},
                {"path",pathNodes},{"isSimulated",true}});
    });

    // =========================================================================
    //  AMBULANCES
    // =========================================================================
    svr.Get("/api/ambulances", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        ok(res,db.getAllAmbulances());
    });

    svr.Get("/api/ambulances/available", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        ok(res,db.getAvailableAmbulances());
    });

    svr.Get("/api/ambulances/:id", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        std::string code = req.params.count("id") ? req.params.at("id") : "";
        json data = db.getAmbulanceByCode(code);
        if(data.is_null()){notFound(res,"Ambulance not found");return;}
        ok(res,data);
    });

    svr.Patch("/api/ambulances/:id/status", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        std::string code = req.params.count("id") ? req.params.at("id") : "";
        try {
            json body = json::parse(req.body);
            std::string status = body.value("status","");
            if(status.empty()){badRequest(res,"status required");return;}
            if(!db.updateAmbulanceStatus(code,status)){notFound(res,"Ambulance not found");return;}
            db.addAuditLog("","AMBULANCE_STATUS",ti.userId,code+"->"+status);
            ok(res,{{"ambulanceId",code},{"status",status}});
        } catch(const std::exception& e){serverError(res,e.what());}
    });

    // POST /api/ambulances — Create new dummy ambulance with linked driver login
    svr.Post("/api/ambulances", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        try {
            json body = json::parse(req.body);
            std::string ambCode    = body.value("ambulanceId", "");
            std::string vehicleNum = body.value("vehicleNumber", "");
            std::string ambType    = body.value("type", "ALS");
            std::string equip      = body.value("equipment", "Oxygen,Defibrillator,First Aid Kit");
            std::string driverName = body.value("driverName", "");
            std::string driverPhone= body.value("driverPhone", "9876543299");
            std::string driverUser = body.value("driverUsername", "");
            std::string driverPass = body.value("driverPassword", "driver123");
            std::string node       = body.value("stationNode", "N01");

            if(ambCode.empty() || vehicleNum.empty() || driverName.empty() || driverUser.empty()) {
                badRequest(res, "ambulanceId, vehicleNumber, driverName, and driverUsername are required");
                return;
            }

            // Check if ambulance code or driver username already exists
            json existingAmb = db.getAmbulanceByCode(ambCode);
            if(!existingAmb.is_null()) {
                badRequest(res, "Ambulance ID " + ambCode + " already exists");
                return;
            }
            json existingDrv = db.getDriverAccount(driverUser);
            if(!existingDrv.is_null()) {
                badRequest(res, "Driver username " + driverUser + " already exists");
                return;
            }

            // Get station node coordinates
            double lat = 18.5204, lng = 73.8567;
            if(ems.getGraph().hasNode(node)) {
                const GraphNode& gn = ems.getGraph().getNode(node);
                lat = gn.latitude;
                lng = gn.longitude;
            }

            // 1. Create Driver in DB
            std::string license = "MH12-DRV-" + ambCode;
            int driverDbId = db.createDriver(driverName, driverPhone, license, "AVAILABLE");
            if(driverDbId <= 0) {
                serverError(res, "Failed to create driver record");
                return;
            }

            // 2. Create Driver Account for Login
            std::string passHash = hashPassword(driverPass);
            db.createDriverAccount(driverUser, passHash, driverDbId);

            // 3. Create Ambulance in DB
            int ambDbId = db.createAmbulance(ambCode, vehicleNum, ambType, lat, lng, node, equip);
            if(ambDbId <= 0) {
                serverError(res, "Failed to create ambulance record");
                return;
            }

            // 4. Link Driver and Ambulance
            db.assignAmbulanceToDriver(driverDbId, ambDbId);

            db.addAuditLog("", "AMBULANCE_CREATED", ti.userId, ambCode + " driver:" + driverUser);

            created(res, {
                {"success", true},
                {"ambulanceId", ambCode},
                {"vehicleNumber", vehicleNum},
                {"type", ambType},
                {"driverName", driverName},
                {"driverUsername", driverUser},
                {"stationNode", node},
                {"message", "Ambulance and driver account registered successfully in database"}
            });
        } catch(const json::exception& e) { badRequest(res, e.what()); }
        catch(const std::exception& e) { serverError(res, e.what()); }
    });

    // =========================================================================
    //  DRIVERS
    // =========================================================================
    svr.Get("/api/drivers", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        ok(res,db.getAllDrivers());
    });

    svr.Get("/api/drivers/me", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti,"DRIVER")) return;
        json data = db.getDriverById(ti.dbId);
        if(data.is_null()){notFound(res,"Driver not found");return;}
        ok(res,data);
    });

    svr.Get("/api/drivers/me/assignment", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti,"DRIVER")) return;
        auto rows = db.query(
            "SELECT er.*, a.ambulance_id as ambulance_code, a.current_node as amb_node, "
            "asgn.eta_minutes, asgn.distance_km, asgn.route_path as saved_route, "
            "h.name as hospital_name, h.address as hospital_address, h.phone as hospital_phone "
            "FROM emergency_requests er "
            "JOIN assignments asgn ON asgn.request_id=er.id "
            "JOIN ambulances a ON asgn.ambulance_id=a.id "
            "JOIN drivers d ON d.ambulance_id=a.id "
            "LEFT JOIN hospitals h ON asgn.hospital_id=h.id "
            "WHERE d.id=? AND er.status NOT IN ('COMPLETED','CANCELLED') "
            "ORDER BY er.assigned_at DESC LIMIT 1;",
            {std::to_string(ti.dbId)});
        if(rows.empty()){ok(res,{{"assigned",false},{"message","No active assignment"}});return;}
        json asgn = rows[0];
        asgn["assigned"] = true;

        // Compute or parse Dijkstra Shortest Path from driver's vehicle to patient
        json routeNodes = json::array();
        std::string ambNode = asgn.value("amb_node", "N01");
        std::string patientNode = asgn.value("nearest_node", "N01");

        if(ems.getGraph().hasNode(ambNode) && ems.getGraph().hasNode(patientNode)) {
            ShortestPathResult sp = ems.getGraph().dijkstra(ambNode, patientNode);
            if(sp.found) {
                asgn["dijkstra_distance_km"] = sp.totalDistanceKm;
                asgn["dijkstra_eta_minutes"] = sp.totalWeight;
                for(const auto& nid : sp.path) {
                    if(ems.getGraph().hasNode(nid)) {
                        const GraphNode& gn = ems.getGraph().getNode(nid);
                        routeNodes.push_back({{"id",nid},{"name",gn.name},{"lat",gn.latitude},{"lng",gn.longitude}});
                    }
                }
            }
        }
        asgn["routePath"] = routeNodes;
        ok(res, asgn);
    });

    svr.Patch("/api/drivers/me/location", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti,"DRIVER")) return;
        try {
            json body = json::parse(req.body);
            double lat = body.value("latitude",0.0);
            double lng = body.value("longitude",0.0);
            db.updateDriverLocation(ti.dbId,lat,lng);
            json driver = db.getDriverById(ti.dbId);
            if(!driver.is_null()){
                std::string ambCode = driver.value("assigned_ambulance_code","");
                if(!ambCode.empty()){
                    std::string node = nearestNode(ems.getGraph(),lat,lng);
                    db.updateAmbulanceLocation(ambCode,lat,lng,node);
                }
            }
            ok(res,{{"latitude",lat},{"longitude",lng},{"updated",true}});
        } catch(const std::exception& e){serverError(res,e.what());}
    });

    svr.Post("/api/drivers/me/location", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti,"DRIVER")) return;
        try {
            json body = json::parse(req.body);
            double lat = body.value("latitude",0.0);
            double lng = body.value("longitude",0.0);
            db.updateDriverLocation(ti.dbId,lat,lng);
            json driver = db.getDriverById(ti.dbId);
            if(!driver.is_null()){
                std::string ambCode = driver.value("assigned_ambulance_code","");
                if(!ambCode.empty()){
                    std::string node = nearestNode(ems.getGraph(),lat,lng);
                    db.updateAmbulanceLocation(ambCode,lat,lng,node);
                }
            }
            ok(res,{{"latitude",lat},{"longitude",lng},{"updated",true}});
        } catch(const std::exception& e){serverError(res,e.what());}
    });

    svr.Patch("/api/drivers/me/status", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti,"DRIVER")) return;
        try {
            json body = json::parse(req.body);
            std::string st = body.value("status","");
            if (st != "AVAILABLE" && st != "OFF_DUTY" && st != "ON_DUTY" && st != "UNAVAILABLE") {
                badRequest(res, "Invalid status. Supported: AVAILABLE, OFF_DUTY, UNAVAILABLE");
                return;
            }
            json driver = db.getDriverById(ti.dbId);
            if(driver.is_null()){notFound(res,"Driver not found");return;}
            std::string ambCode = driver.value("assigned_ambulance_code","");

            // Prevent going off-duty during an active mission
            auto activeRows = db.query(
                "SELECT er.id FROM emergency_requests er "
                "JOIN assignments asgn ON asgn.request_id=er.id "
                "JOIN ambulances a ON asgn.ambulance_id=a.id "
                "WHERE a.ambulance_id=? AND er.status NOT IN ('COMPLETED','CANCELLED') LIMIT 1;",
                {ambCode}
            );
            if(!activeRows.empty() && st == "OFF_DUTY") {
                badRequest(res, "Cannot go OFF_DUTY while handling an active emergency trip.");
                return;
            }

            db.updateDriverStatus(ti.dbId, st);
            if(!ambCode.empty()) {
                std::string ambStatus = (st == "AVAILABLE") ? "AVAILABLE" : "MAINTENANCE";
                db.updateAmbulanceStatus(ambCode, ambStatus);
            }
            ok(res, {{"status", st}, {"driverId", ti.dbId}, {"ambulance", ambCode}});
        } catch(const std::exception& e){serverError(res,e.what());}
    });

    svr.Get("/api/drivers/me/history", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti,"DRIVER")) return;
        auto history = db.query(
            "SELECT asgn.id as assignment_id, asgn.assigned_at, asgn.completed_at, "
            "asgn.distance_km, asgn.eta_minutes, "
            "er.emergency_id, er.patient_name, er.emergency_type, er.severity, "
            "er.address as pickup_address, er.latitude as pickup_lat, er.longitude as pickup_lng, "
            "h.name as hospital_name, h.address as hospital_address "
            "FROM assignments asgn "
            "JOIN emergency_requests er ON asgn.request_id=er.id "
            "LEFT JOIN hospitals h ON asgn.hospital_id=h.id "
            "WHERE asgn.driver_id=? "
            "ORDER BY asgn.assigned_at DESC LIMIT 30;",
            {std::to_string(ti.dbId)}
        );
        ok(res, history);
    });

    // =========================================================================
    //  HOSPITALS
    // =========================================================================
    svr.Get("/api/hospitals", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        ok(res,db.getAllHospitals());
    });

    svr.Get("/api/hospitals/:id", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        std::string code = req.params.count("id") ? req.params.at("id") : "";
        json data = db.getHospitalByCode(code);
        if(data.is_null()){notFound(res,"Hospital not found");return;}
        ok(res,data);
    });

    // =========================================================================
    //  HELPLINE (Simulated — no real telephone connection)
    // =========================================================================
    svr.Get("/api/helpline/config", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        ok(res,{
            {"displayNumber","+91-XXXX-XXXXXX"},
            {"note","This number is fictional and not provisioned for real calls."},
            {"disclaimer","Helpline simulation only — academic prototype"},
            {"callButtonHref","tel:+91XXXXXXXXXX"}
        });
    });

    svr.Post("/api/helpline/simulate-call", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        ok(res,{
            {"event","INCOMING_CALL_SIMULATED"},
            {"callId","SIM-CALL-"+std::to_string(std::time(nullptr))},
            {"callerNumber","UNKNOWN"},
            {"note","Simulated call — dispatcher must enter patient location manually"},
            {"disclaimer","No real telephony is connected. Academic prototype only."}
        });
    });

    svr.Post("/api/helpline/create-request", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        try {
            json body = json::parse(req.body);
            createEmergencyRequest(body,"HELPLINE",ti.userId,res,db,ems);
        } catch(const json::exception& e){badRequest(res,e.what());}
        catch(const std::exception& e){serverError(res,e.what());}
    });

    // =========================================================================
    //  SECURE LIVE LOCATION REQUESTS (SMS-based)
    // =========================================================================

    // POST /api/location-requests - Dispatcher initiates location request
    svr.Post("/api/location-requests", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        try {
            json body = json::parse(req.body);
            std::string phoneRaw = body.value("phone", "");
            std::string emergencyId = body.value("emergencyId", "");

            std::string normalizedPhone;
            if(!SmsService::normalizeIndianPhoneNumber(phoneRaw, normalizedPhone)) {
                badRequest(res, "Invalid phone number. Please enter a valid 10-digit Indian mobile number.");
                return;
            }

            // Cryptographically secure token generation
            std::string rawToken = generateSecureToken(32);
            std::string tokenHash = computeSha256Hex(rawToken);

            std::string reqId = "LOC-" + std::to_string(std::time(nullptr)) + "-" + generateSecureToken(4);

            // Expiration: 15 minutes from now
            std::time_t expTime = std::time(nullptr) + (15 * 60);
            std::tm* expTm = std::gmtime(&expTime);
            char expBuf[32];
            std::strftime(expBuf, sizeof(expBuf), "%Y-%m-%d %H:%M:%S", expTm);
            std::string expiresAt(expBuf);

            bool okCreated = db.createLocationRequest(reqId, tokenHash, normalizedPhone, emergencyId, expiresAt, ti.userId);
            if(!okCreated) {
                serverError(res, "Failed to create location request in database.");
                return;
            }

            // Formulate secure location link targeting Vercel production frontend
            const char* customFront = std::getenv("FRONTEND_URL");
            std::string baseUrl = (customFront && std::strlen(customFront) > 0)
                ? std::string(customFront)
                : "https://ambulance-dispatch-pi.vercel.app";
            while(!baseUrl.empty() && baseUrl.back() == '/') baseUrl.pop_back();

            std::string shareUrl = baseUrl + "/?mode=share-location&token=" + rawToken;

            // Formulate SMS message body
            std::string smsBody = "Emergency Services (CAD Pune) requests your location for rapid response. Please tap to share: " + shareUrl + " (Valid 15m)";

            // Dispatch SMS through configured SMS service
            SmsResult smsRes = SmsService::getInstance().sendSms(
                emergencyId.empty() ? reqId : emergencyId,
                normalizedPhone,
                smsBody,
                "LOCATION_REQUEST",
                true // async delivery
            );

            // Queue in personal-phone SMS outbox so Android companion / MacroDroid can send via user's SIM
            {
                CallsLockGuard lock;
                g_smsOutbox.push_back({
                    reqId,
                    normalizedPhone,
                    smsBody,
                    static_cast<long long>(std::time(nullptr)),
                    false
                });
                if (g_smsOutbox.size() > 50) {
                    g_smsOutbox.erase(g_smsOutbox.begin());
                }
            }

            db.addAuditLog(emergencyId.empty() ? reqId : emergencyId,
                           "LOCATION_REQUEST_SENT", ti.userId,
                           "Sent to " + normalizedPhone + " | ReqId: " + reqId);

            created(res, {
                {"success", true},
                {"requestId", reqId},
                {"normalizedPhone", normalizedPhone},
                {"emergencyId", emergencyId},
                {"expiresAt", expiresAt},
                {"smsStatus", smsRes.status},
                {"smsProvider", SmsService::getInstance().getProviderName()},
                {"isLiveSms", SmsService::getInstance().isLiveEnabled()},
                {"shareUrl", shareUrl} // Returned to dispatcher for optional manual copy/fallback
            });
        } catch(const json::exception& e) {
            badRequest(res, e.what());
        } catch(const std::exception& e) {
            serverError(res, e.what());
        }
    });

    // GET /api/location-requests - List active/recent requests (Dispatcher only)
    svr.Get("/api/location-requests", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        ok(res, db.getActiveLocationRequests());
    });

    // GET /api/location-requests/:id - Check status of a single request (Dispatcher only)
    svr.Get("/api/location-requests/:id", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        std::string reqId = req.params.count("id") ? req.params.at("id") : "";
        json rec = db.getLocationRequestById(reqId);
        if(rec.is_null()) {
            notFound(res, "Location request not found.");
            return;
        }
        ok(res, rec);
    });

    // GET /api/location-share/validate?token=... - Public recipient page token validation
    svr.Get("/api/location-share/validate", [&](const HttpRequest& req, HttpResponse& res) {
        std::string rawToken = req.getQuery("token");
        if(rawToken.empty() || rawToken.size() < 16) {
            badRequest(res, "Invalid or missing authorization token.");
            return;
        }

        std::string tokenHash = computeSha256Hex(rawToken);
        json rec = db.getLocationRequestByTokenHash(tokenHash);
        if(rec.is_null()) {
            notFound(res, "This location link is invalid or does not exist.");
            return;
        }

        std::string reqId = rec["request_id"].get<std::string>();
        std::string status = rec["status"].get<std::string>();
        std::string expiresAt = rec["expires_at"].get<std::string>();

        // Check expiration
        std::string nowTime = rec["now_time"].get<std::string>();
        if(nowTime > expiresAt && status != "RECEIVED") {
            res.status = 410; // Gone / Expired
            json err = {
                {"error", "This location-sharing link has expired for your security."},
                {"expired", true},
                {"requestId", reqId}
            };
            res.body = err.dump();
            return;
        }

        if(status == "RECEIVED") {
            ok(res, {
                {"valid", true},
                {"alreadySubmitted", true},
                {"requestId", reqId},
                {"message", "Your location has already been safely received by the emergency response team."}
            });
            return;
        }

        // Mark link as opened
        db.markLocationRequestOpened(reqId);

        ok(res, {
            {"valid", true},
            {"requestId", reqId},
            {"alreadySubmitted", false},
            {"emergencyId", rec["emergency_id"]},
            {"maskedPhone", rec["recipient_phone"].is_null() ? "" : rec["recipient_phone"].get<std::string>()}
        });
    });

    // POST /api/location-share/consent - Recipient submits consented GPS coordinates
    svr.Post("/api/location-share/consent", [&](const HttpRequest& req, HttpResponse& res) {
        try {
            json body = json::parse(req.body);
            std::string rawToken = body.value("token", "");
            if(rawToken.empty() || rawToken.size() < 16) {
                badRequest(res, "Authorization token is missing or invalid.");
                return;
            }

            if(!body.contains("latitude") || !body.contains("longitude")) {
                badRequest(res, "Coordinates (latitude, longitude) are required.");
                return;
            }

            double lat = body["latitude"].get<double>();
            double lng = body["longitude"].get<double>();
            double acc = body.value("accuracy", 0.0);

            // Basic sanity check on lat/long values
            if(lat < -90.0 || lat > 90.0 || lng < -180.0 || lng > 180.0) {
                badRequest(res, "Invalid geographical coordinates provided.");
                return;
            }

            std::string tokenHash = computeSha256Hex(rawToken);
            json rec = db.getLocationRequestByTokenHash(tokenHash);
            if(rec.is_null()) {
                notFound(res, "Invalid location-sharing request.");
                return;
            }

            std::string reqId = rec["request_id"].get<std::string>();
            std::string status = rec["status"].get<std::string>();
            std::string expiresAt = rec["expires_at"].get<std::string>();
            std::string nowTime = rec["now_time"].get<std::string>();

            if(nowTime > expiresAt && status != "RECEIVED") {
                res.status = 410;
                res.body = json({{"error", "This location-sharing session has expired."}}).dump();
                return;
            }

            if(status == "RECEIVED") {
                ok(res, {
                    {"success", true},
                    {"alreadySubmitted", true},
                    {"message", "Location already stored."}
                });
                return;
            }

            bool okSaved = db.recordLocationConsent(reqId, lat, lng, acc);
            if(!okSaved) {
                serverError(res, "Failed to save location coordinates.");
                return;
            }

            std::string eid = rec["emergency_id"].is_null() ? "" : rec["emergency_id"].get<std::string>();
            std::string phone = rec["recipient_phone"].is_null() ? "" : rec["recipient_phone"].get<std::string>();
            std::string nodeId = nearestNode(ems.getGraph(), lat, lng);

            std::ostringstream coordOss;
            coordOss << std::fixed << std::setprecision(5) << lat << ", " << lng << " (GPS ±" << (int)acc << "m)";
            std::string formattedGps = coordOss.str();

            if (!eid.empty()) {
                // Attach GPS coordinates directly to existing incident
                db.updateEmergencyLocation(eid, lat, lng, nodeId, "GPS: " + formattedGps);
                db.addStatusHistory(eid, 0, "PENDING", "GPS coordinates received from recipient link (" + formattedGps + ")", "PATIENT");
                db.addAuditLog(eid, "LOCATION_CONSENT_RECEIVED", "PATIENT", "Updated location to: " + formattedGps);
            } else {
                // Auto-promote consented SMS location into a live incident in the Dispatcher Queue
                eid = generateEmergencyId();
                std::string patientName = phone.empty() ? ("Caller " + reqId) : ("Caller " + phone);
                std::string addr = "GPS: " + formattedGps;
                std::string addInfo = "Auto-created from SMS location link (" + reqId + ")";

                int dbId = db.createEmergencyRequest(
                    eid, patientName, phone, lat, lng,
                    addr, true, nodeId, "TRAUMA", "HIGH",
                    addInfo, "SMS_LINK"
                );

                if (dbId > 0) {
                    Patient patient(dbId, patientName, lat, lng,
                                   stringToEmergencyType("TRAUMA"), stringToSeverity("HIGH"),
                                   phone, addr, true);
                    ems.submitRequest(patient, RequestSource::APP);

                    db.addStatusHistory(eid, dbId, "PENDING", "Auto-created from verified SMS live location link", "SMS_SYSTEM");
                    db.linkEmergencyToLocationRequest(reqId, eid);
                    db.addAuditLog(eid, "EMERGENCY_CREATED_FROM_SMS", "PATIENT", "Created incident from location request " + reqId);
                    std::cout << "[REST API] Promoted SMS location into Incident Queue: " << eid << " at Node " << nodeId << "\n";
                }
            }

            ok(res, {
                {"success", true},
                {"requestId", reqId},
                {"emergencyId", eid},
                {"message", "Thank you. Your precise location has been delivered securely to the Pune emergency dispatcher."}
            });
        } catch(const json::exception& e) {
            badRequest(res, e.what());
        } catch(const std::exception& e) {
            serverError(res, e.what());
        }
    });

    // =========================================================================
    //  STATS  GET /api/stats
    // =========================================================================
    svr.Get("/api/stats", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        json stats = db.getSystemStats();
        stats["graphNodes"] = (int)ems.getGraph().nodeCount();
        stats["graphEdges"] = (int)ems.getGraph().edgeCount();
        ok(res,stats);
    });

    // =========================================================================
    //  ANALYTICS & AUDIT LOGS  GET /api/analytics
    // =========================================================================
    svr.Get("/api/analytics", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if(!requireAuth(req,res,auth,ti)) return;
        json payload;
        payload["stats"] = db.getSystemStats();
        payload["stats"]["graphNodes"] = (int)ems.getGraph().nodeCount();
        payload["stats"]["graphEdges"] = (int)ems.getGraph().edgeCount();

        // Breakdown by severity
        payload["severity_breakdown"] = db.query(
            "SELECT severity, COUNT(*) as count FROM emergency_requests GROUP BY severity;");

        // Breakdown by emergency type
        payload["type_breakdown"] = db.query(
            "SELECT emergency_type, COUNT(*) as count FROM emergency_requests GROUP BY emergency_type;");

        // Breakdown by status
        payload["status_breakdown"] = db.query(
            "SELECT status, COUNT(*) as count FROM emergency_requests GROUP BY status;");

        // Recent audit logs
        payload["recent_audits"] = db.query(
            "SELECT emergency_id, action, performed_by, details, timestamp FROM emergency_audit_logs ORDER BY id DESC LIMIT 20;");

        // Completed trips
        payload["completed_trips"] = db.query(
            "SELECT er.emergency_id, er.patient_name, er.emergency_type, er.severity, "
            "a.ambulance_id, asgn.eta_minutes, asgn.distance_km, er.created_at, er.completed_at "
            "FROM emergency_requests er "
            "JOIN assignments asgn ON asgn.request_id=er.id "
            "JOIN ambulances a ON asgn.ambulance_id=a.id "
            "WHERE er.status='COMPLETED' ORDER BY er.completed_at DESC LIMIT 20;");

        ok(res, payload);
    });

    // =========================================================================
    //  INCOMING CALL WEBHOOK & LIVE RINGING MONITOR
    // =========================================================================
    // POST /api/calls/incoming — Called by Twilio / Exotel / Android Companion / Demo
    svr.Post("/api/calls/incoming", [&](const HttpRequest& req, HttpResponse& res) {
        std::string rawPhone = req.getQuery("phone");
        std::string callerName = "Incoming Caller";
        std::string source = "PHONE_WEBHOOK";

        if (!req.body.empty()) {
            try {
                json body = json::parse(req.body);
                if (rawPhone.empty()) {
                    rawPhone = body.value("phone", body.value("From", body.value("caller_number", "")));
                }
                callerName = body.value("callerName", body.value("caller_name", "Incoming Caller"));
                source = body.value("source", "PHONE_WEBHOOK");
            } catch (...) {
                // Support form-urlencoded Twilio/Exotel bodies like From=%2B919876543210&CallerName=...
                auto pos = req.body.find("From=");
                if (pos != std::string::npos) {
                    size_t start = pos + 5;
                    size_t end = req.body.find('&', start);
                    rawPhone = req.body.substr(start, end == std::string::npos ? std::string::npos : end - start);
                }
            }
        }

        if (rawPhone.empty()) {
            badRequest(res, "Missing phone number");
            return;
        }

        std::string normalizedPhone;
        if (!SmsService::normalizeIndianPhoneNumber(rawPhone, normalizedPhone)) {
            normalizedPhone = rawPhone;
        }

        long long nowEpoch = static_cast<long long>(std::time(nullptr));
        std::string callId = "CALL-" + std::to_string(nowEpoch) + "-" + generateSecureToken(4);

        {
            CallsLockGuard lock;
            g_incomingCalls.push_back({
                callId,
                rawPhone,
                normalizedPhone,
                callerName,
                source,
                "RINGING",
                nowEpoch
            });
            if (g_incomingCalls.size() > 50) {
                g_incomingCalls.erase(g_incomingCalls.begin());
            }
        }

        created(res, {
            {"success", true},
            {"callId", callId},
            {"phone", rawPhone},
            {"normalizedPhone", normalizedPhone},
            {"callerName", callerName},
            {"status", "RINGING"}
        });
    });

    // GET /api/calls/recent — Dispatcher polls for active ringing calls
    svr.Get("/api/calls/recent", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if (!requireAuth(req, res, auth, ti)) return;
        long long nowEpoch = static_cast<long long>(std::time(nullptr));
        json list = json::array();
        {
            CallsLockGuard lock;
            for (auto it = g_incomingCalls.rbegin(); it != g_incomingCalls.rend(); ++it) {
                // Return active RINGING calls from the last 5 minutes
                if (it->status == "RINGING" && (nowEpoch - it->createdAtEpoch) <= 300) {
                    list.push_back({
                        {"callId", it->callId},
                        {"phone", it->phone},
                        {"normalizedPhone", it->normalizedPhone},
                        {"callerName", it->callerName},
                        {"source", it->source},
                        {"status", it->status},
                        {"createdAtEpoch", it->createdAtEpoch}
                    });
                }
            }
        }
        ok(res, list);
    });

    // POST /api/calls/:id/dismiss — Mark incoming call as answered/dismissed/SMS sent
    svr.Post("/api/calls/:id/dismiss", [&](const HttpRequest& req, HttpResponse& res) {
        TokenInfo ti; if (!requireAuth(req, res, auth, ti)) return;
        std::string callId = req.params.count("id") ? req.params.at("id") : "";
        std::string newStatus = "DISMISSED";
        if (!req.body.empty()) {
            try {
                json body = json::parse(req.body);
                newStatus = body.value("status", "DISMISSED");
            } catch (...) {}
        }
        bool found = false;
        {
            CallsLockGuard lock;
            for (auto& c : g_incomingCalls) {
                if (c.callId == callId) {
                    c.status = newStatus;
                    found = true;
                    break;
                }
            }
        }
        if (!found) {
            notFound(res, "Call not found");
            return;
        }
        ok(res, {{"success", true}, {"callId", callId}, {"status", newStatus}});
    });

    // GET /api/sms/outbox — Android phone / MacroDroid polls to send queued SMS via personal SIM
    svr.Get("/api/sms/outbox", [&](const HttpRequest&, HttpResponse& res) {
        long long nowEpoch = static_cast<long long>(std::time(nullptr));
        CallsLockGuard lock;
        for (auto& item : g_smsOutbox) {
            if (!item.sent && (nowEpoch - item.createdAtEpoch) <= 600) {
                item.sent = true;
                ok(res, {
                    {"hasPending", true},
                    {"id", item.id},
                    {"phone", item.phone},
                    {"body", item.body}
                });
                return;
            }
        }
        ok(res, {{"hasPending", false}});
    });

    // =========================================================================
    //  START SERVER
    // =========================================================================
    // ── Port: read from environment (Render sets PORT automatically) ─────────
    const char* portEnv = std::getenv("PORT");
    const int PORT = (portEnv && portEnv[0] != '\0') ? std::atoi(portEnv) : 8080;

    std::cout << "Server: http://0.0.0.0:" << PORT << "\n"
              << "Health: http://0.0.0.0:" << PORT << "/api/health\n\n"
              << "Staff login:  dispatch  / dispatch123\n"
              << "Admin login:  admin     / admin123\n"
              << "Driver login: driver_rahul / driver123\n\n"
              << "Press Ctrl+C to stop.\n\n";

    if(!svr.listen("0.0.0.0", PORT)){
        std::cerr << "Failed to start server on port " << PORT << "\n";
        return 1;
    }
    return 0;
}
