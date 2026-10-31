# ResQGrid Emergency Ambulance Dispatch System (Python FastAPI Enterprise Edition)

## Architecture & Technology Stack
- **Framework:** FastAPI with Uvicorn application server
- **ORM / Database Layer:** SQLAlchemy 2.x Declarative Models
- **Database Compatibility:** SQLite (development / local) & PostgreSQL (production on Render)
- **Routing Engine:** Pune Metro Dijkstra Shortest Path Algorithm (O((V + E) log V))
- **Security:** Backward-compatible DJB2 verification + JWT Bearer token authentication
- **SMS Gateway:** Fast2SMS REST API with automatic Mock testing fallback
- **Real-Time:** WebSockets at `/ws/{channel}` for live dispatcher, driver, and emergency sync

---

## Local Development Setup

1. **Navigate to the Python backend:**
   ```bash
   cd "Course Project/backend_python"
   ```

2. **Install dependencies:**
   ```bash
   pip install -r requirements.txt
   ```

3. **Start the server:**
   ```bash
   uvicorn app.main:app --reload --port 8000
   ```
   Interactive OpenAPI documentation is live at: `http://localhost:8000/docs`

---

## Automated Test Suite
Run the test suite covering the entire emergency lifecycle:
```bash
python -m pytest tests/test_api_lifecycle.py -v
```

---

## API Summary (All 38 Endpoints Compatible with Frontend)
- `GET /api/health` — System health check
- `POST /api/auth/login` — Dispatcher/Staff authentication
- `POST /api/auth/driver-login` — Driver MDT authentication
- `POST /api/emergencies` — Patient SOS registration with bounding box validation
- `GET /api/emergencies` — Filtered emergency queues (`all`, `pending`, `active`)
- `GET /api/dispatch/recommend/{id}` — Dijkstra-based ranked ambulance recommendation
- `POST /api/dispatch/assign` — Transaction-safe ambulance dispatch
- `GET /api/drivers/me/assignment` — Real-time driver mission details & navigation
- `POST /api/drivers/me/location` — Real-time GPS & Pune node tracking
- `POST /api/location-requests` — Fast2SMS tokenized GPS tracking link dispatch
- `POST /api/ai/triage` — AI NLP emergency assessment & first aid advice
