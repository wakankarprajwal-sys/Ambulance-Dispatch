import asyncio
import pytest
from httpx import AsyncClient, ASGITransport

from app.core.config import settings
from app.core.middleware import rate_limiter
from app.main import app


@pytest.fixture(autouse=True)
def _reset_rate_limiter():
    rate_limiter.reset()
    yield
    rate_limiter.reset()


@pytest.mark.asyncio
async def test_rate_limit_returns_429_with_retry_after(monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    monkeypatch.setattr(settings, "RATE_LIMIT_DISPATCH_PER_MIN", 3)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        headers = {"X-Forwarded-For": "203.0.113.10"}
        for _ in range(3):
            res = await client.get("/api/dispatch/fastest-ambulance?patient_node=N01", headers=headers)
            assert res.status_code == 200
            assert "X-RateLimit-Limit" in res.headers

        blocked = await client.get("/api/dispatch/fastest-ambulance?patient_node=N01", headers=headers)
        assert blocked.status_code == 429
        assert "Retry-After" in blocked.headers
        body = blocked.json()
        assert body["error"] == "rate_limit_exceeded"
        assert "112" in body["message"] and "108" in body["message"]


@pytest.mark.asyncio
async def test_staff_token_uses_higher_rate_limit_tier(monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    monkeypatch.setattr(settings, "RATE_LIMIT_DISPATCH_PER_MIN", 1)
    monkeypatch.setattr(settings, "RATE_LIMIT_STAFF_PER_MIN", 10)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        login_res = await client.post("/api/auth/login", json={"username": "dispatch", "password": "dispatch123"})
        token = login_res.json()["data"]["token"]
        headers = {"Authorization": f"Bearer {token}", "X-Forwarded-For": "203.0.113.20"}

        # Dispatcher token can exceed the anonymous 1/min dispatch limit cleanly
        for _ in range(4):
            res = await client.get("/api/dispatch/fastest-ambulance?patient_node=N01", headers=headers)
            assert res.status_code == 200


@pytest.mark.asyncio
async def test_timeout_middleware_returns_504_gracefully(monkeypatch):
    slow_route_path = "/api/__test_slow_timeout"

    async def _slow_endpoint():
        await asyncio.sleep(0.5)
        return {"ok": True}

    app.add_api_route(slow_route_path, _slow_endpoint, methods=["GET"])
    monkeypatch.setattr(settings, "TIMEOUT_READ_SEC", 0.08)

    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res = await client.get(slow_route_path, headers={"X-Forwarded-For": "203.0.113.30"})
            assert res.status_code == 504
            body = res.json()
            assert body["error"] == "request_timeout"
            assert body["emergency_fallback"] == "112 / 108"

            # Subsequent fast requests continue working cleanly
            monkeypatch.setattr(settings, "TIMEOUT_READ_SEC", 3.0)
            ok = await client.get("/api/health", headers={"X-Forwarded-For": "203.0.113.30"})
            assert ok.status_code == 200
    finally:
        app.router.routes = [r for r in app.router.routes if getattr(r, "path", None) != slow_route_path]
