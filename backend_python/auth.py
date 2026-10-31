"""
Authentication and Session Token Management (Python Port)
Compatible with C++ AuthService token creation, verification, and revocation.
"""

import time
import secrets
from typing import Dict, Optional, NamedTuple

class TokenInfo(NamedTuple):
    token: str
    user_id: str
    role: str
    full_name: str
    db_id: int
    expires_at: float

class AuthService:
    def __init__(self, expiry_hours: int = 8):
        self.expiry_seconds = expiry_hours * 3600
        # token -> TokenInfo
        self.tokens: Dict[str, TokenInfo] = {}

    def purge_expired(self):
        now = time.time()
        expired = [t for t, info in self.tokens.items() if info.expires_at <= now]
        for t in expired:
            del self.tokens[t]

    def create_token(self, user_id: str, role: str, full_name: str, db_id: int) -> str:
        self.purge_expired()
        token = secrets.token_hex(16)
        expires_at = time.time() + self.expiry_seconds
        self.tokens[token] = TokenInfo(
            token=token,
            user_id=user_id,
            role=role,
            full_name=full_name,
            db_id=db_id,
            expires_at=expires_at
        )
        return token

    def validate_token(self, token: str) -> Optional[TokenInfo]:
        self.purge_expired()
        info = self.tokens.get(token)
        if not info or info.expires_at <= time.time():
            return None
        return info

    def revoke_token(self, token: str):
        if token in self.tokens:
            del self.tokens[token]

    @staticmethod
    def extract_bearer(auth_header: str) -> str:
        if not auth_header:
            return ""
        parts = auth_header.strip().split()
        if len(parts) == 2 and parts[0].lower() == "bearer":
            return parts[1]
        return auth_header.strip()

    @staticmethod
    def hash_password(password: str) -> str:
        """DJB2 hash matching C++ Seeder / verifyPassword"""
        h = 5381
        for b in password.encode('utf-8'):
            h = (((h << 5) + h) + b) & 0xFFFFFFFF
        return f"DEMOHASH:{h:x}:{len(password)}"

    @classmethod
    def verify_password(cls, password: str, hashed: str) -> bool:
        return cls.hash_password(password) == hashed
