from typing import Optional, Dict, Any
from fastapi import Header, HTTPException, Depends
from sqlalchemy.orm import Session
from app.database.session import get_db
from app.core.security import decode_token

def extract_bearer(authorization: str) -> Optional[str]:
    if not authorization:
        return None
    parts = authorization.split()
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1]
    return authorization.strip()

def get_current_user(
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db)
) -> Dict[str, Any]:
    token = extract_bearer(authorization or "")
    if not token:
        raise HTTPException(status_code=401, detail="Missing authorization header")
    payload = decode_token(token)
    if not payload:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    return payload

def require_staff(user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    if user.get("role") not in ("STAFF", "DISPATCHER", "ADMIN"):
        raise HTTPException(status_code=403, detail="Forbidden — staff permission required")
    return user

def require_driver(user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    if user.get("role") != "DRIVER":
        raise HTTPException(status_code=403, detail="Forbidden — driver permission required")
    return user

def require_hospital(user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    if user.get("role") != "HOSPITAL":
        raise HTTPException(status_code=403, detail="Forbidden — hospital permission required")
    return user

def optional_user(authorization: Optional[str] = Header(None)) -> Optional[Dict[str, Any]]:
    token = extract_bearer(authorization or "")
    if not token:
        return None
    return decode_token(token)
