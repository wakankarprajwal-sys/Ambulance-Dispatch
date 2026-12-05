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
    
    # Fast2SMS Integration (Explicit Quick SMS route 'q' — no DLT attempts or silent route switching)
    SMS_ENABLED: bool = Field(default=True, env="SMS_ENABLED")
    SMS_PROVIDER: str = Field(default="MOCK", env="SMS_PROVIDER")  # MOCK | FAST2SMS
    FAST2SMS_API_KEY: Optional[str] = Field(default=None, env="FAST2SMS_API_KEY")
    FAST2SMS_ROUTE: str = Field(default="q", env="FAST2SMS_ROUTE")
    
    # Google Maps
    GOOGLE_MAPS_API_KEY: Optional[str] = Field(default=None, env="GOOGLE_MAPS_API_KEY")

    class Config:
        env_file = ".env"
        extra = "allow"

settings = Settings()
