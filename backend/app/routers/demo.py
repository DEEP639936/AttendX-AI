# ═══════════════════════════════════════════════════════════════
# /api/v1/demo/seed — demo data generator / cleanup (demo mode)
# ═══════════════════════════════════════════════════════════════
from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..core.audit import AUDIT_ACTIONS, AuditInput, write_audit
from ..core.deps import AuthContext, get_db, require_admin
from ..core.envelope import ok
from ..db.models import Attendance
from ..services.demo_seed_service import require_demo_mode, seed_demo_data

router = APIRouter(tags=["demo"])


class DemoSeedRequest(BaseModel):
    students: Optional[int] = Field(default=None, ge=0, le=50)
    attendanceDays: Optional[int] = Field(default=None, ge=0, le=30)


@router.post("/demo/seed")
def seed(
    body: Optional[DemoSeedRequest] = None,
    auth: AuthContext = Depends(require_admin),
    db: Session = Depends(get_db),
):
    require_demo_mode(db)
    requested = (body.students if body else None) or 8
    attendance_days = (body.attendanceDays if body else None) or 14

    result = seed_demo_data(db, requested=requested, attendance_days=attendance_days)

    write_audit(
        db,
        AuditInput(
            actor_name=auth.name,
            action=AUDIT_ACTIONS["DEMO_DATA_GENERATED"],
            resource="DemoData",
            user_id=auth.id,
            actor_role=auth.role,
            detail=f"Generated {result['studentsCreated']} demo student(s) and {result['attendanceCreated']} attendance record(s)",
            metadata={
                "studentsCreated": result["studentsCreated"],
                "attendanceCreated": result["attendanceCreated"],
                "requested": requested,
                "attendanceDays": attendance_days,
            },
        ),
    )
    return ok(result)


@router.delete("/demo/seed")
def cleanup(
    auth: AuthContext = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """NOTE (documented limitation): deletes ALL attendance rows where
    method='FACE_RECOGNITION' — there is no reliable marker separating
    demo-generated recognition rows from real ones."""
    require_demo_mode(db)

    deleted = (
        db.query(Attendance).filter(Attendance.method == "FACE_RECOGNITION").delete()
    )
    db.commit()

    write_audit(
        db,
        AuditInput(
            actor_name=auth.name,
            action=AUDIT_ACTIONS["ATTENDANCE_DELETED"],
            resource="Attendance",
            user_id=auth.id,
            actor_role=auth.role,
            detail=f"Demo cleanup: deleted {deleted} FACE_RECOGNITION attendance record(s)",
            metadata={"deleted": deleted, "scope": "demo-mode-cleanup"},
        ),
    )
    return ok({"deleted": deleted})
