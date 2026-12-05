# ═══════════════════════════════════════════════════════════════
# /api/v1/cameras — camera registry (RTSP credentials scrubbed)
# ═══════════════════════════════════════════════════════════════
from typing import Literal, Optional
from urllib.parse import urlparse, urlunparse

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..core.audit import AUDIT_ACTIONS, AuditInput, write_audit
from ..core.deps import AuthContext, get_db, require_admin, require_staff
from ..core.envelope import HttpError, iso, ok
from ..db.models import Camera

router = APIRouter(tags=["cameras"])


class CameraCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    source: str = Field(min_length=2, max_length=500)
    type: Literal["WEBCAM", "RTSP", "VIDEO"]
    location: Optional[str] = Field(default=None, max_length=120)
    description: Optional[str] = Field(default=None, max_length=500)
    resolution: Optional[str] = Field(default=None, max_length=32)
    fps: Optional[int] = Field(default=None, ge=1, le=120)
    isActive: Optional[bool] = None


def scrub_source(camera_type: str, source: str) -> str:
    """SECURITY: strip RTSP credentials (`//user:pass@` → `//***@`)."""
    if camera_type != "RTSP":
        return source
    try:
        parsed = urlparse(source)
        if parsed.username or parsed.password:
            netloc = "***@" + parsed.hostname + (f":{parsed.port}" if parsed.port else "")
            return urlunparse((parsed.scheme, netloc, parsed.path, parsed.params, parsed.query, parsed.fragment))
        return source
    except Exception:
        import re

        return re.sub(r"//[^@/\s]+@", "//***@", source)


def map_camera(c: Camera) -> dict:
    return {
        "id": c.id,
        "name": c.name,
        "source": scrub_source(c.type, c.source),
        "type": c.type,
        "status": c.status,
        "location": c.location,
        "description": c.description,
        "resolution": c.resolution,
        "fps": c.fps,
        "isActive": c.is_active,
        "lastActiveAt": iso(c.last_active_at),
        "createdAt": iso(c.created_at),
    }


@router.get("/cameras")
def list_cameras(
    auth: AuthContext = Depends(require_staff),
    db: Session = Depends(get_db),
):
    cameras = db.query(Camera).order_by(Camera.created_at.desc()).all()
    return ok([map_camera(c) for c in cameras])


@router.post("/cameras", status_code=201)
def create_camera(
    body: CameraCreateRequest,
    auth: AuthContext = Depends(require_admin),
    db: Session = Depends(get_db),
):
    camera = Camera(
        name=body.name,
        source=body.source,
        type=body.type,
        status="OFFLINE",
        location=body.location or None,
        description=body.description or None,
        resolution=body.resolution or None,
        fps=body.fps,
    )
    db.add(camera)
    db.commit()
    db.refresh(camera)

    write_audit(
        db,
        AuditInput(
            actor_name=auth.name,
            action=AUDIT_ACTIONS["CAMERA_ADDED"],
            resource="Camera",
            user_id=auth.id,
            actor_role=auth.role,
            resource_id=camera.id,
            detail=f'Added {body.type} camera "{body.name}" ({scrub_source(body.type, body.source)})',
        ),
    )
    return ok(map_camera(camera), status=201)


@router.patch("/cameras/{camera_id}")
def update_camera(
    camera_id: str,
    body: CameraCreateRequest,
    auth: AuthContext = Depends(require_admin),
    db: Session = Depends(get_db),
):
    camera = db.get(Camera, camera_id)
    if camera is None:
        raise HttpError(404, "CAMERA_NOT_FOUND", "Camera not found.")

    data = body.model_dump(exclude_unset=True, exclude_none=False)
    changed: list[str] = []
    if "name" in data and data["name"] is not None:
        camera.name = data["name"]
        changed.append("name")
    if "source" in data and data["source"] is not None:
        camera.source = data["source"]
        changed.append("source")
    if "type" in data and data["type"] is not None:
        camera.type = data["type"]
        changed.append("type")
    if "location" in data:
        camera.location = data["location"] or None
        changed.append("location")
    if "description" in data:
        camera.description = data["description"] or None
        changed.append("description")
    if "resolution" in data:
        camera.resolution = data["resolution"] or None
        changed.append("resolution")
    if "fps" in data and data["fps"] is not None:
        camera.fps = data["fps"]
        changed.append("fps")
    if "isActive" in data and data["isActive"] is not None:
        camera.is_active = data["isActive"]
        changed.append("isActive")

    db.commit()
    db.refresh(camera)

    write_audit(
        db,
        AuditInput(
            actor_name=auth.name,
            action=AUDIT_ACTIONS["CAMERA_UPDATED"],
            resource="Camera",
            user_id=auth.id,
            actor_role=auth.role,
            resource_id=camera.id,
            detail=f'Updated camera "{camera.name}" (fields: {", ".join(changed)})',
            metadata={"changed": changed},
        ),
    )
    return ok(map_camera(camera))


@router.delete("/cameras/{camera_id}")
def delete_camera(
    camera_id: str,
    auth: AuthContext = Depends(require_admin),
    db: Session = Depends(get_db),
):
    camera = db.get(Camera, camera_id)
    if camera is None:
        raise HttpError(404, "CAMERA_NOT_FOUND", "Camera not found.")

    name, cam_type = camera.name, camera.type
    db.delete(camera)
    db.commit()

    write_audit(
        db,
        AuditInput(
            actor_name=auth.name,
            action=AUDIT_ACTIONS["CAMERA_REMOVED"],
            resource="Camera",
            user_id=auth.id,
            actor_role=auth.role,
            resource_id=camera_id,
            detail=f'Removed camera "{name}" ({cam_type})',
        ),
    )
    return ok({"deleted": True})
