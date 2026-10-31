from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database.session import get_db
from app.models.entities import StaffUser, DriverAccount, Driver
from app.schemas.dtos import LoginRequest, DriverLoginRequest, APIResponse
from app.core.security import verify_password, create_access_token, revoke_token
from app.core.dependencies import get_current_user

router = APIRouter(prefix="/auth", tags=["Authentication"])

@router.post("/login")
def staff_login(body: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(StaffUser).filter(StaffUser.username == body.username).first()
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    token = create_access_token(
        subject=user.username,
        role=user.role,
        user_id=user.id,
        additional_claims={"name": user.full_name}
    )
    return {
        "success": True,
        "message": "Staff login successful",
        "data": {
            "token": token,
            "role": user.role,
            "username": user.username,
            "user_id": user.id,
            "name": user.full_name or user.username
        }
    }

@router.post("/driver-login")
def driver_login(body: DriverLoginRequest, db: Session = Depends(get_db)):
    account = db.query(DriverAccount).filter(DriverAccount.username == body.username).first()
    if not account or not verify_password(body.password, account.password_hash):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    driver = db.query(Driver).filter(Driver.id == account.driver_id).first()
    if not driver:
        raise HTTPException(status_code=404, detail="Driver profile not found")

    token = create_access_token(
        subject=account.username,
        role="DRIVER",
        user_id=driver.id,
        additional_claims={"name": driver.name, "ambulance_id": driver.ambulance_id}
    )
    return {
        "success": True,
        "message": "Driver login successful",
        "data": {
            "token": token,
            "role": "DRIVER",
            "username": account.username,
            "driver_id": driver.id,
            "name": driver.name,
            "ambulance_id": driver.ambulance_id
        }
    }

@router.post("/logout")
def logout(current_user: dict = Depends(get_current_user)):
    return {
        "success": True,
        "message": "Logged out successfully",
        "data": None
    }
