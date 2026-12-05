# ═══════════════════════════════════════════════════════════════
# /api/v1/attendance — list · manual mark · today · correct · delete
# STUDENT accounts are scoped to their own records (SQL-level).
# ═══════════════════════════════════════════════════════════════
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from ..core.audit import AUDIT_ACTIONS, AuditInput, write_audit
from ..core.deps import AuthContext, get_auth, get_db, require_admin, require_staff
from ..core.envelope import (
    HttpError,
    get_pagination,
    get_query,
    is_valid_date_str,
    ok,
    today_str,
)
from ..core.serialize import paginated, to_attendance_dto
from ..db.models import Attendance, Student

router = APIRouter(tags=["attendance"])

ATTENDANCE_STATUSES = ("PRESENT", "LATE", "ABSENT", "EXCUSED")
ATTENDANCE_METHODS = ("FACE_RECOGNITION", "MANUAL")


class ManualAttendanceRequest(BaseModel):
    studentId: str = Field(min_length=1)
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    status: Literal["PRESENT", "LATE", "ABSENT", "EXCUSED"]
    note: str = Field(min_length=3, max_length=500)


class AttendanceCorrectRequest(BaseModel):
    status: Optional[Literal["PRESENT", "LATE", "ABSENT", "EXCUSED"]] = None
    note: Optional[str] = Field(default=None, min_length=3, max_length=500)


def _student_scoped_query(db: Session, auth: AuthContext):
    """Data isolation: STUDENT accounts only see their own records."""
    self_student = None
    if auth.role == "STUDENT":
        self_student = db.query(Student).filter(Student.user_id == auth.id).first()
    return self_student


@router.get("/attendance")
def list_attendance(
    request: Request,
    auth: AuthContext = Depends(get_auth),
    db: Session = Depends(get_db),
):
    page, page_size, skip, take = get_pagination(request, 15)
    from_d = get_query(request, "from")
    to_d = get_query(request, "to")
    student_id = get_query(request, "studentId")
    department = get_query(request, "department")
    status = get_query(request, "status")
    method = get_query(request, "method")
    search = get_query(request, "search")

    query = db.query(Attendance).options(joinedload(Attendance.student))

    # Data isolation (STUDENT → own records only).
    if auth.role == "STUDENT":
        self_student = _student_scoped_query(db, auth)
        if self_student is None:
            return ok(paginated([], 0, page, page_size))
        query = query.filter(Attendance.student_id == self_student.id)
    elif student_id:
        query = query.filter(Attendance.student_id == student_id)

    if from_d and is_valid_date_str(from_d) and to_d and is_valid_date_str(to_d):
        query = query.filter(Attendance.date >= from_d, Attendance.date <= to_d)
    elif from_d and is_valid_date_str(from_d):
        query = query.filter(Attendance.date >= from_d)
    elif to_d and is_valid_date_str(to_d):
        query = query.filter(Attendance.date <= to_d)

    if department:
        query = query.join(Student, Attendance.student_id == Student.id).filter(
            Student.department == department
        )
    if search:
        like = f"%{search}%"
        query = query.join(Student, Attendance.student_id == Student.id).filter(
            or_(Student.full_name.ilike(like), Student.student_id.ilike(like))
        )

    if status in ATTENDANCE_STATUSES:
        query = query.filter(Attendance.status == status)
    if method in ATTENDANCE_METHODS:
        query = query.filter(Attendance.method == method)

    total = query.count()
    rows = query.order_by(Attendance.timestamp.desc()).offset(skip).limit(take).all()
    return ok(paginated([to_attendance_dto(a) for a in rows], total, page, page_size))


@router.post("/attendance", status_code=201)
def manual_mark(
    body: ManualAttendanceRequest,
    auth: AuthContext = Depends(require_staff),
    db: Session = Depends(get_db),
):
    student = db.get(Student, body.studentId)
    if student is None:
        raise HttpError(404, "NOT_FOUND", "Student not found.")

    existing = (
        db.query(Attendance)
        .filter(Attendance.student_id == body.studentId, Attendance.date == body.date)
        .first()
    )
    if existing is not None:
        return _fail(
            409,
            "ALREADY_MARKED",
            f"Attendance for {student.full_name} on {body.date} is already marked ({existing.status}).",
        )

    record = Attendance(
        student_id=body.studentId,
        date=body.date,
        status=body.status,
        method="MANUAL",
        verification_status="MANUAL_CORRECTED",
        modified_by_id=auth.id,
        modified_by_name=auth.name,
        note=body.note,
    )
    db.add(record)
    try:
        db.commit()
    except Exception:
        db.rollback()
        return _fail(
            409,
            "ALREADY_MARKED",
            f"Attendance for {student.full_name} on {body.date} is already marked.",
        )
    db.refresh(record)

    write_audit(
        db,
        AuditInput(
            actor_name=auth.name,
            action=AUDIT_ACTIONS["ATTENDANCE_MANUAL"],
            resource="attendance",
            user_id=auth.id,
            actor_role=auth.role,
            resource_id=record.id,
            detail=f"Manual attendance {body.status} for {student.student_id} ({student.full_name}) on {body.date}",
            metadata={"date": body.date, "status": body.status, "note": body.note},
        ),
    )
    return ok(to_attendance_dto(record), status=201)


def _fail(status: int, code: str, message: str):
    from ..core.envelope import fail as envelope_fail

    return envelope_fail(status, code, message)


@router.get("/attendance/today")
def attendance_today(
    auth: AuthContext = Depends(get_auth),
    db: Session = Depends(get_db),
):
    query = db.query(Attendance).options(joinedload(Attendance.student)).filter(
        Attendance.date == today_str()
    )
    if auth.role == "STUDENT":
        self_student = _student_scoped_query(db, auth)
        if self_student is None:
            return ok([])
        query = query.filter(Attendance.student_id == self_student.id)

    rows = query.order_by(Attendance.timestamp.desc()).all()
    return ok([to_attendance_dto(a) for a in rows])


@router.patch("/attendance/{record_id}")
def correct_attendance(
    record_id: str,
    body: AttendanceCorrectRequest,
    auth: AuthContext = Depends(require_staff),
    db: Session = Depends(get_db),
):
    if body.status is None and body.note is None:
        raise HttpError(
            400, "VALIDATION_ERROR", "Nothing to update — provide a status and/or a note."
        )

    existing = (
        db.query(Attendance)
        .options(joinedload(Attendance.student))
        .filter(Attendance.id == record_id)
        .first()
    )
    if existing is None:
        raise HttpError(404, "NOT_FOUND", "Attendance record not found.")
    old_status = existing.status
    student_name = existing.student.full_name if existing.student else existing.student_id
    student_code = existing.student.student_id if existing.student else existing.student_id

    if body.status is not None:
        existing.status = body.status
    if body.note is not None:
        existing.note = body.note
    existing.verification_status = "MANUAL_CORRECTED"
    existing.modified_by_id = auth.id
    existing.modified_by_name = auth.name
    db.commit()
    db.refresh(existing)

    write_audit(
        db,
        AuditInput(
            actor_name=auth.name,
            action=AUDIT_ACTIONS["ATTENDANCE_CORRECTED"],
            resource="attendance",
            user_id=auth.id,
            actor_role=auth.role,
            resource_id=record_id,
            detail=f"Corrected attendance for {student_name} on {existing.date}: {old_status} → {existing.status}",
            metadata={"oldStatus": old_status, "newStatus": existing.status, "reason": body.note or existing.note},
        ),
    )
    return ok(to_attendance_dto(existing))


@router.delete("/attendance/{record_id}")
def delete_attendance(
    record_id: str,
    auth: AuthContext = Depends(require_admin),
    db: Session = Depends(get_db),
):
    existing = (
        db.query(Attendance)
        .options(joinedload(Attendance.student))
        .filter(Attendance.id == record_id)
        .first()
    )
    if existing is None:
        raise HttpError(404, "NOT_FOUND", "Attendance record not found.")
    student_name = existing.student.full_name if existing.student else existing.student_id

    db.delete(existing)
    db.commit()

    write_audit(
        db,
        AuditInput(
            actor_name=auth.name,
            action=AUDIT_ACTIONS["ATTENDANCE_DELETED"],
            resource="attendance",
            user_id=auth.id,
            actor_role=auth.role,
            resource_id=record_id,
            detail=f"Deleted attendance for {student_name} on {existing.date} ({existing.status})",
            metadata={"date": existing.date, "status": existing.status, "method": existing.method},
        ),
    )
    return ok({"deleted": True})
