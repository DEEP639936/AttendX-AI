#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════
# AttendX AI — one-command setup
#   • frontend/  : npm install
#   • backend/   : Python venv + requirements.txt
#   • ml/        : no install needed (pure Python, numpy/sklearn come
#                  with the backend requirements)
#   • .env files : created from templates (SQLite demo URL by default)
# ═══════════════════════════════════════════════════════════════
set -euo pipefail
cd "$(dirname "$0")"

line() { printf '%s\n' "──────────────────────────────────────────────────────"; }
line
echo " AttendX AI — setup"
line

# ── 0. prerequisites ────────────────────────────────────────────
if ! command -v python3 >/dev/null 2>&1; then
  echo "ERROR: Python 3.11+ is required (https://www.python.org/downloads/)"
  exit 1
fi
PYVERS=$(python3 -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")')
echo "• Python $PYVERS detected"

if ! command -v node >/dev/null 2>&1 && ! command -v bun >/dev/null 2>&1; then
  echo "ERROR: Node.js >= 20.9 (or Bun >= 1.1) is required (https://nodejs.org)"
  exit 1
fi

# ── 1. Python backend + ml package ─────────────────────────────
echo "• Backend: creating venv + installing requirements.txt ..."
(
  cd backend
  if [ ! -d .venv ]; then
    python3 -m venv .venv
  fi
  .venv/bin/pip install --quiet --upgrade pip
  .venv/bin/pip install --quiet -r requirements.txt
  if [ ! -f .env ]; then
    cp .env.example .env
    echo "  → backend/.env created (SQLite demo database; MySQL URL inside)"
  fi
)

# ── 2. Frontend ────────────────────────────────────────────────
echo "• Frontend: installing dependencies ..."
(
  cd frontend
  if [ ! -d node_modules ]; then
    if command -v bun >/dev/null 2>&1; then bun install; else npm install; fi
  fi
  if [ ! -f .env.local ] && [ -f ../.env.example ]; then
    cp ../.env.example .env.local || true
  fi
)

line
echo " Setup complete."
echo "   Next:  bash start.sh        (backend :8000 + frontend :3000)"
echo "   MySQL: docker compose up --build"
echo "   Login: admin / Admin@123  (Admin portal)"
line
