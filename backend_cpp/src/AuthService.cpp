#include "../include/AuthService.h"
#include <sstream>
#include <iomanip>
#include <cstdlib>
#include <cstring>
#include <windows.h>    // For GetTickCount, SYSTEMTIME
#include <wincrypt.h>   // For CryptGenRandom

AuthService::AuthService(int expiryHours) : tokenExpiryHours(expiryHours) {}

std::string AuthService::generateToken() {
    // Use Windows CryptGenRandom for cryptographically random bytes
    unsigned char buf[16] = {0};
    HCRYPTPROV hProv = 0;
    if (CryptAcquireContext(&hProv, NULL, NULL, PROV_RSA_FULL, CRYPT_VERIFYCONTEXT)) {
        CryptGenRandom(hProv, sizeof(buf), buf);
        CryptReleaseContext(hProv, 0);
    } else {
        // Fallback: combine time + rand (not crypto-secure, fine for prototype)
        srand((unsigned)time(nullptr) ^ GetTickCount());
        for (int i = 0; i < 16; ++i)
            buf[i] = (unsigned char)(rand() & 0xFF);
    }
    std::ostringstream oss;
    for (int i = 0; i < 16; ++i)
        oss << std::hex << std::setw(2) << std::setfill('0') << (int)buf[i];
    return oss.str();
}

std::string AuthService::createToken(const std::string& userId, const std::string& role,
                                      const std::string& fullName, int dbId) {
    purgeExpired();
    std::string token = generateToken();
    TokenInfo info;
    info.userId    = userId;
    info.role      = role;
    info.fullName  = fullName;
    info.dbId      = dbId;
    info.expiresAt = std::time(nullptr) + tokenExpiryHours * 3600;
    tokenStore[token] = info;
    return token;
}

TokenInfo AuthService::validateToken(const std::string& token) {
    auto it = tokenStore.find(token);
    if (it == tokenStore.end())
        throw std::runtime_error("Invalid or expired token");
    if (it->second.isExpired()) {
        tokenStore.erase(it);
        throw std::runtime_error("Token expired — please log in again");
    }
    return it->second;
}

bool AuthService::revokeToken(const std::string& token) {
    auto it = tokenStore.find(token);
    if (it == tokenStore.end()) return false;
    tokenStore.erase(it);
    return true;
}

std::string AuthService::extractBearer(const std::string& authHeader) {
    const std::string prefix = "Bearer ";
    if (authHeader.find(prefix) == 0)
        return authHeader.substr(prefix.size());
    return authHeader; // return as-is if no prefix
}

void AuthService::purgeExpired() {
    auto it = tokenStore.begin();
    while (it != tokenStore.end()) {
        if (it->second.isExpired()) it = tokenStore.erase(it);
        else ++it;
    }
}

bool AuthService::isValid(const std::string& token) {
    try { validateToken(token); return true; }
    catch (...) { return false; }
}
