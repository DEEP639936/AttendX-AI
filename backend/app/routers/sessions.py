# ═══════════════════════════════════════════════════════════════
# /api/v1/sessions — attendance session lifecycle
# ═══════════════════════════════════════════════════════════════
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..core.audit import AUDIT_ACTIONS, AuditInput, write_audit
from ..core.deps import AuthContext, get_db, require_staff
from ..core.envelope import (
    HttpError,
    get_pagination,
    get_query,
    is_valid_date_str,
    ok,
    today_str,
    utcnow,
)
from ..core.serialize import paginated, to_session_dto
from ..db.models import Attendance, AttendanceSession, Camera

router = APIRouter(tags=["sessions"])


class SessionCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    cameraId: Optional[str] = None
    date: Optional[str] = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")


class SessionActionRequest(BaseModel):
    action: Literal["close"]


def _with_counts(db: Session, sessions: list[AttendanceSession]) -> list[tuple[AttendanceSession, int]]:
    if not sessions:
        return []
    ids = [s.id for s in sessions]
    from sqlalchemy import func

    counts = dict(
        db.query(Attendance.session_id, func.count(Attendance.id))
        .filter(Attendance.session_id.in_(ids))
        .group_by(Attendance.session_id)
        .all()
    )
    return [(s, counts.get(s.id, 0)) for s in sessions]


@router.get("/sessions")
def list_sessions(
    request: Request,
    auth: AuthContext = Depends(require_staff),
    db: Session = Depends(get_db),
):
    page, page_size, skip, take = get_pagination(request, 10)
    status = get_query(request, "status")
    date = get_query(request, "date")

    query = db.query(AttendanceSession)
    if status in ("ACTIVE", "CLOSED"):
        query = query.filter(AttendanceSession.status == status)
    if date and is_valid_date_str(date):
        query = query.filter(AttendanceSession.date == date)

    total = query.count()
    rows = query.order_by(AttendanceSession.started_at.desc()).offset(skip).limit(take).all()
    items = [to_session_dto(s, c) for s, c in _with_counts(db, rows)]
    return ok(paginated(items, total, page, page_size))


@router.post("/sessions", status_code=201)
def create_session(
    body: SessionCreateRequest,
    auth: AuthContext = Depends(require_staff),
    db: Session = Depends(get_db),
):
    if body.cameraId:
        if db.get(Camera, body.cameraId) is None:
            raise HttpError(404, "NOT_FOUND", "Camera not found.")

    session = AttendanceSession(
        name=body.name.strip(),
        date=body.date or today_str(),
        status="ACTIVE",
        camera_id=body.cameraId,
    )
    db.add(session)
    db.commit()
    db.refresh(session)

    write_audit(
        db,
        AuditInput(
            actor_name=auth.name,
            action=AUDIT_ACTIONS["SESSION_STARTED"],
            resource="session",
            user_id=auth.id,
            actor_role=auth.role,
            resource_id=session.id,
            detail=f"Session '{session.name}' started for {session.date}",
            metadata={"cameraId": session.camera_id},
        ),
    )
    return ok(to_session_dto(session, 0), status=201)


@router.get("/sessions/{session_id}")
def get_session(
    session_id: str,
    auth: AuthContext = Depends(require_staff),
    db: Session = Depends(get_db),
):
    session = db.get(AttendanceSession, session_id)
    if session is None:
        raise HttpError(404, "NOT_FOUND", "Session not found.")
    return ok(to_session_dto(session, _count(db, session_id)))


@router.patch("/sessions/{session_id}")
def patch_session(
    session_id: str,
    body: SessionActionRequest,
    auth: AuthContext = Depends(require_staff),
    db: Session = Depends(get_db),
):
    session = db.get(AttendanceSession, session_id)
    if session is None:
        raise HttpError(404, "NOT_FOUND", "Session not found.")

    if session.status == "CLOSED":
        return _fail(409, "SESSION_ALREADY_CLOSED", f"Session '{session.name}' is already closed.")

    count = _count(db, session_id)
    session.status = "CLOSED"
    session.ended_at = utcnow()
    session.closed_by = auth.name
    db.commit()

    write_audit(
        db,
        AuditInput(
            actor_name=auth.name,
            action=AUDIT_ACTIONS["SESSION_CLOSED"],
            resource="session",
            user_id=auth.id,
            actor_role=auth.role,
            resource_id=session_id,
            detail=f"Session '{session.name}' closed by {auth.name} ({count} attendance records)",
        ),
    )
    return ok(to_session_dto(session, count))


def _count(db: Session, session_id: str) -> int:
    return db.query(Attendance).filter(Attendance.session_id == session_id).count()


def _fail(status: int, code: str, message: str):
    from ..core.envelope import fail as envelope_fail

    return envelope_fail(status, code, message)
