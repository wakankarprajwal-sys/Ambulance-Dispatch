# ResQGrid — Project Progress Handoff

**Last updated:** 14 October 2026  
**Purpose:** Persistent handoff so development can resume in a new Cursor conversation or after switching accounts.  
**Do not overwrite** `README.md`. Update this file after each meaningful milestone.  
**Never store** API keys, tokens, `.env` values, or account passwords here. Demo login names live in `README.md` section 5.

---

## How future agents should use this file

1. Read this document first, then `README.md` for architecture and run instructions.
2. Treat uncommitted working-tree files as in-progress unless this document marks them complete.
3. After a milestone: update sections 6–10 (status, bugs, tests, remaining tasks, next step). Append a short dated note under **Change log**.
4. Do not commit `frontend/.env`, SQLite WAL/SHM files, or compiled `.exe` binaries unless the user explicitly asks.

---

## 1. Project overview and architecture

**Product name in UI:** ResQGrid  
**Academic title:** Smart Emergency Ambulance Management and Dispatch System — Pune  
**Type:** Academic DS & OOPS prototype. Not a live dispatch or telephony service. Real emergencies in India: dial **112**.

Three layers:

| Layer | Path | Role |
|---|---|---|
| C++ core engine | `cpp_core/` | Graph/Dijkstra, priority queue, hash table, linked list, EMS facade, ambulance polymorphism (BLS / ALS / MICU) |
| C++ REST API | `backend_cpp/` | WinSock2 HTTP (`HttpServer`), SQLite3, token auth, seeder, wraps `cpp_core` |
| React frontend | `frontend/` | Patient, dispatcher (CAD), and driver (MDT) portals on Vite |

**Runtime**

- Backend: `http://localhost:8080` (`backend_cpp/run.bat`)
- Frontend: `http://localhost:5173` (`frontend` → `npm run dev`)
- Combined: `run_all.bat` from repo root
- Build all: `build_all.bat`

**API surface (selected)**  
Health, staff/driver login, emergencies CRUD + status/cancel/delete, Dijkstra recommend + assign/reassign, ambulances, drivers (`/me`, assignment, location), hospitals, helpline simulate/create, stats, analytics. Frontend client: `frontend/src/api.ts`.

**Service area**  
Pune PMC / PCMC polygon is duplicated in `backend_cpp/src/main.cpp` and `frontend/src/serviceArea.ts`. Out-of-area SOS is rejected.

---

## 2. Frontend and backend technologies

### Frontend

- React 19 + TypeScript + Vite 8
- Tailwind CSS 3 (`frontend/tailwind.config.js`)
- Leaflet / react-leaflet (default map)
- Optional Google Maps JS + Places when `VITE_GOOGLE_MAPS_API_KEY` is set (`frontend/.env.example`)
- OSRM public router (`https://router.project-osrm.org`) via `routingService.ts`; override with `VITE_ROUTING_SERVICE_URL`
- lucide-react icons
- oxlint

### Backend / core

- MinGW `g++` / `gcc` on Windows
- Custom WinSock2 HTTP (cpp-httplib-style `httplib.h` in vendor)
- SQLite3 amalgamation + nlohmann/json
- `cpp_core` linked into the API process

### Archived

- `backend_python_archived/` — previous Python stack; not the active server.

---

## 3. Current working features

**Patient portal (no login)**  
Multi-step SOS (location → details → confirm), place search (Google / Nominatim / curated `punePlaces.ts`), GPS, service-area check, Leaflet map, tracking by emergency ID, help copy pointing to 112.

**Dispatcher CAD (staff token)**  
Tabs: Dispatch & Route, Fleet, Hospitals, Logs & Audit. Incident queue with severity sort, C++ recommend/assign, cancel/delete, 112 helpline simulation, OSRM road geometry + traffic-colored segments, 70-unit client-side fleet simulation (play/pause/speed), hospital bed telemetry (`hospitalData.ts`), toasts, activity log.

**Driver MDT (driver token)**  
Poll assignment ~6s, status lifecycle, GPS broadcast, map, cancel toast when dispatcher drops the mission.

**Shared**  
Role switcher (Patient / Dispatch / Driver), Specs modal (`AlgorithmDocsModal.tsx`) documenting DS/OOPS, local-time clock, toast stack.

**C++ engine**  
Enqueue, priority ranking, Dijkstra on 20-node Pune graph, equipment `canHandle`, atomic SQLite assign, trip history list.

---

## 4. Current UI design direction and theme decisions

**Direction:** Operations-center / CAD console, not consumer “medical app” chrome. Dark command surface, tight radius, monospace telemetry, condensed uppercase labels.

**Brand**

- Wordmark: **ResQGrid** (Barlow Condensed, wide tracking)
- Mark: clipped hex “RG”
- Role labels: INCIDENT DESK / CAD CONSOLE / UNIT MDT
- Subline: EOC PUNE · STREET GRAPH · PRIORITY QUEUE

**Typography (Google Fonts in `frontend/index.html`)**

- Display: Barlow Condensed
- UI: Source Sans 3
- Data: IBM Plex Mono, tabular numerals

**Palette (`index.css` `:root` + Tailwind `resq` / `ops`)**

- Background `#05070c`, surfaces `#0b0f18` / `#111722` / `#171e2c`
- Borders `#273044`
- Accents: ops-red `#d24a4a` (SOS/CAD), ops-cyan `#6aa8b8` (driver/MDT), ops-amber `#c9923a`, ops-blue `#5b8fd4`, ops-teal `#3ea572`
- Grid overlay on `.ops-app-bg`; 2px corners; 140ms ease

**Shared components**  
`.ops-panel`, `.ops-input`, `.ops-btn` (+ primary/cyan/amber), `.seg-control`, `.hud-meter`, `.cad-mast`, `.cad-rail`, Leaflet popup restyle to dark CAD.

**Motion**  
SOS/emergency/transport pulses; `prefers-reduced-motion` disables them.

**Incomplete polish**  
App chrome and `DispatcherDashboard` each render a CAD header (possible double mast after login). Auth screens restyled; password fields still lack unique `name` / `autoComplete` (see bugs). Some dashboard controls still use older rounded/`font-bold` classes mixed with the new ops system.

---

## 5. Files modified and the purpose of each change

Snapshot of the **in-progress working tree** (frontend redesign + related sim/routing/backend). Binaries and SQLite sidecar files are local artifacts, not source.

### Frontend (redesign + ops features)

| File | Purpose |
|---|---|
| `frontend/index.html` | Title ResQGrid EOC; Barlow / Source Sans 3 / IBM Plex Mono |
| `frontend/src/index.css` | CAD tokens, ops utilities, map/popup restyle, reduced motion |
| `frontend/tailwind.config.js` | `resq` / `ops` colors; display/mono families |
| `frontend/src/App.tsx` | Masthead, role switcher, shared `AuthScreen`, Specs button, clock |
| `frontend/src/ToastContext.tsx` | Steel-frame toasts aligned to ops colors |
| `frontend/src/PatientPortal.tsx` | Patient desk restyle; 112 / service-area copy |
| `frontend/src/DispatcherDashboard.tsx` | CAD layout, HUD meters, sim controls, dispatch/fleet/hospital/audit tabs |
| `frontend/src/DriverPortal.tsx` | MDT-oriented driver UI |
| `frontend/src/PuneMap.tsx` | Google (optional) or Leaflet; mutate markers/polylines; traffic overlays |
| `frontend/src/AlgorithmDocsModal.tsx` | Specs overlay in ops-panel style |
| `frontend/src/api.ts` | REST client for C++ backend |
| `frontend/src/ambulanceSimulation.ts` | 70-unit OSRM-following fleet sim |
| `frontend/src/routingService.ts` | OSRM street geometry |
| `frontend/src/trafficRoutingService.ts` | Congestion segments + traffic ETA |
| `frontend/src/precomputedRoutes.ts` | Cached hospital-to-hospital geometries for sim |
| `frontend/src/hospitalData.ts` | Verified Pune hospitals + bed model |
| `frontend/src/placesService.ts` | Place search fallbacks |
| `frontend/src/punePlaces.ts` | Curated Pune directory |
| `frontend/src/serviceArea.ts` | Client polygon check |
| `frontend/package.json` / lockfile | Deps (leaflet, lucide, google.maps types, etc.) |
| `frontend/tsconfig.app.json` | `google.maps` types |
| `frontend/routes_cache.json` | Local OSRM cache (optional; do not treat as secret) |
| `frontend/.env` | **Do not commit.** Local Maps key if used |

### Backend / core (working tree)

| File | Purpose |
|---|---|
| `backend_cpp/include/Database.h` + `src/Database.cpp` | SQLite RAII CRUD including cancel/delete/assignment/history |
| `backend_cpp/src/main.cpp` | HTTP routes, service-area gate, dispatch recommend/assign |
| `backend_cpp/src/Seeder.cpp` | Demo staff, drivers, ambulances, hospitals if DB empty |
| `cpp_core/tests/test_dispatch.cpp` | Unit tests for PQ, hash, list, graph, EMS workflow |

Compiled `*.exe` and `ambulance.db*` WAL/SHM under `backend_cpp/` and `cpp_core/build/` should stay uncommitted.

---

## 6. Changes completed and current status

| Item | Status |
|---|---|
| Three-layer architecture (cpp_core + C++ API + React) | Working |
| DS/OOPS engine + README documentation | Working |
| REST API + SQLite persistence + seeder | Working (needs running `server.exe`) |
| Patient SOS + track | Working |
| Dispatcher recommend/assign/cancel + helpline sim | Working |
| Driver assignment poll + status + GPS | Working |
| OSRM routes + traffic overlay + 70-unit sim | Implemented in frontend; depends on OSRM availability |
| Optional Google Maps | Implemented; Leaflet is default |
| ResQGrid CAD visual system (tokens, mast, auth, portals) | Largely applied, not fully QA’d in browser this session |
| Dual CAD headers after dispatcher login | Unresolved |
| Auth password-field isolation | Unresolved (last redesign session stopped here) |
| `PROJECT_PROGRESS.md` | Created 14 Oct 2026 |
| Git commit/push of redesign | Not done (user requested later; binaries/secrets must be excluded) |

---

## 7. Known bugs and build errors

1. **Login field bleed (highest UI bug)**  
   Dispatcher and driver `AuthScreen` both use a password input labeled “Passcode” without unique `name` / `id` / `autoComplete`. Browser password managers can fill the **driver** secret into the **dispatcher** field (and vice versa) when switching roles. Last ResQGrid redesign session was about to fix this before continuing.

2. **Double masthead**  
   `App.tsx` sticky header plus `DispatcherDashboard` “CAD PUNE CONTROL” header both show after staff login.

3. **Inconsistent component styling**  
   Dashboard still mixes leftover rounded/amber utility classes with the new 2px ops system.

4. **AuthScreen React keys**  
   Fields are keyed by `field.label`. Both roles use “Passcode”; if React reuses the same tree when switching roles, controlled values can collide. Use role-prefixed keys plus `autoComplete="username"` / `autoComplete="current-password"` and distinct `name` attributes.

5. **OSRM / Nominatim**  
   Public OSRM and Nominatim can rate-limit or fail; routing falls back; sim uses `precomputedRoutes.ts` where present.

6. **Frontend `.env`**  
   Present locally; keep out of git.

7. **Build errors**  
   This session did not run `g++`, `cpp_core` tests, or `npm run build`. README historically reports **37/37** C++ tests passing. Confirm on the next engineering session. `frontend/src/api.ts` uses `PATCH /emergencies/:id/status` which **does** exist in `main.cpp`.

8. **Prototype auth**  
   Password hashing in `main.cpp` / `Seeder.cpp` is a demo hash, not production-grade (academic prototype).

---

## 8. Tests performed and results

| Test | Result | When / notes |
|---|---|---|
| `cpp_core` suite (`build.bat run_tests`) | Documented as 37 PASSED, 0 FAILED | README / `test_dispatch.cpp` (~37 `TEST()` cases). **Not re-run on 14 Oct 2026.** |
| Coverage of that suite | PQ, HashTable, LinkedList, Graph/Dijkstra, EMS submit/recommend/assign/status/cancel, no-ambulance, priority ordering | Source of truth: `cpp_core/tests/test_dispatch.cpp` |
| Frontend `npm run build` / oxlint | Unknown this session | |
| Browser E2E of ResQGrid chrome (login, SOS, dispatch, driver) | Incomplete | Prior session interrupted at dispatcher login autofill |
| This session | Docs only | No application code executed |

---

## 9. Remaining tasks (priority order)

1. **Fix dispatcher/driver login inputs** — unique `name`, `id`, `autoComplete`; prevent password-manager and React reuse collisions. Verify by switching Patient → Dispatch → Driver → Dispatch and confirming each form keeps its own defaults.
2. **Browser-verify the CAD redesign** — Patient request, dispatcher login/console, driver MDT, Specs modal, map, toasts. Fix double header if it fails visual QA.
3. **Finish visual consistency** — remaining rounded buttons, call-intake strip, Leaflet markers vs ops tokens.
4. **Re-run C++ tests and a frontend production build**; note results in section 8.
5. **Commit source only** (no `.env`, no `*.exe`, no `*.db-wal`/`*.db-shm`) when the user asks; push only if asked.
6. Keep `README.md` academic narrative; keep this file as the living engineering handoff.
7. Optional later: CORS/health checks, OSRM self-host, tighten demo hashing for a write-up (not production).

---

## 10. Exact next step to continue development

**Next step:** In `frontend/src/App.tsx`, isolate dispatcher vs driver auth fields (`name`, `id`, `autoComplete`, React `key` on `AuthScreen` by `role`), then verify in the browser that switching portals does not copy one role’s password into the other. After that, continue CAD visual QA (double header, leftover rounded controls) without changing dispatch algorithms.

Suggested first code change only (do not expand scope until login is verified):

- Give `AuthScreen` a `formId` / role prop.
- Dispatcher: `autoComplete="username"` + `autoComplete="current-password"`, names like `dispatch-username` / `dispatch-password`.
- Driver: names like `driver-username` / `driver-password`.
- `key={role}` on `AuthScreen` so React does not reuse the form instance.

Demo account names: see `README.md` §5. Do not paste secrets into this file.

---

## Change log

- **2026-10-14** — Created this handoff from repo inspection. Application behavior unchanged. ResQGrid CAD restyle is in the working tree; last coding session stopped on login passcode autofill.
