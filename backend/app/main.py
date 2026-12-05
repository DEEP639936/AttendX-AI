# ═══════════════════════════════════════════════════════════════
# AttendX AI — FastAPI application entry point
#
#   backend/run.sh   →  uvicorn app.main:app --port 8000
#
# Every route lives under /api/v1 and speaks the original JSON
# envelope { success, data | error }. In frontends the Next.js dev
# server proxies /api/v1/* here (see next.config.ts → rewrites).
# ═══════════════════════════════════════════════════════════════
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .core.config import get_settings
from .core.envelope import fail, register_error_handlers
from .db.base import create_all
from .routers import (
    analytics,
    assistant,
    attendance,
    audit_logs,
    auth,
    cameras,
    demo,
    ml,
    recognition,
    reports,
    sessions,
    settings,
    students,
    system,
)

MAX_BODY_BYTES = 8 * 1024 * 1024  # mirrors the original 8MB payload cap


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Create tables (idempotent). Row-level bootstrap runs lazily on
    # first request (mirrors the original TS behaviour).
    try:
        create_all()
    except Exception as err:
        cfg = get_settings()
        if cfg.database_url.startswith("mysql"):
            raise RuntimeError(
                "Cannot reach MySQL. Check DATABASE_URL in backend/.env and that the "
                "server is running (docker compose up -d mysql), or switch to a "
                "zero-setup demo with DATABASE_URL=sqlite:///./db/attendx.db"
            ) from err
        raise
    yield


app = FastAPI(
    title="AttendX AI — Backend API",
    description=(
        "Python backend for the AttendX smart-attendance platform: "
        "FastAPI + SQLAlchemy (MySQL) + numpy/scikit-learn ML, "
        "TF-IDF NLP and RAG over live institutional data."
    ),
    version=get_settings().version,
    lifespan=lifespan,
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    redoc_url=None,
)

register_error_handlers(app)

# Same-origin deployments don't need CORS; allow local tooling origins
# explicitly rather than a wildcard (credentials are cookie-based).
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def payload_size_guard(request: Request, call_next):
    content_length = request.headers.get("content-length")
    if content_length and content_length.isdigit() and int(content_length) > MAX_BODY_BYTES:
        return JSONResponse(
            {"success": False, "error": {"code": "PAYLOAD_TOO_LARGE", "message": "Request body exceeds 8MB limit."}},
            status_code=413,
        )
    return await call_next(request)


API = "/api/v1"
app.include_router(auth.router, prefix=API)
app.include_router(students.router, prefix=API)
app.include_router(attendance.router, prefix=API)
app.include_router(recognition.router, prefix=API)
app.include_router(sessions.router, prefix=API)
app.include_router(analytics.router, prefix=API)
app.include_router(reports.router, prefix=API)
app.include_router(cameras.router, prefix=API)
app.include_router(settings.router, prefix=API)
app.include_router(audit_logs.router, prefix=API)
app.include_router(demo.router, prefix=API)
app.include_router(system.router, prefix=API)
app.include_router(ml.router, prefix=API)
app.include_router(assistant.router, prefix=API)


@app.get("/api")
async def api_root():
    return JSONResponse({"message": "AttendX AI backend — see /api/docs for the OpenAPI reference."})
