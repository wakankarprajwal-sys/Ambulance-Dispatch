from datetime import datetime, timezone
from sqlalchemy import (
    Column, Integer, String, Float, Boolean, DateTime,
    ForeignKey, Text, Index
)
from sqlalchemy.orm import relationship
from app.database.session import Base

def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()

# ── Staff User Model ──────────────────────────────────────────────────────────
class StaffUser(Base):
    __tablename__ = "staff_users"

    id = Column(Integer, primary_key=True, autoincrement=True)
    username = Column(String(50), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), default="DISPATCHER")
    full_name = Column(String(100), default="")
    created_at = Column(String(30), default=now_iso)

# ── Patient Account Model ─────────────────────────────────────────────────────
class PatientAccount(Base):
    __tablename__ = "patient_accounts"

    id = Column(Integer, primary_key=True, autoincrement=True)
    phone = Column(String(20), unique=True, nullable=False, index=True)
    full_name = Column(String(100), nullable=False)
    password_hash = Column(String(255), nullable=False)
    created_at = Column(String(30), default=now_iso)

# ── Hospital Account Model ────────────────────────────────────────────────────
class HospitalAccount(Base):
    __tablename__ = "hospital_accounts"

    id = Column(Integer, primary_key=True, autoincrement=True)
    username = Column(String(50), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    hospital_id = Column(Integer, ForeignKey("hospitals.id"), nullable=False)
    created_at = Column(String(30), default=now_iso)

    hospital = relationship("Hospital")

# ── Driver Account Model ──────────────────────────────────────────────────────
class DriverAccount(Base):
    __tablename__ = "driver_accounts"

    id = Column(Integer, primary_key=True, autoincrement=True)
    username = Column(String(50), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    driver_id = Column(Integer, ForeignKey("drivers.id"), nullable=False)
    created_at = Column(String(30), default=now_iso)

    driver = relationship("Driver", back_populates="account")

# ── Driver Profile Model ──────────────────────────────────────────────────────
class Driver(Base):
    __tablename__ = "drivers"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(100), nullable=False)
    phone = Column(String(20), default="")
    license_number = Column(String(50), default="")
    status = Column(String(20), default="AVAILABLE")
    current_lat = Column(Float, default=18.5204)
    current_lng = Column(Float, default=73.8567)
    total_trips = Column(Integer, default=0)
    ambulance_id = Column(Integer, ForeignKey("ambulances.id"), nullable=True)
    created_at = Column(String(30), default=now_iso)

    account = relationship("DriverAccount", back_populates="driver", uselist=False)
    ambulance = relationship("Ambulance", back_populates="driver")

# ── Ambulance Model ───────────────────────────────────────────────────────────
class Ambulance(Base):
    __tablename__ = "ambulances"

    id = Column(Integer, primary_key=True, autoincrement=True)
    ambulance_id = Column(String(20), unique=True, nullable=False, index=True)
    vehicle_number = Column(String(30), default="")
    type = Column(String(10), default="BLS")
    status = Column(String(20), default="AVAILABLE", index=True)
    current_lat = Column(Float, default=18.5204)
    current_lng = Column(Float, default=73.8567)
    current_node = Column(String(10), default="N01")
    equipment = Column(Text, default="")
    created_at = Column(String(30), default=now_iso)

    driver = relationship("Driver", back_populates="ambulance", uselist=False)
    assignments = relationship("Assignment", back_populates="ambulance")

# ── Hospital Model ────────────────────────────────────────────────────────────
class Hospital(Base):
    __tablename__ = "hospitals"

    id = Column(Integer, primary_key=True, autoincrement=True)
    hospital_id = Column(String(20), unique=True, nullable=False, index=True)
    name = Column(String(100), nullable=False)
    address = Column(String(200), default="")
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    node_id = Column(String(10), default="H01")
    phone = Column(String(20), default="")
    emergency_capable = Column(Boolean, default=True)
    created_at = Column(String(30), default=now_iso)

    facilities = relationship("HospitalFacility", back_populates="hospital", cascade="all, delete-orphan")

class HospitalFacility(Base):
    __tablename__ = "hospital_facilities"

    id = Column(Integer, primary_key=True, autoincrement=True)
    hospital_id = Column(Integer, ForeignKey("hospitals.id"), nullable=False)
    facility_name = Column(String(50), nullable=False)
    available_beds = Column(Integer, default=0)
    total_beds = Column(Integer, default=0)
    updated_at = Column(String(30), default=now_iso)

    hospital = relationship("Hospital", back_populates="facilities")

    # Compatibility aliases
    @property
    def available_count(self) -> int:
        return self.available_beds

    @property
    def total_count(self) -> int:
        return self.total_beds

# ── Emergency Request Model ───────────────────────────────────────────────────
class EmergencyRequest(Base):
    __tablename__ = "emergency_requests"

    id = Column(Integer, primary_key=True, autoincrement=True)
    emergency_id = Column(String(30), unique=True, nullable=False, index=True)
    patient_name = Column(String(100), default="Unknown Caller")
    contact_number = Column(String(20), default="")
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    address = Column(String(255), default="")
    location_from_gps = Column(Boolean, default=False)
    nearest_node = Column(String(10), default="N01")
    emergency_type = Column(String(30), default="MEDICAL")
    severity = Column(String(20), default="MEDIUM")
    additional_info = Column(Text, default="")
    status = Column(String(30), default="AWAITING_DISPATCH", index=True)
    source = Column(String(20), default="APP")
    assigned_ambulance_id = Column(Integer, ForeignKey("ambulances.id"), nullable=True)
    assigned_hospital_id = Column(Integer, ForeignKey("hospitals.id"), nullable=True)
    cancellation_reason = Column(String(255), default="")
    created_at = Column(String(30), default=now_iso)
    assigned_at = Column(String(30), nullable=True)
    completed_at = Column(String(30), nullable=True)

    assignment = relationship("Assignment", back_populates="request", uselist=False)

# ── Assignment Model ──────────────────────────────────────────────────────────
class Assignment(Base):
    __tablename__ = "assignments"

    id = Column(Integer, primary_key=True, autoincrement=True)
    request_id = Column(Integer, ForeignKey("emergency_requests.id"), nullable=False)
    ambulance_id = Column(Integer, ForeignKey("ambulances.id"), nullable=False)
    driver_id = Column(Integer, ForeignKey("drivers.id"), nullable=True)
    hospital_id = Column(Integer, ForeignKey("hospitals.id"), nullable=True)
    assigned_at = Column(String(30), default=now_iso)
    completed_at = Column(String(30), nullable=True)
    eta_minutes = Column(Float, default=0.0)
    distance_km = Column(Float, default=0.0)
    route_path = Column(Text, default="[]")
    is_simulated = Column(Boolean, default=False)

    request = relationship("EmergencyRequest", back_populates="assignment")
    ambulance = relationship("Ambulance", back_populates="assignments")

# ── Trip Status History Model ─────────────────────────────────────────────────
class TripStatusHistory(Base):
    __tablename__ = "trip_status_history"

    id = Column(Integer, primary_key=True, autoincrement=True)
    emergency_id = Column(String(30), default="")
    request_id = Column(Integer, nullable=True)
    status = Column(String(30), nullable=False)
    note = Column(Text, default="")
    updated_by = Column(String(50), default="SYSTEM")
    timestamp = Column(String(30), default=now_iso)

# ── Maintenance Record Model ──────────────────────────────────────────────────
class MaintenanceRecord(Base):
    __tablename__ = "maintenance_records"

    id = Column(Integer, primary_key=True, autoincrement=True)
    ambulance_id = Column(Integer, ForeignKey("ambulances.id"), nullable=False)
    description = Column(String(255), nullable=False)
    cost = Column(Float, default=0.0)
    performed_at = Column(String(30), default=now_iso)

# ── Emergency Audit Log Model ─────────────────────────────────────────────────
class EmergencyAuditLog(Base):
    __tablename__ = "emergency_audit_logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    emergency_id = Column(String(30), nullable=False)
    action = Column(String(50), nullable=False)
    performed_by = Column(String(50), default="SYSTEM")
    details = Column(Text, default="")
    timestamp = Column(String(30), default=now_iso)

# ── Location Request Model (SMS Location Sharing) ─────────────────────────────
class LocationRequest(Base):
    __tablename__ = "location_requests"

    id = Column(Integer, primary_key=True, autoincrement=True)
    request_id = Column(String(36), unique=True, nullable=False, index=True)
    token_hash = Column(String(64), unique=True, nullable=False, index=True)
    recipient_phone = Column(String(20), nullable=False)
    emergency_id = Column(String(30), default="")
    status = Column(String(20), default="SENT", index=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    accuracy = Column(Float, nullable=True)
    expires_at = Column(String(30), nullable=False)
    opened_at = Column(String(30), nullable=True)
    responded_at = Column(String(30), nullable=True)
    created_at = Column(String(30), default=now_iso)
    created_by = Column(String(50), default="DISPATCHER")


# ── Idempotency Key Store Model ───────────────────────────────────────────────
class IdempotencyKey(Base):
    __tablename__ = "idempotency_keys"

    key = Column(String(128), primary_key=True)
    request_hash = Column(String(64), nullable=False)
    status = Column(String(20), nullable=False, default="in_progress")
    response_status_code = Column(Integer, nullable=True)
    response_body = Column(Text, nullable=True)
    created_at = Column(Float, nullable=False)
    expires_at = Column(Float, nullable=False, index=True)


# ── SMS Notification Log Model (Deduplication & Safe Audit) ──────────────────
class SmsNotification(Base):
    __tablename__ = "sms_notifications"

    id = Column(Integer, primary_key=True, autoincrement=True)
    emergency_id = Column(String(36), nullable=False, index=True)
    event_type = Column(String(30), nullable=False, index=True)  # BOOKED | ASSIGNED | DISPATCHED | ARRIVED | LOCATION_REQUEST
    phone_masked = Column(String(20), nullable=False)
    provider = Column(String(20), default="FAST2SMS")
    route = Column(String(16), default="dlt")
    status = Column(String(30), nullable=False)  # SENT | SENT_MOCK | FAILED | SKIPPED_DLT_UNCONFIGURED | DISABLED | INVALID_PHONE
    gateway_message = Column(String(255), default="")
    created_at = Column(String(30), default=now_iso)
