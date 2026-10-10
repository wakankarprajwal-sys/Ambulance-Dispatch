"""
database/models.py — SQLAlchemy ORM models.

Tables:
  staff_users, drivers, ambulances, emergency_requests,
  assignments, trip_status_history, hospitals, hospital_facilities,
  maintenance_records, emergency_audit_logs
"""

from sqlalchemy import (
    Column, Integer, String, Float, Boolean, DateTime,
    ForeignKey, Text, Enum as SQLEnum, Index
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
import enum
from .db import Base


# ── Enums ─────────────────────────────────────────────────────────────────────

class UserRole(str, enum.Enum):
    ADMIN      = "ADMIN"
    DISPATCHER = "DISPATCHER"
    DRIVER     = "DRIVER"

class AmbulanceType(str, enum.Enum):
    BLS  = "BLS"
    ALS  = "ALS"
    MICU = "MICU"

class AmbulanceStatus(str, enum.Enum):
    AVAILABLE    = "AVAILABLE"
    ASSIGNED     = "ASSIGNED"
    EN_ROUTE     = "EN_ROUTE"
    ON_SCENE     = "ON_SCENE"
    TRANSPORTING = "TRANSPORTING"
    MAINTENANCE  = "MAINTENANCE"
    OFFLINE      = "OFFLINE"

class EmergencyType(str, enum.Enum):
    ACCIDENT             = "ACCIDENT"
    CARDIAC              = "CARDIAC"
    BREATHING_DIFFICULTY = "BREATHING_DIFFICULTY"
    INJURY               = "INJURY"
    PREGNANCY            = "PREGNANCY"
    OTHER                = "OTHER"

class Severity(str, enum.Enum):
    LOW      = "LOW"
    MEDIUM   = "MEDIUM"
    HIGH     = "HIGH"
    CRITICAL = "CRITICAL"

class RequestStatus(str, enum.Enum):
    PENDING           = "PENDING"
    AWAITING_DISPATCH = "AWAITING_DISPATCH"
    ASSIGNED          = "ASSIGNED"
    EN_ROUTE          = "EN_ROUTE"
    PATIENT_PICKED_UP = "PATIENT_PICKED_UP"
    HOSPITAL_REACHED  = "HOSPITAL_REACHED"
    COMPLETED         = "COMPLETED"
    CANCELLED         = "CANCELLED"

class RequestSource(str, enum.Enum):
    APP      = "APP"
    HELPLINE = "HELPLINE"

class DriverStatus(str, enum.Enum):
    AVAILABLE = "AVAILABLE"
    ON_DUTY   = "ON_DUTY"
    OFF_DUTY  = "OFF_DUTY"
    ON_BREAK  = "ON_BREAK"


# ── Models ────────────────────────────────────────────────────────────────────

class StaffUser(Base):
    __tablename__ = "staff_users"

    id             = Column(Integer, primary_key=True, index=True)
    username       = Column(String(50), unique=True, nullable=False, index=True)
    password_hash  = Column(String(255), nullable=False)
    full_name      = Column(String(100), nullable=False)
    role           = Column(SQLEnum(UserRole), nullable=False, default=UserRole.DISPATCHER)
    is_active      = Column(Boolean, default=True)
    created_at     = Column(DateTime(timezone=True), server_default=func.now())
    last_login     = Column(DateTime(timezone=True), nullable=True)

    # Relationship
    audit_logs = relationship("AuditLog", back_populates="staff_user", foreign_keys="AuditLog.performed_by_id")


class DriverAccount(Base):
    """Auth account for a driver — linked to Driver record."""
    __tablename__ = "driver_accounts"

    id            = Column(Integer, primary_key=True, index=True)
    username      = Column(String(50), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    driver_id     = Column(Integer, ForeignKey("drivers.id"), unique=True)
    is_active     = Column(Boolean, default=True)
    created_at    = Column(DateTime(timezone=True), server_default=func.now())
    last_login    = Column(DateTime(timezone=True), nullable=True)

    driver = relationship("Driver", back_populates="account")


class Driver(Base):
    __tablename__ = "drivers"

    id              = Column(Integer, primary_key=True, index=True)
    name            = Column(String(100), nullable=False)
    phone           = Column(String(20), nullable=True)
    license_number  = Column(String(50), unique=True, nullable=False)
    status          = Column(SQLEnum(DriverStatus), default=DriverStatus.AVAILABLE)
    current_lat     = Column(Float, nullable=True)
    current_lng     = Column(Float, nullable=True)
    total_trips     = Column(Integer, default=0)
    created_at      = Column(DateTime(timezone=True), server_default=func.now())

    ambulance_id    = Column(Integer, ForeignKey("ambulances.id"), nullable=True)

    # Relationships
    account     = relationship("DriverAccount", back_populates="driver", uselist=False)
    ambulance   = relationship("Ambulance", back_populates="driver")
    assignments = relationship("Assignment", back_populates="driver")


class Ambulance(Base):
    __tablename__ = "ambulances"

    id             = Column(Integer, primary_key=True, index=True)
    ambulance_id   = Column(String(20), unique=True, nullable=False, index=True)
    vehicle_number = Column(String(20), unique=True, nullable=False)
    type           = Column(SQLEnum(AmbulanceType), nullable=False)
    status         = Column(SQLEnum(AmbulanceStatus), default=AmbulanceStatus.AVAILABLE)
    current_lat    = Column(Float, nullable=True)
    current_lng    = Column(Float, nullable=True)
    current_node   = Column(String(10), nullable=True)  # Graph node ID
    equipment      = Column(Text, nullable=True)         # JSON string
    created_at     = Column(DateTime(timezone=True), server_default=func.now())
    updated_at     = Column(DateTime(timezone=True), onupdate=func.now())

    # Relationships
    driver              = relationship("Driver", back_populates="ambulance", uselist=False)
    assignments         = relationship("Assignment", back_populates="ambulance")
    maintenance_records = relationship("MaintenanceRecord", back_populates="ambulance")


class EmergencyRequest(Base):
    __tablename__ = "emergency_requests"

    id              = Column(Integer, primary_key=True, index=True)
    emergency_id    = Column(String(30), unique=True, nullable=False, index=True)

    # Patient info
    patient_name    = Column(String(100), nullable=True)
    contact_number  = Column(String(20), nullable=True)
    latitude        = Column(Float, nullable=False)
    longitude       = Column(Float, nullable=False)
    address         = Column(Text, nullable=True)
    location_from_gps = Column(Boolean, default=False)
    nearest_node    = Column(String(10), nullable=True)

    # Emergency details
    emergency_type  = Column(SQLEnum(EmergencyType), nullable=False)
    severity        = Column(SQLEnum(Severity), nullable=False)
    additional_info = Column(Text, nullable=True)

    # Status
    status          = Column(SQLEnum(RequestStatus), default=RequestStatus.PENDING, index=True)
    source          = Column(SQLEnum(RequestSource), default=RequestSource.APP)

    # Assignment
    assigned_ambulance_id = Column(Integer, ForeignKey("ambulances.id"), nullable=True)
    assigned_hospital_id  = Column(Integer, ForeignKey("hospitals.id"),  nullable=True)

    # Timestamps
    created_at      = Column(DateTime(timezone=True), server_default=func.now(), index=True)
    assigned_at     = Column(DateTime(timezone=True), nullable=True)
    completed_at    = Column(DateTime(timezone=True), nullable=True)
    cancellation_reason = Column(Text, nullable=True)

    # Relationships
    assignment         = relationship("Assignment", back_populates="request", uselist=False)
    status_history     = relationship("TripStatusHistory", back_populates="request",
                                      order_by="TripStatusHistory.timestamp")
    assigned_ambulance = relationship("Ambulance", foreign_keys=[assigned_ambulance_id])
    assigned_hospital  = relationship("Hospital",  foreign_keys=[assigned_hospital_id])
    audit_logs         = relationship("AuditLog", back_populates="emergency_request")

    __table_args__ = (
        Index("ix_emergency_requests_status_created", "status", "created_at"),
    )


class Assignment(Base):
    __tablename__ = "assignments"

    id           = Column(Integer, primary_key=True, index=True)
    request_id   = Column(Integer, ForeignKey("emergency_requests.id"), nullable=False)
    ambulance_id = Column(Integer, ForeignKey("ambulances.id"), nullable=False)
    driver_id    = Column(Integer, ForeignKey("drivers.id"), nullable=False)
    hospital_id  = Column(Integer, ForeignKey("hospitals.id"), nullable=True)

    assigned_at  = Column(DateTime(timezone=True), server_default=func.now())
    completed_at = Column(DateTime(timezone=True), nullable=True)

    eta_minutes  = Column(Float, nullable=True)
    distance_km  = Column(Float, nullable=True)
    route_path   = Column(Text, nullable=True)  # JSON string of node IDs
    is_simulated = Column(Boolean, default=True)

    # Relationships
    request   = relationship("EmergencyRequest", back_populates="assignment")
    ambulance = relationship("Ambulance")
    driver    = relationship("Driver", back_populates="assignments")
    hospital  = relationship("Hospital")


class TripStatusHistory(Base):
    """Linked-list equivalent in DB — ordered status events for a trip."""
    __tablename__ = "trip_status_history"

    id           = Column(Integer, primary_key=True, index=True)
    request_id   = Column(Integer, ForeignKey("emergency_requests.id"), nullable=False)
    status       = Column(String(30), nullable=False)
    note         = Column(Text, nullable=True)
    updated_by   = Column(String(100), nullable=True)
    timestamp    = Column(DateTime(timezone=True), server_default=func.now(), index=True)

    request = relationship("EmergencyRequest", back_populates="status_history")


class Hospital(Base):
    __tablename__ = "hospitals"

    id                 = Column(Integer, primary_key=True, index=True)
    hospital_id        = Column(String(20), unique=True, nullable=False, index=True)
    name               = Column(String(150), nullable=False)
    address            = Column(Text, nullable=True)
    latitude           = Column(Float, nullable=False)
    longitude          = Column(Float, nullable=False)
    node_id            = Column(String(10), nullable=True)
    phone              = Column(String(20), nullable=True)
    emergency_capable  = Column(Boolean, default=True)
    created_at         = Column(DateTime(timezone=True), server_default=func.now())

    facilities = relationship("HospitalFacility", back_populates="hospital",
                               cascade="all, delete-orphan")


class HospitalFacility(Base):
    __tablename__ = "hospital_facilities"

    id              = Column(Integer, primary_key=True, index=True)
    hospital_id     = Column(Integer, ForeignKey("hospitals.id"), nullable=False)
    facility_name   = Column(String(100), nullable=False)
    available_beds  = Column(Integer, default=0)
    total_beds      = Column(Integer, default=0)
    updated_at      = Column(DateTime(timezone=True), onupdate=func.now(),
                             server_default=func.now())

    hospital = relationship("Hospital", back_populates="facilities")


class MaintenanceRecord(Base):
    __tablename__ = "maintenance_records"

    id             = Column(Integer, primary_key=True, index=True)
    ambulance_id   = Column(Integer, ForeignKey("ambulances.id"), nullable=False)
    scheduled_date = Column(DateTime(timezone=True), nullable=True)
    completed_date = Column(DateTime(timezone=True), nullable=True)
    status         = Column(String(30), default="SCHEDULED")
    description    = Column(Text, nullable=True)
    notes          = Column(Text, nullable=True)
    created_at     = Column(DateTime(timezone=True), server_default=func.now())

    ambulance = relationship("Ambulance", back_populates="maintenance_records")


class AuditLog(Base):
    """Immutable audit trail for all dispatch and reassignment actions."""
    __tablename__ = "emergency_audit_logs"

    id                  = Column(Integer, primary_key=True, index=True)
    emergency_id        = Column(String(30), nullable=True, index=True)
    emergency_request_id= Column(Integer, ForeignKey("emergency_requests.id"), nullable=True)
    action              = Column(String(50), nullable=False)
    performed_by_id     = Column(Integer, ForeignKey("staff_users.id"), nullable=True)
    performed_by_name   = Column(String(100), nullable=True)
    old_value           = Column(Text, nullable=True)
    new_value           = Column(Text, nullable=True)
    details             = Column(Text, nullable=True)
    timestamp           = Column(DateTime(timezone=True), server_default=func.now(), index=True)

    staff_user       = relationship("StaffUser", back_populates="audit_logs",
                                     foreign_keys=[performed_by_id])
    emergency_request= relationship("EmergencyRequest", back_populates="audit_logs",
                                     foreign_keys=[emergency_request_id])
