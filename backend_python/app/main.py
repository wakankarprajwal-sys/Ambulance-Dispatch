import asyncio
import os
import time
from datetime import datetime, timezone
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from app.core.config import settings
from app.core.logging_config import configure_logging, sanjivani_logger
from app.core.middleware import RateLimitMiddleware, RequestLoggingMiddleware, TimeoutMiddleware
from app.database.session import engine, Base, IS_SQLITE, SessionLocal, init_sqlite_wal
from app.models.entities import Ambulance
from app.services.assignment_service import AssignmentService
from app.services import idempotency_service
from app.services.routing_service import routing_graph
from app.websocket.connection_manager import ws_manager

APP_START_TIME = time.monotonic()
configure_logging()

# Import API sub-routers
from app.api.routes.auth import router as auth_router
from app.api.routes.emergencies import router as emergencies_router
from app.api.routes.dispatch import router as dispatch_router
from app.api.routes.ambulances import router as ambulances_router
from app.api.routes.drivers import router as drivers_router
from app.api.routes.hospitals import router as hospitals_router
from app.api.routes.sms import router as sms_router
from app.api.routes.analytics import router as analytics_router

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Ensure data dir and tables exist
    os.makedirs(os.path.join(os.path.dirname(__file__), "../../data"), exist_ok=True)
    Base.metadata.create_all(bind=engine)
    wal_info = init_sqlite_wal()
    print(f"[ResQGrid] SQLite concurrency config: {wal_info}")
    print(f"[ResQGrid] Pune road graph loaded in memory: {len(routing_graph.nodes)} nodes")
    # Release any orphaned reservations left over from an ungraceful shutdown
    try:
        recovery_db = SessionLocal()
        try:
            released = AssignmentService.release_orphaned_reservations(recovery_db)
            if released:
                print(f"[ResQGrid] Released orphaned reservations on startup: {released}")
            idempotency_service.prune_expired(recovery_db)
        finally:
            recovery_db.close()
    except Exception as e:
        print(f"[ResQGrid] Orphan recovery check skipped: {e}")
    try:
        from database import Database
        from seeder import seed_database
        db_path = settings.DATABASE_URL.replace("sqlite:///", "")
        if "sqlite" in settings.DATABASE_URL:
            d = Database(db_path)
            seed_database(d)
            # Repair any NULL status rows left by SQLAlchemy-created schema defaults
            d.execute("UPDATE ambulances SET status='AVAILABLE' WHERE status IS NULL OR status='';")
            d.execute("UPDATE drivers SET status='AVAILABLE' WHERE status IS NULL OR status='';")
    except Exception as e:
        print(f"[ResQGrid] Auto-seed check skipped: {e}")
    async def _periodic_cleanup_loop():
        while True:
            try:
                await asyncio.sleep(30)
                def _run_cleanup():
                    cdb = SessionLocal()
                    try:
                        AssignmentService.release_orphaned_reservations(cdb)
                        idempotency_service.prune_expired(cdb)
                    finally:
                        cdb.close()
                await run_in_threadpool(_run_cleanup)
            except asyncio.CancelledError:
                break
            except Exception as exc:
                sanjivani_logger.warning(
                    "periodic_cleanup_error",
                    extra={"event": "periodic_cleanup_error", "exc_type": type(exc).__name__},
                )

    cleanup_task = asyncio.create_task(_periodic_cleanup_loop())
    print(f"[ResQGrid] FastAPI enterprise engine initialized. Connected to: {settings.DATABASE_URL}")
    yield
    cleanup_task.cancel()
    try:
        await cleanup_task
    except asyncio.CancelledError:
        pass
    print("[ResQGrid] Server shutting down.")

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    lifespan=lifespan
)

# Middleware order (added last runs first / outermost):
# RequestLoggingMiddleware -> CORSMiddleware -> RateLimitMiddleware -> TimeoutMiddleware -> Route Handler
app.add_middleware(TimeoutMiddleware)
app.add_middleware(RateLimitMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)
app.add_middleware(RequestLoggingMiddleware)

@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    sanjivani_logger.error(
        "unhandled_server_error",
        extra={
            "event": "unhandled_server_error",
            "method": request.method,
            "path": request.url.path,
            "exc_type": type(exc).__name__,
        },
    )
    return JSONResponse(
        status_code=500,
        content={
            "error": "internal_server_error",
            "message": (
                "An unexpected server error occurred. No dispatch was confirmed. "
                "Please retry or dial 112 / 108 directly in an emergency."
            ),
            "emergency_fallback": "112 / 108",
        },
    )


# Include all API route modules under /api
api_prefix = settings.API_PREFIX
app.include_router(auth_router, prefix=api_prefix)
app.include_router(emergencies_router, prefix=api_prefix)
app.include_router(dispatch_router, prefix=api_prefix)
app.include_router(ambulances_router, prefix=api_prefix)
app.include_router(drivers_router, prefix=api_prefix)
app.include_router(hospitals_router, prefix=api_prefix)
app.include_router(sms_router, prefix=api_prefix)
app.include_router(analytics_router, prefix=api_prefix)

def _build_health_payload() -> tuple[int, dict]:
    db_ok = False
    journal_mode = "unknown"
    available_ambulances = 0

    db = SessionLocal()
    try:
        db.execute(text("SELECT 1;"))
        db_ok = True
        if IS_SQLITE:
            journal_mode = str(db.execute(text("PRAGMA journal_mode;")).scalar() or "").lower()
        else:
            journal_mode = "non-sqlite"
        available_ambulances = db.query(Ambulance).filter(Ambulance.status == "AVAILABLE").count()
    except Exception:
        db_ok = False
    finally:
        db.close()

    node_count = len(routing_graph.nodes)
    edge_count = sum(len(edges) for edges in routing_graph.adj.values()) // 2
    graph_ok = node_count > 0 and edge_count > 0
    wal_ok = (not IS_SQLITE) or journal_mode == "wal"

    healthy = db_ok and graph_ok and wal_ok
    status_code = 200 if healthy else 503
    payload = {
        "status": "ok" if healthy else "degraded",
        "service": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "database": "connected" if db_ok else "disconnected",
        "database_detail": {
            "connected": db_ok,
            "journal_mode": journal_mode,
            "wal_active": wal_ok,
        },
        "graph_loaded": {
            "loaded": graph_ok,
            "nodes": node_count,
            "edges": edge_count,
        },
        "uptime_seconds": round(time.monotonic() - APP_START_TIME, 2),
        "available_ambulances": available_ambulances,
        "available_ambulances_note": "local_db_state",
    }
    return status_code, payload


@app.get("/health")
def health_root():
    code, payload = _build_health_payload()
    return JSONResponse(status_code=code, content=payload)


@app.get("/api/health")
def health():
    code, payload = _build_health_payload()
    return JSONResponse(status_code=code, content=payload)

# Real-time WebSocket connection endpoint
@app.websocket("/ws/{channel}")
async def websocket_endpoint(websocket: WebSocket, channel: str = "dispatcher"):
    await ws_manager.connect(websocket, channel)
    try:
        while True:
            data = await websocket.receive_text()
            # Echo or broadcast incoming telemetry
            await ws_manager.broadcast({"channel": channel, "payload": data}, channel=channel)
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket, channel)
