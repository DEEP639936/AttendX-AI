# ═══════════════════════════════════════════════════════════════
# AttendX AI — SQLAlchemy models (port of prisma/schema.prisma,
# the 11 models used by the API). Schema stays portable between
# MySQL (primary) and SQLite (demo): no provider-specific types,
# JSON stored as text columns.
# ═══════════════════════════════════════════════════════════════
import secrets
import time
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.mysql import MEDIUMTEXT
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Base


def cuid() -> str:
    """Compact collision-resistant id in the spirit of Prisma cuids."""
    return "c" + format(int(time.time() * 1000), "x") + secrets.token_hex(6)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


# MySQL TEXT is 64KB — data-URL thumbnails exceed that, so use MEDIUMTEXT.
PROFILE_IMAGE_TYPE = Text().with_variant(MEDIUMTEXT(), "mysql")
SNAPSHOT_TYPE = Text().with_variant(MEDIUMTEXT(), "mysql")


class Institution(Base):
    __tablename__ = "institutions"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=cuid)
    name: Mapped[str] = mapped_column(String(255))
    slug: Mapped[str] = mapped_column(String(120), unique=True)
    code: Mapped[str] = mapped_column(String(32), unique=True)
    timezone: Mapped[str] = mapped_column(String(64), default="Asia/Kolkata")
    address: Mapped[str | None] = mapped_column(String(255), nullable=True)
    contact_email: Mapped[str | None] = mapped_column("contactEmail", String(255), nullable=True)
    logo_url: Mapped[str | None] = mapped_column("logoUrl", String(255), nullable=True)
    settings: Mapped[str | None] = mapped_column(Text, nullable=True)  # JSON
    is_active: Mapped[bool] = mapped_column("isActive", Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column("createdAt", DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column("updatedAt", DateTime, default=utcnow, onupdate=utcnow)


class User(Base):
    __tablename__ = "users"
    __table_args__ = (Index("ix_users_role", "role"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=cuid)
    username: Mapped[str] = mapped_column(String(64), unique=True)
    email: Mapped[str] = mapped_column(String(255), unique=True)
    password_hash: Mapped[str] = mapped_column("passwordHash", String(255))
    name: Mapped[str] = mapped_column(String(120))
    role: Mapped[str] = mapped_column(String(32), default="INSTITUTION_ADMIN")
    institution_id: Mapped[str | None] = mapped_column("institutionId", String(32), ForeignKey("institutions.id"), nullable=True)
    is_active: Mapped[bool] = mapped_column("isActive", Boolean, default=True)
    last_login_at: Mapped[datetime | None] = mapped_column("lastLoginAt", DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column("createdAt", DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column("updatedAt", DateTime, default=utcnow, onupdate=utcnow)

    faculty_profile: Mapped["FacultyProfile | None"] = relationship(back_populates="user", uselist=False, viewonly=True)


class FacultyProfile(Base):
    __tablename__ = "faculty_profiles"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=cuid)
    user_id: Mapped[str] = mapped_column("userId", String(32), ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    institution_id: Mapped[str] = mapped_column("institutionId", String(32), ForeignKey("institutions.id", ondelete="CASCADE"))
    department_id: Mapped[str | None] = mapped_column("departmentId", String(32), nullable=True)
    employee_no: Mapped[str | None] = mapped_column("employeeNo", String(32), nullable=True)
    designation: Mapped[str | None] = mapped_column(String(120), nullable=True)
    qualification: Mapped[str | None] = mapped_column(String(120), nullable=True)
    join_date: Mapped[str | None] = mapped_column("joinDate", String(10), nullable=True)  # YYYY-MM-DD
    created_at: Mapped[datetime] = mapped_column("createdAt", DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column("updatedAt", DateTime, default=utcnow, onupdate=utcnow)

    user: Mapped[User] = relationship(back_populates="faculty_profile")


class Student(Base):
    __tablename__ = "students"
    __table_args__ = (
        Index("ix_students_department", "department"),
        Index("ix_students_status", "status"),
        Index("ix_students_full_name", "fullName"),
        Index("ix_students_institution", "institutionId"),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=cuid)
    student_id: Mapped[str] = mapped_column("studentId", String(32), unique=True)  # human code, e.g. STU001
    institution_id: Mapped[str | None] = mapped_column("institutionId", String(32), nullable=True)
    enrollment_no: Mapped[str | None] = mapped_column("enrollmentNo", String(64), nullable=True)
    program_id: Mapped[str | None] = mapped_column("programId", String(32), nullable=True)
    division_id: Mapped[str | None] = mapped_column("divisionId", String(32), nullable=True)
    semester: Mapped[int | None] = mapped_column(Integer, nullable=True)
    batch: Mapped[str | None] = mapped_column(String(32), nullable=True)
    user_id: Mapped[str | None] = mapped_column("userId", String(32), ForeignKey("users.id"), unique=True, nullable=True)
    full_name: Mapped[str] = mapped_column("fullName", String(120))
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    department: Mapped[str] = mapped_column(String(120))
    course: Mapped[str] = mapped_column(String(120))
    year: Mapped[int] = mapped_column(Integer)
    division: Mapped[str | None] = mapped_column(String(16), nullable=True)
    roll_number: Mapped[str | None] = mapped_column("rollNumber", String(32), nullable=True)
    profile_image: Mapped[str | None] = mapped_column("profileImage", PROFILE_IMAGE_TYPE, nullable=True)
    biometric_consent: Mapped[str] = mapped_column("biometricConsent", String(16), default="PENDING")
    consent_at: Mapped[datetime | None] = mapped_column("consentAt", DateTime, nullable=True)
    consent_revoked_at: Mapped[datetime | None] = mapped_column("consentRevokedAt", DateTime, nullable=True)
    status: Mapped[str] = mapped_column(String(16), default="ACTIVE")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column("createdAt", DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column("updatedAt", DateTime, default=utcnow, onupdate=utcnow)

    embeddings: Mapped[list["FaceEmbedding"]] = relationship(back_populates="student", cascade="all, delete-orphan", viewonly=True)
    attendance_rows: Mapped[list["Attendance"]] = relationship(back_populates="student", cascade="all, delete-orphan", viewonly=True)


class FaceEmbedding(Base):
    __tablename__ = "face_embeddings"
    __table_args__ = (Index("ix_face_embeddings_student", "studentId"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=cuid)
    student_id: Mapped[str] = mapped_column("studentId", String(32), ForeignKey("students.id", ondelete="CASCADE"))
    model_name: Mapped[str] = mapped_column("modelName", String(64), default="facenet128-resnet")
    model_version: Mapped[str] = mapped_column("modelVersion", String(16), default="v1")
    embedding: Mapped[str] = mapped_column(Text)  # JSON number[] (128 dims)
    dimension: Mapped[int] = mapped_column(Integer, default=128)
    quality_score: Mapped[float] = mapped_column("qualityScore", Float, default=0.0)
    source: Mapped[str] = mapped_column(String(32), default="WEBCAM_CAPTURE")
    consent_at: Mapped[datetime | None] = mapped_column("consentAt", DateTime, nullable=True)
    is_active: Mapped[bool] = mapped_column("isActive", Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column("createdAt", DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column("updatedAt", DateTime, default=utcnow, onupdate=utcnow)

    student: Mapped[Student] = relationship(back_populates="embeddings", viewonly=True)


class AttendanceSession(Base):
    __tablename__ = "attendance_sessions"
    __table_args__ = (
        Index("ix_sessions_date", "date"),
        Index("ix_sessions_status", "status"),
        Index("ix_sessions_institution", "institutionId"),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=cuid)
    name: Mapped[str] = mapped_column(String(120))
    date: Mapped[str] = mapped_column(String(10))  # YYYY-MM-DD
    status: Mapped[str] = mapped_column(String(16), default="OPEN")
    institution_id: Mapped[str | None] = mapped_column("institutionId", String(32), nullable=True)
    course_id: Mapped[str | None] = mapped_column("courseId", String(32), nullable=True)
    division_id: Mapped[str | None] = mapped_column("divisionId", String(32), nullable=True)
    faculty_user_id: Mapped[str | None] = mapped_column("facultyUserId", String(32), nullable=True)
    timetable_entry_id: Mapped[str | None] = mapped_column("timetableEntryId", String(32), nullable=True)
    scheduled_start: Mapped[datetime | None] = mapped_column("scheduledStart", DateTime, nullable=True)
    scheduled_end: Mapped[datetime | None] = mapped_column("scheduledEnd", DateTime, nullable=True)
    camera_id: Mapped[str | None] = mapped_column("cameraId", String(32), ForeignKey("cameras.id"), nullable=True)
    started_at: Mapped[datetime] = mapped_column("startedAt", DateTime, default=utcnow)
    ended_at: Mapped[datetime | None] = mapped_column("endedAt", DateTime, nullable=True)
    closed_by: Mapped[str | None] = mapped_column("closedBy", String(120), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column("createdAt", DateTime, default=utcnow)


class Attendance(Base):
    __tablename__ = "attendances"
    __table_args__ = (
        UniqueConstraint("studentId", "date", name="uq_attendance_student_date"),
        Index("ix_attendance_date", "date"),
        Index("ix_attendance_session", "sessionId"),
        Index("ix_attendance_status", "status"),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=cuid)
    student_id: Mapped[str] = mapped_column("studentId", String(32), ForeignKey("students.id", ondelete="CASCADE"))
    session_id: Mapped[str | None] = mapped_column("sessionId", String(32), ForeignKey("attendance_sessions.id"), nullable=True)
    date: Mapped[str] = mapped_column(String(10))  # YYYY-MM-DD
    timestamp: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    status: Mapped[str] = mapped_column(String(16), default="PRESENT")
    method: Mapped[str] = mapped_column(String(32), default="FACE_RECOGNITION")
    similarity: Mapped[float | None] = mapped_column(Float, nullable=True)
    confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    threshold: Mapped[float | None] = mapped_column(Float, nullable=True)
    camera_id: Mapped[str | None] = mapped_column("cameraId", String(32), ForeignKey("cameras.id"), nullable=True)
    verification_status: Mapped[str] = mapped_column("verificationStatus", String(24), default="VERIFIED")
    modified_by_id: Mapped[str | None] = mapped_column("modifiedById", String(32), nullable=True)
    modified_by_name: Mapped[str | None] = mapped_column("modifiedByName", String(120), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column("createdAt", DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column("updatedAt", DateTime, default=utcnow, onupdate=utcnow)

    student: Mapped[Student] = relationship(back_populates="attendance_rows", viewonly=True)


class Camera(Base):
    __tablename__ = "cameras"
    __table_args__ = (Index("ix_cameras_institution", "institutionId"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=cuid)
    institution_id: Mapped[str | None] = mapped_column("institutionId", String(32), nullable=True)
    classroom_id: Mapped[str | None] = mapped_column("classroomId", String(32), nullable=True)
    name: Mapped[str] = mapped_column(String(120))
    source: Mapped[str] = mapped_column(String(500))  # e.g. "webcam:0" or rtsp url
    type: Mapped[str] = mapped_column(String(16), default="WEBCAM")
    status: Mapped[str] = mapped_column(String(16), default="OFFLINE")
    location: Mapped[str | None] = mapped_column(String(120), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    resolution: Mapped[str | None] = mapped_column(String(32), nullable=True)
    fps: Mapped[int | None] = mapped_column(Integer, nullable=True)
    last_active_at: Mapped[datetime | None] = mapped_column("lastActiveAt", DateTime, nullable=True)
    last_health_check_at: Mapped[datetime | None] = mapped_column("lastHealthCheckAt", DateTime, nullable=True)
    connection_state: Mapped[str | None] = mapped_column("connectionState", String(16), nullable=True)
    reconnect_attempts: Mapped[int] = mapped_column("reconnectAttempts", Integer, default=0)
    is_active: Mapped[bool] = mapped_column("isActive", Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column("createdAt", DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column("updatedAt", DateTime, default=utcnow, onupdate=utcnow)


class RecognitionEvent(Base):
    __tablename__ = "recognition_events"
    __table_args__ = (
        Index("ix_recognition_events_created", "createdAt"),
        Index("ix_recognition_events_student", "studentId"),
        Index("ix_recognition_events_outcome", "outcome"),
        Index("ix_recognition_events_session", "sessionId"),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=cuid)
    student_id: Mapped[str | None] = mapped_column("studentId", String(32), ForeignKey("students.id"), nullable=True)
    camera_id: Mapped[str | None] = mapped_column("cameraId", String(32), ForeignKey("cameras.id"), nullable=True)
    session_id: Mapped[str | None] = mapped_column("sessionId", String(32), ForeignKey("attendance_sessions.id"), nullable=True)
    outcome: Mapped[str] = mapped_column(String(24))
    face_match_score: Mapped[float | None] = mapped_column("faceMatchScore", Float, nullable=True)
    similarity: Mapped[float | None] = mapped_column(Float, nullable=True)
    threshold: Mapped[float | None] = mapped_column(Float, nullable=True)
    liveness_score: Mapped[float | None] = mapped_column("livenessScore", Float, nullable=True)
    liveness_status: Mapped[str | None] = mapped_column("livenessStatus", String(16), nullable=True)
    face_count: Mapped[int] = mapped_column("faceCount", Integer, default=1)
    quality_score: Mapped[float | None] = mapped_column("qualityScore", Float, nullable=True)
    latency_ms: Mapped[int | None] = mapped_column("latencyMs", Integer, nullable=True)
    snapshot: Mapped[str | None] = mapped_column(SNAPSHOT_TYPE, nullable=True)
    created_at: Mapped[datetime] = mapped_column("createdAt", DateTime, default=utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    __table_args__ = (
        Index("ix_audit_logs_created", "createdAt"),
        Index("ix_audit_logs_action", "action"),
        Index("ix_audit_logs_institution", "institutionId"),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=cuid)
    user_id: Mapped[str | None] = mapped_column("userId", String(32), ForeignKey("users.id"), nullable=True)
    institution_id: Mapped[str | None] = mapped_column("institutionId", String(32), nullable=True)
    actor_name: Mapped[str] = mapped_column("actorName", String(120))
    actor_role: Mapped[str | None] = mapped_column("actorRole", String(32), nullable=True)
    action: Mapped[str] = mapped_column(String(48))
    resource: Mapped[str] = mapped_column(String(48))
    resource_id: Mapped[str | None] = mapped_column("resourceId", String(32), nullable=True)
    detail: Mapped[str | None] = mapped_column(Text, nullable=True)
    metadata_json: Mapped[str | None] = mapped_column("metadata", Text, nullable=True)  # JSON string
    created_at: Mapped[datetime] = mapped_column("createdAt", DateTime, default=utcnow)


class SystemSetting(Base):
    __tablename__ = "system_settings"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[str] = mapped_column(String(255))
    category: Mapped[str] = mapped_column(String(32), default="recognition")
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_by: Mapped[str | None] = mapped_column("updatedBy", String(120), nullable=True)
    updated_at: Mapped[datetime] = mapped_column("updatedAt", DateTime, default=utcnow, onupdate=utcnow)
