# ═══════════════════════════════════════════════════════════════
# /api/v1/analytics — dashboard KPIs · overview (trend, depts, hourly)
# ═══════════════════════════════════════════════════════════════
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from ..core.deps import AuthContext, get_auth, get_db
from ..core.envelope import ok, today_str, utcnow
from ..db.base import probe_database
from ..db.models import Attendance, Camera, RecognitionEvent, Student

router = APIRouter(tags=["analytics"])

AI_MODEL = {"name": "facenet128-resnet", "version": "v1", "dimension": 128, "loaded": True}


def _pct(numerator: int, denominator: int) -> float:
    if denominator <= 0:
        return 0
    return round((numerator / denominator) * 1000) / 10


@router.get("/analytics/dashboard")
def dashboard(auth: AuthContext = Depends(get_auth), db: Session = Depends(get_db)):
    database_ok = probe_database()
    if not database_ok:
        return ok(
            {
                "totalStudents": 0,
                "presentToday": 0,
                "absentToday": 0,
                "attendanceRateToday": 0,
                "recognitionEvents24h": 0,
                "unknownDetections24h": 0,
                "activeCameras": 0,
                "systemHealth": "ERROR",
                "databaseOk": False,
                "aiModel": AI_MODEL,
            }
        )

    today = today_str()
    since_24h = utcnow() - timedelta(hours=24)

    total_students = db.query(Student).filter(Student.status == "ACTIVE").count()
    present_today = (
        db.query(Attendance)
        .filter(Attendance.date == today, Attendance.status.in_(["PRESENT", "LATE"]))
        .count()
    )
    recognition_events_24h = (
        db.query(RecognitionEvent).filter(RecognitionEvent.created_at >= since_24h).count()
    )
    unknown_24h = (
        db.query(RecognitionEvent)
        .filter(RecognitionEvent.created_at >= since_24h, RecognitionEvent.outcome == "UNKNOWN")
        .count()
    )
    active_cameras = db.query(Camera).filter(Camera.is_active.is_(True)).count()

    absent_today = max(0, total_students - present_today)
    rate = _pct(present_today, total_students)

    return ok(
        {
            "totalStudents": total_students,
            "presentToday": present_today,
            "absentToday": absent_today,
            "attendanceRateToday": rate,
            "recognitionEvents24h": recognition_events_24h,
            "unknownDetections24h": unknown_24h,
            "activeCameras": active_cameras,
            "systemHealth": "HEALTHY",
            "databaseOk": True,
            "aiModel": AI_MODEL,
        }
    )


@router.get("/analytics/overview")
def overview(
    days: int = 14,
    auth: AuthContext = Depends(get_auth),
    db: Session = Depends(get_db),
):
    days = min(60, max(1, days))
    now = datetime.now()
    today_str_val = now.strftime("%Y-%m-%d")

    # Date list, oldest → newest, always including today.
    date_list = [(now - timedelta(days=i)).strftime("%Y-%m-%d") for i in range(days - 1, -1, -1)]
    range_start = date_list[0]

    active_students_rows = (
        db.query(Student)
        .filter(Student.status == "ACTIVE")
        .with_entities(Student.id, Student.student_id, Student.full_name, Student.department)
        .all()
    )
    active_students = len(active_students_rows)

    trend_rows = (
        db.query(Attendance.date, func.count(Attendance.id))
        .filter(
            Attendance.date >= range_start,
            Attendance.date <= today_str_val,
            Attendance.status.in_(["PRESENT", "LATE"]),
        )
        .group_by(Attendance.date)
        .all()
    )
    present_by_date = {d: c for d, c in trend_rows}

    trend = []
    for date in date_list:
        present = present_by_date.get(date, 0)
        absent = max(0, active_students - present)
        trend.append(
            {"date": date, "present": present, "absent": absent, "rate": _pct(present, active_students)}
        )

    # ── Department stats (today) ────────────────────────────────
    dept_totals: dict[str, int] = {}
    for s in active_students_rows:
        dept_totals[s.department] = dept_totals.get(s.department, 0) + 1
    dept_present: dict[str, int] = {}
    today_rows = (
        db.query(Attendance)
        .options(joinedload(Attendance.student))
        .filter(Attendance.date == today_str_val, Attendance.status.in_(["PRESENT", "LATE"]))
        .all()
    )
    for a in today_rows:
        dept = a.student.department if a.student else None
        if dept:
            dept_present[dept] = dept_present.get(dept, 0) + 1

    department_stats = []
    for department, total in dept_totals.items():
        present = min(dept_present.get(department, 0), total)
        department_stats.append(
            {"department": department, "total": total, "present": present, "rate": _pct(present, total)}
        )
    department_stats.sort(key=lambda d: (-d["total"], d["department"]))

    # ── Per-student range aggregation ───────────────────────────
    range_rows = (
        db.query(Attendance.student_id, Attendance.date)
        .filter(
            Attendance.date >= range_start,
            Attendance.date <= today_str_val,
            Attendance.status.in_(["PRESENT", "LATE"]),
        )
        .all()
    )
    present_days_by_student: dict[str, set[str]] = {}
    for sid, date in range_rows:
        present_days_by_student.setdefault(sid, set()).add(date)

    student_stats = []
    for s in active_students_rows:
        present_days = len(present_days_by_student.get(s.id, set()))
        student_stats.append(
            {
                "studentId": s.id,
                "studentCode": s.student_id,
                "fullName": s.full_name,
                "department": s.department,
                "presentDays": present_days,
                "totalDays": days,
                "rate": _pct(present_days, days),
            }
        )

    top_attendees = sorted(
        [s for s in student_stats if s["presentDays"] >= 1],
        key=lambda s: (-s["rate"], -s["presentDays"], s["fullName"]),
    )[:5]

    low_attendance = sorted(
        student_stats,
        key=lambda s: (s["rate"], s["presentDays"], s["fullName"]),
    )[:5]

    # ── Hourly recognition volume (today) ───────────────────────
    today_start_utc = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    tomorrow_start_utc = today_start_utc + timedelta(days=1)

    event_rows = (
        db.query(RecognitionEvent.created_at)
        .filter(
            RecognitionEvent.created_at >= today_start_utc,
            RecognitionEvent.created_at < tomorrow_start_utc,
        )
        .all()
    )
    hourly = [{"hour": h, "count": 0} for h in range(24)]
    for (created_at,) in event_rows:
        dt = created_at if created_at.tzinfo else created_at.replace(tzinfo=timezone.utc)
        hourly[dt.astimezone().hour]["count"] += 1

    return ok(
        {
            "trend": trend,
            "departmentStats": department_stats,
            "topAttendees": top_attendees,
            "lowAttendance": low_attendance,
            "hourly": hourly,
        }
    )
