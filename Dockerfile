# Root Dockerfile for Python FastAPI Backend (Render default build context: .)
FROM python:3.12-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libpq-dev \
    sqlite3 \
    && rm -rf /var/lib/apt/lists/*

COPY backend_python/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY backend_python/ .
RUN mkdir -p /app/data

EXPOSE 8080

# Default to 1 worker because ws_manager, SlidingWindowRateLimiter, ACTIVE_TOKENS,
# and _incoming_calls are currently in-memory per process.
# Increase UVICORN_WORKERS only after migrating those stores to Redis.
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080} --workers ${UVICORN_WORKERS:-1} --limit-concurrency 256 --backlog 2048"]
