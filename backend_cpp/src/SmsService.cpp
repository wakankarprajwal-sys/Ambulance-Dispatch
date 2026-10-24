/**
 * SmsService.cpp — Cross-platform SMS Gateway Integration
 *
 * Threading:
 *   Windows (MinGW win32 thread model) — CreateThread / CRITICAL_SECTION
 *   Linux (pthreads)                   — pthread_create / pthread_mutex_t
 *
 * std::thread and std::mutex are intentionally NOT used because MinGW with
 * the win32 thread model does not ship a working <thread>/<mutex>.
 *
 * Live HTTPS SMS:
 *   Windows — WinINet (already linked via -lwininet in build.bat)
 *   Linux   — Stub only; SmsService::init() forces MOCK_DEV on Linux.
 *             Add libcurl for live Linux SMS if required in future.
 *
 * SMS_ENABLED=0 → mock/log on all platforms (safe default for Render demo)
 * SMS_ENABLED=1 → live on Windows; still mock on Linux (no WinINet)
 */

#include "../include/SmsService.h"
#include "../include/Database.h"
#include <iostream>
#include <sstream>
#include <iomanip>
#include <cstdlib>
#include <cstring>
#include <cctype>
#include <ctime>
#include <algorithm>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <wininet.h>
#else
#include <pthread.h>
#include <unistd.h>
#endif

using json = nlohmann::json;

// ─────────────────────────────────────────────────────────────────────────────
//  Async task payload — heap-allocated, freed by the worker thread
// ─────────────────────────────────────────────────────────────────────────────
struct AsyncSmsTask {
    SmsService* service;
    std::string emergencyId;
    std::string phone;
    std::string body;
    std::string eventType;
};

// Worker function: runs in a background thread, always uses mock mode
// (live Twilio/MSG91 calls happen synchronously on the calling thread when
//  async=false; async mode is always safe/mock so the API returns instantly)
static void runAsyncSmsTask(AsyncSmsTask* t) {
    if (!t || !t->service) { delete t; return; }

    SmsResult res;
    res.success        = true;
    res.messageId      = "DEV-MOCK-" +
        std::to_string(std::chrono::system_clock::now().time_since_epoch().count());
    res.normalizedPhone = t->phone;
    res.status         = "SIMULATED_DEV_MODE";
    res.httpStatusCode = 200;

    std::cout << "[SmsService::Async] SMS to " << t->phone
              << " | Incident: " << t->emergencyId << "\n"
              << "  Content: \"" << t->body << "\"\n";

    t->service->recordNotificationInDb(
        t->emergencyId, t->phone, t->eventType, t->body, res);

    delete t;
}

#ifdef _WIN32
static DWORD WINAPI win32AsyncWorker(LPVOID param) {
    runAsyncSmsTask(static_cast<AsyncSmsTask*>(param));
    return 0;
}
#else
static void* posixAsyncWorker(void* param) {
    runAsyncSmsTask(static_cast<AsyncSmsTask*>(param));
    return nullptr;
}
#endif

// ─────────────────────────────────────────────────────────────────────────────
//  Helpers
// ─────────────────────────────────────────────────────────────────────────────
static std::string base64Encode(const std::string& in) {
    static const char tbl[] =
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    std::string out;
    int val = 0, valb = -6;
    for (unsigned char c : in) {
        val = (val << 8) + c; valb += 8;
        while (valb >= 0) { out.push_back(tbl[(val >> valb) & 0x3F]); valb -= 6; }
    }
    if (valb > -6) out.push_back(tbl[((val << 8) >> (valb + 8)) & 0x3F]);
    while (out.size() % 4) out.push_back('=');
    return out;
}

static std::string urlEncode(const std::string& v) {
    std::ostringstream o; o.fill('0'); o << std::hex;
    for (unsigned char c : v) {
        if (isalnum(c) || c == '-' || c == '_' || c == '.' || c == '~') o << c;
        else if (c == ' ') o << '+';
        else o << '%' << std::setw(2) << static_cast<int>(c);
    }
    return o.str();
}

static std::string envVar(const char* name, const std::string& def = "") {
    const char* v = std::getenv(name);
    return (v && *v) ? std::string(v) : def;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Singleton lifecycle
// ─────────────────────────────────────────────────────────────────────────────
SmsService& SmsService::getInstance() {
    static SmsService inst;
    return inst;
}

SmsService::SmsService()
    : m_db(nullptr), m_provider(SmsProvider::MOCK_DEV), m_enabled(false)
{
#ifdef _WIN32
    InitializeCriticalSection(&m_dedupCs);
#else
    pthread_mutex_init(&m_dedupMtx, nullptr);
#endif
}

SmsService::~SmsService() {
#ifdef _WIN32
    DeleteCriticalSection(&m_dedupCs);
#else
    pthread_mutex_destroy(&m_dedupMtx);
#endif
}

// ─────────────────────────────────────────────────────────────────────────────
//  init()
// ─────────────────────────────────────────────────────────────────────────────
void SmsService::init(Database* db) {
    m_db = db;

    std::string provStr = envVar("SMS_PROVIDER", "MOCK");
    std::string enStr   = envVar("SMS_ENABLED",  "0");
    m_enabled = (enStr == "1" || enStr == "true" || enStr == "TRUE");

    if (provStr == "TWILIO" || provStr == "twilio") {
        m_provider         = SmsProvider::TWILIO;
        m_twilioAccountSid = envVar("TWILIO_ACCOUNT_SID");
        m_twilioAuthToken  = envVar("TWILIO_AUTH_TOKEN");
        m_twilioFromNumber = envVar("TWILIO_FROM_NUMBER");
    } else if (provStr == "MSG91" || provStr == "msg91") {
        m_provider        = SmsProvider::MSG91;
        m_msg91AuthKey    = envVar("MSG91_AUTH_KEY");
        m_msg91SenderId   = envVar("MSG91_SENDER_ID", "PUNECAD");
        m_msg91TemplateId = envVar("MSG91_TEMPLATE_ID");
    } else {
        m_provider = SmsProvider::MOCK_DEV;
    }

#ifndef _WIN32
    // WinINet is unavailable on Linux — force mock regardless of SMS_ENABLED
    if (m_enabled && m_provider != SmsProvider::MOCK_DEV) {
        std::cout << "[SmsService] Linux: WinINet unavailable, forcing mock mode.\n";
        m_provider = SmsProvider::MOCK_DEV;
        m_enabled  = false;
    }
#endif

    std::cout << "[SmsService] Provider: " << getProviderName()
              << " | Live: " << (m_enabled ? "YES" : "NO (mock/log)") << "\n";
}

std::string SmsService::getProviderName() const {
    switch (m_provider) {
        case SmsProvider::TWILIO: return "Twilio REST API";
        case SmsProvider::MSG91:  return "MSG91 Flow API";
        default:                  return "Dev Sandbox / Mock";
    }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Phone normalisation
// ─────────────────────────────────────────────────────────────────────────────
bool SmsService::normalizeIndianPhoneNumber(const std::string& input,
                                             std::string& out) {
    std::string d;
    for (char c : input) if (isdigit((unsigned char)c)) d += c;

    if (d.size() == 10)                              { out = "+91" + d;           return true; }
    if (d.size() == 11 && d[0] == '0')               { out = "+91" + d.substr(1); return true; }
    if (d.size() == 12 && d.substr(0,2) == "91")     { out = "+"   + d;           return true; }
    if (d.size() >= 10 && d.size() <= 15)             { out = "+"   + d;           return true; }
    return false;
}

// ─────────────────────────────────────────────────────────────────────────────
//  High-level helpers
// ─────────────────────────────────────────────────────────────────────────────
SmsResult SmsService::sendEmergencyBookingSms(
    const std::string& eid, const std::string& phone,
    const std::string& name, const std::string& status, bool async)
{
    std::ostringstream o;
    o << "ResQGrid CAD: Emergency #" << eid << " confirmed for "
      << (name.empty() ? "patient" : name)
      << ". Status: " << status << ". Help is on the way.";
    return sendSms(eid, phone, o.str(), "BOOKING_CONFIRMATION", async);
}

SmsResult SmsService::sendAmbulanceAssignedSms(
    const std::string& eid, const std::string& phone,
    const std::string& ambId, const std::string& driverName,
    const std::string& driverPhone, double eta, bool async)
{
    int roundedEta = static_cast<int>(std::max(1.0, eta));
    std::ostringstream o;
    o << "ResQGrid ALERT: Unit " << ambId << " dispatched for #" << eid
      << ". Driver: " << (driverName.empty() ? "Paramedic" : driverName)
      << " (" << (driverPhone.empty() ? "CAD" : driverPhone) << ")"
      << ". ETA: ~" << roundedEta << " mins.";
    return sendSms(eid, phone, o.str(), "AMBULANCE_ASSIGNED", async);
}

SmsResult SmsService::sendStatusUpdateSms(
    const std::string& eid, const std::string& phone,
    const std::string& newStatus, const std::string& notes, bool async)
{
    std::ostringstream o;
    o << "ResQGrid UPDATE: #" << eid << " → [" << newStatus << "]. "
      << (notes.empty() ? "" : "Note: " + notes);
    return sendSms(eid, phone, o.str(), "STATUS_UPDATE_" + newStatus, async);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Core sendSms
// ─────────────────────────────────────────────────────────────────────────────
SmsResult SmsService::sendSms(
    const std::string& emergencyId, const std::string& recipientPhone,
    const std::string& messageBody, const std::string& eventType,
    bool asyncDelivery)
{
    // 1. Normalise phone
    std::string normPhone;
    if (!normalizeIndianPhoneNumber(recipientPhone, normPhone)) {
        SmsResult r;
        r.success = false; r.status = "INVALID_PHONE";
        r.error   = "Invalid number: " + recipientPhone;
        r.httpStatusCode = 400;
        recordNotificationInDb(emergencyId, recipientPhone, eventType, messageBody, r);
        return r;
    }

    // 2. Dedup guard
    std::string key = emergencyId + ":" + eventType + ":" + normPhone;
    {
#ifdef _WIN32
        EnterCriticalSection(&m_dedupCs);
#else
        pthread_mutex_lock(&m_dedupMtx);
#endif
        bool dup = (m_sentKeys.count(key) > 0);
        if (!dup) m_sentKeys.insert(key);
#ifdef _WIN32
        LeaveCriticalSection(&m_dedupCs);
#else
        pthread_mutex_unlock(&m_dedupMtx);
#endif
        if (dup) {
            SmsResult r;
            r.success = true; r.normalizedPhone = normPhone;
            r.status  = "DUPLICATE_SKIPPED";
            r.error   = "Already sent for this incident+event";
            r.httpStatusCode = 200;
            return r;
        }
    }

    // 3. Async path — fire-and-forget background thread
    if (asyncDelivery) {
        spawnAsyncThread(emergencyId, normPhone, messageBody, eventType);
        SmsResult r;
        r.success = true; r.status = "DISPATCHED_ASYNC";
        r.normalizedPhone = normPhone; r.messageId = "ASYNC-TASK";
        r.httpStatusCode  = 202;
        return r;
    }

    // 4. Synchronous path
    SmsResult res;
    if (!m_enabled || m_provider == SmsProvider::MOCK_DEV) {
        res.success = true;
        res.messageId = "DEV-MOCK-" +
            std::to_string(std::chrono::system_clock::now().time_since_epoch().count());
        res.normalizedPhone = normPhone;
        res.status = "SIMULATED_DEV_MODE";
        res.httpStatusCode = 200;
        std::cout << "[SmsService::Mock] to=" << normPhone
                  << " eid=" << emergencyId << " msg=\"" << messageBody << "\"\n";
    }
#ifdef _WIN32
    else if (m_provider == SmsProvider::TWILIO) {
        res = executeTwilioSend(normPhone, messageBody);
    } else if (m_provider == SmsProvider::MSG91) {
        res = executeMsg91Send(normPhone, messageBody);
    }
#endif

    recordNotificationInDb(emergencyId, normPhone, eventType, messageBody, res);
    return res;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Async thread spawner — platform-specific, no std::thread dependency
// ─────────────────────────────────────────────────────────────────────────────
void SmsService::spawnAsyncThread(
    const std::string& emergencyId, const std::string& normPhone,
    const std::string& messageBody, const std::string& eventType)
{
    AsyncSmsTask* t = new AsyncSmsTask{this, emergencyId, normPhone, messageBody, eventType};

#ifdef _WIN32
    HANDLE h = CreateThread(NULL, 0, win32AsyncWorker, t, 0, NULL);
    if (h) CloseHandle(h); // detach
    else   { runAsyncSmsTask(t); } // fallback: run inline
#else
    pthread_t tid;
    pthread_attr_t attr;
    pthread_attr_init(&attr);
    pthread_attr_setdetachstate(&attr, PTHREAD_CREATE_DETACHED);
    if (pthread_create(&tid, &attr, posixAsyncWorker, t) != 0) {
        runAsyncSmsTask(t); // fallback: run inline
    }
    pthread_attr_destroy(&attr);
#endif
}

// ─────────────────────────────────────────────────────────────────────────────
//  HTTPS transport — Windows only (WinINet)
// ─────────────────────────────────────────────────────────────────────────────
#ifdef _WIN32
bool SmsService::sendHttpsPost(
    const std::string& host, const std::string& path,
    const std::string& headers, const std::string& postData,
    std::string& outResponse, int& outHttpCode)
{
    outHttpCode = 0; outResponse.clear();

    HINTERNET hNet = InternetOpenA("ResQGridCAD/1.0",
                                   INTERNET_OPEN_TYPE_PRECONFIG, NULL, NULL, 0);
    if (!hNet) return false;

    DWORD ms = 8000;
    InternetSetOptionA(hNet, INTERNET_OPTION_CONNECT_TIMEOUT, &ms, sizeof ms);
    InternetSetOptionA(hNet, INTERNET_OPTION_SEND_TIMEOUT,    &ms, sizeof ms);
    InternetSetOptionA(hNet, INTERNET_OPTION_RECEIVE_TIMEOUT, &ms, sizeof ms);

    HINTERNET hConn = InternetConnectA(hNet, host.c_str(),
                                       INTERNET_DEFAULT_HTTPS_PORT,
                                       NULL, NULL, INTERNET_SERVICE_HTTP, 0, 0);
    if (!hConn) { InternetCloseHandle(hNet); return false; }

    DWORD flags = INTERNET_FLAG_SECURE | INTERNET_FLAG_RELOAD | INTERNET_FLAG_NO_CACHE_WRITE;
    HINTERNET hReq = HttpOpenRequestA(hConn, "POST", path.c_str(),
                                      NULL, NULL, NULL, flags, 0);
    if (!hReq) { InternetCloseHandle(hConn); InternetCloseHandle(hNet); return false; }

    BOOL sent = HttpSendRequestA(hReq,
                                 headers.c_str(), (DWORD)headers.size(),
                                 (LPVOID)postData.c_str(), (DWORD)postData.size());
    if (sent) {
        DWORD sc = 0, scSz = sizeof sc;
        if (HttpQueryInfoA(hReq, HTTP_QUERY_STATUS_CODE | HTTP_QUERY_FLAG_NUMBER,
                           &sc, &scSz, NULL))
            outHttpCode = (int)sc;

        char buf[4096]; DWORD rd = 0;
        while (InternetReadFile(hReq, buf, sizeof buf - 1, &rd) && rd > 0) {
            buf[rd] = '\0';
            outResponse.append(buf, rd);
        }
    }
    InternetCloseHandle(hReq);
    InternetCloseHandle(hConn);
    InternetCloseHandle(hNet);
    return sent == TRUE;
}

#else  // Linux stub — never called (mock mode is forced in init())

bool SmsService::sendHttpsPost(
    const std::string&, const std::string&,
    const std::string&, const std::string&,
    std::string& outResponse, int& outHttpCode)
{
    outHttpCode = 0;
    outResponse = "{\"error\":\"HTTPS not available on Linux build\"}";
    return false;
}

#endif // _WIN32

// ─────────────────────────────────────────────────────────────────────────────
//  Live provider send — both compile on all platforms;
//  only reachable at runtime on Windows when SMS_ENABLED=1
// ─────────────────────────────────────────────────────────────────────────────
SmsResult SmsService::executeTwilioSend(const std::string& toPhone,
                                         const std::string& body) {
    SmsResult r; r.normalizedPhone = toPhone;
    if (m_twilioAccountSid.empty() || m_twilioAuthToken.empty() ||
        m_twilioFromNumber.empty()) {
        r.success = false; r.status = "CONFIG_ERROR";
        r.error   = "Twilio credentials missing"; r.httpStatusCode = 500;
        return r;
    }
    std::string pd = "To=" + urlEncode(toPhone) +
                     "&From=" + urlEncode(m_twilioFromNumber) +
                     "&Body=" + urlEncode(body);
    std::string hdr = "Authorization: Basic " +
                      base64Encode(m_twilioAccountSid + ":" + m_twilioAuthToken) +
                      "\r\nContent-Type: application/x-www-form-urlencoded\r\n";
    std::string path = "/2010-04-01/Accounts/" + m_twilioAccountSid + "/Messages.json";
    std::string resp; int code = 0;

    bool ok = sendHttpsPost("api.twilio.com", path, hdr, pd, resp, code);
    r.httpStatusCode = code;
    if (ok && (code == 200 || code == 201)) {
        try { auto j = json::parse(resp); r.success = true;
              r.messageId = j.value("sid",""); r.status = j.value("status","queued"); }
        catch (...) { r.success = true; r.status = "ACCEPTED"; }
    } else {
        r.success = false; r.status = "TWILIO_FAILED";
        try { r.error = json::parse(resp).value("message","Twilio error"); }
        catch (...) { r.error = "HTTP " + std::to_string(code); }
    }
    return r;
}

SmsResult SmsService::executeMsg91Send(const std::string& toPhone,
                                        const std::string& body) {
    SmsResult r; r.normalizedPhone = toPhone;
    if (m_msg91AuthKey.empty()) {
        r.success = false; r.status = "CONFIG_ERROR";
        r.error   = "MSG91 auth key missing"; r.httpStatusCode = 500;
        return r;
    }
    json pl;
    pl["sender"]  = m_msg91SenderId.empty() ? "PUNECAD" : m_msg91SenderId;
    pl["route"]   = "4"; pl["country"] = "91"; pl["sms"] = json::array();
    json si; si["message"] = body; si["to"] = json::array({toPhone});
    pl["sms"].push_back(si);

    std::string pd = pl.dump();
    std::string hdr = "authkey: " + m_msg91AuthKey + "\r\nContent-Type: application/json\r\n";
    std::string resp; int code = 0;

    bool ok = sendHttpsPost("api.msg91.com", "/api/v2/sendsms", hdr, pd, resp, code);
    r.httpStatusCode = code;
    if (ok && code >= 200 && code < 300) {
        r.success = true; r.status = "DELIVERED_MSG91";
        try { r.messageId = json::parse(resp).value("message","MSG91-OK"); }
        catch (...) { r.messageId = "MSG91-OK"; }
    } else {
        r.success = false; r.status = "MSG91_FAILED";
        r.error   = "HTTP " + std::to_string(code);
    }
    return r;
}

// ─────────────────────────────────────────────────────────────────────────────
//  DB notification log
// ─────────────────────────────────────────────────────────────────────────────
void SmsService::recordNotificationInDb(
    const std::string& emergencyId, const std::string& phone,
    const std::string& eventType,   const std::string& /*messageBody*/,
    const SmsResult& res)
{
    if (!m_db) return;
    try {
        std::string masked = phone;
        if (masked.size() > 6)
            for (size_t i = 0; i < masked.size() - 4; ++i)
                if (masked[i] != '+') masked[i] = '*';

        m_db->exec(
            "INSERT INTO notification_logs "
            "(emergency_id, masked_phone, event_type, provider, status, message_id, error_message) "
            "VALUES ('" + emergencyId        + "','"
                        + masked             + "','"
                        + eventType          + "','"
                        + getProviderName()  + "','"
                        + res.status         + "','"
                        + res.messageId      + "','"
                        + res.error          + "');");
    } catch (...) {}
}
