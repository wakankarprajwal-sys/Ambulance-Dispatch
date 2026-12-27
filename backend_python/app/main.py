import os
from datetime import datetime, timezone
from contextlib import asynccontextmanager
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.core.middleware import RateLimitMiddleware, TimeoutMiddleware
from app.database.session import engine, Base, init_sqlite_wal
from app.services.routing_service import routing_graph
from app.websocket.connection_manager import ws_manager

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
    print(f"[ResQGrid] FastAPI enterprise engine initialized. Connected to: {settings.DATABASE_URL}")
    yield
    print("[ResQGrid] Server shutting down.")

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    lifespan=lifespan
)

# Middleware order (added last runs first / outermost):
# CORSMiddleware -> RateLimitMiddleware -> TimeoutMiddleware -> Route Handler
app.add_middleware(TimeoutMiddleware)
app.add_middleware(RateLimitMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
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

@app.get("/api/health")
def health():
    return {
        "status": "healthy",
        "service": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "database": "connected"
    }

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
