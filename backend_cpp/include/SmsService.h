/**
 * SmsService.h — Production-grade SMS Notification Service for Emergency Dispatch
 *
 * Supports:
 * - Provider: Twilio (official REST API) & MSG91 (official Flow / Send API)
 * - Development/Test Mock Mode (default: safely logs message and simulated SID without billing)
 * - Indian Mobile Number Normalization (+91-XXXXX-XXXXX, 10-digit validation)
 * - Concurrency & Duplicate Message Prevention (idempotency token & dedup cache)
 * - Non-blocking asynchronous delivery via background thread pool
 * - Audit tracking in SQLite notification log
 * - Zero hardcoded credentials; strictly loaded from environment variables
 */

#ifndef SMS_SERVICE_H
#define SMS_SERVICE_H

#include <string>
#include <vector>
#include <memory>
#include <unordered_set>
#include <chrono>
#ifdef _WIN32
#include <windows.h>
#endif
#include "../vendor/json.hpp"

class Database;

enum class SmsProvider {
    MOCK_DEV,   // Development / Sandbox mode (no external HTTP calls or charges)
    TWILIO,     // Twilio Messaging API (https://api.twilio.com/2010-04-01/Accounts/{SID}/Messages.json)
    MSG91       // MSG91 Indian SMS Gateway API
};

struct SmsResult {
    bool success;
    std::string messageId;      // e.g. Twilio SM... or MSG91 req_id or MOCK-SID
    std::string normalizedPhone;// e.g. +919876543210
    std::string status;         // QUEUED, DELIVERED, SIMULATED, FAILED, DUPLICATE_SKIPPED
    std::string error;          // Detailed error message if failed
    int httpStatusCode;
};

class SmsService {
public:
    static SmsService& getInstance();

    // Initialize with environment variables and DB reference for persistence
    void init(Database* db);

    // Validate and format an Indian or international mobile number
    // Returns true if valid, puts standardized E.164 number (+91XXXXXXXXXX) in outNormalized
    static bool normalizeIndianPhoneNumber(const std::string& input, std::string& outNormalized);

    // Send SMS synchronously or asynchronously
    SmsResult sendEmergencyBookingSms(const std::string& emergencyId,
                                      const std::string& recipientPhone,
                                      const std::string& patientName,
                                      const std::string& status,
                                      bool asyncDelivery = true);

    SmsResult sendAmbulanceAssignedSms(const std::string& emergencyId,
                                       const std::string& recipientPhone,
                                       const std::string& ambulanceId,
                                       const std::string& driverName,
                                       const std::string& driverPhone,
                                       double etaMinutes,
                                       bool asyncDelivery = true);

    SmsResult sendStatusUpdateSms(const std::string& emergencyId,
                                  const std::string& recipientPhone,
                                  const std::string& newStatus,
                                  const std::string& notes,
                                  bool asyncDelivery = true);

    // Direct dispatch
    SmsResult sendSms(const std::string& emergencyId,
                      const std::string& recipientPhone,
                      const std::string& messageBody,
                      const std::string& eventType,
                      bool asyncDelivery = true);

    bool isDevMode() const { return m_provider == SmsProvider::MOCK_DEV; }
    bool isLiveEnabled() const { return m_enabled; }
    SmsProvider getProvider() const { return m_provider; }
    std::string getProviderName() const;

    friend DWORD WINAPI AsyncSmsWorker(LPVOID lpParam);

private:
    SmsService();
    ~SmsService();
    SmsService(const SmsService&) = delete;
    SmsService& operator=(const SmsService&) = delete;

    // Actual HTTP transport methods
#ifdef _WIN32
    // WinINet-based HTTPS on Windows
    bool sendHttpsPost(const std::string& host,
                       const std::string& path,
                       const std::string& headers,
                       const std::string& postData,
                       std::string& outResponse,
                       int& outHttpCode);
#else
    // POSIX socket-based HTTPS on Linux (via libcurl-like manual socket; uses mock on Linux)
    bool sendHttpsPost(const std::string& host,
                       const std::string& path,
                       const std::string& headers,
                       const std::string& postData,
                       std::string& outResponse,
                       int& outHttpCode);
#endif
    SmsResult executeTwilioSend(const std::string& toPhone, const std::string& body);
    SmsResult executeMsg91Send(const std::string& toPhone, const std::string& body);

    void recordNotificationInDb(const std::string& emergencyId,
                                const std::string& phone,
                                const std::string& eventType,
                                const std::string& messageBody,
                                const SmsResult& res);

    Database* m_db;
    SmsProvider m_provider;
    bool m_enabled;

    // Twilio configuration
    std::string m_twilioAccountSid;
    std::string m_twilioAuthToken;
    std::string m_twilioFromNumber;

    // MSG91 configuration
    std::string m_msg91AuthKey;
    std::string m_msg91SenderId;
    std::string m_msg91TemplateId;

    // Dedup guard: prevents sending duplicate SMS for same (emergencyId + eventType)
#ifdef _WIN32
    CRITICAL_SECTION m_dedupCs;
#else
    // On Linux we skip platform mutex; for production use std::mutex
#endif
    std::unordered_set<std::string> m_sentKeys;
};

#endif // SMS_SERVICE_H
