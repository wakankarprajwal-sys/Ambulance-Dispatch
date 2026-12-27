"""
Emergency-aware rate limiting and graceful request timeout middleware
for SANJIVANI FastAPI backend.
"""

from __future__ import annotations

import asyncio
import math
import time
import uuid
from collections import deque
from threading import Lock
from typing import Deque, Dict, Tuple

from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.config import settings
from app.core.logging_config import request_id_ctx, sanjivani_logger
from app.core.security import decode_token

STAFF_ROLES = {"STAFF", "DISPATCHER", "ADMIN", "DRIVER"}


def _get_client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for")
    if xff:
        first = xff.split(",")[0].strip()
        if first:
            return first
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def _is_dispatch_route(method: str, path: str) -> bool:
    if path.startswith("/api/dispatch/"):
        return True
    if method.upper() == "POST" and path.rstrip("/") == "/api/emergencies":
        return True
    return False


def _is_privileged_token(request: Request) -> bool:
    auth = request.headers.get("authorization", "")
    if not auth:
        return False
    parts = auth.split()
    token = parts[1] if len(parts) == 2 and parts[0].lower() == "bearer" else auth.strip()
    payload = decode_token(token)
    return bool(payload and payload.get("role") in STAFF_ROLES)


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter (60-second window)."""

    def __init__(self, window_sec: float = 60.0):
        self.window_sec = window_sec
        self._buckets: Dict[Tuple[str, str], Deque[float]] = {}
        self._lock = Lock()

    def check(self, key: Tuple[str, str], limit: int) -> Tuple[bool, int, int]:
        """
        Returns (allowed, remaining, retry_after_sec).
        """
        now = time.monotonic()
        cutoff = now - self.window_sec
        with self._lock:
            dq = self._buckets.get(key)
            if dq is None:
                dq = deque()
                self._buckets[key] = dq
            while dq and dq[0] <= cutoff:
                dq.popleft()
            if len(dq) >= limit:
                retry_after = max(1, math.ceil((dq[0] + self.window_sec) - now))
                return False, 0, retry_after
            dq.append(now)
            remaining = max(0, limit - len(dq))
            return True, remaining, 0

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


rate_limiter = SlidingWindowRateLimiter(window_sec=60.0)


class RateLimitMiddleware(BaseHTTPMiddleware):
    """
    Emergency-aware per-IP rate limiting middleware:
    - Stricter limit on dispatch/routing & SOS write endpoints (default 30/min)
    - Generous limit on read/health/tracking endpoints (default 120/min)
    - Higher tier for authenticated dispatcher/staff/driver tokens (default 600/min)
    """

    async def dispatch(self, request: Request, call_next):
        path = request.url.path
        if (
            not settings.RATE_LIMIT_ENABLED
            or request.method.upper() == "OPTIONS"
            or path in ("/health", "/api/health")
            or not path.startswith("/api/")
        ):
            return await call_next(request)

        ip = _get_client_ip(request)
        if _is_privileged_token(request):
            tier = "staff"
            limit = settings.RATE_LIMIT_STAFF_PER_MIN
        elif _is_dispatch_route(request.method, request.url.path):
            tier = "dispatch"
            limit = settings.RATE_LIMIT_DISPATCH_PER_MIN
        else:
            tier = "read"
            limit = settings.RATE_LIMIT_READ_PER_MIN

        allowed, remaining, retry_after = rate_limiter.check((ip, tier), limit)
        if not allowed:
            return JSONResponse(
                status_code=429,
                headers={
                    "Retry-After": str(retry_after),
                    "X-RateLimit-Limit": str(limit),
                    "X-RateLimit-Remaining": "0",
                },
                content={
                    "error": "rate_limit_exceeded",
                    "message": (
                        "Too many requests. If you are in an active medical emergency, "
                        "please dial 112 or 108 directly."
                    ),
                    "retry_after_sec": retry_after,
                    "emergency_fallback": "112 / 108",
                },
            )

        response = await call_next(request)
        response.headers["X-RateLimit-Limit"] = str(limit)
        response.headers["X-RateLimit-Remaining"] = str(remaining)
        return response


class TimeoutMiddleware(BaseHTTPMiddleware):
    """
    Graceful async request timeout middleware:
    - Dispatch/routing routes default to 5.0s
    - Standard read routes default to 3.0s
    Returns structured HTTP 504 JSON on timeout without hanging or crashing.
    """

    async def dispatch(self, request: Request, call_next):
        if request.method.upper() == "OPTIONS" or not request.url.path.startswith("/api/"):
            return await call_next(request)

        timeout_sec = (
            settings.TIMEOUT_DISPATCH_SEC
            if _is_dispatch_route(request.method, request.url.path)
            else settings.TIMEOUT_READ_SEC
        )
        try:
            return await asyncio.wait_for(call_next(request), timeout=timeout_sec)
        except asyncio.TimeoutError:
            sanjivani_logger.warning(
                "request_timeout",
                extra={
                    "event": "request_timeout",
                    "method": request.method,
                    "path": request.url.path,
                    "timeout_sec": timeout_sec,
                    "client_ip": _get_client_ip(request),
                },
            )
            return JSONResponse(
                status_code=504,
                content={
                    "error": "request_timeout",
                    "message": (
                        f"Request exceeded {timeout_sec:.1f}s timeout. "
                        "Please retry or dial 112 / 108 directly in an emergency."
                    ),
                    "timeout_sec": timeout_sec,
                    "emergency_fallback": "112 / 108",
                },
            )


class RequestLoggingMiddleware(BaseHTTPMiddleware):
    """
    Attaches/forwards X-Request-ID and emits a single-line structured JSON
    completion log containing method, path, status_code, duration_ms, client_ip.
    """

    async def dispatch(self, request: Request, call_next):
        req_id = request.headers.get("x-request-id") or uuid.uuid4().hex[:16]
        token = request_id_ctx.set(req_id)
        t0 = time.perf_counter()
        status_code = 500
        try:
            response = await call_next(request)
            status_code = response.status_code
            response.headers["X-Request-ID"] = req_id
            return response
        finally:
            duration_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            sanjivani_logger.info(
                "http_request_completed",
                extra={
                    "event": "http_request",
                    "method": request.method,
                    "path": request.url.path,
                    "status_code": status_code,
                    "duration_ms": duration_ms,
                    "client_ip": _get_client_ip(request),
                    "request_id": req_id,
                },
            )
            request_id_ctx.reset(token)
