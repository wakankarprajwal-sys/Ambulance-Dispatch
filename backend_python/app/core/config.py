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
    
    # Fast2SMS Integration (DLT by default; never silently falls back to Quick SMS)
    SMS_ENABLED: bool = Field(default=True, env="SMS_ENABLED")
    SMS_PROVIDER: str = Field(default="MOCK", env="SMS_PROVIDER")  # MOCK | FAST2SMS
    FAST2SMS_API_KEY: Optional[str] = Field(default=None, env="FAST2SMS_API_KEY")
    FAST2SMS_ROUTE: str = Field(default="dlt", env="FAST2SMS_ROUTE")  # dlt (₹0.25/SMS) | q (Quick SMS, explicit only)
    FAST2SMS_DLT_ENTITY_ID: Optional[str] = Field(default=None, env="FAST2SMS_DLT_ENTITY_ID")
    FAST2SMS_DLT_SENDER_ID: Optional[str] = Field(default=None, env="FAST2SMS_DLT_SENDER_ID")
    FAST2SMS_DLT_TEMPLATE_BOOKED: Optional[str] = Field(default=None, env="FAST2SMS_DLT_TEMPLATE_BOOKED")
    FAST2SMS_DLT_TEMPLATE_ASSIGNED: Optional[str] = Field(default=None, env="FAST2SMS_DLT_TEMPLATE_ASSIGNED")
    FAST2SMS_DLT_TEMPLATE_DISPATCHED: Optional[str] = Field(default=None, env="FAST2SMS_DLT_TEMPLATE_DISPATCHED")
    FAST2SMS_DLT_TEMPLATE_ARRIVED: Optional[str] = Field(default=None, env="FAST2SMS_DLT_TEMPLATE_ARRIVED")
    FAST2SMS_DLT_TEMPLATE_LOCATION: Optional[str] = Field(default=None, env="FAST2SMS_DLT_TEMPLATE_LOCATION")
    
    # Google Maps
    GOOGLE_MAPS_API_KEY: Optional[str] = Field(default=None, env="GOOGLE_MAPS_API_KEY")

    class Config:
        env_file = ".env"
        extra = "allow"

settings = Settings()
