# ═══════════════════════════════════════════════════════════════
# AttendX AI — unified API envelope, errors, rate limiting, helpers
# Mirrors the original TypeScript contract exactly:
#   { "success": true,  "data": ... }
#   { "success": false, "error": { "code", "message", "details"? } }
# ═══════════════════════════════════════════════════════════════
import math
import re
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


class HttpError(Exception):
    def __init__(self, status: int, code: str, message: str, details: Any = None):
        self.status = status
        self.code = code
        self.message = message
        self.details = details
        super().__init__(message)


def ok(data: Any, status: int = 200) -> JSONResponse:
    return JSONResponse({"success": True, "data": data}, status_code=status)


def fail(status: int, code: str, message: str, details: Any = None) -> JSONResponse:
    error: dict[str, Any] = {"code": code, "message": message}
    if details is not None:
        error["details"] = details
    return JSONResponse({"success": False, "error": error}, status_code=status)


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(HttpError)
    async def http_error_handler(_req: Request, exc: HttpError):
        return fail(exc.status, exc.code, exc.message, exc.details)

    @app.exception_handler(RequestValidationError)
    async def validation_handler(_req: Request, exc: RequestValidationError):
        errors = exc.errors()
        # Malformed JSON body → same code as the original TS contract.
        if any(e.get("type") == "json_invalid" for e in errors):
            return fail(400, "INVALID_JSON", "Request body must be valid JSON.")
        # zod-compatible issue shape: { path: "a.b", message: "..." }
        issues = []
        for e in errors:
            loc = [str(p) for p in e.get("loc", []) if p != "body"]
            issues.append({"path": ".".join(loc) or "body", "message": e.get("msg", "Invalid value")})
        return fail(400, "VALIDATION_ERROR", "Invalid request payload.", {"issues": issues})

    @app.exception_handler(Exception)
    async def unhandled_handler(_req: Request, exc: Exception):
        # Never leak stack traces.
        print(f"[AttendX AI] Unhandled API error: {exc!r}")
        return fail(500, "INTERNAL_ERROR", "An unexpected server error occurred.")


def check_payload_size(request: Request, raw: bytes) -> None:
    if len(raw) > 8 * 1024 * 1024:
        raise HttpError(413, "PAYLOAD_TOO_LARGE", "Request body exceeds 8MB limit.")


def parse_json_body(raw: bytes) -> Any:
    import json

    if not raw:
        raise HttpError(400, "INVALID_JSON", "Request body must be valid JSON.")
    try:
        return json.loads(raw)
    except Exception:
        raise HttpError(400, "INVALID_JSON", "Request body must be valid JSON.")


# ── Simple in-memory rate limiter (per key) ─────────────────────
_buckets: dict[str, dict[str, float]] = {}
_lock = threading.Lock()


def rate_limit(key: str, limit: int, window_ms: int) -> None:
    now = time.time() * 1000
    with _lock:
        bucket = _buckets.get(key)
        if bucket is None or now > bucket["resetAt"]:
            _buckets[key] = {"count": 1, "resetAt": now + window_ms}
            return
        bucket["count"] += 1
        if bucket["count"] > limit:
            retry_in = math.ceil((bucket["resetAt"] - now) / 1000)
            raise HttpError(429, "RATE_LIMITED", f"Too many requests. Retry in {retry_in}s.")
        if len(_buckets) > 500:
            for k, b in list(_buckets.items()):
                if now > b["resetAt"]:
                    _buckets.pop(k, None)


def client_ip(request: Request) -> str:
    real_ip = request.headers.get("x-real-ip")
    if real_ip:
        return real_ip
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "local"


# ── Query param helpers ─────────────────────────────────────────
def get_query(request: Request, key: str) -> str | None:
    v = request.query_params.get(key)
    return None if v is None or v == "" else v


def get_int_query(request: Request, key: str, fallback: int) -> int:
    v = get_query(request, key)
    if v is None:
        return fallback
    try:
        return int(v)
    except ValueError:
        return fallback


def get_bool_query(request: Request, key: str) -> bool | None:
    v = get_query(request, key)
    if v is None:
        return None
    return v in ("true", "1")


def get_pagination(request: Request, default_size: int = 10) -> tuple[int, int, int, int]:
    """Returns (page, pageSize, skip, take) — mirrors getPagination()."""
    page = max(1, get_int_query(request, "page", 1))
    page_size = min(100, max(1, get_int_query(request, "pageSize", default_size)))
    return page, page_size, (page - 1) * page_size, page_size


# ── Date helpers ────────────────────────────────────────────────
def date_str(d: datetime) -> str:
    return f"{d.year:04d}-{d.month:02d}-{d.day:02d}"


def today_str() -> str:
    return date_str(datetime.now())


def days_ago_str(n: int) -> str:
    return date_str(datetime.now() - timedelta(days=n))


def is_valid_date_str(s: str) -> bool:
    return bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", s))


def iso(dt: datetime | None) -> str | None:
    """Serialize a datetime as UTC ISO-8601 with milliseconds + 'Z' suffix
    (same shape as JavaScript's toISOString()). Naive values are treated
    as UTC (SQLite round-trips drop tzinfo)."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    dt = dt.astimezone(timezone.utc)
    return dt.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)
