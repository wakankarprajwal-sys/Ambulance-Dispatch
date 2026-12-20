import re
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database.session import get_db
from app.models.entities import StaffUser, PatientAccount, HospitalAccount, Hospital, DriverAccount, Driver
from app.schemas.dtos import (
    LoginRequest, DriverLoginRequest, PatientRegisterRequest, PatientLoginRequest, HospitalLoginRequest, APIResponse
)
from app.core.security import hash_password, verify_password, create_access_token, revoke_token
from app.core.dependencies import get_current_user

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _normalize_indian_phone(raw_phone: str) -> str:
    digits = re.sub(r"\D", "", raw_phone or "")
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if len(digits) != 10 or digits[0] not in "6789":
        raise HTTPException(status_code=400, detail="Enter a valid 10-digit Indian mobile number")
    return digits


def _ensure_demo_patient(db: Session) -> None:
    PatientAccount.__table__.create(bind=db.get_bind(), checkfirst=True)
    if not db.query(PatientAccount).filter(PatientAccount.phone == "9876543210").first():
        db.add(PatientAccount(
            phone="9876543210",
            full_name="Aarav Sharma",
            password_hash=hash_password("patient123"),
        ))
        db.commit()


def _ensure_hospital_accounts(db: Session) -> None:
    HospitalAccount.__table__.create(bind=db.get_bind(), checkfirst=True)
    hospitals = db.query(Hospital).all()
    created = False
    for h in hospitals:
        uname = f"hosp_{h.hospital_id.lower()}"
        if not db.query(HospitalAccount).filter(HospitalAccount.username == uname).first():
            db.add(HospitalAccount(
                username=uname,
                password_hash=hash_password("hospital123"),
                hospital_id=h.id,
            ))
            created = True
    if created:
        db.commit()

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

@router.post("/patient-register")
def patient_register(body: PatientRegisterRequest, db: Session = Depends(get_db)):
    _ensure_demo_patient(db)
    phone = _normalize_indian_phone(body.phone)
    full_name = (body.full_name or "").strip()
    if len(full_name) < 2:
        raise HTTPException(status_code=400, detail="Full name is required")
    if len(body.password or "") < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")

    existing = db.query(PatientAccount).filter(PatientAccount.phone == phone).first()
    if existing:
        raise HTTPException(status_code=409, detail="Mobile number already registered. Please sign in.")

    patient = PatientAccount(
        phone=phone,
        full_name=full_name,
        password_hash=hash_password(body.password),
    )
    db.add(patient)
    db.commit()
    db.refresh(patient)

    token = create_access_token(
        subject=patient.phone,
        role="PATIENT",
        user_id=patient.id,
        additional_claims={"name": patient.full_name, "phone": patient.phone}
    )
    return {
        "success": True,
        "message": "Patient account registered successfully",
        "data": {
            "token": token,
            "role": "PATIENT",
            "user_id": patient.id,
            "phone": patient.phone,
            "name": patient.full_name,
        }
    }


@router.post("/patient-login")
def patient_login(body: PatientLoginRequest, db: Session = Depends(get_db)):
    _ensure_demo_patient(db)
    phone = _normalize_indian_phone(body.phone)
    patient = db.query(PatientAccount).filter(PatientAccount.phone == phone).first()
    if not patient or not verify_password(body.password, patient.password_hash):
        raise HTTPException(status_code=401, detail="Invalid mobile number or password")

    token = create_access_token(
        subject=patient.phone,
        role="PATIENT",
        user_id=patient.id,
        additional_claims={"name": patient.full_name, "phone": patient.phone}
    )
    return {
        "success": True,
        "message": "Patient login successful",
        "data": {
            "token": token,
            "role": "PATIENT",
            "user_id": patient.id,
            "phone": patient.phone,
            "name": patient.full_name,
        }
    }


@router.get("/hospital-directory")
def hospital_directory(db: Session = Depends(get_db)):
    _ensure_hospital_accounts(db)
    hospitals = db.query(Hospital).all()
    items = [
        {
            "id": h.id,
            "hospital_id": h.hospital_id,
            "name": h.name,
            "username": f"hosp_{h.hospital_id.lower()}",
        }
        for h in hospitals
    ]
    return {"success": True, "message": f"{len(items)} hospitals available", "data": items}


@router.post("/hospital-login")
def hospital_login(body: HospitalLoginRequest, db: Session = Depends(get_db)):
    _ensure_hospital_accounts(db)
    uname = (body.username or "").strip().lower()
    account = db.query(HospitalAccount).filter(HospitalAccount.username == uname).first()
    if not account or not verify_password(body.password, account.password_hash):
        raise HTTPException(status_code=401, detail="Invalid hospital ID or password")

    hosp = db.query(Hospital).filter(Hospital.id == account.hospital_id).first()
    if not hosp:
        raise HTTPException(status_code=404, detail="Hospital profile not found")

    token = create_access_token(
        subject=account.username,
        role="HOSPITAL",
        user_id=account.id,
        additional_claims={
            "hospital_id": hosp.id,
            "hospital_code": hosp.hospital_id,
            "name": hosp.name,
        },
    )
    return {
        "success": True,
        "message": "Hospital login successful",
        "data": {
            "token": token,
            "role": "HOSPITAL",
            "username": account.username,
            "hospital_id": hosp.id,
            "hospital_code": hosp.hospital_id,
            "name": hosp.name,
        },
    }


@router.post("/logout")
def logout(current_user: dict = Depends(get_current_user)):
    return {
        "success": True,
        "message": "Logged out successfully",
        "data": None
    }
