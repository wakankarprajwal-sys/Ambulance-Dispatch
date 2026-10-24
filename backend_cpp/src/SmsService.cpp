/**
 * SmsService.cpp — Implementation of SMS Gateway Integration
 * Cross-platform: Windows (WinINet) + Linux (mock/stub — live SMS via env config)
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

#ifdef _WIN32
#include <windows.h>
#include <wininet.h>
#else
#include <pthread.h>
#include <unistd.h>
#endif

// ── Background worker ────────────────────────────────────────────────────────
struct AsyncSmsTask {
    SmsService* service;
    std::string emergencyId;
    std::string phone;
    std::string body;
    std::string eventType;
};

#ifdef _WIN32
DWORD WINAPI AsyncSmsWorker(LPVOID lpParam) {
    AsyncSmsTask* t = static_cast<AsyncSmsTask*>(lpParam);
#else
static void* AsyncSmsWorkerPosix(void* lpParam) {
    AsyncSmsTask* t = static_cast<AsyncSmsTask*>(lpParam);
// On Linux, worker always runs in mock mode (SMS needs WinINet / libcurl for live)
#define DWORD void*
#endif
    if (t && t->service) {
        SmsResult res;
        // Always use mock on Linux; Twilio/MSG91 live calls use WinINet (Windows only)
        if (!t->service->isLiveEnabled() || t->service->getProvider() == SmsProvider::MOCK_DEV
#ifndef _WIN32
            || true  // Force mock on Linux (no WinINet)
#endif
        ) {
            res.success = true;
            res.messageId = "DEV-MOCK-" + std::to_string(std::chrono::system_clock::now().time_since_epoch().count());
            res.normalizedPhone = t->phone;
            res.status = "SIMULATED_DEV_MODE";
            res.httpStatusCode = 200;
            std::cout << "[SmsService::MockDev] SMS to " << t->phone
                      << " | Incident: " << t->emergencyId << "\n"
                      << "  Content: \"" << t->body << "\"\n";
        }
#ifdef _WIN32
        else if (t->service->getProvider() == SmsProvider::TWILIO) {
            res = t->service->executeTwilioSend(t->phone, t->body);
        } else if (t->service->getProvider() == SmsProvider::MSG91) {
            res = t->service->executeMsg91Send(t->phone, t->body);
        }
#endif
        t->service->recordNotificationInDb(t->emergencyId, t->phone, t->eventType, t->body, res);
    }
    delete t;
#ifdef _WIN32
    return 0;
#else
    return nullptr;
#endif
}
#ifndef _WIN32
#undef DWORD
// Shim for non-Windows builds to satisfy the forward declaration in SmsService.h
DWORD WINAPI AsyncSmsWorker(LPVOID lpParam) {
    return AsyncSmsWorkerPosix(lpParam);
}
#endif

static std::string base64Encode(const std::string& in) {
    static const char lookup[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    std::string out;
    int val = 0, valb = -6;
    for (unsigned char c : in) {
        val = (val << 8) + c;
        valb += 8;
        while (valb >= 0) {
            out.push_back(lookup[(val >> valb) & 0x3F]);
            valb -= 6;
        }
    }
    if (valb > -6) out.push_back(lookup[((val << 8) >> (valb + 8)) & 0x3F]);
    while (out.size() % 4) out.push_back('=');
    return out;
}

static std::string urlEncode(const std::string& value) {
    std::ostringstream escaped;
    escaped.fill('0');
    escaped << std::hex;
    for (unsigned char c : value) {
        if (isalnum(c) || c == '-' || c == '_' || c == '.' || c == '~') {
            escaped << c;
        } else if (c == ' ') {
            escaped << '+';
        } else {
            escaped << '%' << std::setw(2) << int(c);
        }
    }
    return escaped.str();
}

static std::string getEnvVar(const char* name, const std::string& defaultValue = "") {
    const char* val = std::getenv(name);
    return (val && strlen(val) > 0) ? std::string(val) : defaultValue;
}

SmsService& SmsService::getInstance() {
    static SmsService instance;
    return instance;
}

SmsService::SmsService()
    : m_db(nullptr),
      m_provider(SmsProvider::MOCK_DEV),
      m_enabled(false) {
#ifdef _WIN32
    InitializeCriticalSection(&m_dedupCs);
#endif
}

SmsService::~SmsService() {
#ifdef _WIN32
    DeleteCriticalSection(&m_dedupCs);
#endif
}

void SmsService::init(Database* db) {
    m_db = db;

    // Load provider config from environment
    std::string providerStr = getEnvVar("SMS_PROVIDER", "MOCK");
    std::string enabledStr  = getEnvVar("SMS_ENABLED", "0");
    m_enabled = (enabledStr == "1" || enabledStr == "true" || enabledStr == "TRUE");

    if (providerStr == "TWILIO" || providerStr == "twilio") {
        m_provider = SmsProvider::TWILIO;
        m_twilioAccountSid = getEnvVar("TWILIO_ACCOUNT_SID");
        m_twilioAuthToken  = getEnvVar("TWILIO_AUTH_TOKEN");
        m_twilioFromNumber = getEnvVar("TWILIO_FROM_NUMBER");
    } else if (providerStr == "MSG91" || providerStr == "msg91") {
        m_provider = SmsProvider::MSG91;
        m_msg91AuthKey    = getEnvVar("MSG91_AUTH_KEY");
        m_msg91SenderId   = getEnvVar("MSG91_SENDER_ID", "PUNECAD");
        m_msg91TemplateId = getEnvVar("MSG91_TEMPLATE_ID");
    } else {
        m_provider = SmsProvider::MOCK_DEV;
    }

    std::cout << "[SmsService] Initialized. Provider: " << getProviderName()
              << " | Enabled: " << (m_enabled ? "YES" : "NO (Sandbox/Log Mode)") << "\n";
}

std::string SmsService::getProviderName() const {
    switch (m_provider) {
        case SmsProvider::TWILIO: return "Twilio REST API";
        case SmsProvider::MSG91:  return "MSG91 Flow API";
        default:                  return "Development Sandbox / Test Mode";
    }
}

bool SmsService::normalizeIndianPhoneNumber(const std::string& input, std::string& outNormalized) {
    std::string digits;
    for (char c : input) {
        if (isdigit(static_cast<unsigned char>(c))) {
            digits += c;
        }
    }

    // Standard 10-digit Indian number: e.g. 9876543210
    if (digits.length() == 10) {
        // Indian mobile numbers typically start with 6, 7, 8, or 9
        char first = digits[0];
        if (first >= '6' && first <= '9') {
            outNormalized = "+91" + digits;
            return true;
        }
        // Fallback valid 10 digits
        outNormalized = "+91" + digits;
        return true;
    }

    // 11-digit starting with 0: e.g. 09876543210
    if (digits.length() == 11 && digits[0] == '0') {
        outNormalized = "+91" + digits.substr(1);
        return true;
    }

    // 12-digit with 91 prefix: e.g. 919876543210
    if (digits.length() == 12 && digits.substr(0, 2) == "91") {
        outNormalized = "+" + digits;
        return true;
    }

    // International format already matching E.164 (11-15 digits)
    if (digits.length() >= 10 && digits.length() <= 15) {
        outNormalized = "+" + digits;
        return true;
    }

    return false;
}

SmsResult SmsService::sendEmergencyBookingSms(const std::string& emergencyId,
                                              const std::string& recipientPhone,
                                              const std::string& patientName,
                                              const std::string& status,
                                              bool asyncDelivery) {
    std::ostringstream oss;
    oss << "ResQGrid CAD: Emergency #" << emergencyId << " confirmed for "
        << (patientName.empty() ? "patient" : patientName)
        << ". Status: " << status << ". Dispatchers are routing the nearest unit. Help is on the way.";
    return sendSms(emergencyId, recipientPhone, oss.str(), "BOOKING_CONFIRMATION", asyncDelivery);
}

SmsResult SmsService::sendAmbulanceAssignedSms(const std::string& emergencyId,
                                               const std::string& recipientPhone,
                                               const std::string& ambulanceId,
                                               const std::string& driverName,
                                               const std::string& driverPhone,
                                               double etaMinutes,
                                               bool asyncDelivery) {
    std::ostringstream oss;
    int roundedEta = (int)std::max(1.0, etaMinutes);
    oss << "ResQGrid ALERT: Unit " << ambulanceId << " dispatched for incident #" << emergencyId
        << ". Driver: " << (driverName.empty() ? "Assigned Paramedic" : driverName)
        << " (" << (driverPhone.empty() ? "CAD Dispatched" : driverPhone) << ")"
        << ". Estimated arrival: ~" << roundedEta << " mins. Keep phone reachable.";
    return sendSms(emergencyId, recipientPhone, oss.str(), "AMBULANCE_ASSIGNED", asyncDelivery);
}

SmsResult SmsService::sendStatusUpdateSms(const std::string& emergencyId,
                                          const std::string& recipientPhone,
                                          const std::string& newStatus,
                                          const std::string& notes,
                                          bool asyncDelivery) {
    std::ostringstream oss;
    oss << "ResQGrid UPDATE: Incident #" << emergencyId << " status updated to ["
        << newStatus << "]. " << (notes.empty() ? "" : ("Note: " + notes));
    return sendSms(emergencyId, recipientPhone, oss.str(), "STATUS_UPDATE_" + newStatus, asyncDelivery);
}

SmsResult SmsService::sendSms(const std::string& emergencyId,
                              const std::string& recipientPhone,
                              const std::string& messageBody,
                              const std::string& eventType,
                              bool asyncDelivery) {
    // 1. Phone normalization
    std::string normalizedPhone;
    if (!normalizeIndianPhoneNumber(recipientPhone, normalizedPhone)) {
        SmsResult res;
        res.success = false;
        res.status = "INVALID_PHONE";
        res.error = "Invalid mobile number format: " + recipientPhone;
        res.httpStatusCode = 400;
        recordNotificationInDb(emergencyId, recipientPhone, eventType, messageBody, res);
        return res;
    }

    // 2. Concurrency & Dedup protection: prevents duplicate SMS on button clicks
    std::string dedupKey = emergencyId + ":" + eventType + ":" + normalizedPhone;
    {
        EnterCriticalSection(&m_dedupCs);
        bool alreadySent = (m_sentKeys.count(dedupKey) > 0);
        if (!alreadySent) {
            m_sentKeys.insert(dedupKey);
        }
        LeaveCriticalSection(&m_dedupCs);

        if (alreadySent) {
            SmsResult res;
            res.success = true;
            res.normalizedPhone = normalizedPhone;
            res.status = "DUPLICATE_SKIPPED";
            res.error = "Notice already sent for this incident and event type";
            res.httpStatusCode = 200;
            return res;
        }
    }

    // 3. If async requested, spawn lightweight background thread so patient API response is instant
    if (asyncDelivery) {
        AsyncSmsTask* task = new AsyncSmsTask{this, emergencyId, normalizedPhone, messageBody, eventType};

        HANDLE hThread = CreateThread(
            NULL,
            0,
            AsyncSmsWorker,
            task,
            0,
            NULL
        );

        if (hThread != NULL) {
            CloseHandle(hThread); // Detach thread handle; thread completes independently
        }

        SmsResult queued;
        queued.success = true;
        queued.status = "DISPATCHED_ASYNC";
        queued.normalizedPhone = normalizedPhone;
        queued.messageId = "ASYNC-TASK";
        queued.httpStatusCode = 202;
        return queued;
    }

    // Synchronous execution (for test suite)
    SmsResult res;
    if (!m_enabled || m_provider == SmsProvider::MOCK_DEV) {
        res.success = true;
        res.messageId = "DEV-MOCK-" + std::to_string(std::chrono::system_clock::now().time_since_epoch().count());
        res.normalizedPhone = normalizedPhone;
        res.status = "SIMULATED_DEV_MODE";
        res.httpStatusCode = 200;
        std::cout << "[SmsService::MockDev] SMS to " << normalizedPhone
                  << " | Incident: " << emergencyId << "\n"
                  << "  Content: \"" << messageBody << "\"\n";
    } else if (m_provider == SmsProvider::TWILIO) {
        res = executeTwilioSend(normalizedPhone, messageBody);
    } else if (m_provider == SmsProvider::MSG91) {
        res = executeMsg91Send(normalizedPhone, messageBody);
    }

    recordNotificationInDb(emergencyId, normalizedPhone, eventType, messageBody, res);
    return res;
}

SmsResult SmsService::executeTwilioSend(const std::string& toPhone, const std::string& body) {
    SmsResult result;
    result.normalizedPhone = toPhone;

    if (m_twilioAccountSid.empty() || m_twilioAuthToken.empty() || m_twilioFromNumber.empty()) {
        result.success = false;
        result.status = "CONFIG_ERROR";
        result.error = "Twilio credentials missing in backend environment variables";
        result.httpStatusCode = 500;
        return result;
    }

    std::string postData = "To=" + urlEncode(toPhone)
                         + "&From=" + urlEncode(m_twilioFromNumber)
                         + "&Body=" + urlEncode(body);

    std::string authHeader = "Authorization: Basic " + base64Encode(m_twilioAccountSid + ":" + m_twilioAuthToken) + "\r\n";
    std::string headers = authHeader + "Content-Type: application/x-www-form-urlencoded\r\n";

    std::string path = "/2010-04-01/Accounts/" + m_twilioAccountSid + "/Messages.json";
    std::string response;
    int httpCode = 0;

    bool ok = sendHttpsPost("api.twilio.com", path, headers, postData, response, httpCode);

    result.httpStatusCode = httpCode;
    if (ok && (httpCode == 200 || httpCode == 201)) {
        try {
            auto j = nlohmann::json::parse(response);
            result.success = true;
            result.messageId = j.value("sid", "");
            result.status = j.value("status", "queued");
        } catch (...) {
            result.success = true;
            result.status = "ACCEPTED";
        }
    } else {
        result.success = false;
        result.status = "TWILIO_FAILED";
        try {
            auto j = nlohmann::json::parse(response);
            result.error = j.value("message", "Twilio API error");
        } catch (...) {
            result.error = "HTTP error " + std::to_string(httpCode);
        }
    }
    return result;
}

SmsResult SmsService::executeMsg91Send(const std::string& toPhone, const std::string& body) {
    SmsResult result;
    result.normalizedPhone = toPhone;

    if (m_msg91AuthKey.empty()) {
        result.success = false;
        result.status = "CONFIG_ERROR";
        result.error = "MSG91 auth key missing in backend environment variables";
        result.httpStatusCode = 500;
        return result;
    }

    // MSG91 Send SMS API payload
    nlohmann::json payload;
    payload["sender"] = m_msg91SenderId.empty() ? "PUNECAD" : m_msg91SenderId;
    payload["route"] = "4"; // Transactional
    payload["country"] = "91";
    payload["sms"] = nlohmann::json::array();

    nlohmann::json smsItem;
    smsItem["message"] = body;
    smsItem["to"] = nlohmann::json::array({toPhone});
    payload["sms"].push_back(smsItem);

    std::string postData = payload.dump();
    std::string headers = "authkey: " + m_msg91AuthKey + "\r\nContent-Type: application/json\r\n";
    std::string response;
    int httpCode = 0;

    bool ok = sendHttpsPost("api.msg91.com", "/api/v2/sendsms", headers, postData, response, httpCode);

    result.httpStatusCode = httpCode;
    if (ok && (httpCode >= 200 && httpCode < 300)) {
        result.success = true;
        result.status = "DELIVERED_MSG91";
        try {
            auto j = nlohmann::json::parse(response);
            result.messageId = j.value("message", "MSG91-SUCCESS");
        } catch (...) {
            result.messageId = "MSG91-OK";
        }
    } else {
        result.success = false;
        result.status = "MSG91_FAILED";
        result.error = "MSG91 HTTP " + std::to_string(httpCode);
    }
    return result;
}

bool SmsService::sendHttpsPost(const std::string& host,
                               const std::string& path,
                               const std::string& headers,
                               const std::string& postData,
                               std::string& outResponse,
                               int& outHttpCode) {
    outHttpCode = 0;
    outResponse.clear();

    HINTERNET hInternet = InternetOpenA("ResQGridCAD/1.0", INTERNET_OPEN_TYPE_PRECONFIG, NULL, NULL, 0);
    if (!hInternet) return false;

    // 8-second timeout for SMS API to avoid stalling the process
    DWORD timeoutMs = 8000;
    InternetSetOptionA(hInternet, INTERNET_OPTION_CONNECT_TIMEOUT, &timeoutMs, sizeof(timeoutMs));
    InternetSetOptionA(hInternet, INTERNET_OPTION_SEND_TIMEOUT, &timeoutMs, sizeof(timeoutMs));
    InternetSetOptionA(hInternet, INTERNET_OPTION_RECEIVE_TIMEOUT, &timeoutMs, sizeof(timeoutMs));

    HINTERNET hConnect = InternetConnectA(hInternet, host.c_str(), INTERNET_DEFAULT_HTTPS_PORT, NULL, NULL, INTERNET_SERVICE_HTTP, 0, 0);
    if (!hConnect) {
        InternetCloseHandle(hInternet);
        return false;
    }

    DWORD reqFlags = INTERNET_FLAG_SECURE | INTERNET_FLAG_RELOAD | INTERNET_FLAG_NO_CACHE_WRITE;
    HINTERNET hRequest = HttpOpenRequestA(hConnect, "POST", path.c_str(), NULL, NULL, NULL, reqFlags, 0);
    if (!hRequest) {
        InternetCloseHandle(hConnect);
        InternetCloseHandle(hInternet);
        return false;
    }

    BOOL sent = HttpSendRequestA(hRequest,
                                 headers.c_str(),
                                 (DWORD)headers.length(),
                                 (LPVOID)postData.c_str(),
                                 (DWORD)postData.length());

    if (sent) {
        DWORD statusCode = 0;
        DWORD statusSize = sizeof(statusCode);
        if (HttpQueryInfoA(hRequest, HTTP_QUERY_STATUS_CODE | HTTP_QUERY_FLAG_NUMBER, &statusCode, &statusSize, NULL)) {
            outHttpCode = (int)statusCode;
        }

        char buffer[4096];
        DWORD bytesRead = 0;
        while (InternetReadFile(hRequest, buffer, sizeof(buffer) - 1, &bytesRead) && bytesRead > 0) {
            buffer[bytesRead] = '\0';
            outResponse.append(buffer, bytesRead);
        }
    }

    InternetCloseHandle(hRequest);
    InternetCloseHandle(hConnect);
    InternetCloseHandle(hInternet);

    return sent == TRUE;
}

void SmsService::recordNotificationInDb(const std::string& emergencyId,
                                        const std::string& phone,
                                        const std::string& eventType,
                                        const std::string& messageBody,
                                        const SmsResult& res) {
    if (!m_db) return;

    try {
        // Record into SQLite audit/notification log table
        std::string safeStatus = res.status;
        std::string safeMsgId = res.messageId;
        std::string safeErr = res.error;

        // Mask phone number for privacy: keep last 4 digits visible
        std::string maskedPhone = phone;
        if (maskedPhone.length() > 6) {
            for (size_t i = 0; i < maskedPhone.length() - 4; ++i) {
                if (maskedPhone[i] != '+') maskedPhone[i] = '*';
            }
        }

        std::string sql = "INSERT INTO notification_logs "
                          "(emergency_id, masked_phone, event_type, provider, status, message_id, error_message) "
                          "VALUES ('" + emergencyId + "', '"
                          + maskedPhone + "', '"
                          + eventType + "', '"
                          + getProviderName() + "', '"
                          + safeStatus + "', '"
                          + safeMsgId + "', '"
                          + safeErr + "');";
        m_db->exec(sql);
    } catch (...) {
        // Notification table logging is non-fatal
    }
}
