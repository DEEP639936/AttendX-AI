# ═══════════════════════════════════════════════════════════════
# /api/v1/auth — login · logout · me
# Port of the TypeScript auth routes (same envelope, same cookie).
# Sync endpoints run in FastAPI's threadpool (no event-loop blocking).
# ═══════════════════════════════════════════════════════════════
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..core.audit import AUDIT_ACTIONS, AuditInput, write_audit
from ..core.deps import ADMIN_PORTAL_ROLES, USER_PORTAL_ROLES, AuthContext, get_auth, get_db
from ..core.envelope import client_ip, fail, iso, ok, rate_limit, utcnow
from ..core.security import AUTH_COOKIE, JwtPayload, sign_token, verify_password
from ..db.models import User
from ..services.bootstrap_service import ensure_bootstrap

router = APIRouter(prefix="/auth", tags=["auth"])


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=255)
    password: str = Field(min_length=1, max_length=1024)
    portal: Optional[Literal["ADMIN", "USER"]] = None


def _to_auth_user(u: User) -> dict:
    return {
        "id": u.id,
        "username": u.username,
        "email": u.email,
        "name": u.name,
        "role": u.role,
        "lastLoginAt": iso(u.last_login_at),
    }


def _cookie_params(request: Request, max_age: int) -> dict:
    secure = request.headers.get("x-forwarded-proto") == "https"
    return {
        "httponly": True,
        "samesite": "lax",
        "secure": secure,
        "path": "/",
        "max_age": max(1, max_age),
    }


@router.post("/login")
def login(request: Request, body: LoginRequest, db: Session = Depends(get_db)):
    # Bootstrap default admin + settings on first call (idempotent).
    ensure_bootstrap(db)

    # Brute-force protection: 10 attempts / minute / IP.
    rate_limit(f"login:{client_ip(request)}", 10, 60_000)

    identifier_raw = body.username.strip()
    identifier = identifier_raw.lower()

    # Fast path: exact username/email match.
    user = (
        db.query(User)
        .filter((User.username == identifier_raw) | (User.email == identifier_raw))
        .first()
    )
    # Case-insensitive fallback scan (small admin table).
    if user is None:
        for candidate in db.query(User).all():
            if candidate.username.lower() == identifier or candidate.email.lower() == identifier:
                user = candidate
                break

    # Uniform failure — never reveal whether the account exists.
    password_ok = verify_password(body.password, user.password_hash) if user else False

    # Portal separation: ADMIN portal → admin-side roles; USER portal →
    # FACULTY / STUDENT accounts.
    portal_allowed = (
        body.portal is None
        or (body.portal == "ADMIN" and user is not None and user.role in ADMIN_PORTAL_ROLES)
        or (body.portal == "USER" and user is not None and user.role in USER_PORTAL_ROLES)
    )

    if user is None or not user.is_active or not password_ok or not portal_allowed:
        write_audit(
            db,
            AuditInput(
                actor_name=user.name if user else identifier_raw,
                action=AUDIT_ACTIONS["LOGIN_FAILED"],
                resource="auth",
                user_id=user.id if user else None,
                actor_role=user.role if user else None,
                detail=(
                    f"Failed login attempt for '{identifier_raw}'"
                    + (
                        f" ({user.role} account is not allowed on the {body.portal} portal)"
                        if (user and not portal_allowed)
                        else ""
                    )
                ),
                metadata={"ip": client_ip(request), "portal": body.portal},
            ),
        )
        if user is not None and password_ok and not portal_allowed:
            label = "Admin" if body.portal == "ADMIN" else "User"
            return fail(401, "INVALID_CREDENTIALS", f"This account cannot sign in through the {label} portal.")
        return fail(401, "INVALID_CREDENTIALS", "Invalid username or password.")

    token, expires_at = sign_token(
        JwtPayload(sub=user.id, username=user.username, role=user.role, name=user.name)
    )

    user.last_login_at = utcnow()
    db.commit()
    db.refresh(user)

    write_audit(
        db,
        AuditInput(
            actor_name=user.name,
            action=AUDIT_ACTIONS["LOGIN"],
            resource="auth",
            user_id=user.id,
            actor_role=user.role,
            resource_id=user.id,
            metadata={"ip": client_ip(request)},
        ),
    )

    max_age = int((expires_at - utcnow()).total_seconds())
    response = ok({"token": token, "user": _to_auth_user(user), "expiresAt": iso(expires_at)})
    response.set_cookie(AUTH_COOKIE, token, **_cookie_params(request, max_age))
    return response


@router.post("/logout")
def logout(request: Request, auth: AuthContext = Depends(get_auth), db: Session = Depends(get_db)):
    write_audit(
        db,
        AuditInput(
            actor_name=auth.name,
            action=AUDIT_ACTIONS["LOGOUT"],
            resource="auth",
            user_id=auth.id,
            actor_role=auth.role,
            resource_id=auth.id,
        ),
    )
    response = ok({"loggedOut": True})
    response.set_cookie(AUTH_COOKIE, "", **_cookie_params(request, 0) | {"max_age": 0})
    return response


@router.get("/me")
def me(auth: AuthContext = Depends(get_auth), db: Session = Depends(get_db)):
    user = db.get(User, auth.id)
    if user is None or not user.is_active:
        from ..core.envelope import HttpError

        raise HttpError(401, "ACCOUNT_DISABLED", "Account is disabled or no longer exists.")
    return ok(_to_auth_user(user))
