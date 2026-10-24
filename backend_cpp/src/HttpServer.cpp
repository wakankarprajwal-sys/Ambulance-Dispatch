#include "../include/HttpServer.h"
#include <cstdio>

// ── Constructor / Destructor ──────────────────────────────────────────────────
HttpServer::HttpServer() : listenSock(INVALID_SOCKET), running(false) {
#ifdef _WIN32
    WSADATA wsa;
    int rc = WSAStartup(MAKEWORD(2,2), &wsa);
    if (rc != 0) throw std::runtime_error("WSAStartup failed: " + std::to_string(rc));
#endif
}

HttpServer::~HttpServer() {
    if (listenSock != INVALID_SOCKET) closesocket(listenSock);
#ifdef _WIN32
    WSACleanup();
#endif
}

// ── Route registration ────────────────────────────────────────────────────────
void HttpServer::addRoute(const std::string& method,
                           const std::string& pattern, Handler h) {
    HttpRoute r;
    r.method  = method;
    r.pattern = pattern;
    r.handler = h;
    std::vector<std::string> parts = split(pattern, '/');
    for (const auto& part : parts)
        if (!part.empty() && part[0] == ':')
            r.paramNames.push_back(part.substr(1));
    routes.push_back(r);
}

// ── Pattern matching ──────────────────────────────────────────────────────────
bool HttpServer::matchPattern(const std::string& pattern,
                               const std::vector<std::string>& paramNames,
                               const std::string& path,
                               std::map<std::string, std::string>& params) {
    std::vector<std::string> pParts = split(pattern, '/');
    std::vector<std::string> rParts = split(path,    '/');
    if (pParts.size() != rParts.size()) return false;

    int paramIdx = 0;
    for (size_t i = 0; i < pParts.size(); ++i) {
        if (!pParts[i].empty() && pParts[i][0] == ':') {
            // path parameter
            if (paramIdx < (int)paramNames.size())
                params[paramNames[paramIdx++]] = urlDecode(rParts[i]);
        } else if (pParts[i] != rParts[i]) {
            return false;
        }
    }
    return true;
}

// ── Utility: split ────────────────────────────────────────────────────────────
std::vector<std::string> HttpServer::split(const std::string& s, char delim) {
    std::vector<std::string> parts;
    std::stringstream ss(s);
    std::string item;
    while (std::getline(ss, item, delim)) parts.push_back(item);
    return parts;
}

// ── URL decode ────────────────────────────────────────────────────────────────
std::string HttpServer::urlDecode(const std::string& s) {
    std::string out;
    for (size_t i = 0; i < s.size(); ++i) {
        if (s[i] == '%' && i + 2 < s.size()) {
            int val;
            sscanf(s.substr(i+1, 2).c_str(), "%x", &val);
            out += (char)val;
            i += 2;
        } else if (s[i] == '+') {
            out += ' ';
        } else {
            out += s[i];
        }
    }
    return out;
}

// ── Parse query string ────────────────────────────────────────────────────────
void HttpServer::parseQueryString(const std::string& qs,
                                   std::map<std::string, std::string>& out) {
    std::vector<std::string> pairs = split(qs, '&');
    for (const auto& pair : pairs) {
        size_t eq = pair.find('=');
        if (eq != std::string::npos)
            out[urlDecode(pair.substr(0, eq))] = urlDecode(pair.substr(eq + 1));
        else if (!pair.empty())
            out[urlDecode(pair)] = "";
    }
}

// ── Parse HTTP request ────────────────────────────────────────────────────────
bool HttpServer::parseRequest(const std::string& raw, HttpRequest& req) {
    size_t pos = 0;

    // First line: METHOD PATH HTTP/1.x
    size_t lineEnd = raw.find("\r\n", pos);
    if (lineEnd == std::string::npos) return false;
    std::string requestLine = raw.substr(pos, lineEnd - pos);
    pos = lineEnd + 2;

    std::istringstream rl(requestLine);
    std::string httpVersion;
    rl >> req.method >> req.path >> httpVersion;
    if (req.method.empty() || req.path.empty()) return false;

    // Separate path and query string
    size_t qPos = req.path.find('?');
    if (qPos != std::string::npos) {
        req.query = req.path.substr(qPos + 1);
        req.path  = req.path.substr(0, qPos);
        parseQueryString(req.query, req.queryParams);
    }

    // Headers
    while (pos < raw.size()) {
        lineEnd = raw.find("\r\n", pos);
        if (lineEnd == std::string::npos) break;
        std::string line = raw.substr(pos, lineEnd - pos);
        pos = lineEnd + 2;
        if (line.empty()) break; // blank line = end of headers

        size_t colon = line.find(':');
        if (colon != std::string::npos) {
            std::string key = line.substr(0, colon);
            std::string val = line.substr(colon + 1);
            // Trim leading space from value
            while (!val.empty() && val[0] == ' ') val = val.substr(1);
            // Lowercase the key for case-insensitive lookup
            std::transform(key.begin(), key.end(), key.begin(), ::tolower);
            req.headers[key] = val;
        }
    }

    // Body
    if (pos < raw.size()) req.body = raw.substr(pos);

    // If content-length header present, trim body to that length
    auto clIt = req.headers.find("content-length");
    if (clIt != req.headers.end()) {
        size_t cl = (size_t)std::stoul(clIt->second);
        if (req.body.size() > cl) req.body = req.body.substr(0, cl);
    }

    return true;
}

// ── Build HTTP response ───────────────────────────────────────────────────────
std::string HttpServer::buildResponse(const HttpResponse& res) {
    // Status text
    std::string statusText = "OK";
    if      (res.status == 201) statusText = "Created";
    else if (res.status == 204) statusText = "No Content";
    else if (res.status == 400) statusText = "Bad Request";
    else if (res.status == 401) statusText = "Unauthorized";
    else if (res.status == 403) statusText = "Forbidden";
    else if (res.status == 404) statusText = "Not Found";
    else if (res.status == 500) statusText = "Internal Server Error";

    std::ostringstream oss;
    oss << "HTTP/1.1 " << res.status << " " << statusText << "\r\n";
    oss << "Connection: close\r\n";
    oss << "Content-Length: " << res.body.size() << "\r\n";
    for (const auto& hdr : res.headers)
        oss << hdr.first << ": " << hdr.second << "\r\n";
    oss << "\r\n" << res.body;
    return oss.str();
}

// ── CORS headers ──────────────────────────────────────────────────────────────
void HttpServer::addCors(HttpResponse& res) {
    res.headers["Access-Control-Allow-Origin"]  = "*";
    res.headers["Access-Control-Allow-Methods"] = "GET,POST,PATCH,DELETE,OPTIONS";
    res.headers["Access-Control-Allow-Headers"] = "Content-Type,Authorization";
}

// ── Handle one client connection ──────────────────────────────────────────────
void HttpServer::handleClient(SOCKET client) {
    // Receive request (up to 64KB — sufficient for API payloads)
    std::string raw;
    char buf[4096];
    int  n;

    // Set recv timeout: 5 seconds (platform-specific struct)
#ifdef _WIN32
    DWORD timeout = 5000;
    setsockopt(client, SOL_SOCKET, SO_RCVTIMEO, (const char*)&timeout, sizeof(timeout));
#else
    struct timeval timeout;
    timeout.tv_sec  = 5;
    timeout.tv_usec = 0;
    setsockopt(client, SOL_SOCKET, SO_RCVTIMEO, &timeout, sizeof(timeout));
#endif

    while (true) {
        n = recv(client, buf, sizeof(buf), 0);
        if (n <= 0) break;
        raw.append(buf, n);

        // Check if headers are complete
        if (raw.find("\r\n\r\n") != std::string::npos) {
            // Check content-length to see if body is complete
            size_t hdEnd = raw.find("\r\n\r\n");
            std::string hdSection = raw.substr(0, hdEnd);
            size_t clPos = hdSection.find("Content-Length:");
            if (clPos == std::string::npos)
                clPos = hdSection.find("content-length:");
            if (clPos != std::string::npos) {
                size_t clEnd = hdSection.find("\r\n", clPos);
                std::string clStr = hdSection.substr(clPos + 15, clEnd - clPos - 15);
                while (!clStr.empty() && clStr[0] == ' ') clStr = clStr.substr(1);
                size_t cl = (size_t)std::stoul(clStr);
                size_t bodyReceived = raw.size() - (hdEnd + 4);
                if (bodyReceived >= cl) break;
            } else {
                break; // No body expected
            }
        }
    }

    if (raw.empty()) { closesocket(client); return; }

    HttpRequest  req;
    HttpResponse res;
    addCors(res);

    if (!parseRequest(raw, req)) {
        res.setJson("{\"error\":\"Malformed request\"}", 400);
        std::string resp = buildResponse(res);
        send(client, resp.c_str(), (int)resp.size(), 0);
        closesocket(client);
        return;
    }

    // Handle OPTIONS preflight
    if (req.method == "OPTIONS") {
        res.status = 204;
        std::string resp = buildResponse(res);
        send(client, resp.c_str(), (int)resp.size(), 0);
        closesocket(client);
        return;
    }

    // Dispatch to matching route
    bool matched = false;
    for (const auto& route : routes) {
        if (route.method != req.method) continue;
        std::map<std::string, std::string> params;
        if (matchPattern(route.pattern, route.paramNames, req.path, params)) {
            req.params = params;
            try {
                route.handler(req, res);
            } catch (const std::exception& e) {
                res.setJson(std::string("{\"error\":\"") + e.what() + "\"}", 500);
            } catch (...) {
                res.setJson("{\"error\":\"Internal server error\"}", 500);
            }
            addCors(res); // ensure CORS on every response
            matched = true;
            break;
        }
    }

    if (!matched) {
        res.setJson("{\"error\":\"Not found\"}", 404);
    }

    std::string resp = buildResponse(res);
    send(client, resp.c_str(), (int)resp.size(), 0);
    closesocket(client);
}

// ── Main listen loop ──────────────────────────────────────────────────────────
bool HttpServer::listen(const std::string& /*host*/, int port) {
    listenSock = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (listenSock == INVALID_SOCKET) {
        std::cerr << "[HTTP] socket() failed: " << WSAGetLastError() << "\n";
        return false;
    }

    // Allow address reuse
    int opt = 1;
    setsockopt(listenSock, SOL_SOCKET, SO_REUSEADDR, (const char*)&opt, sizeof(opt));

    sockaddr_in addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_family      = AF_INET;
    addr.sin_addr.s_addr = INADDR_ANY;
    addr.sin_port        = htons((u_short)port);

    if (bind(listenSock, (sockaddr*)&addr, sizeof(addr)) == SOCKET_ERROR) {
        std::cerr << "[HTTP] bind() failed: " << WSAGetLastError() << "\n";
        closesocket(listenSock);
        return false;
    }

    if (::listen(listenSock, SOMAXCONN) == SOCKET_ERROR) {
        std::cerr << "[HTTP] listen() failed: " << WSAGetLastError() << "\n";
        closesocket(listenSock);
        return false;
    }

    running = true;
    std::cout << "[HTTP] Listening on port " << port << "\n";

    while (running) {
        // Use select() with 1s timeout so we can check running flag
        fd_set readSet;
        FD_ZERO(&readSet);
        FD_SET(listenSock, &readSet);
        struct timeval tv;
        tv.tv_sec  = 1;
        tv.tv_usec = 0;

        int nfds = (int)listenSock + 1; (void)nfds;
        int sel = select(
#ifdef _WIN32
            0,
#else
            (int)listenSock + 1,
#endif
            &readSet, NULL, NULL, &tv);
        if (sel == SOCKET_ERROR) {
            if (!running) break;
            continue;
        }
        if (sel == 0) continue; // timeout — check running flag

        SOCKET client = accept(listenSock, NULL, NULL);
        if (client == INVALID_SOCKET) {
            if (!running) break;
            continue;
        }
        handleClient(client);
    }

    closesocket(listenSock);
    listenSock = INVALID_SOCKET;
    return true;
}
