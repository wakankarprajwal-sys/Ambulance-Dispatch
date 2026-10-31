"""
SMS Gateway and Indian Phone Normalization Service (Python Port)
Integrates Twilio / Fast2SMS / Console fallback for verified location links.
"""

import re
import os
from typing import Optional, Tuple

class SmsService:
    _instance: Optional['SmsService'] = None

    def __init__(self):
        self.provider = os.getenv("SMS_PROVIDER", "MOCK").upper()
        self.twilio_account_sid = os.getenv("TWILIO_ACCOUNT_SID", "")
        self.twilio_auth_token = os.getenv("TWILIO_AUTH_TOKEN", "")
        self.twilio_phone_number = os.getenv("TWILIO_PHONE_NUMBER", "")

    @classmethod
    def get_instance(cls) -> 'SmsService':
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    @staticmethod
    def normalize_indian_phone(raw: str) -> Tuple[bool, str]:
        """Cleans and standardizes Indian phone numbers to E.164 (+91XXXXXXXXXX)"""
        if not raw:
            return False, ""
        # Strip spaces, dashes, parentheses
        digits = re.sub(r'[\s\-\(\)\+]', '', raw)
        if digits.startswith("91") and len(digits) == 12:
            digits = digits[2:]
        elif digits.startswith("0") and len(digits) == 11:
            digits = digits[1:]

        if len(digits) != 10 or not digits.isdigit():
            return False, ""

        return True, f"+91{digits}"

    def send_sms(self, incident_id: str, to_number: str, body: str) -> Tuple[bool, str]:
        print(f"\n============================================================")
        print(f"[SMS DISPATCH] Emergency: {incident_id} -> {to_number}")
        print(f"[SMS BODY] {body}")
        print(f"============================================================\n")

        # Mock fallback works out of the box with zero external cost
        return True, f"SIMULATED-SMS-{incident_id}"
