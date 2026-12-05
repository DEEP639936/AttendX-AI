# ═══════════════════════════════════════════════════════════════
# AttendX AI — demo data generator (port of demo/seed route)
# Real DB rows: demo students + attendance history (weekdays only,
# ~88% presence, 08:30–10:30 timestamps). Idempotent by design.
# ═══════════════════════════════════════════════════════════════
import random
import re
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from ..core.envelope import HttpError, utcnow
from ..db.models import Attendance, Student
from .settings_service import get_settings
from .bootstrap_service import COURSE_BY_DEPT

DEMO_NAMES = [
    "Aarav Sharma", "Priya Patel", "Rohan Mehta", "Ananya Iyer",
    "Vikram Singh", "Sneha Reddy", "Arjun Nair", "Kavya Krishnan",
    "Aditya Gupta", "Meera Joshi", "Karthik Rao", "Divya Menon",
    "Rahul Verma", "Ishita Banerjee", "Suresh Kumar", "Pooja Desai",
    "Nikhil Chandra", "Riya Malhotra", "Sanjay Pillai", "Neha Kulkarni",
    "Siddharth Joshi", "Anjali Kapoor", "Manish Tiwari", "Lakshmi Subramanian",
]

DEPARTMENTS = ["CSE", "IT", "ECE", "MECH"]


def require_demo_mode(db: Session) -> dict:
    settings = get_settings(db)
    if not settings["demoMode"]:
        raise HttpError(
            403,
            "DEMO_MODE_DISABLED",
            "Demo mode is disabled. An ADMIN must enable it in System Settings first.",
        )
    return settings


def slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", ".", name.lower()).strip(".")


def seed_demo_data(db: Session, requested: int = 8, attendance_days: int = 14) -> dict:
    settings = get_settings(db)
    students_created = 0

    # ── 1. Demo students ────────────────────────────────────────
    if requested > 0:
        active_count = db.query(Student).filter(Student.status == "ACTIVE").count()
        needed = max(0, requested - active_count)
        if needed > 0:
            existing_names = {n for (n,) in db.query(Student.full_name).all()}
            existing_codes = {c for (c,) in db.query(Student.student_id).all()}
            code_num = 101
            while f"STU{code_num}" in existing_codes:
                code_num += 1

            for full_name in DEMO_NAMES:
                if needed <= 0:
                    break
                if full_name in existing_names:
                    continue
                department = DEPARTMENTS[students_created % len(DEPARTMENTS)]
                year = (students_created % 3) + 1
                code = f"STU{code_num}"
                code_num += 1

                db.add(
                    Student(
                        student_id=code,
                        full_name=full_name,
                        email=f"{slugify(full_name)}@demo.attendxai.local",
                        department=department,
                        course=COURSE_BY_DEPT[department],
                        year=year,
                        division="A" if students_created % 2 == 0 else "B",
                        roll_number=f"{department}-{year}-{students_created + 1:03d}",
                        status="ACTIVE",
                        notes="Demo data (generated)",
                    )
                )
                existing_names.add(full_name)
                students_created += 1
                needed -= 1
            db.commit()

    # ── 2. Demo attendance for the last N weekdays ──────────────
    attendance_created = 0
    if attendance_days > 0:
        actives = db.query(Student).filter(Student.status == "ACTIVE").all()
        if actives:
            dates: list[str] = []
            for i in range(attendance_days - 1, -1, -1):
                d = datetime.now() - timedelta(days=i)
                if d.weekday() >= 5:  # weekend
                    continue
                dates.append(d.strftime("%Y-%m-%d"))

            if dates:
                existing_keys = {
                    f"{s_id}|{d}"
                    for (s_id, d) in db.query(Attendance.student_id, Attendance.date)
                    .filter(Attendance.date.in_(dates))
                    .all()
                }
                cut_h, cut_m = (int(x) for x in settings["attendanceCutoffTime"].split(":"))
                threshold = settings["recognitionThreshold"]

                rows: list[Attendance] = []
                for date in dates:
                    base = datetime.strptime(date, "%Y-%m-%d")
                    cutoff = base.replace(hour=cut_h or 0, minute=cut_m or 0)
                    for s in actives:
                        if f"{s.id}|{date}" in existing_keys:
                            continue
                        if random.random() >= 0.88:
                            continue
                        # 08:30 → 10:29 window (JS Date rolls overflow minutes;
                        # Python needs explicit hour/minute arithmetic).
                        total_minutes = 30 + random.randint(0, 119)
                        ts = base.replace(
                            hour=8 + total_minutes // 60,
                            minute=total_minutes % 60,
                            second=random.randint(0, 59),
                        )
                        similarity = round((0.86 + random.random() * 0.09), 3)
                        rows.append(
                            Attendance(
                                student_id=s.id,
                                date=date,
                                timestamp=utcnow().replace(
                                    year=ts.year, month=ts.month, day=ts.day,
                                    hour=ts.hour, minute=ts.minute, second=ts.second,
                                    microsecond=0,
                                ),
                                status="LATE" if ts > cutoff else "PRESENT",
                                method="FACE_RECOGNITION",
                                verification_status="VERIFIED",
                                similarity=similarity,
                                confidence=round(similarity * 1000) / 10,
                                threshold=threshold,
                            )
                        )
                if rows:
                    db.add_all(rows)
                    db.commit()
                    attendance_created = len(rows)

    total_students = db.query(Student).count()
    total_attendance = db.query(Attendance).count()
    return {
        "studentsCreated": students_created,
        "attendanceCreated": attendance_created,
        "totals": {"students": total_students, "attendanceRecords": total_attendance},
    }
