# ═══════════════════════════════════════════════════════════════
# AttendX AI — tamper-evident audit trail writer
# Audit failures must never break the primary operation.
# ═══════════════════════════════════════════════════════════════
import json
from typing import Any

from sqlalchemy.orm import Session

from ..db.models import AuditLog

AUDIT_ACTIONS = {
    "LOGIN": "LOGIN",
    "LOGIN_FAILED": "LOGIN_FAILED",
    "LOGOUT": "LOGOUT",
    "STUDENT_CREATED": "STUDENT_CREATED",
    "STUDENT_UPDATED": "STUDENT_UPDATED",
    "STUDENT_DEACTIVATED": "STUDENT_DEACTIVATED",
    "STUDENT_DELETED": "STUDENT_DELETED",
    "FACE_ENROLLED": "FACE_ENROLLED",
    "FACE_REENROLLED": "FACE_REENROLLED",
    "ATTENDANCE_CREATED": "ATTENDANCE_CREATED",
    "ATTENDANCE_MANUAL": "ATTENDANCE_MANUAL",
    "ATTENDANCE_CORRECTED": "ATTENDANCE_CORRECTED",
    "ATTENDANCE_DELETED": "ATTENDANCE_DELETED",
    "CAMERA_ADDED": "CAMERA_ADDED",
    "CAMERA_UPDATED": "CAMERA_UPDATED",
    "CAMERA_REMOVED": "CAMERA_REMOVED",
    "SESSION_STARTED": "SESSION_STARTED",
    "SESSION_CLOSED": "SESSION_CLOSED",
    "SETTINGS_UPDATED": "SETTINGS_UPDATED",
    "DEMO_DATA_GENERATED": "DEMO_DATA_GENERATED",
    "AI_MODEL_TRAINED": "AI_MODEL_TRAINED",
}


class AuditInput:
    def __init__(
        self,
        actor_name: str,
        action: str,
        resource: str,
        user_id: str | None = None,
        actor_role: str | None = None,
        resource_id: str | None = None,
        detail: str | None = None,
        metadata: dict[str, Any] | None = None,
    ):
        self.user_id = user_id
        self.actor_name = actor_name
        self.actor_role = actor_role
        self.action = action
        self.resource = resource
        self.resource_id = resource_id
        self.detail = detail
        self.metadata = metadata


def write_audit(db: Session, inp: AuditInput) -> None:
    try:
        db.add(
            AuditLog(
                user_id=inp.user_id,
                actor_name=inp.actor_name,
                actor_role=inp.actor_role,
                action=inp.action,
                resource=inp.resource,
                resource_id=inp.resource_id,
                detail=inp.detail,
                metadata=json.dumps(inp.metadata) if inp.metadata is not None else None,
            )
        )
        db.commit()
    except Exception as err:  # noqa: BLE001 — audit must never break the request
        print(f"[AttendX AI] Audit log write failed: {err}")
        db.rollback()
