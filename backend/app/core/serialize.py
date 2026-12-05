# ═══════════════════════════════════════════════════════════════
# AttendX AI — API v1 DTO mappers (Prisma → contract shapes)
# NEVER exposes raw biometric embedding vectors.
# ═══════════════════════════════════════════════════════════════
import math
from datetime import datetime
from typing import Any

from .envelope import iso
from ..db.models import Attendance, FaceEmbedding, Student


def student_embedding_count(student: Student) -> int:
    return sum(1 for e in student.embeddings if e.is_active)


def to_student_dto(s: Student, embedding_count: int) -> dict[str, Any]:
    return {
        "id": s.id,
        "studentId": s.student_id,
        "fullName": s.full_name,
        "email": s.email,
        "phone": s.phone,
        "department": s.department,
        "course": s.course,
        "year": s.year,
        "division": s.division,
        "rollNumber": s.roll_number,
        "profileImage": s.profile_image,
        "status": s.status,
        "notes": s.notes,
        "faceEnrolled": embedding_count > 0,
        "embeddingCount": embedding_count,
        "createdAt": iso(s.created_at),
        "updatedAt": iso(s.updated_at),
    }


def to_new_student_dto(s: Student) -> dict[str, Any]:
    return to_student_dto(s, 0)


ATTENDANCE_STUDENT_FIELDS = (
    "id",
    "student_id",
    "full_name",
    "department",
    "course",
    "year",
    "division",
    "profile_image",
)


def _student_brief(s: Student | None) -> dict[str, Any] | None:
    if s is None:
        return None
    return {
        "id": s.id,
        "studentId": s.student_id,
        "fullName": s.full_name,
        "department": s.department,
        "course": s.course,
        "year": s.year,
        "division": s.division,
        "profileImage": s.profile_image,
    }


def to_attendance_dto(a: Attendance) -> dict[str, Any]:
    return {
        "id": a.id,
        "studentId": a.student_id,
        "student": _student_brief(a.student),
        "sessionId": a.session_id,
        "date": a.date,
        "timestamp": iso(a.timestamp),
        "status": a.status,
        "method": a.method,
        "similarity": a.similarity,
        "confidence": a.confidence,
        "threshold": a.threshold,
        "cameraId": a.camera_id,
        "verificationStatus": "MANUAL_CORRECTED" if a.verification_status == "MANUAL_CORRECTED" else "VERIFIED",
        "modifiedByName": a.modified_by_name,
        "note": a.note,
        "createdAt": iso(a.created_at),
    }


def to_session_dto(s, attendance_count: int | None = None) -> dict[str, Any]:
    return {
        "id": s.id,
        "name": s.name,
        "date": s.date,
        "status": "CLOSED" if s.status == "CLOSED" else "ACTIVE",
        "cameraId": s.camera_id,
        "startedAt": iso(s.started_at),
        "endedAt": iso(s.ended_at),
        "attendanceCount": attendance_count or 0,
    }


def to_embedding_info(e: FaceEmbedding) -> dict[str, Any]:
    return {
        "id": e.id,
        "modelName": e.model_name,
        "modelVersion": e.model_version,
        "dimension": e.dimension,
        "qualityScore": e.quality_score,
        "source": e.source,
        "isActive": e.is_active,
        "createdAt": iso(e.created_at),
    }


def paginated(items: list, total: int, page: int, page_size: int) -> dict[str, Any]:
    return {
        "items": items,
        "total": total,
        "page": page,
        "pageSize": page_size,
        "totalPages": math.ceil(total / page_size) if page_size else 0,
    }


def round1(x: float) -> float:
    return round(x * 1000) / 10
