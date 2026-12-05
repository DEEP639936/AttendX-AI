# ═══════════════════════════════════════════════════════════════
# AttendX AI — passwords & JWT (HS256, httpOnly cookie `attendx_token`)
# Hashes and tokens are wire-compatible with the original TypeScript
# implementation (bcrypt $2b$, jose-issued claims).
# ═══════════════════════════════════════════════════════════════
from datetime import datetime, timedelta, timezone
from typing import Any

import bcrypt
import jwt
from pydantic import BaseModel

from .config import get_settings
from .envelope import HttpError

AUTH_COOKIE = "attendx_token"
ALG = "HS256"
ISSUER = "attendx-ai"


def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode("utf-8"), bcrypt.gensalt(rounds=10)).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


class JwtPayload(BaseModel):
    sub: str
    username: str
    role: str
    name: str


def sign_token(payload: JwtPayload) -> tuple[str, datetime]:
    settings = get_settings()
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=settings.jwt_expiration_minutes)
    claims = {
        "sub": payload.sub,
        "username": payload.username,
        "role": payload.role,
        "name": payload.name,
        "iss": ISSUER,
        "iat": datetime.now(timezone.utc),
        "exp": expires_at,
    }
    token = jwt.encode(claims, settings.jwt_secret, algorithm=ALG)
    return token, expires_at


def verify_token(token: str) -> JwtPayload:
    settings = get_settings()
    try:
        claims: dict[str, Any] = jwt.decode(
            token, settings.jwt_secret, algorithms=[ALG], issuer=ISSUER
        )
        return JwtPayload(
            sub=str(claims["sub"]),
            username=str(claims.get("username", "")),
            role=str(claims.get("role", "")),
            name=str(claims.get("name", "")),
        )
    except Exception:
        raise HttpError(401, "TOKEN_INVALID", "Session token is invalid or expired.")
