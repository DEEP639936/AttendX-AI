# AttendX AI — AI-Powered Smart Attendance Platform

<p>
  <img alt="Python" src="https://img.shields.io/badge/Python%20Backend-FastAPI-3776ab?logo=python&logoColor=white">
  <img alt="MySQL" src="https://img.shields.io/badge/MySQL-8-4479a1?logo=mysql&logoColor=white">
  <img alt="ML" src="https://img.shields.io/badge/ML%20%2F%20DL-scikit--learn%20%2B%20NumPy-f7931e?logo=scikitlearn&logoColor=white">
  <img alt="LLM" src="https://img.shields.io/badge/RAG%20%2B%20LLM-AI%20Assistant-8b5cf6">
  <img alt="Next.js" src="https://img.shields.io/badge/Next.js%2016%20Frontend-black?logo=next.js">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript%205-3178c6?logo=typescript&logoColor=white">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-green">
</p>

**AttendX AI** is a full-stack, AI-powered smart attendance platform for
educational institutions. Faces are detected and embedded **in the browser**
(128-d FaceNet via face-api.js / WebGL), matched **server-side in Python**
(NumPy cosine similarity), gated by **liveness verification**, and recorded as
tamper-evident, fully audited attendance in **MySQL** — with manual marking
always available as a non-biometric fallback.

The backend is **100% Python** (FastAPI + SQLAlchemy) and embeds a complete
applied-AI layer: a **deep-learning risk model** (neural network),
**NLP query understanding**, a **RAG pipeline** over live institutional data,
and an **LLM-powered assistant** — each placed exactly where it adds value.

---

## Architecture

```
┌──────────────────────────────────────────────────────────────────────────┐
│                              BROWSER (React 19)                          │
│  • face detection + 128-d embedding  (face-api.js, WebGL — on-device)    │
│  • liveness heuristic over consecutive frames                            │
│  • Next.js 16 UI: landing · dual-portal login · role-based portal        │
└───────────────┬──────────────────────────────────────────────────────────┘
                │  /api/v1/*  (relative fetch, httpOnly JWT cookie)
┌───────────────▼──────────────────────────────────────────────────────────┐
│                     NEXT.JS SERVER  (BFF / static host)                  │
│  • transparent reverse proxy  /api/v1/*  →  FastAPI  (next.config)       │
│  • POST /api/ai/chat → z-ai-web-dev-sdk LLM bridge (Node-only SDK)       │
└───────────────┬───────────────────────────────────┬──────────────────────┘
                │  HTTP (same origin, no CORS)      │
┌───────────────▼───────────────────────────────────▼──────────────────────┐
│                    PYTHON BACKEND  —  FastAPI  (:8000)                   │
│                                                                          │
│  Routers (REST, /api/v1)      Services            AI layer               │
│  ├─ auth (JWT/bcrypt)         ├─ recognition      ├─ ML  risk model      │
│  ├─ students + face enroll    │   (NumPy cosine)  │   (MLP neural net)   │
│  ├─ attendance + sessions     ├─ bootstrap        ├─ NLP  intent+slots   │
│  ├─ recognition pipeline      ├─ settings         │   (TF-IDF)           │
│  ├─ analytics / reports       ├─ audit writer     ├─ RAG  retriever      │
│  ├─ cameras / settings        └─ demo seeding     │   (TF-IDF vectors)   │
│  ├─ audit-logs / ml                               └─ LLM  provider       │
│  └─ assistant (RAG chat)                              (gateway/OpenAI)   │
└───────────────┬──────────────────────────────────────────────────────────┘
                │  SQLAlchemy 2.0 (portable models)
┌───────────────▼──────────────────────────────────────────────────────────┐
│        MySQL 8  (primary — utf8mb4)      ·      SQLite (demo fallback)   │
└──────────────────────────────────────────────────────────────────────────┘
```

## Where every AI technology lives

| Technology | Where it is used | Implementation |
| --- | --- | --- |
| **Machine Learning** | Face matching & attendance decisioning | NumPy L2-normalized cosine similarity over enrolled templates, per-student maximum, configurable threshold (`backend/app/services/recognition_service.py`) |
| **Deep Learning** | At-risk student prediction | `MLPClassifier` neural network (16→8 ReLU layers + StandardScaler) over engineered behavioural features — rate, trend slope, late ratio, streak, consistency (`backend/app/services/ml/risk_model.py`) |
| **NLP** | Understanding staff questions | TF-IDF char-ngram intent classifier + regex/lexicon slot extraction (departments, relative dates, statuses, student codes) (`backend/app/services/ml/nlp.py`) |
| **RAG** | Grounding every answer | Live corpus built from MySQL aggregates (KPIs, 14-day trend, per-department stats, risk scores, audit trail, settings) + platform knowledge; TF-IDF (1–2 grams) retrieval by cosine similarity (`backend/app/services/ml/rag.py`) |
| **LLM** | Natural-language answers | Pluggable providers: bundled z-ai gateway (`/api/ai/chat`), any OpenAI-compatible endpoint, or a grounded extractive fallback (`backend/app/llm/client.py`) |
| **Computer Vision (DL)** | Face detection + embedding | face-api.js FaceNet-128 running **on-device** in the browser (privacy: raw images never leave the device) |

> The recognition pipeline is deliberately split this way: the deep nets run
> where the pixels are (browser, WebGL, zero upload), while the match/decision
> math and the risk intelligence run server-side in Python against MySQL.

## Tech stack

| Layer | Choice |
| --- | --- |
| Backend | **Python 3.11+ · FastAPI · uvicorn** · Pydantic v2 |
| Database | **MySQL 8** (primary) via SQLAlchemy 2.0 + PyMySQL · SQLite fallback for instant demos |
| ML / DL | NumPy · scikit-learn (MLP neural network) · joblib model artifacts |
| NLP / RAG | scikit-learn TF-IDF retrieval · live-DB corpus builder |
| LLM | z-ai gateway bridge or OpenAI-compatible API |
| Auth | JWT (PyJWT, HS256) in an httpOnly cookie · bcrypt · per-IP rate limiting |
| Frontend | Next.js 16 (App Router) · React 19 · TypeScript 5 |
| UI | Tailwind CSS 4 · shadcn/ui · Lucide icons · Framer Motion |
| Face AI | face-api.js (`@vladmandic/face-api`) — TinyFaceDetector + 68-point landmarks + FaceNet-128 (WebGL, in-browser) |

## Repository structure

The repository is a **four-zone monorepo** — `frontend/`, `backend/`,
`ml/`, `api/` — so each concern is independently browsable on GitHub:

```
AttendX/
├── frontend/                    # ── FRONTEND (Next.js 16 + React 19) ──────
│   ├── src/app/                 #   pages & layouts (landing → login → portal)
│   │   ├── api/ai/chat/         #   LLM bridge route (z-ai SDK → Python)
│   │   └── api/healthz/         #   frontend health probe
│   ├── src/components/attendx/  #   feature views incl. views/assistant-view.tsx
│   ├── src/lib/                 #   api-client, formatters, browser face engine
│   ├── src/store/ · hooks/ · types/
│   ├── public/                  #   face-api model weights, vendor bundle, art
│   ├── Dockerfile               #   production image (node:20 multi-stage)
│   └── package.json · next.config.ts · tsconfig.json · tailwind.config.ts
│       postcss.config.mjs · components.json · eslint.config.mjs
├── backend/                     # ── BACKEND (100% Python) ─────────────────
│   ├── app/
│   │   ├── main.py              #   FastAPI app, /api/v1 routers, OpenAPI docs
│   │   ├── core/                #   config · security (JWT/bcrypt) · RBAC deps
│   │   │                        #   · envelope · audit · DTO serializers
│   │   ├── db/                  #   SQLAlchemy engine + 11 portable models
│   │   ├── routers/             #   auth · students · attendance · recognition
│   │   │                        #   · sessions · analytics · reports · cameras
│   │   │                        #   · settings · audit-logs · demo · system
│   │   │                        #   · ml · assistant
│   │   └── services/            #   recognition (NumPy) · bootstrap · settings
│   │                            #   · demo seeding · audit writer
│   ├── scripts/                 #   export_api_artifacts.py (openapi/postman)
│   ├── requirements.txt         #   Python dependencies
│   ├── run.sh                   #   venv bootstrap + uvicorn on :8000
│   ├── Dockerfile               #   python:3.12-slim image (+ ml/ package)
│   └── .env.example             #   MySQL primary · SQLite demo · LLM provider
├── ml/                          # ── MACHINE LEARNING · DL · RAG · LLM · NLP ─
│   ├── risk_model.py            #   DL  — MLP neural attendance-risk model
│   ├── nlp.py                   #   NLP — TF-IDF intent + slot extraction
│   ├── rag.py                   #   RAG — live-DB corpus + TF-IDF retrieval
│   ├── llm/client.py            #   LLM — gateway | OpenAI-compatible | extractive
│   ├── artifacts/               #   trained model persistence (attendance_risk.joblib)
│   └── README.md                #   package guide + honesty notes
├── api/                         # ── API CONTRACT & INTEGRATION LAYER ──────
│   ├── openapi.json             #   OpenAPI 3.1 spec (generated from FastAPI)
│   ├── ENDPOINTS.md             #   human-readable endpoint reference
│   ├── postman_collection.json  #   import-and-run collection
│   ├── examples.http            #   REST-client walkthrough of golden paths
│   └── README.md
├── docs/                        # ── DOCS ──────────────────────────────────
│   ├── PROJECT_STRUCTURE.md · SETUP_GUIDE.md · api.md
│   ├── architecture.md · deployment.md · troubleshooting.md
│   └── attendx/                 #   design docs: stack · DB · journeys ·
│                                #   threat model · development plan
├── docker-compose.yml           # MySQL 8 + FastAPI backend + Next.js frontend
├── setup.sh / setup.ps1         # one command → install everything
├── start.sh                     # run backend :8000 + frontend :3000 together
└── README.md · LICENSE · .gitignore · .env.example
```

## Quickstart

Requires **Python ≥ 3.11** and **Node.js ≥ 20.9** (or Bun ≥ 1.1).

```bash
# 1. Install everything (frontend deps + Python venv + backend .env)
bash setup.sh            # Windows: .\setup.ps1

# 2. Run both servers
bash start.sh            # backend :8000 + frontend :3000
#    …or manually:
#    cd backend && bash run.sh               # uvicorn on :8000
#    cd frontend && npm run dev              # http://localhost:3000
```

Zero-setup demo: with no MySQL available, set
`DATABASE_URL=sqlite:///./db/attendx.db` in `backend/.env` — same models,
same code, instant demo.

### With MySQL (production parity)

```bash
# Option A — Docker brings up MySQL 8 + backend + frontend together:
docker compose up --build

# Option B — point the backend at your own MySQL server:
#   1) CREATE DATABASE attendx CHARACTER SET utf8mb4;
#   2) CREATE USER 'attendx'@'%' IDENTIFIED BY 'attendx';
#      GRANT ALL ON attendx.* TO 'attendx'@'%';
#   3) backend/.env →
#      DATABASE_URL=mysql+pymysql://attendx:attendx@127.0.0.1:3306/attendx?charset=utf8mb4
```

Tables are created automatically on boot (`create_all`) and the default
institution + accounts are bootstrapped on first request. Generate a demo
dataset (24 students, 14 days of attendance) from **Settings → Demo data**
or `POST /api/v1/demo/seed` (requires demo mode).

### Demo accounts (created automatically)

| Portal | Username | Password | Role |
| --- | --- | --- | --- |
| Admin | `admin` | `Admin@123` | Institution Admin |
| User | `teacher` | `Teacher@123` | Faculty |
| User | `student` | `Student@123` | Student |

### Interactive API docs

The Python backend auto-publishes OpenAPI: **`http://localhost:8000/api/docs`**
(Swagger UI) — every endpoint, schema and guard, live.

## The AI Assistant

Sign in as staff (or Auditor) → **AI Assistant** in the sidebar. Ask in plain
language: *"Which department has the best attendance today?"*,
*"Which students are at risk?"*, *"How does liveness detection work?"*

Every answer is **grounded**: the NLP layer parses intent + slots, the RAG
layer retrieves live aggregates from MySQL, and the LLM composes the reply —
with **sources and confidence shown inline**. The model never touches SQL;
all numbers come from the retrieval layer. If no LLM provider is reachable,
a grounded extractive answer is produced from the same context (never silent,
never invented).

## Role → feature matrix

| Feature | Super Admin | Institution Admin | HOD | Faculty | Student | Auditor |
| --- | :-: | :-: | :-: | :-: | :-: | :-: |
| Dashboard & analytics | ✔ | ✔ | ✔ | ✔ | scoped | ✔ |
| Live attendance | ✔ | ✔ | ✔ | ✔ | — | — |
| Students & face enrollment | ✔ | ✔ | ✔ | ✔ | — | — |
| Attendance records & corrections | ✔ | ✔ | ✔ | ✔ | own only | — |
| Reports & exports | ✔ | ✔ | ✔ | ✔ | — | ✔ |
| Cameras | ✔ | ✔ | ✔ | ✔ | — | — |
| Audit logs | ✔ | ✔ | ✔ | — | — | ✔ |
| AI Assistant | ✔ | ✔ | ✔ | ✔ | — | ✔ |
| Settings | ✔ | ✔ | ✔ | — | — | view |

## Security & privacy design

- **On-device biometrics** — face detection/embedding runs in the browser;
  only 128-d numeric vectors are ever stored. Raw photos are never persisted
  (optional snapshot can be disabled in settings).
- **Data isolation** — STUDENT accounts read only their own attendance
  (enforced server-side in SQL); PII, recognition events, cameras, settings
  and reports are staff/auditor-gated.
- **Hardening** — httpOnly `SameSite=Lax` cookie (secure behind HTTPS),
  per-IP rate limiting (login 10/min, recognition 240/min), Pydantic
  validation on every payload, biometric-plausibility checks on embeddings,
  uniform JSON error envelope that never leaks stack traces, 8 MB body cap.
- **Credential scrubbing** — RTSP URLs are masked (`***`) in every response;
  bcrypt (cost 10) password hashes.
- **Tamper-evident audit trail** — logins, enrollment, corrections,
  deletions, settings changes, model retrains: actor, role, IP and timestamp.
- **Honest AI** — below-threshold matches never become attendance;
  liveness failures are logged, not retried; assistant answers cite sources.

See `docs/attendx/04-threat-model.md` for the full analysis.

## Documentation

| File | Contents |
| --- | --- |
| `docs/PROJECT_STRUCTURE.md` | Folder-by-folder map + runtime layout mapping |
| `docs/SETUP_GUIDE.md` | MySQL setup, local run, Docker, push-to-GitHub |
| `docs/api.md` | REST API reference (mirrors `/api/docs` OpenAPI) |
| `docs/architecture.md` | System architecture & data flow |
| `docs/deployment.md` | Production deployment (Node & Docker) |
| `docs/troubleshooting.md` | Common issues & fixes |
| `docs/ai-evaluation.md` | Recognition accuracy evaluation notes |
| `docs/attendx/` | Design docs: stack, database, journeys, threat model, plan |
| `backend/README.md` | Backend internals: services, ML models, LLM providers |

## Scripts

| Command | Purpose |
| --- | --- |
| `bash setup.sh` | Install frontend deps + create `backend/.venv` + write `backend/.env` |
| `bash start.sh` | Run backend (:8000) + frontend (:3000) together |
| `npm run dev` (in `frontend/`) | Frontend dev server (proxies `/api/v1` → FastAPI) |
| `bash run.sh` (in `backend/`) | Backend server (venv + uvicorn on :8000) |
| `npm run build` / `npm start` (in `frontend/`) | Production frontend build / standalone server |
| `npm run lint` (in `frontend/`) | Frontend ESLint |
| `docker compose up --build` | Full stack: MySQL 8 + FastAPI + Next.js |
| `python scripts/export_api_artifacts.py` (in `backend/`) | Regenerate `api/openapi.json` + docs + Postman |

## License

[MIT](LICENSE) © 2026 AttendX AI
