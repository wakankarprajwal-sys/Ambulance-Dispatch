# Multi-stage Dockerfile for C++ REST API Server
FROM ubuntu:22.04 AS builder

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y \
    g++ \
    gcc \
    make \
    cmake \
    libsqlite3-dev \
    libssl-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy C++ source trees
COPY cpp_core ./cpp_core
COPY backend_cpp ./backend_cpp

WORKDIR /app/backend_cpp

# Compile SQLite3 and C++ server binary for Linux
RUN gcc -O2 -c vendor/sqlite3.c -o sqlite3.o -lpthread -ldl
RUN g++ -std=c++14 -O2 -Wall \
    -Ivendor -Iinclude -I../cpp_core/include \
    -o server \
    src/main.cpp \
    src/HttpServer.cpp \
    src/Database.cpp \
    src/AuthService.cpp \
    src/Seeder.cpp \
    src/SmsService.cpp \
    ../cpp_core/src/Person.cpp \
    ../cpp_core/src/Patient.cpp \
    ../cpp_core/src/Driver.cpp \
    ../cpp_core/src/Ambulance.cpp \
    ../cpp_core/src/Hospital.cpp \
    ../cpp_core/src/Graph.cpp \
    ../cpp_core/src/EmergencyRequest.cpp \
    ../cpp_core/src/Trip.cpp \
    ../cpp_core/src/Route.cpp \
    ../cpp_core/src/EmergencyManagementSystem.cpp \
    sqlite3.o \
    -lpthread -ldl

# Runtime stage
FROM ubuntu:22.04 AS runner
RUN apt-get update && apt-get install -y libsqlite3-0 ca-certificates curl && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=builder /app/backend_cpp/server /app/server
RUN mkdir -p /app/data

# data/ is expected to be a Render Persistent Disk mounted at /app/data
# The server writes ambulance.db relative to its CWD, so run from /app
WORKDIR /app

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD curl -f http://localhost:8080/api/health || exit 1

CMD ["/app/server"]
