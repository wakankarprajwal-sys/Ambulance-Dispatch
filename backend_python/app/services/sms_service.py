import os
import re
import httpx
from typing import Optional, Dict, Any
from app.core.config import settings

class Fast2SmsService:
    """
    Fast2SMS REST API integration service with mock mode fallback for testing.
    Uses FAST2SMS_API_KEY environment variable.
    """
    def __init__(self):
        self.api_key = settings.FAST2SMS_API_KEY
        self.provider = settings.SMS_PROVIDER
        self.base_url = "https://www.fast2sms.com/dev/bulkV2"

    @staticmethod
    def normalize_phone(phone: str) -> str:
        """Strips whitespace, dashes, and +91 prefixes for clean 10-digit Indian numbers."""
        cleaned = re.sub(r"[^\d]", "", phone)
        if len(cleaned) == 12 and cleaned.startswith("91"):
            return cleaned[2:]
        if len(cleaned) == 11 and cleaned.startswith("0"):
            return cleaned[1:]
        return cleaned[-10:] if len(cleaned) >= 10 else cleaned

    async def send_sms(self, phone: str, message: str) -> Dict[str, Any]:
        normalized = self.normalize_phone(phone)
        
        # MOCK mode / testing fallback
        if self.provider == "MOCK" or not self.api_key:
            print(f"[SMS MOCK] To: {normalized} | Message: {message}")
            return {
                "success": True,
                "provider": "MOCK",
                "phone": normalized,
                "message": message,
                "status": "SENT_MOCK"
            }

        # Live Fast2SMS REST API call via HTTPX
        headers = {
            "authorization": self.api_key,
            "Content-Type": "application/json"
        }
        payload = {
            "route": "v3",
            "sender_id": "TXTIND",
            "message": message,
            "language": "english",
            "flash": 0,
            "numbers": normalized
        }

        async with httpx.AsyncClient(timeout=10.0) as client:
            try:
                response = await client.post(self.base_url, headers=headers, json=payload)
                data = response.json()
                if response.status_code == 200 and data.get("return") is True:
                    return {
                        "success": True,
                        "provider": "FAST2SMS",
                        "phone": normalized,
                        "request_id": data.get("request_id"),
                        "status": "SENT"
                    }
                else:
                    return {
                        "success": False,
                        "provider": "FAST2SMS",
                        "error": data.get("message", "Fast2SMS dispatch error"),
                        "status": "FAILED"
                    }
            except Exception as e:
                return {
                    "success": False,
                    "provider": "FAST2SMS",
                    "error": str(e),
                    "status": "EXCEPTION"
                }

sms_service = Fast2SmsService()
