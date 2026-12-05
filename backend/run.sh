#!/usr/bin/env bash
# AttendX AI — start the Python backend (FastAPI + uvicorn) on :8000
#   bash run.sh            # foreground
#   nohup bash run.sh &    # background (logs to backend.log)
set -euo pipefail
cd "$(dirname "$0")"

PY=python3
if [ ! -d .venv ]; then
  echo "▶ Creating virtual environment (.venv) ..."
  "$PY" -m venv .venv
  .venv/bin/pip install --quiet --upgrade pip
  .venv/bin/pip install --quiet -r requirements.txt
  PY=.venv/bin/python3
else
  PY=.venv/bin/python3
fi

echo "▶ Starting AttendX backend on http://0.0.0.0:8000 ..."

# Expose the sibling ml/ package (Machine Learning · DL · RAG · LLM · NLP).
# backend/app/__init__.py also bootstraps this path programmatically, so
# both lines together make `import ml.xxx` bullet-proof.
export PYTHONPATH="$(pwd)/..:${PYTHONPATH:-}"

exec "$PY" -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --log-level warning "$@"
