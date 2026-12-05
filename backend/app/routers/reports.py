# ═══════════════════════════════════════════════════════════════
# /api/v1/reports/attendance — CSV / JSON exports (staff + auditor)
# ═══════════════════════════════════════════════════════════════
import csv
import io
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, Request
from fastapi.responses import Response
from sqlalchemy.orm import Session, joinedload

from ..core.deps import AuthContext, get_db, require_staff_or_auditor
from ..core.envelope import HttpError, get_int_query, get_query, iso, ok, today_str
from ..core.serialize import paginated, to_attendance_dto
from ..db.models import Attendance

router = APIRouter(tags=["reports"])

STATUSES = ("PRESENT", "LATE", "ABSENT", "EXCUSED")
CSV_HEADER = [
    "Student Code", "Full Name", "Department", "Course", "Year", "Division",
    "Date", "Timestamp", "Status", "Method", "Face Match %", "Threshold",
    "Verification", "Note",
]


def _days_ago_str(n: int) -> str:
    return (datetime.now() - timedelta(days=n)).strftime("%Y-%m-%d")


@router.get("/reports/attendance")
def attendance_report(
    request: Request,
    auth: AuthContext = Depends(require_staff_or_auditor),
    db: Session = Depends(get_db),
):
    from_d = get_query(request, "from") or _days_ago_str(30)
    to_d = get_query(request, "to") or today_str()
    if not (len(from_d) == 10 and from_d[4] == "-" and from_d[7] == "-") or not (
        len(to_d) == 10 and to_d[4] == "-" and to_d[7] == "-"
    ):
        raise HttpError(400, "INVALID_DATE", "from and to must be valid YYYY-MM-DD dates.")
    try:
        datetime.strptime(from_d, "%Y-%m-%d")
        datetime.strptime(to_d, "%Y-%m-%d")
    except ValueError:
        raise HttpError(400, "INVALID_DATE", "from and to must be valid YYYY-MM-DD dates.")
    if from_d > to_d:
        raise HttpError(400, "INVALID_DATE_RANGE", '"from" must be on or before "to".')

    department = get_query(request, "department")
    status_param = get_query(request, "status")
    if status_param is not None and status_param not in STATUSES:
        raise HttpError(400, "INVALID_STATUS", f"status must be one of: {', '.join(STATUSES)}.")
    fmt = (get_query(request, "format") or "json").lower()
    if fmt not in ("json", "csv"):
        raise HttpError(400, "INVALID_FORMAT", 'format must be "json" or "csv".')

    query = (
        db.query(Attendance)
        .options(joinedload(Attendance.student))
        .filter(Attendance.date >= from_d, Attendance.date <= to_d)
    )
    if status_param is not None:
        query = query.filter(Attendance.status == status_param)
    if department is not None:
        query = query.join(Attendance.student).filter(Attendance.student.has(department=department))

    # ── CSV export: real DB rows only, generated server-side ────
    if fmt == "csv":
        rows = query.order_by(Attendance.date.asc(), Attendance.timestamp.asc()).limit(10_000).all()
        buf = io.StringIO()
        writer = csv.writer(buf, lineterminator="\r\n")
        writer.writerow(CSV_HEADER)
        for a in rows:
            writer.writerow(
                [
                    a.student.student_id if a.student else "",
                    a.student.full_name if a.student else "",
                    a.student.department if a.student else "",
                    a.student.course if a.student else "",
                    a.student.year if a.student else "",
                    a.student.division if a.student else "",
                    a.date,
                    a.timestamp.strftime("%Y-%m-%d %H:%M:%S"),
                    a.status,
                    a.method,
                    f"{round(a.similarity * 1000) / 10}" if a.similarity is not None else "",
                    f"{a.threshold}" if a.threshold is not None else "",
                    a.verification_status,
                    a.note or "",
                ]
            )
        return Response(
            content=buf.getvalue(),
            status_code=200,
            media_type="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="attendx-attendance_{from_d}_{to_d}.csv"'
            },
        )

    # ── JSON (paginated) ────────────────────────────────────────
    page = max(1, get_int_query(request, "page", 1))
    page_size = min(1000, max(1, get_int_query(request, "pageSize", 20)))
    total = query.count()
    rows = query.order_by(Attendance.date.desc(), Attendance.timestamp.desc()).offset((page - 1) * page_size).limit(page_size).all()
    return ok(paginated([to_attendance_dto(a) for a in rows], total, page, page_size))
