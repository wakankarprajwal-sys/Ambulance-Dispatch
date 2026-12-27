from contextlib import contextmanager
from typing import Generator
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import sessionmaker, declarative_base, Session
from app.core.config import settings

IS_SQLITE = "sqlite" in settings.DATABASE_URL

connect_args = (
    {"check_same_thread": False, "timeout": 10.0}
    if IS_SQLITE
    else {}
)

# Shared pooled database engine configured for high concurrency
engine = create_engine(
    settings.DATABASE_URL,
    connect_args=connect_args,
    pool_pre_ping=True,
    **({"pool_size": 20, "max_overflow": 40, "pool_timeout": 15} if not IS_SQLITE else {}),
)

if IS_SQLITE:
    @event.listens_for(engine, "connect")
    def _configure_sqlite_pragmas(dbapi_connection, connection_record):
        """Enable WAL mode and concurrency-safe PRAGMAs on every SQLite connection."""
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode = WAL;")
        cursor.execute("PRAGMA synchronous = NORMAL;")
        cursor.execute("PRAGMA busy_timeout = 5000;")
        cursor.execute("PRAGMA foreign_keys = ON;")
        cursor.close()


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def init_sqlite_wal() -> dict:
    """Verify and apply SQLite WAL PRAGMAs at startup."""
    if not IS_SQLITE:
        return {"engine": "non-sqlite"}
    with engine.connect() as conn:
        mode = conn.execute(text("PRAGMA journal_mode = WAL;")).scalar()
        conn.execute(text("PRAGMA synchronous = NORMAL;"))
        busy = conn.execute(text("PRAGMA busy_timeout = 5000;")).scalar()
        conn.execute(text("PRAGMA foreign_keys = ON;"))
        fk = conn.execute(text("PRAGMA foreign_keys;")).scalar()
        conn.commit()
    return {
        "journal_mode": mode,
        "synchronous": "NORMAL",
        "busy_timeout_ms": busy,
        "foreign_keys": bool(fk),
    }


@contextmanager
def begin_immediate(db: Session) -> Generator[Session, None, None]:
    """
    Execute a critical write block inside a SQLite BEGIN IMMEDIATE transaction
    so concurrent writers serialize cleanly without mid-transaction deadlocks.
    """
    if IS_SQLITE:
        # Ensure we aren't holding an implicit read txn before acquiring write lock
        if db.in_transaction():
            db.commit()
        db.execute(text("BEGIN IMMEDIATE"))
    try:
        yield db
        db.commit()
    except BaseException:
        db.rollback()
        raise


def get_db() -> Generator[Session, None, None]:
    """Dependency that provides a database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
