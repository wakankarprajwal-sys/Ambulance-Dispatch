/**
 * HttpServer.h — Minimal single-threaded HTTP/1.1 server using WinSock2.
 *
 * Purpose: Replaces cpp-httplib which requires std::thread (unavailable on
 *          MinGW 6.3.0 win32 thread model). This implementation uses pure
 *          WinSock2 calls — no external dependencies beyond winsock2.h.
 *
 * Architecture: Accept loop → parse request → dispatch to handler → send response.
 * Handles GET, POST, PATCH, DELETE, OPTIONS.
 * Supports path patterns with simple regex-like :param capture.
 * Single-threaded (sequential requests) — appropriate for an academic prototype.
 *
 * OOPS Concepts demonstrated:
 *   - Encapsulation: all socket details hidden inside HttpServer
 *   - Abstraction: callers register handlers as function objects
 *   - Composition: Request, Response, Router composed inside HttpServer
 */

#ifndef HTTP_SERVER_H
#define HTTP_SERVER_H

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <winsock2.h>
#include <windows.h>
#else
#include <sys/types.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <unistd.h>
#include <fcntl.h>
#include <sys/select.h>
#include <netdb.h>
typedef int SOCKET;
#define INVALID_SOCKET (-1)
#define SOCKET_ERROR   (-1)
#define closesocket(s) close(s)
#define WSAGetLastError() (errno)
#endif

#include <string>
#include <map>
#include <vector>
#include <functional>
#include <sstream>
#include <iostream>
#include <algorithm>
#include <stdexcept>
#include <cstring>

// ── HTTP Request ──────────────────────────────────────────────────────────────
struct HttpRequest {
    std::string method;
    std::string path;
    std::string query;
    std::string body;
    std::map<std::string, std::string> headers;
    std::map<std::string, std::string> params;   // path params e.g. :id
    std::map<std::string, std::string> queryParams;

    std::string getHeader(const std::string& name) const {
        auto it = headers.find(name);
        return it != headers.end() ? it->second : "";
    }
    std::string getQuery(const std::string& name) const {
        auto it = queryParams.find(name);
        return it != queryParams.end() ? it->second : "";
    }
};

// ── HTTP Response ─────────────────────────────────────────────────────────────
struct HttpResponse {
    int status = 200;
    std::map<std::string, std::string> headers;
    std::string body;

    void setJson(const std::string& json, int code = 200) {
        status = code;
        body   = json;
        headers["Content-Type"] = "application/json";
    }
    void setText(const std::string& text, int code = 200) {
        status = code;
        body   = text;
        headers["Content-Type"] = "text/plain";
    }
};

// ── Route handler type ────────────────────────────────────────────────────────
typedef std::function<void(const HttpRequest&, HttpResponse&)> Handler;

// ── HTTP Route entry ──────────────────────────────────────────────────────────
struct HttpRoute {
    std::string method;
    std::string pattern;           // e.g. "/api/emergencies/:id/status"
    std::vector<std::string> paramNames;  // extracted param names from pattern
    Handler handler;
};

// ── HTTP Server ───────────────────────────────────────────────────────────────
class HttpServer {
private:
    SOCKET       listenSock;
    bool         running;
    std::vector<HttpRoute> routes;

    bool parseRequest(const std::string& raw, HttpRequest& req);
    std::string buildResponse(const HttpResponse& res);
    std::string urlDecode(const std::string& s);
    void parseQueryString(const std::string& qs, std::map<std::string, std::string>& out);
    bool matchPattern(const std::string& pattern,
                      const std::vector<std::string>& paramNames,
                      const std::string& path,
                      std::map<std::string, std::string>& params);
    std::vector<std::string> split(const std::string& s, char delim);
    void addCors(HttpResponse& res);
    void handleClient(SOCKET client);
    void addRoute(const std::string& method, const std::string& pattern, Handler h);

public:
    HttpServer();
    ~HttpServer();

    // Route registration (fluent API)
    void Get   (const std::string& pattern, Handler h) { addRoute("GET",    pattern, h); }
    void Post  (const std::string& pattern, Handler h) { addRoute("POST",   pattern, h); }
    void Patch (const std::string& pattern, Handler h) { addRoute("PATCH",  pattern, h); }
    void Delete(const std::string& pattern, Handler h) { addRoute("DELETE", pattern, h); }
    void Options(const std::string& pattern, Handler h){ addRoute("OPTIONS",pattern, h); }

    // Start listening (blocking)
    bool listen(const std::string& host, int port);

    void stop() { running = false; }
};

#endif // HTTP_SERVER_H
