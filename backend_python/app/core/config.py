from typing import List, Optional
from pydantic_settings import BaseSettings, SettingsConfigDict
import os


class Settings(BaseSettings):
    PROJECT_NAME: str = "ResQGrid Emergency Ambulance Dispatch System"
    VERSION: str = "2.0.0"
    API_PREFIX: str = "/api"

    # Environment & Security
    ENV: str = "development"
    SECRET_KEY: str = "resqgrid-emergency-system-secure-key-2024"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 12  # 12 hours

    # Database
    DATABASE_URL: str = (
        f"sqlite:///{os.path.abspath(os.path.join(os.path.dirname(__file__), '../../data/ambulance.db'))}"
    )

    # CORS
    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://localhost:3000",
        "https://ambulance-dispatch-pi.vercel.app",
        "*",
    ]

    # Fast2SMS Integration (Paused via SMS_ENABLED=False until re-enabled)
    SMS_ENABLED: bool = False
    SMS_PROVIDER: str = "MOCK"  # MOCK | FAST2SMS
    FAST2SMS_API_KEY: Optional[str] = None
    FAST2SMS_ROUTE: str = "q"

    # Google Maps
    GOOGLE_MAPS_API_KEY: Optional[str] = None

    # Rate Limiting (Emergency-Aware, configurable via env)
    RATE_LIMIT_ENABLED: bool = True
    RATE_LIMIT_DISPATCH_PER_MIN: int = 30
    RATE_LIMIT_READ_PER_MIN: int = 120
    RATE_LIMIT_STAFF_PER_MIN: int = 600

    # Graceful Request Timeouts (seconds, configurable via env)
    TIMEOUT_DISPATCH_SEC: float = 5.0
    TIMEOUT_READ_SEC: float = 3.0

    # Fallback & Orphan Recovery
    MAX_AMBULANCE_ETA_SEC: float = 900.0
    ORPHAN_RESERVATION_THRESHOLD_SEC: int = 60

    # Idempotency Store
    IDEMPOTENCY_TTL_SEC: int = 300

    model_config = SettingsConfigDict(env_file=".env", extra="allow")


settings = Settings()
