# ═══════════════════════════════════════════════════════════════
# AttendX AI — idempotent first-boot bootstrap
# Port of src/lib/bootstrap.ts: demo institution, default accounts,
# faculty profile, student profile link, default settings.
# ═══════════════════════════════════════════════════════════════
import threading

from sqlalchemy.orm import Session

from ..core.config import get_settings
from ..core.security import hash_password
from ..db.models import FacultyProfile, Institution, Student, User
from .settings_service import ensure_default_settings

_bootstrapped = False
_lock = threading.Lock()

COURSE_BY_DEPT = {
    "CSE": "B.Tech CSE (AI & ML)",
    "IT": "B.Tech Information Technology",
    "ECE": "B.Tech Electronics & Communication",
    "MECH": "B.Tech Mechanical Engineering",
}


def _ensure_default_user(
    db: Session,
    username: str,
    email: str,
    password: str,
    name: str,
    role: str,
    institution_id: str,
) -> tuple[str, bool]:
    existing = db.query(User).filter(User.username == username).first()
    if existing is not None:
        changed = False
        if not existing.institution_id:
            existing.institution_id = institution_id
            changed = True
        if changed:
            db.commit()
        return existing.id, False

    email_taken = db.query(User).filter(User.email == email).first() is not None
    user = User(
        username=username,
        email=f"{username}@attendxai.local" if email_taken else email,
        name=name,
        role=role,
        password_hash=hash_password(password),
        institution_id=institution_id,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user.id, True


def ensure_bootstrap(db: Session) -> None:
    global _bootstrapped
    if _bootstrapped:
        return
    with _lock:
        if _bootstrapped:
            return
        try:
            cfg = get_settings()
            ensure_default_settings(db)

            # ── Institution (tenant root) ───────────────────────
            institution = db.query(Institution).first()
            if institution is None:
                institution = Institution(
                    name="Demo University",
                    slug="demo-university",
                    code="DEMO",
                    timezone="Asia/Kolkata",
                )
                db.add(institution)
                db.commit()
                db.refresh(institution)
                print(f"[AttendX AI] Bootstrap institution created → {institution.name} ({institution.slug} / {institution.code})")

            # ── Admin account ───────────────────────────────────
            admin_id, admin_created = _ensure_default_user(
                db, cfg.default_admin_username, cfg.default_admin_email, cfg.default_admin_password,
                "System Administrator", "INSTITUTION_ADMIN", institution.id,
            )
            if admin_created:
                print(f"[AttendX AI] Bootstrap admin created → username: {cfg.default_admin_username}")

            # ── Faculty account + profile ───────────────────────
            teacher_id, teacher_created = _ensure_default_user(
                db, cfg.default_teacher_username, cfg.default_teacher_email, cfg.default_teacher_password,
                "Demo Teacher", "FACULTY", institution.id,
            )
            if teacher_created:
                print(f"[AttendX AI] Bootstrap faculty created → username: {cfg.default_teacher_username}")

            fp_exists = db.query(FacultyProfile).filter(FacultyProfile.user_id == teacher_id).first()
            if fp_exists is None:
                db.add(
                    FacultyProfile(
                        user_id=teacher_id,
                        institution_id=institution.id,
                        employee_no="FAC-001",
                        designation="Assistant Professor",
                    )
                )
                db.commit()

            # ── Student account + linked profile ────────────────
            student_user_id, student_created = _ensure_default_user(
                db, cfg.default_student_username, cfg.default_student_email, cfg.default_student_password,
                "Demo Student", "STUDENT", institution.id,
            )
            if student_created:
                print(f"[AttendX AI] Bootstrap student created → username: {cfg.default_student_username}")

            linked = db.query(Student).filter(Student.user_id == student_user_id).first()
            if linked is None:
                demo_code = "STU-DEMO"
                demo_profile = db.query(Student).filter(Student.student_id == demo_code).first()
                if demo_profile is None:
                    demo_profile = Student(
                        student_id=demo_code,
                        full_name="Demo Student",
                        email=cfg.default_student_email,
                        department="CSE",
                        course=COURSE_BY_DEPT["CSE"],
                        year=2,
                        division="A",
                        roll_number="CSE-2-A-090",
                        institution_id=institution.id,
                        status="ACTIVE",
                        notes="Portal demo account (linked to student / Student@123)",
                    )
                    db.add(demo_profile)
                    db.commit()
                    db.refresh(demo_profile)
                demo_profile.user_id = student_user_id
                db.commit()

            _bootstrapped = True
        except Exception as err:
            db.rollback()
            print(f"[AttendX AI] Bootstrap failed: {err!r}")
