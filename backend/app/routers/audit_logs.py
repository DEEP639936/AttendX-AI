# ═══════════════════════════════════════════════════════════════
# /api/v1/audit-logs — immutable security trail (admin-portal read)
# ═══════════════════════════════════════════════════════════════
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Request
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..core.deps import ADMIN_PORTAL_ROLES, AuthContext, get_auth, get_db
from ..core.envelope import HttpError, get_pagination, get_query, iso, ok
from ..core.serialize import paginated
from ..db.models import AuditLog

router = APIRouter(tags=["audit-logs"])


def _role_guard(auth: AuthContext = Depends(get_auth)) -> AuthContext:
    if auth.role not in ADMIN_PORTAL_ROLES:
        raise HttpError(403, "FORBIDDEN", "You do not have permission to perform this action.")
    return auth


@router.get("/audit-logs")
def list_audit_logs(
    request: Request,
    auth: AuthContext = Depends(_role_guard),
    db: Session = Depends(get_db),
):
    page, page_size, skip, take = get_pagination(request, 20)
    action = get_query(request, "action")
    search = get_query(request, "search")
    from_d = get_query(request, "from")
    to_d = get_query(request, "to")

    query = db.query(AuditLog)
    if action is not None:
        query = query.filter(AuditLog.action == action)
    if search is not None:
        like = f"%{search}%"
        query = query.filter(or_(AuditLog.actor_name.ilike(like), AuditLog.resource.ilike(like)))
    if from_d is not None or to_d is not None:
        if from_d is not None:
            try:
                start = datetime.fromisoformat(f"{from_d}T00:00:00").replace(tzinfo=timezone.utc)
            except ValueError:
                raise HttpError(400, "INVALID_DATE", "from must be a valid YYYY-MM-DD date.")
            query = query.filter(AuditLog.created_at >= start)
        if to_d is not None:
            try:
                end = datetime.fromisoformat(f"{to_d}T23:59:59.999").replace(tzinfo=timezone.utc)
            except ValueError:
                raise HttpError(400, "INVALID_DATE", "to must be a valid YYYY-MM-DD date.")
            query = query.filter(AuditLog.created_at <= end + timedelta(milliseconds=1))

    total = query.count()
    rows = query.order_by(AuditLog.created_at.desc()).offset(skip).limit(take).all()

    items = [
        {
            "id": r.id,
            "actorName": r.actor_name,
            "actorRole": r.actor_role,
            "action": r.action,
            "resource": r.resource,
            "resourceId": r.resource_id,
            "detail": r.detail,
            "createdAt": iso(r.created_at),
        }
        for r in rows
    ]
    return ok(paginated(items, total, page, page_size))
