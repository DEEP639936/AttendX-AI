# ═══════════════════════════════════════════════════════════════
# AttendX AI — Python backend image (FastAPI + ml/ package)
#
# Build from the repository ROOT (backend/ and ml/ are siblings):
#   docker build -f backend/Dockerfile -t attendx-backend .
#
# docker-compose.yml already wires this up with MySQL.
# ═══════════════════════════════════════════════════════════════
FROM python:3.12-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /srv

# ── dependencies first (cached layer) ───────────────────────────
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

# ── application code: backend/ + the sibling ml/ package ───────
COPY backend/ backend/
COPY ml/ ml/

WORKDIR /srv/backend

# ml/ lives one level up — expose it on sys.path (app/__init__.py
# also bootstraps this at runtime; PYTHONPATH makes it explicit).
ENV PYTHONPATH="/srv:${PYTHONPATH:-}"

EXPOSE 8000

# Idempotent table creation happens at startup (lifespan). Bootstrap
# rows (institution + admin/teacher/student) are created lazily on
# the first request.
CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--log-level", "warning"]
