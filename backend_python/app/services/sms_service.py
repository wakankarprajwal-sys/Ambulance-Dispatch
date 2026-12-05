import logging
import re
import httpx
from typing import Optional, Dict, Any, Tuple
from sqlalchemy.orm import Session
from app.core.config import settings
from app.database.session import SessionLocal
from app.models.entities import SmsNotification, now_iso

logger = logging.getLogger("sanjivani.sms")

INDIAN_MOBILE_REGEX = re.compile(r"^[6-9]\d{9}$")


class Fast2SmsService:
    """
    Fast2SMS Quick SMS ('q') integration for Sanjivani Emergency Ambulance Dispatch.

    - Uses Quick SMS route ('q') exclusively without attempting DLT or silently switching routes.
    - Enforces short <=160-character single-segment messages.
    - Prevents duplicate notifications per (emergency_id, event_type).
    - Reads FAST2SMS_API_KEY strictly from environment variables.
    """

    def __init__(self):
        self.base_url = "https://www.fast2sms.com/dev/bulkV2"

    @property
    def enabled(self) -> bool:
        return bool(getattr(settings, "SMS_ENABLED", True))

    @property
    def api_key(self) -> Optional[str]:
        return settings.FAST2SMS_API_KEY

    @property
    def provider(self) -> str:
        return (settings.SMS_PROVIDER or "MOCK").strip().upper()

    @property
    def route(self) -> str:
        return (getattr(settings, "FAST2SMS_ROUTE", "q") or "q").strip().lower()

    @staticmethod
    def mask_phone(phone: str) -> str:
        digits = re.sub(r"[^\d]", "", phone or "")
        if len(digits) >= 4:
            return f"******{digits[-4:]}"
        return "******"

    @staticmethod
    def normalize_phone(phone: str) -> str:
        """Strips whitespace, dashes, +91, 91, and leading 0 prefixes."""
        cleaned = re.sub(r"[^\d]", "", phone or "")
        if len(cleaned) == 12 and cleaned.startswith("91"):
            return cleaned[2:]
        if len(cleaned) == 11 and cleaned.startswith("0"):
            return cleaned[1:]
        return cleaned

    @classmethod
    def validate_indian_phone(cls, phone: str) -> Tuple[bool, str]:
        """Validates that a phone number is a 10-digit Indian mobile number (6-9XXXXXXXXX)."""
        normalized = cls.normalize_phone(phone)
        if not INDIAN_MOBILE_REGEX.match(normalized):
            return False, "Invalid Indian mobile number (expected 10 digits starting with 6-9)"
        return True, normalized

    def get_status(self) -> Dict[str, Any]:
        return {
            "sms_enabled": self.enabled,
            "provider": self.provider,
            "route": self.route,
            "api_key_configured": bool(self.api_key),
            "quick_sms_ready": self.enabled and self.provider == "FAST2SMS" and self.route == "q" and bool(self.api_key),
        }

    @staticmethod
    def build_short_message(event_type: str, emergency_id: str, ambulance_code: str = "") -> str:
        """
        Builds a concise <=160-char SMS (1 GSM-7 segment) including booking ID & status.
        """
        eid = (emergency_id or "EMS")[:24]
        amb = (ambulance_code or "AMB")[:16]
        ev = (event_type or "").upper()

        if ev == "BOOKED":
            return f"Sanjivani: Booking {eid} confirmed. Ambulance allocation in progress. Helpline: 108"
        if ev == "ASSIGNED":
            return f"Sanjivani: {amb} assigned for {eid}. Crew preparing dispatch."
        if ev == "DISPATCHED":
            return f"Sanjivani: {amb} dispatched for {eid} and is en route to you."
        if ev == "ARRIVED":
            return f"Sanjivani: {amb} has arrived at your location for {eid}."
        return f"Sanjivani: Status update for {eid}."

    def _record_log(
        self,
        db: Optional[Session],
        emergency_id: str,
        event_type: str,
        phone: str,
        status: str,
        route: str,
        gateway_message: str = "",
    ) -> None:
        own_session = False
        session = db
        try:
            if session is None:
                session = SessionLocal()
                own_session = True
            entry = SmsNotification(
                emergency_id=emergency_id or "GENERAL",
                event_type=event_type or "GENERAL",
                phone_masked=self.mask_phone(phone),
                provider=self.provider,
                route=route,
                status=status,
                gateway_message=(gateway_message or "")[:250],
                created_at=now_iso(),
            )
            session.add(entry)
            session.commit()
        except Exception as e:
            logger.warning("[SMS] Failed to persist SMS audit log: %s", str(e))
            if session is not None:
                try:
                    session.rollback()
                except Exception:
                    pass
        finally:
            if own_session and session is not None:
                session.close()

    def _is_duplicate(self, db: Optional[Session], emergency_id: str, event_type: str) -> bool:
        if not emergency_id or not event_type:
            return False
        own_session = False
        session = db
        try:
            if session is None:
                session = SessionLocal()
                own_session = True
            existing = (
                session.query(SmsNotification)
                .filter(
                    SmsNotification.emergency_id == emergency_id,
                    SmsNotification.event_type == event_type,
                    SmsNotification.status.in_(["SENT", "SENT_MOCK"]),
                )
                .first()
            )
            return existing is not None
        except Exception:
            return False
        finally:
            if own_session and session is not None:
                session.close()

    async def send_sms(
        self,
        phone: str,
        message: str,
        event_type: str = "LOCATION_REQUEST",
        emergency_id: str = "",
        db: Optional[Session] = None,
        **kwargs,
    ) -> Dict[str, Any]:
        """
        Sends an SMS through Fast2SMS Quick SMS ('q') or MOCK mode.
        Never attempts DLT, never silently switches routes, and never raises exceptions.
        """
        masked = self.mask_phone(phone)

        if not self.enabled:
            logger.info("[SMS] Disabled via SMS_ENABLED=false | event=%s ref=%s", event_type, emergency_id)
            return {"success": False, "provider": self.provider, "route": self.route, "status": "DISABLED", "error": "SMS disabled by configuration"}

        is_valid, norm_or_err = self.validate_indian_phone(phone)
        if not is_valid:
            logger.warning("[SMS] Invalid phone (%s) | event=%s ref=%s", masked, event_type, emergency_id)
            self._record_log(db, emergency_id, event_type, phone, "INVALID_PHONE", self.route, norm_or_err)
            return {"success": False, "provider": self.provider, "route": self.route, "status": "INVALID_PHONE", "error": norm_or_err}

        normalized = norm_or_err

        if self.provider == "MOCK" or not self.api_key:
            logger.info("[SMS MOCK] to=%s event=%s ref=%s len=%d", masked, event_type, emergency_id, len(message))
            self._record_log(db, emergency_id, event_type, normalized, "SENT_MOCK", "mock", "Simulated in MOCK mode")
            return {
                "success": True,
                "provider": "MOCK",
                "route": "mock",
                "phone": normalized,
                "status": "SENT_MOCK",
            }

        route = self.route
        if route != "q":
            reason = f"Unsupported route '{route}'. Quick SMS ('q') is required; will not silently switch routes."
            logger.error("[SMS] %s", reason)
            self._record_log(db, emergency_id, event_type, normalized, "INVALID_ROUTE", route, reason)
            return {"success": False, "provider": "FAST2SMS", "route": route, "status": "INVALID_ROUTE", "error": reason}

        headers = {
            "authorization": self.api_key,
            "Content-Type": "application/json",
        }
        payload = {
            "route": "q",
            "message": message,
            "flash": 0,
            "numbers": normalized,
        }

        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.post(self.base_url, headers=headers, json=payload)
                try:
                    data = response.json()
                except Exception:
                    data = {"message": response.text[:200]}

                gateway_msg = str(data.get("message", ""))
                if response.status_code == 200 and data.get("return") is True:
                    logger.info("[SMS SENT] to=%s route=q event=%s ref=%s len=%d req_id=%s", masked, event_type, emergency_id, len(message), data.get("request_id"))
                    self._record_log(db, emergency_id, event_type, normalized, "SENT", "q", f"req_id={data.get('request_id', '')}")
                    return {
                        "success": True,
                        "provider": "FAST2SMS",
                        "route": "q",
                        "phone": normalized,
                        "request_id": data.get("request_id"),
                        "status": "SENT",
                    }

                logger.warning("[SMS FAILED] to=%s route=q http=%s msg=%s", masked, response.status_code, gateway_msg)
                self._record_log(db, emergency_id, event_type, normalized, "FAILED", "q", gateway_msg)
                return {
                    "success": False,
                    "provider": "FAST2SMS",
                    "route": "q",
                    "error": gateway_msg or f"Fast2SMS HTTP {response.status_code}",
                    "status": "FAILED",
                }
        except Exception as e:
            err_msg = str(e)
            logger.warning("[SMS EXCEPTION] to=%s route=q err=%s", masked, err_msg)
            self._record_log(db, emergency_id, event_type, normalized, "FAILED", "q", err_msg)
            return {
                "success": False,
                "provider": "FAST2SMS",
                "route": "q",
                "error": err_msg,
                "status": "EXCEPTION",
            }

    async def notify_emergency_event(
        self,
        emergency_id: str,
        contact_number: str,
        event_type: str,
        ambulance_code: str = "",
    ) -> Dict[str, Any]:
        """
        Sends an automatic, deduplicated lifecycle SMS for an emergency booking.
        Safe to run in FastAPI BackgroundTasks — never raises or blocks dispatch.
        """
        if not self.enabled:
            return {"success": False, "status": "DISABLED"}

        if not contact_number or not str(contact_number).strip():
            return {"success": False, "status": "NO_PHONE"}

        ev = event_type.upper()
        if self._is_duplicate(None, emergency_id, ev):
            logger.info("[SMS DEDUP] Skipping duplicate %s SMS for %s", ev, emergency_id)
            return {"success": True, "status": "SKIPPED_DUPLICATE"}

        text = self.build_short_message(ev, emergency_id, ambulance_code)
        return await self.send_sms(
            phone=contact_number,
            message=text,
            event_type=ev,
            emergency_id=emergency_id,
            db=None,
        )


sms_service = Fast2SmsService()
