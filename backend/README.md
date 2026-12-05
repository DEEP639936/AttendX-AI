# Backend — Python (FastAPI + SQLAlchemy + MySQL)

The complete AttendX backend, rewritten in Python. Every route speaks the
same JSON envelope `{ success, data | error }` the frontend expects, guards
the same RBAC role sets, and issues wire-compatible JWTs (PyJWT HS256,
httpOnly cookie `attendx_token`).

## Layout

```
app/
├── main.py                  # FastAPI app: routers, lifespan, docs at /api/docs
├── core/
│   ├── config.py            # env settings (pydantic-settings; MySQL default)
│   ├── security.py          # bcrypt (cost 10) + JWT sign/verify (PyJWT)
│   ├── deps.py              # RBAC guards: require_staff / _admin / _staff_or_auditor
│   ├── envelope.py          # ok/fail helpers, error handlers, rate limiter, dates
│   ├── audit.py             # audit actions + writer (never breaks the request)
│   └── serialize.py         # Prisma-contract DTO mappers (never leaks vectors)
├── db/
│   ├── base.py              # engine (MySQL primary / SQLite demo) + session
│   └── models.py            # 11 SQLAlchemy models (portable schema)
├── routers/                 # auth · students · attendance · recognition ·
│                            # sessions · analytics · reports · cameras ·
│                            # settings · audit_logs · demo · system ·
│                            # ml · assistant
├── services/
│   ├── recognition_service.py   # NumPy matching pipeline + attendance rules
│   ├── bootstrap_service.py     # idempotent tenant + demo accounts
│   ├── settings_service.py      # SystemSetting store (same keys as before)
│   └── demo_seed_service.py     # demo students + attendance generator

#  ML · DL · RAG · LLM · NLP live in the sibling top-level ml/ package
#  (see ../ml/README.md) — imported here via the repo root on sys.path:
#
#  ml/risk_model.py   # DL : MLP neural net — attendance risk scoring
#  ml/nlp.py          # NLP: TF-IDF intent classifier + slot extraction
#  ml/rag.py          # RAG: live-DB corpus + TF-IDF retrieval index
#  ml/llm/client.py   # LLM: providers — ai-gateway | openai | none
#  ml/artifacts/      # persisted model artefacts (attendance_risk.joblib)
```

## Running

```bash
bash run.sh                 # creates .venv, installs deps, uvicorn :8000
# or manually:
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env        # choose MySQL or SQLite (see .env.example)
.venv/bin/python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Interactive API reference: **`/api/docs`** (Swagger UI).
Note: `ml/` (the sibling AI package) is exposed automatically —
`app/__init__.py` adds the repository root to `sys.path` and `run.sh`
also exports `PYTHONPATH`.

## Database

Primary target is **MySQL 8** (`mysql+pymysql://…?charset=utf8mb4`). The
schema is deliberately portable (no provider-specific types, JSON in TEXT
columns, `MEDIUMTEXT` variants only where data-URLs require them) so the same
models run on SQLite for instant demos:

```ini
DATABASE_URL=mysql+pymysql://attendx:attendx@127.0.0.1:3306/attendx?charset=utf8mb4
DATABASE_URL=sqlite:///./db/attendx.db     # quick demo alternative
```

Tables are created idempotently on boot; rows are never dropped by the app
(no destructive `db:push` semantics). Bootstrap creates the default
institution and admin/teacher/student accounts on first request.

## The AI layer

| Endpoint | What it does |
| --- | --- |
| `GET /api/v1/ml/risk-scores` | Scores every active student with the neural risk model over a 30-day window (probability + band + engineered features) |
| `POST /api/v1/ml/risk/retrain` | Retrains the MLP on observed outcomes (admin; audited) |
| `POST /api/v1/assistant/chat` | NLP → RAG → LLM pipeline; returns answer, sources, intent metadata |
| `GET /api/v1/assistant/capabilities` | Live description of the NLP/RAG/LLM/ML stack |

LLM providers (configurable via `LLM_PROVIDER` in `backend/.env`):

- `ai-gateway` — the bundled bridge at `POST /api/ai/chat` on the Next.js
  server (uses z-ai-web-dev-sdk; default).
- `openai` — any OpenAI-compatible endpoint (`OPENAI_BASE_URL`,
  `OPENAI_API_KEY`, `OPENAI_MODEL`).
- `none` — grounded extractive answers composed purely from retrieved RAG
  context (no external LLM, still never invented).

The trained risk model persists to `../ml/artifacts/attendance_risk.joblib`;
delete it to re-bootstrap from the synthetic cohort.
