# Implementation Status & Mobile / PWA Migration Plan

**Project:** Emergency Ambulance Management and Dispatch System (ResQGrid)  
**Date:** 2026-10-21  
**Status:** In Progress — Phase 1 Audited, Phase 2 in Execution

---

## 1. Codebase Architecture & Findings

### Components & Stack
- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS + Leaflet (`react-leaflet`).
- **Backend:** C++ REST server (`backend_cpp/`) built with custom WinSock2 socket handling (`HttpServer.cpp`), SQLite3 database (`ambulance.db`), nlohmann/json, and JWT-style demo authentication.
- **Algorithms:** `cpp_core/` containing OOPS/DS structures: PriorityQueue (incident triage ranking), Dijkstra Graph (optimal road routing), HashTable (fast ambulance lookup), and Doubly Linked List (audit logging).
- **Communication:** Frontend calls `http://localhost:8080/api`.

### Identified Issues & Mobile Roadblocks
1. **Hardcoded Backend Host (`http://localhost:8080`):**
   - In `frontend/src/api.ts`, `const API_BASE = 'http://localhost:8080/api'` prevents mobile devices connected on Wi-Fi/LAN from accessing the backend API (on a phone, `localhost` resolves to the phone itself).
   - In `backend_cpp/src/HttpServer.cpp`, socket bind uses `INADDR_ANY` (port 8080), which can accept LAN connections, but frontend requires dynamic/configurable backend URL.
2. **Viewport & Responsive Layouts:**
   - Desktop-heavy 3-column CAD layout (`xl:col-span-3`, `xl:col-span-6`, `xl:col-span-3`) collapses on mobile into a massive vertical stack that makes map interaction and incident assignment clunky.
   - Fixed heights like `h-[620px]` or `min-h-[500px]` cause screen overflow on phones.
   - Missing mobile bottom navigation bar for touch-friendly role and view switching.
   - Table columns in Fleet, Hospital Beds, and Audit Logs cause horizontal scroll clipping.
3. **PWA & Offline Capability:**
   - No `manifest.json`, no app icons, no Service Worker, no mobile web app standalone tags, and no offline fallback screen.
4. **Touch & Geolocation on Mobile:**
   - Mobile GPS needs proper permission rejection and fallback handling.
   - Touch targets for ambulance map markers, call triage, and allocation buttons must satisfy 44x44px minimum touch target size.

---

## 2. Implementation Plan

### Stage 1: Centralized Dynamic API & LAN Connectivity
- Introduce `VITE_API_BASE_URL` with auto-fallback to `window.location.hostname:8080`.
- Update `api.ts` to support offline detection, network timeout, and user-friendly error handling.
- Verify LAN accessibility and CORS.

### Stage 2: PWA Setup (Manifest, Service Worker & Offline Cache)
- Add web app manifest (`manifest.webmanifest`) with icons, theme colors (`#0c0e12`), and standalone display.
- Implement Service Worker (`sw.js`) that caches core app shell assets (HTML, JS, CSS, leaflet markers) without caching sensitive patient emergency or dispatch data.
- Add connection status indicator (`online`/`offline`) across portals.

### Stage 3: Mobile-First Responsive Redesign
- **Universal Top/Bottom Nav:** Add mobile bottom navigation bar for quick one-thumb switching between views.
- **Patient Portal:** Streamline emergency intake form with big touch buttons, location search, and map touch controls.
- **Dispatcher CAD Console:** Mobile-adapted view switcher (Queue / Map / Unit Selection) with bottom sheet or tabbed panels so dispatchers on a tablet/phone can triage and assign comfortably without layout disruption.
- **Driver Portal:** High-contrast mobile terminal with one-tap status advancement (`EN ROUTE` -> `AT SCENE` -> `TRANSPORTING` -> `COMPLETED`) and Google Maps navigation deep-link.

### Stage 4: Testing & Verification
- Compile C++ backend and verify all endpoints.
- Build frontend (`npm run build`) and test PWA manifest and service worker.
- Document exact Wi-Fi LAN setup, Windows firewall configuration, and phone testing instructions.
