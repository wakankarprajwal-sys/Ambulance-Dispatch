/**
 * AuthService.h — Token-based authentication for staff and drivers.
 *
 * OOPS Concepts:
 *   - Encapsulation: token store is private, only methods expose auth logic
 *   - Abstraction: callers don't see how tokens are generated or stored
 *   - Exception handling: invalid/expired tokens throw exceptions
 *
 * Implementation: Generates a pseudo-random hex token on login,
 * stores it in memory with user info and expiry. Validates on each request.
 * (Suitable for academic prototype running on a single machine.)
 */

#ifndef AUTH_SERVICE_H
#define AUTH_SERVICE_H

#include "../vendor/json.hpp"
#include <string>
#include <map>
#include <ctime>
#include <stdexcept>

using json = nlohmann::json;

struct TokenInfo {
    std::string userId;       // username
    std::string role;         // ADMIN, DISPATCHER, DRIVER
    std::string fullName;
    int         dbId;         // primary key in staff_users or drivers table
    std::time_t expiresAt;

    bool isExpired() const { return std::time(nullptr) > expiresAt; }
};

class AuthService {
private:
    // In-memory token store: token -> TokenInfo
    // (In production: use Redis or a persistent session store)
    std::map<std::string, TokenInfo> tokenStore;

    int tokenExpiryHours;

    // Generate a 32-hex-char pseudo-random token
    std::string generateToken();

public:
    explicit AuthService(int expiryHours = 8);

    // Create a token after successful login — returns the token string
    std::string createToken(const std::string& userId, const std::string& role,
                            const std::string& fullName, int dbId);

    // Validate a bearer token — returns TokenInfo or throws std::runtime_error
    TokenInfo validateToken(const std::string& token);

    // Invalidate (logout)
    bool revokeToken(const std::string& token);

    // Extract token from "Authorization: Bearer <token>" header value
    static std::string extractBearer(const std::string& authHeader);

    // Clean up expired tokens
    void purgeExpired();

    // Returns true if token is valid (no throw version)
    bool isValid(const std::string& token);
};

#endif // AUTH_SERVICE_H
