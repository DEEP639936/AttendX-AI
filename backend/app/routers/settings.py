# ═══════════════════════════════════════════════════════════════
# /api/v1/settings — recognition & system configuration
# GET: admin-portal roles (admins, HOD, AUDITOR) · PUT: ADMIN only
# ═══════════════════════════════════════════════════════════════
from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..core.audit import AUDIT_ACTIONS, AuditInput, write_audit
from ..core.deps import ADMIN_PORTAL_ROLES, AuthContext, get_auth, get_db, require_admin
from ..core.envelope import HttpError, ok
from ..services.settings_service import get_settings, update_settings

router = APIRouter(tags=["settings"])


class SettingsUpdateRequest(BaseModel):
    recognitionThreshold: Optional[float] = Field(default=None, ge=0.5, le=0.95)
    livenessEnabled: Optional[bool] = None
    livenessMinScore: Optional[float] = Field(default=None, ge=0, le=1)
    attendanceCooldownSeconds: Optional[int] = Field(default=None, ge=0, le=86400)
    frameProcessIntervalMs: Optional[int] = Field(default=None, ge=200, le=10_000)
    attendanceCutoffTime: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    demoMode: Optional[bool] = None


@router.get("/settings")
def read_settings(
    auth: AuthContext = Depends(get_auth),
    db: Session = Depends(get_db),
):
    # Admin-portal read surface: SUPER_ADMIN / INSTITUTION_ADMIN / HOD / AUDITOR.
    if auth.role not in ADMIN_PORTAL_ROLES:
        raise HttpError(403, "FORBIDDEN", "You do not have permission to perform this action.")
    return ok(get_settings(db))


@router.put("/settings")
def put_settings(
    body: SettingsUpdateRequest,
    auth: AuthContext = Depends(require_admin),
    db: Session = Depends(get_db),
):
    patch = body.model_dump(exclude_unset=True)
    patch = {k: v for k, v in patch.items() if v is not None}
    if not patch:
        raise HttpError(400, "EMPTY_UPDATE", "No settings fields were provided to update.")

    updated = update_settings(db, patch, auth.name)

    changed_keys = list(patch.keys())
    write_audit(
        db,
        AuditInput(
            actor_name=auth.name,
            action=AUDIT_ACTIONS["SETTINGS_UPDATED"],
            resource="SystemSetting",
            user_id=auth.id,
            actor_role=auth.role,
            detail=f"Updated {len(changed_keys)} setting(s): {', '.join(changed_keys)}",
            metadata={"changedKeys": changed_keys},
        ),
    )
    return ok(updated)
