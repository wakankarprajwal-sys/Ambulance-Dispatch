from typing import List, Optional
from pydantic_settings import BaseSettings
from pydantic import Field
import os

class Settings(BaseSettings):
    PROJECT_NAME: str = "ResQGrid Emergency Ambulance Dispatch System"
    VERSION: str = "2.0.0"
    API_PREFIX: str = "/api"
    
    # Environment & Security
    ENV: str = Field(default="development", env="ENV")
    SECRET_KEY: str = Field(default="resqgrid-emergency-system-secure-key-2024", env="SECRET_KEY")
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 12  # 12 hours
    
    # Database
    DATABASE_URL: str = Field(
        default=f"sqlite:///{os.path.abspath(os.path.join(os.path.dirname(__file__), '../../data/ambulance.db'))}",
        env="DATABASE_URL"
    )
    
    # CORS
    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://localhost:3000",
        "https://ambulance-dispatch-pi.vercel.app",
        "*"
    ]
    
    # Fast2SMS Integration (Paused via SMS_ENABLED=False until re-enabled)
    SMS_ENABLED: bool = Field(default=False, env="SMS_ENABLED")
    SMS_PROVIDER: str = Field(default="MOCK", env="SMS_PROVIDER")  # MOCK | FAST2SMS
    FAST2SMS_API_KEY: Optional[str] = Field(default=None, env="FAST2SMS_API_KEY")
    FAST2SMS_ROUTE: str = Field(default="q", env="FAST2SMS_ROUTE")
    
    # Google Maps
    GOOGLE_MAPS_API_KEY: Optional[str] = Field(default=None, env="GOOGLE_MAPS_API_KEY")

    # Rate Limiting (Emergency-Aware, configurable via env)
    RATE_LIMIT_ENABLED: bool = Field(default=True, env="RATE_LIMIT_ENABLED")
    RATE_LIMIT_DISPATCH_PER_MIN: int = Field(default=30, env="RATE_LIMIT_DISPATCH_PER_MIN")
    RATE_LIMIT_READ_PER_MIN: int = Field(default=120, env="RATE_LIMIT_READ_PER_MIN")
    RATE_LIMIT_STAFF_PER_MIN: int = Field(default=600, env="RATE_LIMIT_STAFF_PER_MIN")

    # Graceful Request Timeouts (seconds, configurable via env)
    TIMEOUT_DISPATCH_SEC: float = Field(default=5.0, env="TIMEOUT_DISPATCH_SEC")
    TIMEOUT_READ_SEC: float = Field(default=3.0, env="TIMEOUT_READ_SEC")

    # Fallback & Orphan Recovery
    MAX_AMBULANCE_ETA_SEC: float = Field(default=900.0, env="MAX_AMBULANCE_ETA_SEC")
    ORPHAN_RESERVATION_THRESHOLD_SEC: int = Field(default=60, env="ORPHAN_RESERVATION_THRESHOLD_SEC")

    # Idempotency Store
    IDEMPOTENCY_TTL_SEC: int = Field(default=300, env="IDEMPOTENCY_TTL_SEC")

    class Config:
        env_file = ".env"
        extra = "allow"

settings = Settings()
