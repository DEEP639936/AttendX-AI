# Project Structure — AttendX AI

A four-zone monorepo: **frontend** (Next.js 16), **backend** (Python
FastAPI), **ml** (Machine Learning / DL / RAG / LLM / NLP package) and
**api** (contract artifacts). Every zone is independently browsable, and
each has its own README.

```
AttendX/
│
├── frontend/                        FRONTEND — Next.js 16 + React 19 + TS 5
│   ├── src/app/page.tsx             Single entry: state machine landing → login → portal
│   ├── src/app/layout.tsx           Root layout (fonts, theme provider, toaster)
│   ├── src/app/api/ai/chat/         LLM bridge (Node-only z-ai SDK → Python backend)
│   ├── src/app/api/healthz/         Frontend health probe
│   ├── src/components/attendx/      Feature views (dashboard, students, live
│   │   │                            attendance, analytics, reports, cameras,
│   │   │                            audit, settings, assistant) + landing/login
│   │   └── ui/                      shadcn/ui primitives (New York style)
│   ├── src/lib/face/                Browser face engine: detect → 68 landmarks
│   │                                → FaceNet-128 embedding → liveness loop
│   ├── src/lib/api-client.ts        Typed fetch wrapper (envelope unwrapping)
│   ├── src/store/auth-store.ts      Zustand auth state
│   ├── src/types/index.ts           Shared API contract types
│   ├── public/models/               face-api.js weight files (TinyFaceDetector,
│   │                                68-point landmarks, FaceNet-128)
│   ├── public/vendor/face-api.js    IIFE bundle loaded by the browser engine
│   ├── public/landing/              Real product screenshots (landing page)
│   ├── Dockerfile                   Production image (node:20 multi-stage)
│   └── package.json · next.config.ts · tsconfig.json · tailwind.config.ts
│       postcss.config.mjs · components.json · eslint.config.mjs
│
├── backend/                         BACKEND — 100% Python (FastAPI)
│   ├── app/main.py                  App factory: 14 routers under /api/v1,
│   │                                lifespan (create_all), CORS, 8MB guard
│   ├── app/core/config.py           pydantic-settings (MySQL primary URL)
│   ├── app/core/security.py         bcrypt (cost 10) + JWT HS256 (PyJWT)
│   ├── app/core/deps.py             RBAC guards (staff/admin/staff+auditor)
│   ├── app/core/envelope.py         {success, data|error} helpers + error
│   │                                handlers + per-IP rate limiter
│   ├── app/core/audit.py            AUDIT_ACTIONS + tamper-evident writer
│   ├── app/core/serialize.py        DTO mappers (never leak embeddings)
│   ├── app/db/base.py               Engine (MySQL / SQLite) + session factory
│   ├── app/db/models.py             11 portable SQLAlchemy models
│   ├── app/routers/                 auth · students · attendance · recognition
│   │                                · sessions · analytics · reports · cameras
│   │                                · settings · audit_logs · demo · system
│   │                                · ml · assistant
│   ├── app/services/                recognition (NumPy cosine matching +
│   │                                cooldown/liveness gating) · bootstrap
│   │                                (idempotent tenant + accounts) · settings
│   │                                · demo seeding
│   ├── scripts/export_api_artifacts.py   → ../api/{openapi.json, ENDPOINTS.md,
│   │                                        postman_collection.json}
│   ├── requirements.txt             Pinned dependency ranges
│   ├── run.sh                       venv bootstrap + uvicorn :8000
│   ├── Dockerfile                   python:3.12-slim (copies backend + ml)
│   └── .env.example                 Every variable, documented
│
├── ml/                              MACHINE LEARNING · DL · RAG · LLM · NLP
│   ├── risk_model.py                DL  — MLPClassifier(16,8)+StandardScaler
│   │                                attendance-risk model (joblib artifact)
│   ├── nlp.py                       NLP — TF-IDF char-ngram intent classifier
│   │                                + regex/lexicon slot extraction
│   ├── rag.py                       RAG — live-DB corpus + TF-IDF (1-2 gram)
│   │                                vectors + cosine retrieval (60s TTL)
│   ├── llm/client.py                LLM — ai-gateway | OpenAI-compatible |
│   │                                grounded extractive fallback
│   ├── artifacts/attendance_risk.joblib   Pre-trained model (bootstrap cohort)
│   └── README.md                    Package guide + honesty notes
│
├── api/                             API CONTRACT & INTEGRATION
│   ├── openapi.json                 OpenAPI 3.1 (generated from FastAPI)
│   ├── ENDPOINTS.md                 All 40 operations, grouped by tag
│   ├── postman_collection.json      Postman v2.1 collection
│   ├── examples.http                REST-client golden-path walkthrough
│   └── README.md
│
├── docs/                            SETUP_GUIDE · PROJECT_STRUCTURE · api.md
│   │                                architecture · deployment · troubleshooting
│   │                                · ai-evaluation · attendx/ design docs
├── docker-compose.yml               mysql 8 + backend + frontend (+ volumes)
├── setup.sh / setup.ps1             One-command installer (both runtimes)
├── start.sh                         Concurrent runner (backend + frontend)
└── README.md · LICENSE · .gitignore · .env.example
```

## How the zones talk to each other

```
frontend (browser + Next server)
    │   1. browser → face-api.js detects + embeds (WebGL, on-device)
    │   2. Next.js proxies  /api/v1/*  →  http://127.0.0.1:8000  (rewrites)
    │      — same-origin from the browser's perspective, so the httpOnly
    │        JWT cookie flows with no CORS configuration
    │   3. Next.js route /api/ai/chat = LLM bridge (Node-only SDK)
    ▼
backend (FastAPI :8000)
    │   4. envelope + RBAC guard + Pydantic validation + audit
    │   5. recognition_service: NumPy cosine match ≥ threshold + liveness
    │        + per-student cooldown → attendance row (unique per date)
    │   6. ml/ package: risk scoring · NLP · RAG · LLM (assistant + /ml)
    ▼
MySQL 8 (utf8mb4)          SQLite (zero-setup demo alternative)
```

## Runtime mapping notes

- `frontend/` is a **complete, self-contained Next.js app** — `npm run dev`
  inside it is enough; `next.config.ts` holds the `/api/v1` rewrite to the
  backend (`BACKEND_URL`, default `http://127.0.0.1:8000`).
- `backend/` is a **complete, self-contained FastAPI service** —
  `bash run.sh` creates its venv and starts uvicorn on :8000.
- `ml/` is **importable by the backend automatically**: both `run.sh`
  (PYTHONPATH) and `backend/app/__init__.py` (sys.path bootstrap) expose
  the repository root, and the two folders are siblings by contract.
- `api/` contains **no runtime code** — it is generated (openapi.json,
  Postman) plus curated docs, and is safe to regenerate at any time via
  `backend/scripts/export_api_artifacts.py`.
