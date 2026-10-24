/**
 * SmsService.h — SMS Notification Service for Emergency Dispatch
 *
 * Cross-platform:
 *   Windows (MinGW / MSVC) — WinINet for live HTTPS, Win32 threads,
 *                             CRITICAL_SECTION for dedup guard
 *   Linux (Ubuntu/Docker)  — Mock/log mode only, pthreads, pthread_mutex
 *
 * SMS_ENABLED=0 (default) → mock/log mode on all platforms, zero external calls
 * SMS_ENABLED=1           → live mode on Windows; still mock on Linux
 *                           (live Linux SMS needs libcurl, not currently linked)
 */

#ifndef SMS_SERVICE_H
#define SMS_SERVICE_H

#include <string>
#include <vector>
#include <memory>
#include <unordered_set>
#include <chrono>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#else
#include <pthread.h>
#endif

#include "../vendor/json.hpp"

class Database;

enum class SmsProvider {
    MOCK_DEV,  // Development / Sandbox mode — logs only, no billing
    TWILIO,    // Twilio Messaging API
    MSG91      // MSG91 Indian SMS Gateway API
};

struct SmsResult {
    bool        success;
    std::string messageId;        // Twilio SM..., MSG91 req_id, or MOCK-SID
    std::string normalizedPhone;  // E.164 format e.g. +919876543210
    std::string status;           // QUEUED, DELIVERED, SIMULATED, FAILED, DUPLICATE_SKIPPED
    std::string error;
    int         httpStatusCode;
};

class SmsService {
public:
    static SmsService& getInstance();

    void init(Database* db);

    static bool normalizeIndianPhoneNumber(const std::string& input,
                                           std::string& outNormalized);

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

    SmsResult sendSms(const std::string& emergencyId,
                      const std::string& recipientPhone,
                      const std::string& messageBody,
                      const std::string& eventType,
                      bool asyncDelivery = true);

    bool        isDevMode()       const { return m_provider == SmsProvider::MOCK_DEV; }
    bool        isLiveEnabled()   const { return m_enabled; }
    SmsProvider getProvider()     const { return m_provider; }
    std::string getProviderName() const;

    void recordNotificationInDb(const std::string& emergencyId,
                                const std::string& phone,
                                const std::string& eventType,
                                const std::string& messageBody,
                                const SmsResult&   res);

private:
    SmsService();
    ~SmsService();
    SmsService(const SmsService&) = delete;
    SmsService& operator=(const SmsService&) = delete;

    bool sendHttpsPost(const std::string& host,
                       const std::string& path,
                       const std::string& headers,
                       const std::string& postData,
                       std::string& outResponse,
                       int& outHttpCode);

    SmsResult executeTwilioSend(const std::string& toPhone, const std::string& body);
    SmsResult executeMsg91Send (const std::string& toPhone, const std::string& body);

    void spawnAsyncThread(const std::string& emergencyId,
                          const std::string& normalizedPhone,
                          const std::string& messageBody,
                          const std::string& eventType);

    Database*   m_db;
    SmsProvider m_provider;
    bool        m_enabled;

    std::string m_twilioAccountSid;
    std::string m_twilioAuthToken;
    std::string m_twilioFromNumber;

    std::string m_msg91AuthKey;
    std::string m_msg91SenderId;
    std::string m_msg91TemplateId;

    // Dedup guard — platform-specific mutex
#ifdef _WIN32
    CRITICAL_SECTION m_dedupCs;
#else
    pthread_mutex_t  m_dedupMtx;
#endif
    std::unordered_set<std::string> m_sentKeys;
};

#endif // SMS_SERVICE_H
