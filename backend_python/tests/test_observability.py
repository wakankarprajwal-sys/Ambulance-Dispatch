import json
import logging
import pytest
from httpx import AsyncClient, ASGITransport

from app.core.logging_config import JsonLogFormatter, sanjivani_logger
from app.main import app


@pytest.mark.asyncio
async def test_health_readiness_endpoints():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        for path in ("/health", "/api/health"):
            res = await client.get(path)
            assert res.status_code == 200
            data = res.json()
            assert data["status"] == "ok"
            assert data["database"] == "connected"
            assert data["database_detail"]["connected"] is True
            assert data["database_detail"]["wal_active"] is True
            assert data["graph_loaded"]["loaded"] is True
            assert data["graph_loaded"]["nodes"] > 0
            assert data["graph_loaded"]["edges"] > 0
            assert isinstance(data["uptime_seconds"], (int, float))
            assert "available_ambulances" in data
            assert data["available_ambulances_note"] == "local_db_state"


@pytest.mark.asyncio
async def test_request_id_header_and_structured_json_log():
    captured: list[str] = []

    class _ListHandler(logging.Handler):
        def emit(self, record: logging.LogRecord):
            captured.append(self.format(record))

    handler = _ListHandler()
    handler.setFormatter(JsonLogFormatter())
    sanjivani_logger.addHandler(handler)
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # Auto-generated X-Request-ID
            res1 = await client.get("/health")
            assert res1.status_code == 200
            assert res1.headers.get("X-Request-ID")

            # Forwarded X-Request-ID
            res2 = await client.get("/api/health", headers={"X-Request-ID": "req-test-12345"})
            assert res2.status_code == 200
            assert res2.headers.get("X-Request-ID") == "req-test-12345"
    finally:
        sanjivani_logger.removeHandler(handler)

    parsed = [json.loads(line) for line in captured]
    http_logs = [p for p in parsed if p.get("event") == "http_request"]
    assert len(http_logs) >= 2
    matching = [p for p in http_logs if p.get("request_id") == "req-test-12345"]
    assert len(matching) == 1
    entry = matching[0]
    assert entry["method"] == "GET"
    assert entry["path"] == "/api/health"
    assert entry["status_code"] == 200
    assert isinstance(entry["duration_ms"], (int, float))
    assert "timestamp" in entry and "level" in entry and "logger" in entry
