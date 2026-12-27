"""
SQLite-backed Idempotency-Key store for SANJIVANI dispatch endpoints.
Uses BEGIN IMMEDIATE atomic checks to prevent duplicate ambulance dispatches
under double-taps, retries, or simultaneous concurrent requests.
"""

from __future__ import annotations

import hashlib
import json
import time
from typing import Any, Dict, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.logging_config import sanjivani_logger
from app.database.session import begin_immediate
from app.models.entities import IdempotencyKey


def ensure_table(db: Session) -> None:
    IdempotencyKey.__table__.create(bind=db.get_bind(), checkfirst=True)


def compute_request_hash(payload: Dict[str, Any]) -> str:
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def prune_expired(db: Session) -> int:
    """Delete expired idempotency rows and emit `idempotency_cleaned` if any were pruned."""
    ensure_table(db)
    now_ts = time.time()
    deleted = (
        db.query(IdempotencyKey)
        .filter(IdempotencyKey.expires_at < now_ts)
        .delete(synchronize_session=False)
    )
    if deleted > 0:
        db.commit()
        sanjivani_logger.info(
            "idempotency_cleaned",
            extra={"event": "idempotency_cleaned", "pruned_count": deleted},
        )
    return deleted


def acquire_key(
    db: Session,
    key: str,
    request_hash: str,
    ttl_sec: Optional[int] = None,
) -> Tuple[str, Optional[Tuple[int, Dict[str, Any]]]]:
    """
    Atomically check/insert an Idempotency-Key row inside BEGIN IMMEDIATE.
    Returns:
      ("proceed", None)
      ("replay", (status_code, response_dict))
      ("conflict", None)
      ("in_progress", None)
    """
    ensure_table(db)
    now_ts = time.time()
    ttl = ttl_sec if ttl_sec is not None else settings.IDEMPOTENCY_TTL_SEC

    with begin_immediate(db):
        # Clean expired rows during insert pass so the table stays bounded
        pruned = (
            db.query(IdempotencyKey)
            .filter(IdempotencyKey.expires_at < now_ts)
            .delete(synchronize_session=False)
        )
        if pruned > 0:
            sanjivani_logger.info(
                "idempotency_cleaned",
                extra={"event": "idempotency_cleaned", "pruned_count": pruned},
            )

        existing = db.query(IdempotencyKey).filter(IdempotencyKey.key == key).first()
        if existing is not None:
            if existing.request_hash != request_hash:
                sanjivani_logger.warning(
                    "idempotency_conflict",
                    extra={"event": "idempotency_conflict", "idempotency_key": key},
                )
                return ("conflict", None)
            if existing.status == "completed":
                sanjivani_logger.info(
                    "idempotent_replay",
                    extra={"event": "idempotent_replay", "idempotency_key": key},
                )
                body = json.loads(existing.response_body) if existing.response_body else {}
                return ("replay", (existing.response_status_code or 200, body))
            return ("in_progress", None)

        db.add(
            IdempotencyKey(
                key=key,
                request_hash=request_hash,
                status="in_progress",
                response_status_code=None,
                response_body=None,
                created_at=now_ts,
                expires_at=now_ts + ttl,
            )
        )
    return ("proceed", None)


def complete_key(
    db: Session,
    key: str,
    status_code: int,
    response_body: Dict[str, Any],
) -> None:
    """Persist the completed dispatch/fallback response for future replays."""
    with begin_immediate(db):
        row = db.query(IdempotencyKey).filter(IdempotencyKey.key == key).first()
        if row is not None:
            row.status = "completed"
            row.response_status_code = status_code
            row.response_body = json.dumps(response_body, default=str)


def release_key(db: Session, key: str) -> None:
    """Delete an `in_progress` idempotency row on rollback/failure/cancellation."""
    try:
        with begin_immediate(db):
            db.query(IdempotencyKey).filter(
                IdempotencyKey.key == key,
                IdempotencyKey.status == "in_progress",
            ).delete(synchronize_session=False)
    except BaseException:
        pass
