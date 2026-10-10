# Makefile for Smart Emergency Ambulance Management & Dispatch System - C++ Core
# Tested with MinGW g++ 6.3.0 on Windows

CXX      = g++
CXXFLAGS = -std=c++17 -Wall -Wextra -O2 -Iinclude
SRCDIR   = src
TESTDIR  = tests
BUILDDIR = build

# All source files (excluding main.cpp and dispatch_cli.cpp)
SOURCES = $(SRCDIR)/Person.cpp \
          $(SRCDIR)/Patient.cpp \
          $(SRCDIR)/Driver.cpp \
          $(SRCDIR)/Ambulance.cpp \
          $(SRCDIR)/Hospital.cpp \
          $(SRCDIR)/Graph.cpp \
          $(SRCDIR)/EmergencyRequest.cpp \
          $(SRCDIR)/Trip.cpp \
          $(SRCDIR)/Route.cpp \
          $(SRCDIR)/EmergencyManagementSystem.cpp

# ── Targets ────────────────────────────────────────────────────────────────────

all: build_dir demo dispatch_cli tests
	@echo "=== All targets built successfully ==="

build_dir:
	@if not exist "$(BUILDDIR)" mkdir "$(BUILDDIR)"

# Main demonstration executable
demo: build_dir $(SOURCES) $(SRCDIR)/main.cpp
	$(CXX) $(CXXFLAGS) -o $(BUILDDIR)/demo.exe $(SOURCES) $(SRCDIR)/main.cpp
	@echo "Built: $(BUILDDIR)/demo.exe"

# CLI executable for backend integration
dispatch_cli: build_dir $(SOURCES) dispatch_cli.cpp
	$(CXX) $(CXXFLAGS) -o $(BUILDDIR)/dispatch_cli.exe $(SOURCES) dispatch_cli.cpp
	@echo "Built: $(BUILDDIR)/dispatch_cli.exe"

# Test executable
tests: build_dir $(SOURCES) $(TESTDIR)/test_dispatch.cpp
	$(CXX) $(CXXFLAGS) -o $(BUILDDIR)/tests.exe $(SOURCES) $(TESTDIR)/test_dispatch.cpp
	@echo "Built: $(BUILDDIR)/tests.exe"

# Run tests
run_tests: tests
	@echo "=== Running Unit Tests ==="
	$(BUILDDIR)/tests.exe

# Run demo
run_demo: demo
	@echo "=== Running Demo ==="
	$(BUILDDIR)/demo.exe

# Run dispatch CLI (example)
run_cli: dispatch_cli
	@echo "=== Dispatch CLI: Info ==="
	$(BUILDDIR)/dispatch_cli.exe info
	@echo ""
	@echo "=== Dispatch CLI: Route N06 -> H03 ==="
	$(BUILDDIR)/dispatch_cli.exe route N06 H03
	@echo ""
	@echo "=== Dispatch CLI: Recommend for CRITICAL CARDIAC at Koregaon Park ==="
	$(BUILDDIR)/dispatch_cli.exe recommend 18.5362 73.8946 CRITICAL CARDIAC

# Clean build artifacts
clean:
	@if exist "$(BUILDDIR)" rmdir /s /q "$(BUILDDIR)"
	@echo "Cleaned build directory"

.PHONY: all build_dir demo dispatch_cli tests run_tests run_demo run_cli clean
