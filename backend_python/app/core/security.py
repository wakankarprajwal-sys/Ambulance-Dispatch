import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional, Dict, Any
from jose import jwt, JWTError
from .config import settings

# In-memory token cache for fast O(1) revocations and C++ compatibility
ACTIVE_TOKENS: Dict[str, Dict[str, Any]] = {}

def djb2_hash(password: str) -> str:
    """
    Exact replica of C++ AuthService::hashPassword DJB2 algorithm:
    unsigned long hash = 5381;
    for (char c : password) { hash = ((hash << 5) + hash) + c; }
    """
    hash_val = 5381
    for char in password:
        hash_val = (((hash_val << 5) + hash_val) + ord(char)) & 0xFFFFFFFF
    return f"DEMOHASH:{hash_val:08x}:{len(password):x}"

def hash_password(plain_password: str) -> str:
    """Hash a password using SHA256."""
    return hashlib.sha256(plain_password.encode()).hexdigest()


def verify_password(plain_password: str, stored_hash: str) -> bool:
    """
    Verifies passwords against C++ DJB2 demo hashes (both hex and decimal length formats) and SHA256 fallback.
    """
    if stored_hash.startswith("DEMOHASH:"):
        hash_val = 5381
        for char in plain_password:
            hash_val = (((hash_val << 5) + hash_val) + ord(char)) & 0xFFFFFFFF
        hex_fmt = f"DEMOHASH:{hash_val:08x}:{len(plain_password):x}"
        dec_fmt = f"DEMOHASH:{hash_val:x}:{len(plain_password)}"
        dec_pad_fmt = f"DEMOHASH:{hash_val:08x}:{len(plain_password)}"
        return stored_hash in (hex_fmt, dec_fmt, dec_pad_fmt)
    # Standard SHA256 fallback
    return hashlib.sha256(plain_password.encode()).hexdigest() == stored_hash

def create_access_token(subject: str, role: str, user_id: int, additional_claims: Optional[dict] = None) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode = {
        "sub": subject,
        "role": role,
        "user_id": user_id,
        "exp": expire,
        "iat": datetime.now(timezone.utc)
    }
    if additional_claims:
        to_encode.update(additional_claims)
        
    encoded_jwt = jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)
    
    # Store token in active cache
    ACTIVE_TOKENS[encoded_jwt] = {
        "user_id": user_id,
        "username": subject,
        "role": role,
        "expires_at": expire.timestamp(),
        ** (additional_claims or {})
    }
    return encoded_jwt

def decode_token(token: str) -> Optional[Dict[str, Any]]:
    # Check active tokens cache first
    cached = ACTIVE_TOKENS.get(token)
    if cached:
        if cached["expires_at"] > datetime.now(timezone.utc).timestamp():
            return cached
        else:
            ACTIVE_TOKENS.pop(token, None)
            return None
            
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        return payload
    except JWTError:
        return None

def revoke_token(token: str) -> bool:
    if token in ACTIVE_TOKENS:
        del ACTIVE_TOKENS[token]
        return True
    return False
