#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════
# AttendX AI — run backend (:8000) + frontend (:3000) together.
# Ctrl+C stops both.
# ═══════════════════════════════════════════════════════════════
set -euo pipefail
cd "$(dirname "$0")"

PY="backend/.venv/bin/python3"
[ -x "$PY" ] || PY="python3"

cleanup() {
  # stop the whole process group (backend + frontend)
  kill 0 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "▶ AttendX AI starting"
echo "   backend  → http://127.0.0.1:8000   (Swagger UI: /api/docs)"
echo "   frontend → http://localhost:3000"
echo "   login    → admin / Admin@123 (Admin portal)"
echo

# The backend reads backend/.env; a stray DATABASE_URL inherited from
# the shell would override it, so strip it here (delete this line if
# you intentionally configure the database via process env).
echo "▶ starting backend ..."
(
  cd backend
  env -u DATABASE_URL "$PY" -m uvicorn app.main:app --host 0.0.0.0 --port 8000
) &

echo "▶ starting frontend ..."
(
  cd frontend
  if command -v bun >/dev/null 2>&1 && [ -f ../bun.lock ]; then bun run dev
  else npm run dev; fi
) &

wait
