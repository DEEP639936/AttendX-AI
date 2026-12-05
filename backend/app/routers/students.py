# ═══════════════════════════════════════════════════════════════
# /api/v1/students — roster CRUD, face enrollment, per-student
# attendance. Port of the TypeScript students routes.
# ═══════════════════════════════════════════════════════════════
import json
import re
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..core.audit import AUDIT_ACTIONS, AuditInput, write_audit
from ..core.deps import AuthContext, get_db, require_admin, require_staff
from ..core.envelope import (
    HttpError,
    get_bool_query,
    get_int_query,
    get_pagination,
    get_query,
    ok,
)
from ..core.serialize import (
    paginated,
    to_attendance_dto,
    to_embedding_info,
    to_new_student_dto,
    to_student_dto,
)
from ..db.models import Attendance, FaceEmbedding, RecognitionEvent, Student
from ..services.recognition_service import invalidate_embedding_cache

router = APIRouter(tags=["students"])


# ── Validators (port of validators.ts) ─────────────────────────
class StudentCreateRequest(BaseModel):
    studentId: str = Field(min_length=2, max_length=32)
    fullName: str = Field(min_length=2, max_length=120)
    email: Optional[str] = Field(default=None, max_length=255)
    phone: Optional[str] = Field(default=None, max_length=20)
    department: str = Field(min_length=1, max_length=120)
    course: str = Field(min_length=1, max_length=120)
    year: int = Field(ge=1, le=10)
    division: Optional[str] = Field(default=None, max_length=16)
    rollNumber: Optional[str] = Field(default=None, max_length=32)
    profileImage: Optional[str] = Field(default=None, max_length=400_000)
    notes: Optional[str] = Field(default=None, max_length=2000)
    status: Optional[Literal["ACTIVE", "INACTIVE"]] = None

    @field_validator("studentId")
    @classmethod
    def student_id_chars(cls, v: str) -> str:
        if not re.fullmatch(r"[A-Za-z0-9_-]+", v):
            raise ValueError("Student ID may only contain letters, numbers, - and _")
        return v

    @field_validator("email")
    @classmethod
    def email_shape(cls, v: Optional[str]) -> Optional[str]:
        if v is None or v == "":
            return v
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", v):
            raise ValueError("Invalid email address")
        return v


class FaceSample(BaseModel):
    embedding: list[float]
    qualityScore: float = Field(ge=0, le=1)
    source: Optional[Literal["WEBCAM_CAPTURE", "IMAGE_UPLOAD"]] = None
    snapshot: Optional[str] = Field(default=None, max_length=200_000)


def _embedding_plausible(emb: list[float]) -> bool:
    """Server-side biometric plausibility hardening (mirrors validators.ts)."""
    if len(emb) != 128:
        return False
    total = 0.0
    total_sq = 0.0
    for v in emb:
        if not isinstance(v, (int, float)) or v != v or abs(v) > 3:
            return False
        total += v
        total_sq += v * v
    norm = total_sq**0.5
    if norm < 0.5 or norm > 4:
        return False
    mean = total / 128
    variance = total_sq / 128 - mean * mean
    return variance > 1e-8


class FaceEnrollRequest(BaseModel):
    samples: list[FaceSample] = Field(min_length=1, max_length=30)
    replace: Optional[bool] = None

    @field_validator("samples")
    @classmethod
    def samples_plausible(cls, v: list[FaceSample]) -> list[FaceSample]:
        for s in v:
            if not _embedding_plausible(s.embedding):
                raise ValueError("Embedding failed biometric plausibility validation")
        return v


class StudentUpdateRequest(StudentCreateRequest):
    """Partial update — every field optional (mirrors studentUpdateSchema)."""

    studentId: Optional[str] = Field(default=None, min_length=2, max_length=32)
    fullName: Optional[str] = Field(default=None, min_length=2, max_length=120)
    department: Optional[str] = Field(default=None, min_length=1, max_length=120)
    course: Optional[str] = Field(default=None, min_length=1, max_length=120)
    year: Optional[int] = Field(default=None, ge=1, le=10)


def _get_student_or_404(db: Session, id: str) -> Student:
    student = db.get(Student, id)
    if student is None:
        raise HttpError(404, "NOT_FOUND", "Student not found.")
    return student


def _active_count(db: Session, student_id: str) -> int:
    return (
        db.query(FaceEmbedding)
        .filter(FaceEmbedding.student_id == student_id, FaceEmbedding.is_active.is_(True))
        .count()
    )


@router.get("/students")
def list_students(
    request: Request,
    auth: AuthContext = Depends(require_staff),
    db: Session = Depends(get_db),
):
    # Lightweight distinct lookup powering filter dropdowns.
    if get_query(request, "distinct") == "department":
        rows = (
            db.query(Student.department)
            .filter(Student.status == "ACTIVE")
            .distinct()
            .order_by(Student.department)
            .all()
        )
        return ok([r[0] for r in rows if (r[0] or "").strip() != ""])

    page, page_size, skip, take = get_pagination(request, 10)
    search = get_query(request, "search")
    department = get_query(request, "department")
    course = get_query(request, "course")
    year_raw = get_query(request, "year")
    status = get_query(request, "status")
    face_enrolled = get_bool_query(request, "faceEnrolled")

    query = db.query(Student)

    if search:
        like = f"%{search}%"
        query = query.filter(
            or_(
                Student.full_name.ilike(like),
                Student.student_id.ilike(like),
                Student.roll_number.ilike(like),
            )
        )
    if department:
        query = query.filter(Student.department == department)
    if course:
        query = query.filter(Student.course == course)
    if year_raw is not None:
        try:
            query = query.filter(Student.year == int(year_raw))
        except ValueError:
            pass
    if status in ("ACTIVE", "INACTIVE"):
        query = query.filter(Student.status == status)
    if face_enrolled is not None:
        active_emb = (
            select(func.count(FaceEmbedding.id))
            .where(FaceEmbedding.student_id == Student.id, FaceEmbedding.is_active.is_(True))
            .correlate(Student)
            .scalar_subquery()
        )
        query = query.filter((active_emb > 0) if face_enrolled else (active_emb == 0))

    total = query.count()
    students = query.order_by(Student.created_at.desc()).offset(skip).limit(take).all()

    # Batch embedding counts for the page (avoids N+1).
    ids = [s.id for s in students]
    counts: dict[str, int] = {}
    if ids:
        rows = (
            db.query(FaceEmbedding.student_id, func.count(FaceEmbedding.id))
            .filter(FaceEmbedding.student_id.in_(ids), FaceEmbedding.is_active.is_(True))
            .group_by(FaceEmbedding.student_id)
            .all()
        )
        counts = {sid: c for sid, c in rows}

    items = [to_student_dto(s, counts.get(s.id, 0)) for s in students]
    return ok(paginated(items, total, page, page_size))


@router.post("/students", status_code=201)
def create_student(
    body: StudentCreateRequest,
    auth: AuthContext = Depends(require_staff),
    db: Session = Depends(get_db),
):
    student_id = body.studentId.strip()
    email = body.email.strip() if body.email else None

    if db.query(Student).filter(Student.student_id == student_id).first() is not None:
        return _fail(409, "DUPLICATE_STUDENT_ID", f"Student ID '{student_id}' already exists.")
    if email:
        if db.query(Student).filter(Student.email == email).first() is not None:
            return _fail(409, "DUPLICATE_EMAIL", f"Email '{email}' is already in use.")

    student = Student(
        student_id=student_id,
        full_name=body.fullName.strip(),
        email=email or None,
        phone=body.phone.strip() if body.phone else None,
        department=body.department.strip(),
        course=body.course.strip(),
        year=body.year,
        division=body.division.strip() if body.division else None,
        roll_number=body.rollNumber.strip() if body.rollNumber else None,
        profile_image=body.profileImage,
        notes=body.notes.strip() if body.notes else None,
    )
    db.add(student)
    try:
        db.commit()
    except Exception:
        db.rollback()
        return _fail(409, "DUPLICATE_STUDENT_ID", f"Student ID '{student_id}' already exists.")
    db.refresh(student)

    write_audit(
        db,
        AuditInput(
            actor_name=auth.name,
            action=AUDIT_ACTIONS["STUDENT_CREATED"],
            resource="student",
            user_id=auth.id,
            actor_role=auth.role,
            resource_id=student.id,
            detail=f"Created student {student.student_id} ({student.full_name})",
            metadata={"department": student.department, "course": student.course, "year": student.year},
        ),
    )
    return ok(to_new_student_dto(student), status=201)


def _fail(status: int, code: str, message: str):
    from ..core.envelope import fail as envelope_fail

    return envelope_fail(status, code, message)


@router.get("/students/{student_id_value}")
def get_student(
    student_id_value: str,
    auth: AuthContext = Depends(require_staff),
    db: Session = Depends(get_db),
):
    student = _get_student_or_404(db, student_id_value)
    embeddings = (
        db.query(FaceEmbedding)
        .filter(FaceEmbedding.student_id == student.id)
        .order_by(FaceEmbedding.created_at.desc())
        .all()
    )
    attendance = (
        db.query(Attendance)
        .filter(Attendance.student_id == student.id)
        .order_by(Attendance.timestamp.desc())
        .limit(20)
        .all()
    )
    return ok(
        {
            "student": to_student_dto(student, _active_count(db, student.id)),
            "embeddings": [to_embedding_info(e) for e in embeddings],
            "attendance": [to_attendance_dto(a) for a in attendance],
        }
    )


@router.put("/students/{student_id_value}")
def update_student(
    student_id_value: str,
    body: StudentUpdateRequest,
    request: Request,
    auth: AuthContext = Depends(require_staff),
    db: Session = Depends(get_db),
):
    existing = _get_student_or_404(db, student_id_value)
    prev_status = existing.status

    data = body.model_dump(exclude_unset=True, exclude_none=False)
    changed_fields: list[str] = []

    if "studentId" in data:
        new_code = data["studentId"].strip()
        if new_code != existing.student_id:
            if db.query(Student).filter(Student.student_id == new_code).first() is not None:
                return _fail(409, "DUPLICATE_STUDENT_ID", f"Student ID '{new_code}' already exists.")
        existing.student_id = new_code
        changed_fields.append("studentId")
    if "email" in data:
        email = data["email"].strip() if data["email"] else None
        if email and (existing.email or "").lower() != email.lower():
            if db.query(Student).filter(Student.email == email).first() is not None:
                return _fail(409, "DUPLICATE_EMAIL", f"Email '{email}' is already in use.")
        existing.email = email
        changed_fields.append("email")
    if "fullName" in data:
        existing.full_name = data["fullName"].strip()
        changed_fields.append("fullName")
    if "phone" in data:
        existing.phone = data["phone"].strip() if data["phone"] else None
        changed_fields.append("phone")
    if "department" in data:
        existing.department = data["department"].strip()
        changed_fields.append("department")
    if "course" in data:
        existing.course = data["course"].strip()
        changed_fields.append("course")
    if "year" in data:
        existing.year = data["year"]
        changed_fields.append("year")
    if "division" in data:
        existing.division = data["division"].strip() if data["division"] else None
        changed_fields.append("division")
    if "rollNumber" in data:
        existing.roll_number = data["rollNumber"].strip() if data["rollNumber"] else None
        changed_fields.append("rollNumber")
    if "profileImage" in data:
        existing.profile_image = data["profileImage"]
        changed_fields.append("profileImage")
    if "notes" in data:
        existing.notes = data["notes"].strip() if data["notes"] else None
        changed_fields.append("notes")
    if "status" in data and data["status"] is not None:
        existing.status = data["status"]
        changed_fields.append("status")

    db.commit()
    db.refresh(existing)

    deactivated = data.get("status") == "INACTIVE" and prev_status != "INACTIVE"

    write_audit(
        db,
        AuditInput(
            actor_name=auth.name,
            action=AUDIT_ACTIONS["STUDENT_DEACTIVATED"] if deactivated else AUDIT_ACTIONS["STUDENT_UPDATED"],
            resource="student",
            user_id=auth.id,
            actor_role=auth.role,
            resource_id=existing.id,
            detail=(
                f"Deactivated student {existing.student_id} ({existing.full_name})"
                if deactivated
                else f"Updated student {existing.student_id} ({existing.full_name})"
            ),
            metadata={"fields": changed_fields},
        ),
    )
    return ok(to_student_dto(existing, _active_count(db, existing.id)))


@router.delete("/students/{student_id_value}")
def delete_student(
    student_id_value: str,
    auth: AuthContext = Depends(require_admin),
    db: Session = Depends(get_db),
):
    existing = _get_student_or_404(db, student_id_value)

    # Deterministic cascade: children first, recognition events keep trail.
    db.query(FaceEmbedding).filter(FaceEmbedding.student_id == existing.id).delete()
    db.query(Attendance).filter(Attendance.student_id == existing.id).delete()
    db.query(RecognitionEvent).filter(RecognitionEvent.student_id == existing.id).update({"student_id": None})
    db.delete(existing)
    db.commit()
    invalidate_embedding_cache()

    write_audit(
        db,
        AuditInput(
            actor_name=auth.name,
            action=AUDIT_ACTIONS["STUDENT_DELETED"],
            resource="student",
            user_id=auth.id,
            actor_role=auth.role,
            resource_id=student_id_value,
            detail=(
                f"Permanently deleted student {existing.student_id} ({existing.full_name}); "
                "face embeddings & attendance records removed"
            ),
        ),
    )
    return ok({"deleted": True})


# ── Face enrollment ─────────────────────────────────────────────


@router.post("/students/{student_id_value}/face")
def enroll_face(
    student_id_value: str,
    body: FaceEnrollRequest,
    auth: AuthContext = Depends(require_staff),
    db: Session = Depends(get_db),
):
    student = _get_student_or_404(db, student_id_value)
    if student.status != "ACTIVE":
        return _fail(
            409,
            "STUDENT_INACTIVE",
            f"Student {student.student_id} is inactive — face enrollment is not allowed.",
        )

    replace = body.replace is not False
    had_active = _active_count(db, student.id)

    if replace:
        db.query(FaceEmbedding).filter(
            FaceEmbedding.student_id == student.id, FaceEmbedding.is_active.is_(True)
        ).update({"is_active": False})

    for s in body.samples:
        db.add(
            FaceEmbedding(
                student_id=student.id,
                model_name="facenet128-resnet",
                model_version="v1",
                embedding=json.dumps(s.embedding),
                dimension=128,
                quality_score=s.qualityScore,
                source=s.source or "WEBCAM_CAPTURE",
                is_active=True,
            )
        )
    # Backfill profile image from the first available snapshot.
    if not student.profile_image:
        first_snapshot = next((s.snapshot for s in body.samples if s.snapshot), None)
        if first_snapshot:
            student.profile_image = first_snapshot
    db.commit()
    invalidate_embedding_cache()

    active_embeddings = _active_count(db, student.id)

    write_audit(
        db,
        AuditInput(
            actor_name=auth.name,
            action=AUDIT_ACTIONS["FACE_REENROLLED"] if had_active > 0 else AUDIT_ACTIONS["FACE_ENROLLED"],
            resource="student",
            user_id=auth.id,
            actor_role=auth.role,
            resource_id=student.id,
            detail=(
                f"{'Re-enrolled' if had_active > 0 else 'Enrolled'} face embeddings for "
                f"{student.student_id} ({student.full_name})"
            ),
            metadata={"samples": len(body.samples), "replace": replace, "hadActive": had_active},
        ),
    )
    return ok(
        {
            "enrolled": len(body.samples),
            "activeEmbeddings": active_embeddings,
            "studentId": student.student_id,
        }
    )


@router.get("/students/{student_id_value}/face")
def get_face_embeddings(
    student_id_value: str,
    auth: AuthContext = Depends(require_staff),
    db: Session = Depends(get_db),
):
    _get_student_or_404(db, student_id_value)
    embeddings = (
        db.query(FaceEmbedding)
        .filter(FaceEmbedding.student_id == student_id_value)
        .order_by(FaceEmbedding.created_at.desc())
        .all()
    )
    return ok([to_embedding_info(e) for e in embeddings])


# ── Per-student attendance ──────────────────────────────────────


@router.get("/students/{student_id_value}/attendance")
def student_attendance(
    student_id_value: str,
    request: Request,
    auth: AuthContext = Depends(require_staff),
    db: Session = Depends(get_db),
):
    _get_student_or_404(db, student_id_value)
    page, page_size, skip, take = get_pagination(request, 10)
    query = db.query(Attendance).filter(Attendance.student_id == student_id_value)
    total = query.count()
    rows = query.order_by(Attendance.timestamp.desc()).offset(skip).limit(take).all()
    return ok(paginated([to_attendance_dto(a) for a in rows], total, page, page_size))
