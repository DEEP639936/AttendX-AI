# ═══════════════════════════════════════════════════════════════
# AttendX AI — recognition matching engine (Python / numpy port)
#
# Model: facenet128-resnet (face-api.js FaceNet, 128-d embeddings,
#        computed client-side in the browser via WebGL).
# Metric: cosine similarity on L2-normalized embeddings.
# Decision: similarity >= threshold → match, otherwise UNKNOWN.
#   Default threshold 0.82 ≈ face-api.js standard euclidean 0.60
#   (cos = 1 − d²/2 → 1 − 0.36/2 = 0.82).
# Unknown faces are NEVER force-matched to the closest student.
# ═══════════════════════════════════════════════════════════════
import json
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import numpy as np
from sqlalchemy.orm import Session

from ..core.envelope import date_str, utcnow
from ..db.models import Attendance, FaceEmbedding, RecognitionEvent, Student
from .settings_service import get_settings

CACHE_TTL_S = 60.0


@dataclass
class _EmbeddingCache:
    ids: list[str]
    student_ids: list[str]
    matrix: np.ndarray | None  # (N, 128) L2-normalized rows
    loaded_at: float


_cache: _EmbeddingCache | None = None
_lock = threading.Lock()


def invalidate_embedding_cache() -> None:
    global _cache
    with _lock:
        _cache = None


def load_embeddings(db: Session) -> _EmbeddingCache:
    global _cache
    if _cache is not None and time.time() - _cache.loaded_at < CACHE_TTL_S:
        return _cache
    with _lock:
        if _cache is not None and time.time() - _cache.loaded_at < CACHE_TTL_S:
            return _cache
        rows = (
            db.query(FaceEmbedding)
            .filter(FaceEmbedding.is_active.is_(True))
            .with_entities(FaceEmbedding.id, FaceEmbedding.student_id, FaceEmbedding.embedding)
            .all()
        )
        ids: list[str] = []
        student_ids: list[str] = []
        vectors: list[list[float]] = []
        for row in rows:
            try:
                raw = json.loads(row.embedding)
                if not isinstance(raw, list) or len(raw) != 128:
                    continue
                vectors.append([float(v) for v in raw])
                ids.append(row.id)
                student_ids.append(row.student_id)
            except Exception:
                continue  # corrupt row — skip, never fail recognition
        matrix = None
        if vectors:
            mat = np.asarray(vectors, dtype=np.float64)
            norms = np.linalg.norm(mat, axis=1, keepdims=True)
            norms[norms == 0] = 1.0
            matrix = mat / norms
        _cache = _EmbeddingCache(ids=ids, student_ids=student_ids, matrix=matrix, loaded_at=time.time())
        return _cache


@dataclass
class BestMatch:
    student_db_id: str
    similarity: float


def find_best_match(db: Session, embedding: list[float]) -> BestMatch | None:
    cache = load_embeddings(db)
    if cache.matrix is None or not cache.student_ids:
        return None
    q = np.asarray(embedding, dtype=np.float64)
    norm = np.linalg.norm(q)
    if norm == 0:
        return None
    q = q / norm
    sims = cache.matrix @ q  # cosine similarity per enrolled template
    # Per-student maximum similarity across their multiple enrollments.
    per_student: dict[str, float] = {}
    for student_id, sim in zip(cache.student_ids, sims, strict=False):
        if student_id not in per_student or sim > per_student[student_id]:
            per_student[student_id] = float(sim)
    best_id = max(per_student, key=per_student.get)
    return BestMatch(student_db_id=best_id, similarity=per_student[best_id])


# ── Attendance decision ─────────────────────────────────────────


@dataclass
class AttendanceDecision:
    action: str  # RECORDED | ALREADY_MARKED | NOT_RECORDED | BLOCKED_LIVENESS | BLOCKED_UNKNOWN
    message: str
    attendance_id: str | None = None
    status: str | None = None  # PRESENT | LATE


def decide_attendance(
    db: Session,
    settings: dict,
    student_db_id: str,
    similarity: float,
    threshold: float,
    liveness_status: str,
    camera_id: str | None = None,
    session_id: str | None = None,
) -> AttendanceDecision:
    student = db.get(Student, student_db_id)
    if student is None or student.status != "ACTIVE":
        return AttendanceDecision("NOT_RECORDED", "Student is inactive — attendance not recorded.")

    now = datetime.now()
    date = date_str(now)

    # Duplicate prevention (1): one attendance record per student per day.
    existing = (
        db.query(Attendance)
        .filter(Attendance.student_id == student_db_id, Attendance.date == date)
        .first()
    )
    if existing is not None:
        ts = existing.timestamp.replace(tzinfo=timezone.utc).astimezone() if existing.timestamp.tzinfo is None else existing.timestamp
        return AttendanceDecision(
            "ALREADY_MARKED",
            f"Attendance already marked today at {ts.strftime('%H:%M:%S')}.",
            attendance_id=existing.id,
            status=existing.status,
        )

    # Duplicate prevention (2): recognition-event cooldown per student.
    cooldown_start = now - timedelta(seconds=int(settings["attendanceCooldownSeconds"]))
    cooldown_start_utc = cooldown_start.astimezone(timezone.utc)
    recent = (
        db.query(RecognitionEvent)
        .filter(
            RecognitionEvent.student_id == student_db_id,
            RecognitionEvent.outcome == "RECOGNIZED",
            RecognitionEvent.created_at >= cooldown_start_utc,
        )
        .first()
    )
    if recent is not None:
        # Re-check attendance (race with another request) — the per-day
        # unique constraint is the hard backstop.
        race = (
            db.query(Attendance)
            .filter(Attendance.student_id == student_db_id, Attendance.date == date)
            .first()
        )
        if race is not None:
            return AttendanceDecision(
                "ALREADY_MARKED", "Attendance already marked today.", attendance_id=race.id
            )

    # Attendance status: LATE if after configurable cutoff time.
    cut_h, cut_m = (int(x) for x in settings["attendanceCutoffTime"].split(":"))
    cutoff = now.replace(hour=cut_h or 0, minute=cut_m or 0, second=0, microsecond=0)
    status = "LATE" if now > cutoff else "PRESENT"

    attendance = Attendance(
        student_id=student_db_id,
        session_id=session_id,
        date=date,
        timestamp=utcnow(),
        status=status,
        method="FACE_RECOGNITION",
        similarity=similarity,
        confidence=round(similarity * 1000) / 10,
        threshold=threshold,
        camera_id=camera_id,
        verification_status="VERIFIED",
    )
    db.add(attendance)
    db.commit()
    db.refresh(attendance)

    return AttendanceDecision(
        "RECORDED",
        "Attendance recorded (marked LATE)." if status == "LATE" else "Attendance recorded.",
        attendance_id=attendance.id,
        status=status,
    )


def _record_event(
    db: Session,
    *,
    student_id: str | None,
    outcome: str,
    camera_id: str | None,
    session_id: str | None,
    similarity: float | None,
    threshold: float,
    liveness_score: float | None,
    liveness_status: str,
    face_count: int,
    quality_score: float | None,
    snapshot: str | None,
) -> None:
    db.add(
        RecognitionEvent(
            student_id=student_id,
            camera_id=camera_id,
            session_id=session_id,
            outcome=outcome,
            similarity=similarity,
            face_match_score=(round(similarity * 1000) / 10) if similarity is not None else None,
            threshold=threshold,
            liveness_score=liveness_score,
            liveness_status=liveness_status,
            face_count=face_count,
            quality_score=quality_score,
            snapshot=snapshot,
        )
    )
    db.commit()


# ── Full-frame pipeline: validate → liveness → match → attendance ──


def process_observations(
    db: Session,
    faces: list[dict],
    camera_id: str | None = None,
    session_id: str | None = None,
) -> tuple[list[dict], int]:
    started = time.time()
    settings = get_settings(db)
    results: list[dict] = []
    threshold = settings["recognitionThreshold"]

    def make_result(index: int, outcome: str, message: str, **extra) -> dict:
        base = {
            "index": index,
            "outcome": outcome,
            "student": None,
            "similarity": None,
            "faceMatchScore": None,
            "threshold": threshold,
            "livenessStatus": "DISABLED",
            "livenessScore": None,
            "attendanceAction": "NOT_RECORDED",
            "message": message,
        }
        base.update(extra)
        return base

    for i, face in enumerate(faces):
        try:
            # 1. Validate embedding shape & quality
            embedding = face.get("embedding")
            if not isinstance(embedding, list) or len(embedding) != 128:
                results.append(
                    make_result(i, "ERROR", "Invalid face embedding (expected 128 dimensions).")
                )
                continue
            quality = face.get("qualityScore")
            if isinstance(quality, (int, float)) and quality < 0.25:
                results.append(
                    make_result(
                        i, "INVALID_QUALITY", "Face quality too low (blurry, small, or poorly lit).",
                        qualityScore=quality,
                    )
                )
                continue

            # 2. Liveness (heuristic, computed client-side over frames)
            liveness_status = "DISABLED"
            if settings["livenessEnabled"]:
                score = face.get("livenessScore")
                score = score if isinstance(score, (int, float)) else 1
                liveness_status = "PASSED" if score >= settings["livenessMinScore"] else "FAILED"

            # 3. Identity matching (cosine similarity, configurable threshold)
            match = find_best_match(db, embedding)
            matched = match is not None and match.similarity >= threshold

            if not matched:
                # NEVER force-match below threshold → UNKNOWN
                results.append(
                    make_result(
                        i, "UNKNOWN",
                        "Face not recognized — below matching threshold. Attendance NOT recorded.",
                        similarity=match.similarity if match else None,
                        livenessStatus=liveness_status,
                        livenessScore=face.get("livenessScore"),
                        qualityScore=quality,
                    )
                )
                _record_event(
                    db, student_id=None, outcome="UNKNOWN", camera_id=camera_id,
                    session_id=session_id, similarity=match.similarity if match else None,
                    threshold=threshold, liveness_score=face.get("livenessScore"),
                    liveness_status=liveness_status, face_count=len(faces),
                    quality_score=quality, snapshot=face.get("snapshot"),
                )
                continue

            # 4. Liveness gate before attendance
            if liveness_status == "FAILED":
                results.append(
                    make_result(
                        i, "LIVENESS_FAILED",
                        "Liveness check failed — attendance NOT recorded (possible photo/replay).",
                        similarity=match.similarity,
                        faceMatchScore=round(match.similarity * 1000) / 10,
                        livenessStatus=liveness_status,
                        livenessScore=face.get("livenessScore"),
                    )
                )
                _record_event(
                    db, student_id=match.student_db_id, outcome="LIVENESS_FAILED",
                    camera_id=camera_id, session_id=session_id, similarity=match.similarity,
                    threshold=threshold, liveness_score=face.get("livenessScore"),
                    liveness_status=liveness_status, face_count=len(faces),
                    quality_score=quality, snapshot=face.get("snapshot"),
                )
                continue

            # 5. Attendance decision (duplicate prevention + cooldown + cutoff)
            decision = decide_attendance(
                db, settings, match.student_db_id, match.similarity, threshold,
                liveness_status, camera_id=camera_id, session_id=session_id,
            )

            # 6. Record the recognition event
            _record_event(
                db, student_id=match.student_db_id,
                outcome="DUPLICATE_BLOCKED" if decision.action == "ALREADY_MARKED" else "RECOGNIZED",
                camera_id=camera_id, session_id=session_id, similarity=match.similarity,
                threshold=threshold, liveness_score=face.get("livenessScore"),
                liveness_status=liveness_status, face_count=len(faces),
                quality_score=quality, snapshot=face.get("snapshot"),
            )

            student = db.get(Student, match.student_db_id)
            results.append({
                "index": i,
                "outcome": "RECOGNIZED",
                "student": (
                    {
                        "id": student.id,
                        "studentId": student.student_id,
                        "fullName": student.full_name,
                        "department": student.department,
                        "course": student.course,
                        "year": student.year,
                        "profileImage": student.profile_image,
                    }
                    if student
                    else None
                ),
                "similarity": match.similarity,
                "faceMatchScore": round(match.similarity * 1000) / 10,
                "threshold": threshold,
                "livenessStatus": liveness_status,
                "livenessScore": face.get("livenessScore"),
                "attendanceAction": decision.action,
                "message": f"{student.full_name if student else 'Student'} — {decision.message}",
            })
        except Exception as err:
            db.rollback()
            print(f"[AttendX AI] Recognition pipeline error (face {i}): {err!r}")
            results.append(make_result(i, "ERROR", "Recognition pipeline error for this face."))

    latency_ms = int((time.time() - started) * 1000)
    return results, latency_ms
