# Setup Guide — AttendX AI

Two runtimes, one repository: **Python 3.11+** (backend + ml) and
**Node.js ≥ 20.9 or Bun ≥ 1.1** (frontend). Everything below works on
Linux, macOS and Windows (PowerShell variant: `setup.ps1`).

---

## 1. One-command setup

```bash
bash setup.sh          # Windows: .\setup.ps1
```

What it does:

1. Installs frontend dependencies (`npm install` in `frontend/`).
2. Creates `backend/.venv` and installs `backend/requirements.txt`.
3. Writes `backend/.env` from `.env.example` (SQLite demo URL by default,
   with the MySQL URL ready to uncomment).
4. Writes `frontend/.env.local` from `.env.example` (optional overrides).
5. Prints the next command (`bash start.sh`).

## 2. Run

```bash
bash start.sh
# backend  → http://127.0.0.1:8000   (Swagger UI: /api/docs)
# frontend → http://localhost:3000
```

On first request the backend bootstraps the default institution and the
demo accounts (below). Tables are created automatically (`create_all`).

| Portal | Username | Password | Role |
| --- | --- | --- | --- |
| Admin | `admin` | `Admin@123` | Institution Admin |
| User | `teacher` | `Teacher@123` | Faculty |
| User | `student` | `Student@123` | Student |

Demo dataset (24 students, 14 days of attendance, cameras, events):
**Settings → Demo data** in the UI, or `POST /api/v1/demo/seed`
(requires `DEMO_MODE=true` in `backend/.env`).

## 3. MySQL (production parity)

The SQLAlchemy models target **MySQL 8 (utf8mb4)**. Either:

**A. Docker (whole stack):**

```bash
docker compose up --build
# → mysql (healthchecked), backend :8000, frontend :3000
```

**B. Existing server:**

```sql
CREATE DATABASE attendx CHARACTER SET utf8mb4;
CREATE USER 'attendx'@'%' IDENTIFIED BY 'attendx';
GRANT ALL ON attendx.* TO 'attendx'@'%';
```

```ini
# backend/.env
DATABASE_URL=mysql+pymysql://attendx:attendx@127.0.0.1:3306/attendx?charset=utf8mb4
JWT_SECRET=<openssl rand -base64 48>
```

If the backend cannot reach MySQL it refuses to start with a clear
message (SQLite is the documented fallback for quick demos).

## 4. Face recognition prerequisites

- The browser engine (face-api.js + model weights) ships in
  `frontend/public/` — no downloads needed.
- Recognition needs **HTTPS or localhost** (camera permission). Behind an
  HTTPS reverse proxy the cookie automatically gains the `secure` flag
  (it reads `x-forwarded-proto`).
- Enroll faces from **Students → face enrollment** (webcam capture) —
  enrollment quality gate rejects low-quality captures.

## 5. LLM provider (AI Assistant)

```ini
# backend/.env
LLM_PROVIDER=ai-gateway    # bundled Next.js bridge (default; zero config)
# LLM_PROVIDER=openai
# OPENAI_BASE_URL=https://api.openai.com/v1
# OPENAI_API_KEY=sk-...
# OPENAI_MODEL=gpt-4o-mini
# LLM_PROVIDER=none        # grounded extractive answers, no external LLM
```

The assistant degrades gracefully: gateway down → OpenAI-compatible →
grounded extractive fallback built from retrieved RAG context.

## 6. Push to GitHub

```bash
cd AttendX
git init && git add .
git commit -m "AttendX AI — Python backend, ML/DL/RAG/LLM/NLP + Next.js frontend"
git branch -M main
git remote add origin https://github.com/<you>/attendx-ai.git
git push -u origin main
```

`.gitignore` already excludes: `.env`, databases (`*.db`), `node_modules`,
`.next`, `.venv`, `__pycache__`, logs. The pre-trained model artifact
(`ml/artifacts/attendance_risk.joblib`) **is** committed intentionally so
clones work offline.

## 7. Production build (no Docker)

```bash
# frontend
cd frontend && npm ci && npm run build && npm start
# backend
cd backend && bash run.sh            # or a process manager + uvicorn
# put nginx/Caddy in front: / → frontend:3000, /api/v1 + /api → backend:8000
#   (or keep the built-in rewrite by setting BACKEND_URL=http://backend:8000)
```

## 8. Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Cannot reach MySQL` at backend boot | Check `DATABASE_URL`, MySQL running; or switch to the SQLite demo URL |
| Login returns 401 on fresh DB | Bootstrap runs on first request — retry once; verify `backend/.env` account vars |
| Camera permission denied | Serve over `localhost` or HTTPS; check browser permissions |
| `ModuleNotFoundError: ml` | Start backend via `run.sh` from `backend/` (repo root must contain both `backend/` and `ml/`) |
| Assistant says it has no data | Run the demo seeder; assistant answers only from live DB context |
| Port 8000 already in use | `kill` the old uvicorn or change `--port` + `BACKEND_URL` |
