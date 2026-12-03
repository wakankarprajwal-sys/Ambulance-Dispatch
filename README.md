# Smart Emergency Ambulance Management and Dispatch System — Pune

**Academic DS & OOPS Project**  
*Pune, Maharashtra, India*

> **Disclaimer:** This project is an academic simulation and educational prototype designed to demonstrate real Data Structures, Object-Oriented Programming (OOPS), and systems engineering principles in C++. It is not connected to a live dispatch service or real telephony provider. In an actual medical emergency in India, always dial **112**.

---

## 1. Project Architecture

The application is structured into three clean layers:

```
Course Project/
├── cpp_core/                  # Core Data Structures & OOPS Engine (C++)
│   ├── include/               # Class headers (Graph, PriorityQueue, HashTable, EMS, etc.)
│   ├── src/                   # Core algorithms (Dijkstra, priority ranking, state machines)
│   ├── tests/                 # 37 unit test suite (37/37 PASSED)
│   └── build/                 # Compiled binaries (demo.exe, tests.exe, dispatch_cli.exe)
│
├── backend_cpp/               # C++ REST API Server (WinSock2 + SQLite3)
│   ├── include/               # Database.h, AuthService.h, HttpServer.h, Seeder.h
│   ├── src/                   # Server routing, SQLite CRUD, token authentication
│   ├── vendor/                # SQLite3 amalgamation, nlohmann/json
│   ├── data/                  # ambulance.db (persistent SQLite database)
│   ├── build.bat              # Windows compilation script
│   └── run.bat                # Server startup script (Port 8080)
│
└── frontend/                  # React + TypeScript + Vite + Tailwind CSS (Port 5173)
    ├── src/
    │   ├── App.tsx            # Multi-portal container (Patient, Dispatcher, Driver)
    │   ├── PatientPortal.tsx  # SOS request form + Leaflet map + tracking
    │   ├── DispatcherDashboard.tsx # Queue, Dijkstra dispatch recommendation, helpline
    │   ├── DriverPortal.tsx   # Mobile-first driver dispatch & trip status lifecycle
    │   └── PuneMap.tsx        # Interactive OpenStreetMap Leaflet component
    └── package.json
```

---

## 2. Data Structures Implemented in C++

| Data Structure | Implementation Details | Practical Project Workflow |
|---|---|---|
| **Priority Queue** | Min-Heap with custom comparator in `PriorityQueue.h` | Orders emergency requests by calculated priority: `severity_weight * 100000 + waiting_seconds` (Critical > High > Medium > Low). |
| **Queue** | FIFO linked queue in `EmergencyManagementSystem.h` | Holds incoming raw booking requests awaiting triage and processing. |
| **Graph & Dijkstra** | Adjacency list in `Graph.h` / `Graph.cpp` | Models simulated Pune road network with 20 nodes (Shivajinagar, Kothrud, Hadapsar, Swargate, 5 hospital nodes) and 70 edges. Computes shortest path and travel ETA for candidate ambulances. |
| **Hash Table** | Open-addressing hash table with FNV-1a hashing and linear probing in `HashTable.h` | $O(1)$ lookup of emergency records and trips by unique code (e.g. `EMG-20261010-0001`). |
| **Linked List** | Doubly linked list in `LinkedList.h` | Maintains chronological trip status event history and audit trails. |
| **Searching & Sorting** | Quicksort / Heap-sort ranking algorithms | Filters available ambulances by equipment match and ranks candidates by Dijkstra travel ETA. |

---

## 3. OOPS Concepts Demonstrated in C++

* **Encapsulation & RAII:** `Database` class encapsulates SQLite handles and transactions; `SQLiteStatement` cleans up memory on scope exit; `HttpServer` abstracts native WinSock2 socket lifecycles.
* **Inheritance & Hierarchy:** Abstract base class `Person` extended by `Patient` and `Driver`. Abstract `Ambulance` extended by `BasicLifeSupport` (BLS), `AdvancedLifeSupport` (ALS), and `MobileICU` (MICU).
* **Polymorphism & Dynamic Binding:** Virtual methods `Ambulance::canHandle(severity)` dynamically evaluated at runtime for each candidate vehicle.
* **Abstraction:** The facade `EmergencyManagementSystem` hides graph searches, heap operations, and hash lookups behind clean APIs like `recommendAmbulance()` and `confirmAssignment()`.
* **Exception Handling & Transactions:** SQLite atomic transactions rollback on concurrency race conditions, preventing double-assignment of ambulances.

---

## 4. How to Compile & Run on Windows

### Prerequisites
* Windows OS with PowerShell / Command Prompt
* MinGW `g++` and `gcc` (with WinSock2 support)
* Node.js (v18+) & `npm`

### Step 1: Run C++ Core Tests
```cmd
cd "Course Project\cpp_core"
build.bat run_tests
```
*(All 37 test cases should pass: `37 PASSED, 0 FAILED`)*

### Step 2: Build & Start the C++ Backend Server
```cmd
cd "Course Project\backend_cpp"
build.bat
run.bat
```
The server will seed fictional Pune ambulances, hospitals, and drivers, and listen on **`http://localhost:8080`**.

### Step 3: Run the React Frontend
Open a separate terminal:
```cmd
cd "Course Project\frontend"
npm run dev
```
Open **`http://localhost:5173`** in your browser.

---

## 5. Demo Credentials

* **Dispatcher Portal:** Username `dispatch` / Password `dispatch123`
* **Driver Portal:** Username `driver_rahul` / Password `driver123`
* **Patient Portal:** No login required (Instant SOS request)


 LIVE DEMO LINKS 
1. Patient - https://ambulance-dispatch-pi.vercel.app/
2. Dispatcher - https://ambulance-dispatch-pi.vercel.app/dispatcher
3. Driver - https://ambulance-dispatch-pi.vercel.app/driver
