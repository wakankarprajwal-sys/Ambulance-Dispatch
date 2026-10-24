#include "../include/AuthService.h"
#include <sstream>
#include <iomanip>
#include <cstdlib>
#include <cstring>
#include <ctime>

#ifdef _WIN32
#include <windows.h>
#include <wincrypt.h>
#else
#include <fcntl.h>
#include <unistd.h>
#endif

AuthService::AuthService(int expiryHours) : tokenExpiryHours(expiryHours) {}

std::string AuthService::generateToken() {
    unsigned char buf[16] = {0};
#ifdef _WIN32
    HCRYPTPROV hProv = 0;
    if (CryptAcquireContext(&hProv, NULL, NULL, PROV_RSA_FULL, CRYPT_VERIFYCONTEXT)) {
        CryptGenRandom(hProv, sizeof(buf), buf);
        CryptReleaseContext(hProv, 0);
    } else {
        srand((unsigned)time(nullptr) ^ GetTickCount());
        for (int i = 0; i < 16; ++i)
            buf[i] = (unsigned char)(rand() & 0xFF);
    }
#else
    // Linux: read from /dev/urandom (cryptographically secure)
    int fd = open("/dev/urandom", O_RDONLY);
    if (fd >= 0) {
        read(fd, buf, sizeof(buf));
        close(fd);
    } else {
        srand((unsigned)time(nullptr) ^ (unsigned)getpid());
        for (int i = 0; i < 16; ++i)
            buf[i] = (unsigned char)(rand() & 0xFF);
    }
#endif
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
