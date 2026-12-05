# ═══════════════════════════════════════════════════════════════
# AttendX AI — request-scoped dependencies: DB session + RBAC guards
# Mirrors src/lib/auth.ts semantics:
#   require_staff          → SUPER_ADMIN | INSTITUTION_ADMIN | HOD | FACULTY
#   require_staff_or_auditor → staff + AUDITOR (reports/exports)
#   require_admin          → SUPER_ADMIN | INSTITUTION_ADMIN | HOD (writes)
#   ADMIN_PORTAL_ROLES     → staff + AUDITOR (admin-portal read surfaces)
# ═══════════════════════════════════════════════════════════════


from fastapi import Depends, Request
from sqlalchemy.orm import Session

from .envelope import HttpError
from .security import AUTH_COOKIE, JwtPayload, verify_token
from ..db.base import get_db
from ..db.models import User

ADMIN_PORTAL_ROLES = ("SUPER_ADMIN", "INSTITUTION_ADMIN", "HOD", "AUDITOR")
USER_PORTAL_ROLES = ("FACULTY", "STUDENT")
STAFF_ROLES = ("SUPER_ADMIN", "INSTITUTION_ADMIN", "HOD", "FACULTY")
STAFF_OR_AUDITOR_ROLES = (*STAFF_ROLES, "AUDITOR")
ADMIN_WRITE_ROLES = ("SUPER_ADMIN", "INSTITUTION_ADMIN", "HOD")


class AuthContext(JwtPayload):
    """Authenticated request context (extends the JWT payload with the
    database user id)."""

    id: str = ""


def _extract_token(request: Request) -> str | None:
    auth = request.headers.get("authorization")
    if auth and auth.startswith("Bearer "):
        return auth[7:]
    return request.cookies.get(AUTH_COOKIE)


def get_auth(request: Request, db: Session = Depends(get_db)) -> AuthContext:
    token = _extract_token(request)
    if not token:
        raise HttpError(401, "UNAUTHORIZED", "Authentication required.")
    payload = verify_token(token)
    user = db.get(User, payload.sub)
    if user is None or not user.is_active:
        raise HttpError(401, "ACCOUNT_DISABLED", "Account is disabled or no longer exists.")
    return AuthContext(sub=payload.sub, username=payload.username, role=payload.role, name=payload.name, id=payload.sub)


def require_role(request: Request, roles: tuple[str, ...], db: Session = Depends(get_db)) -> AuthContext:
    auth = get_auth(request, db)
    if auth.role not in roles:
        raise HttpError(403, "FORBIDDEN", "You do not have permission to perform this action.")
    return auth


def require_staff(request: Request, db: Session = Depends(get_db)) -> AuthContext:
    return require_role(request, STAFF_ROLES, db)


def require_staff_or_auditor(request: Request, db: Session = Depends(get_db)) -> AuthContext:
    return require_role(request, STAFF_OR_AUDITOR_ROLES, db)


def require_admin(request: Request, db: Session = Depends(get_db)) -> AuthContext:
    return require_role(request, ADMIN_WRITE_ROLES, db)
