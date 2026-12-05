# ═══════════════════════════════════════════════════════════════
# /api/v1/recognition — process (match pipeline) · events feed
# The heavy embedding math runs on numpy server-side; the deep
# detection/embedding nets run client-side (face-api.js / WebGL).
# ═══════════════════════════════════════════════════════════════
from typing import Optional

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..core.deps import AuthContext, get_db, require_staff
from ..core.envelope import HttpError, client_ip, get_int_query, get_query, iso, ok, rate_limit
from ..db.models import Camera, RecognitionEvent, Student
from ..services.recognition_service import process_observations

router = APIRouter(tags=["recognition"])

VALID_OUTCOMES = (
    "RECOGNIZED",
    "UNKNOWN",
    "LIVENESS_FAILED",
    "DUPLICATE_BLOCKED",
    "NO_FACE",
    "INVALID_QUALITY",
    "ERROR",
)


def _plausible(emb: list[float]) -> bool:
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
    return (total_sq / 128 - mean * mean) > 1e-8


class FaceObservation(BaseModel):
    embedding: list[float]
    qualityScore: float = Field(ge=0, le=1)
    livenessScore: Optional[float] = Field(default=None, ge=0, le=1)
    snapshot: Optional[str] = Field(default=None, max_length=200_000)


class RecognitionRequest(BaseModel):
    faces: list[FaceObservation] = Field(max_length=12)
    cameraId: Optional[str] = None
    sessionId: Optional[str] = None

    @field_validator("faces")
    @classmethod
    def faces_plausible(cls, v: list[FaceObservation]) -> list[FaceObservation]:
        for f in v:
            if not _plausible(f.embedding):
                raise ValueError("Embedding failed biometric plausibility validation")
        return v


@router.post("/recognition/process")
def process(
    body: RecognitionRequest,
    request: Request,
    auth: AuthContext = Depends(require_staff),
    db: Session = Depends(get_db),
):
    rate_limit("recog:" + client_ip(request), 240, 60_000)

    if len(body.faces) == 0:
        raise HttpError(400, "NO_FACES", "No face observations were provided.")

    results, latency_ms = process_observations(
        db,
        [f.model_dump() for f in body.faces],
        camera_id=body.cameraId,
        session_id=body.sessionId,
    )

    # Fire-and-forget camera heartbeat: mark lastActiveAt, keep CONFIGURED.
    if body.cameraId:
        try:
            camera = db.get(Camera, body.cameraId)
            if camera is not None:
                from ..core.envelope import utcnow

                camera.last_active_at = utcnow()
                camera.status = "CONFIGURED"
                db.commit()
        except Exception:
            db.rollback()  # heartbeat is best-effort — never fail recognition

    return ok(
        {
            "results": results,
            "faceCount": len(body.faces),
            "processedAt": iso(__import__("datetime").datetime.now(__import__("datetime").timezone.utc).replace(microsecond=0)).replace(".000Z", "Z"),
            "latencyMs": latency_ms,
        }
    )


@router.get("/recognition/events")
def events(
    request: Request,
    auth: AuthContext = Depends(require_staff),
    db: Session = Depends(get_db),
):
    limit = min(200, max(1, get_int_query(request, "limit", 50)))
    outcome = get_query(request, "outcome")
    student_id = get_query(request, "studentId")
    session_id = get_query(request, "sessionId")

    query = db.query(RecognitionEvent)
    if outcome is not None:
        if outcome not in VALID_OUTCOMES:
            raise HttpError(
                400, "INVALID_OUTCOME", f"outcome must be one of: {', '.join(VALID_OUTCOMES)}."
            )
        query = query.filter(RecognitionEvent.outcome == outcome)
    if student_id is not None:
        # Accept either the DB id or the human-readable student code.
        query = query.join(Student, RecognitionEvent.student_id == Student.id, isouter=True).filter(
            or_(
                RecognitionEvent.student_id == student_id,
                Student.student_id == student_id,
            )
        )
    if session_id is not None:
        query = query.filter(RecognitionEvent.session_id == session_id)

    rows = (
        query.with_entities(
            RecognitionEvent.id,
            RecognitionEvent.outcome,
            RecognitionEvent.similarity,
            RecognitionEvent.face_match_score,
            RecognitionEvent.liveness_status,
            RecognitionEvent.face_count,
            RecognitionEvent.created_at,
            Student.student_id.label("student_code"),
            Student.full_name.label("student_name"),
        )
        .order_by(RecognitionEvent.created_at.desc())
        .limit(limit)
        .all()
    )

    items = []
    for r in rows:
        face_match = r.face_match_score
        if face_match is None and r.similarity is not None:
            face_match = round(r.similarity * 1000) / 10
        items.append(
            {
                "id": r.id,
                "studentId": r.student_code,
                "studentName": r.student_name,
                "outcome": r.outcome,
                "faceMatchScore": face_match,
                "livenessStatus": r.liveness_status,
                "faceCount": r.face_count,
                "createdAt": iso(r.created_at),
            }
        )
    return ok(items)
