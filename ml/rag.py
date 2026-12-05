# ═══════════════════════════════════════════════════════════════
# AttendX AI — RAG retrieval layer
#
# Builds a live knowledge corpus from the MySQL database:
#   • institutional KPIs & 14-day trend summary
#   • per-department attendance statistics
#   • deep-learning at-risk student scores
#   • recent audit activity
#   • current recognition settings
#   • static knowledge: how the recognition pipeline & privacy work
#
# Chunks are embedded with a TF-IDF vectoriser (scikit-learn) and
# retrieved by cosine similarity — retrieval runs fully offline.
# The retrieved chunks become the grounded context for the LLM.
# ═══════════════════════════════════════════════════════════════
import time
from datetime import datetime, timedelta, timezone

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sqlalchemy.orm import Session

from .risk_model import band, predict_proba


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _pct(num: float, den: float) -> float:
    return round((num / den) * 1000) / 10 if den > 0 else 0.0


def _date_str(d):
    return f"{d.year:04d}-{d.month:02d}-{d.day:02d}"


def _days_ago(n: int):
    return _date_str(datetime.now() - timedelta(days=n))


def build_corpus(db: Session) -> list[dict]:
    """Collect grounded data chunks from the live database.

    Backend models are imported lazily so this package stays importable
    outside the FastAPI process (ml/ never hard-depends on backend/).
    """
    try:
        from app.db.models import AuditLog, Attendance, Camera, RecognitionEvent, Student
    except ImportError as err:  # pragma: no cover — standalone usage
        raise RuntimeError(
            "ml.rag needs the AttendX backend SQLAlchemy models. Run inside "
            "the backend service (see backend/README.md) or pass a session "
            "from an app providing the same schema."
        ) from err
    chunks: list[dict] = []

    active_students = db.query(Student).filter(Student.status == "ACTIVE").all()
    total_students = len(active_students)
    today = _date_str(datetime.now())

    present_today = (
        db.query(Attendance)
        .filter(Attendance.date == today, Attendance.status.in_(["PRESENT", "LATE"]))
        .count()
    )
    late_today = (
        db.query(Attendance).filter(Attendance.date == today, Attendance.status == "LATE").count()
    )
    chunks.append(
        {
            "title": "Institution KPIs (today)",
            "text": (
                f"Total active students: {total_students}. Present today: {present_today} "
                f"({late_today} of them marked LATE). Attendance rate today: "
                f"{_pct(present_today, total_students)}%. "
                f"Absent today: {max(0, total_students - present_today)}."
            ),
        }
    )

    # ── 14-day trend ────────────────────────────────────────────
    start = _days_ago(13)
    rows = (
        db.query(Attendance.date, Attendance.status)
        .filter(Attendance.date >= start, Attendance.date <= today)
        .all()
    )
    by_date: dict[str, int] = {}
    for date, status in rows:
        if status in ("PRESENT", "LATE"):
            by_date[date] = by_date.get(date, 0) + 1
    if by_date:
        trend_parts = [f"{d}: {by_date.get(d, 0)} present" for d in sorted(by_date.keys())]
        chunks.append(
            {
                "title": "14-day attendance trend",
                "text": "Daily present counts (last 14 days): " + "; ".join(trend_parts) + ".",
            }
        )

    # ── Department breakdown (today) ────────────────────────────
    dept_totals: dict[str, int] = {}
    for s in active_students:
        dept_totals[s.department] = dept_totals.get(s.department, 0) + 1
    dept_present: dict[str, int] = {}
    present_rows = (
        db.query(Attendance)
        .filter(Attendance.date == today, Attendance.status.in_(["PRESENT", "LATE"]))
        .all()
    )
    sid_dept = {s.id: s.department for s in active_students}
    for a in present_rows:
        dept = sid_dept.get(a.student_id)
        if dept:
            dept_present[dept] = dept_present.get(dept, 0) + 1
    for dept, total in sorted(dept_totals.items()):
        present = min(dept_present.get(dept, 0), total)
        chunks.append(
            {
                "title": f"Department {dept} attendance (today)",
                "text": (
                    f"Department {dept}: {present}/{total} present today "
                    f"({_pct(present, total)}% attendance rate)."
                ),
            }
        )

    # ── Per-student 30-day stats + deep-learning risk scores ────
    start30 = _days_ago(29)
    rows30 = (
        db.query(Attendance)
        .filter(Attendance.date >= start30, Attendance.date <= today)
        .all()
    )
    daily_by_student: dict[str, dict[str, str]] = {}
    for a in rows30:
        daily_by_student.setdefault(a.student_id, {})[a.date] = a.status

    risk_lines, top_lines = [], []
    from .risk_model import FEATURE_NAMES, extract_features

    for s in active_students:
        daily = daily_by_student.get(s.id, {})
        features = extract_features(daily, window_days=30)
        prob = predict_proba(features)
        rate = features[FEATURE_NAMES[0]]
        if prob >= 0.33:
            risk_lines.append(
                f"{s.full_name} ({s.student_id}, {s.department}, year {s.year}) — "
                f"{band(prob)} risk ({round(prob * 100)}%), 30-day attendance rate {round(rate * 100)}%"
            )
        elif rate >= 0.9:
            top_lines.append(
                f"{s.full_name} ({s.student_id}, {s.department}) — {round(rate * 100)}% attendance"
            )
    chunks.append(
        {
            "title": "At-risk students (deep-learning risk model)",
            "text": ("Students flagged by the neural risk model over the last 30 days: " + "; ".join(risk_lines) + ".")
            if risk_lines
            else "No students are currently flagged as at risk by the neural risk model.",
        }
    )
    if top_lines:
        chunks.append(
            {
                "title": "Top attendees (30 days)",
                "text": "Students with 90%+ attendance: " + "; ".join(top_lines[:8]) + ".",
            }
        )

    # ── Recognition activity (24h) ──────────────────────────────
    since = _utcnow() - timedelta(hours=24)
    events_24h = (
        db.query(RecognitionEvent).filter(RecognitionEvent.created_at >= since).count()
    )
    unknown_24h = (
        db.query(RecognitionEvent)
        .filter(RecognitionEvent.created_at >= since, RecognitionEvent.outcome == "UNKNOWN")
        .count()
    )
    liveness_failed = (
        db.query(RecognitionEvent)
        .filter(RecognitionEvent.created_at >= since, RecognitionEvent.outcome == "LIVENESS_FAILED")
        .count()
    )
    active_cameras = db.query(Camera).filter(Camera.is_active.is_(True)).count()
    chunks.append(
        {
            "title": "Recognition activity (last 24h)",
            "text": (
                f"Recognition events in the last 24 hours: {events_24h} "
                f"(unknown faces: {unknown_24h}, failed liveness checks: {liveness_failed}). "
                f"Active cameras: {active_cameras}."
            ),
        }
    )

    # ── Recent audit activity ───────────────────────────────────
    recent = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(10).all()
    if recent:
        lines = [f"{r.action} by {r.actor_name} ({r.resource})" for r in recent]
        chunks.append({"title": "Recent audit trail", "text": "Recent actions: " + "; ".join(lines[:8]) + "."})

    # ── Current settings ────────────────────────────────────────
    from app.services.settings_service import get_settings

    settings = get_settings(db)
    chunks.append(
        {
            "title": "Current recognition settings",
            "text": (
                f"Matching threshold (cosine): {settings['recognitionThreshold']}. "
                f"Liveness check: {'enabled' if settings['livenessEnabled'] else 'disabled'} "
                f"(min score {settings['livenessMinScore']}). Attendance cutoff time: "
                f"{settings['attendanceCutoffTime']} (after this, students are marked LATE). "
                f"Duplicate cooldown: {settings['attendanceCooldownSeconds']} seconds."
            ),
        }
    )

    # ── Static system knowledge ─────────────────────────────────
    chunks.extend(_static_knowledge())
    return chunks


def _static_knowledge() -> list[dict]:
    return [
        {
            "title": "How face recognition works",
            "text": (
                "AttendX uses the FaceNet-128 architecture (face-api.js, facenet128-resnet). "
                "Faces are detected and embedded IN THE BROWSER (WebGL) — raw images never "
                "leave the device. The 128-d embedding is matched server-side against "
                "enrolled templates using cosine similarity on L2-normalized vectors. "
                "The default threshold is 0.82, equivalent to face-api.js' standard "
                "euclidean distance of 0.60. Faces below the threshold are NEVER "
                "force-matched — they land in the review queue as UNKNOWN."
            ),
        },
        {
            "title": "Liveness verification",
            "text": (
                "Liveness runs as a motion-based heuristic over consecutive frames on the "
                "client. A face must pass the liveness gate (default min score 0.35) before "
                "attendance is recorded, defeating photo/replay attacks. Failed liveness "
                "attempts are logged as recognition events, never retried silently."
            ),
        },
        {
            "title": "Privacy & data handling",
            "text": (
                "Only numeric 128-d embeddings are stored (no raw biometric images). "
                "Recognition snapshots are optional and can be disabled. Students see only "
                "their own attendance (enforced server-side in SQL). RTSP camera credentials "
                "are scrubbed from every API response. Every sensitive action is written to "
                "the tamper-evident audit trail with actor, role, IP and timestamp."
            ),
        },
        {
            "title": "Attendance rules",
            "text": (
                "Attendance is recorded when: identity is matched above threshold AND "
                "liveness passed AND the student is active AND no attendance exists for "
                "that student on that date (unique constraint) AND the per-student "
                "cooldown has elapsed. Recognition after the configured cutoff time "
                "marks the student LATE. Manual marking is always available as a "
                "non-biometric fallback and requires a written reason; every correction "
                "is attributed in the audit log."
            ),
        },
        {
            "title": "Roles and portals",
            "text": (
                "Six roles: SUPER_ADMIN, INSTITUTION_ADMIN, HOD, FACULTY, STUDENT, AUDITOR. "
                "The Admin portal accepts SUPER_ADMIN/INSTITUTION_ADMIN/HOD/AUDITOR; the "
                "User portal accepts FACULTY/STUDENT. RBAC is enforced server-side on "
                "every route; students are scoped to their own records."
            ),
        },
    ]


# ── Vector index (rebuilt on TTL) ───────────────────────────────


class RagIndex:
    TTL_SECONDS = 60.0

    def __init__(self):
        self._chunks: list[dict] = []
        self._matrix: np.ndarray | None = None
        self._vectorizer: TfidfVectorizer | None = None
        self._built_at: float = 0.0

    def rebuild(self, db: Session) -> None:
        self._chunks = build_corpus(db)
        texts = [f"{c['title']}. {c['text']}" for c in self._chunks]
        if texts:
            self._vectorizer = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True)
            self._matrix = self._vectorizer.fit_transform(texts)
        else:
            self._vectorizer, self._matrix = None, None
        self._built_at = time.time()

    def retrieve(self, db: Session, query: str, k: int = 5) -> list[dict]:
        if self._vectorizer is None or time.time() - self._built_at > self.TTL_SECONDS:
            self.rebuild(db)
        if self._matrix is None or not query.strip():
            return self._chunks[:k]
        q = self._vectorizer.transform([query])
        sims = (self._matrix @ q.T).toarray().ravel()
        order = np.argsort(-sims)[:k]
        return [
            {"title": self._chunks[i]["title"], "text": self._chunks[i]["text"], "score": round(float(sims[i]), 4)}
            for i in order
            if sims[i] > 0.01
        ] or self._chunks[:2]


index = RagIndex()
