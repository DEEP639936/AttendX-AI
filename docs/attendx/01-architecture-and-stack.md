# AttendX AI — Phase 0: Architecture & Stack Decision Record

## 1. Vision

AttendX AI is an AI-powered smart attendance **SaaS platform** for colleges and
educational institutions. It replaces manual roll-calls with authorized camera +
computer-vision attendance, while keeping human verification, full auditability,
privacy safeguards and non-biometric fallbacks. It is a multi-tenant product
(many institutions on one deployment), not a single-school tool.

## 2. Mandated-Stack Adaptation (IMPORTANT — honest engineering decision)

The original specification requests Python/FastAPI + MySQL 8 + Redis/Celery.
**This build environment mandates a Next.js 16 + TypeScript 5 runtime with
Prisma + SQLite** (platform constraint, non-negotiable). Rather than shipping
unrunnable Python code, AttendX AI implements the **same architecture and
guarantees** with equivalent technologies:

| Spec layer | Requested | Implemented here (equivalent) | Why it is equivalent |
| --- | --- | --- | --- |
| API | FastAPI + Pydantic | Next.js Route Handlers (`/api/v1/*`) + Zod | Typed request/response validation at the boundary |
| ORM/DB | SQLAlchemy + MySQL 8 | Prisma + SQLite | Same relational modeling: FKs, unique constraints, indexes, transactions. Schema kept portable to MySQL/D1 (no DB-specific types, string JSON) |
| Background jobs | Celery + Redis | In-process job queue + scheduled jobs (upgrade path documented: Redis/BullMQ) | All periodic work (camera health sweeps, notification fan-out, retention) runs through one queue abstraction |
| Realtime | WebSockets | WebSockets via socket.io mini-service (sandbox gateway pattern) | Same event-driven live dashboards |
| Face AI | OpenCV + DeepFace (server) | face-api.js (TensorFlow.js FaceNet 128-d) **in-browser** + server-side decision engine | Detection/embedding run client-side (WebGL); all security-critical decisions (threshold, liveness gate, temporal evidence, dedup) enforced **server-side** — an equal or stronger trust boundary |
| Vector DB | Qdrant (optional) | SQLite-backed chunk store + cosine scan (swappable `VectorStore` interface) | RAG retrieval contract identical; ≤ ~50k chunks fine; Qdrant adapter is an interface away |
| LLM | Provider-independent | `LLMAdapter` interface; provider implementations pluggable; this environment ships the built-in sandbox provider | No vendor lock-in; never unrestricted SQL |
| Auth | JWT | JWT (jose) httpOnly cookies + bcrypt | Same |
| Tests | Pytest + Playwright | ESLint/tsc gates + API integration tests + Playwright/agent-browser E2E | Same verification philosophy |

Everything else in the specification — modules, roles, workflows, security,
analytics, review queues, disputes, notifications, RAG — is implemented as
specified, in phases.

## 3. Modular Architecture

```
┌─────────────────────────── Browser (per-role portals) ───────────────────────────┐
│  Admin · HOD · Faculty · Student · Auditor portals (Next.js App Router, TS)      │
│  Vision client (face-api.js): detect → track → embed  (WebGL, on-device)         │
└──────────────┬───────────────────────────────────────────────┬───────────────────┘
               │ REST /api/v1/* (Zod-validated)                │ WebSocket
┌──────────────▼───────────────────────────────┐   ┌───────────▼───────────────────┐
│  Application services (lib/services)        │   │  Realtime gateway             │
│  • auth/RBAC/tenant guards                  │   │  (socket.io mini-service)     │
│  • attendance engine (rules, temporal       │   │  session events · notifications│
│    evidence, dedup, review routing)         │   └───────────────────────────────┘
│  • review queue · disputes · notifications  │
│  • analytics (SQL aggregations)             │   ┌───────────────────────────────┐
│  • camera registry + mock/RTSP adapters     │   │  AI services                  │
│  • LLM adapter + RAG pipeline               │   │  • LLMAdapter (tool-calling   │
│  • audit trail (every sensitive action)     │   │    over safe analytics tools) │
└──────────────┬──────────────────────────────┘   │  • RAG: chunk→embed→retrieve  │
               │ Prisma (transactions)            │    → grounded answer+citation │
┌──────────────▼──────────────────────────────┐   └───────────────────────────────┘
│  SQLite (MySQL-portable schema): tenants,   │
│  academic tree, sessions, records, review,  │
│  disputes, docs/RAG chunks, audit, cameras  │
└─────────────────────────────────────────────┘
```

Layering rules (enforced by code review + phase acceptance):
- Route handlers: parse → authorize → delegate to service → serialize. No business logic inline.
- Services: domain rules; the only writers of audit logs for sensitive actions.
- Repositories = Prisma; all multi-step writes in transactions.
- Frontend: typed API client; per-role portals; no camera credentials ever reach the client.

## 4. AI Attendance Pipeline (contract)

```
Camera adapter (webcam | mock video | RTSP registry)
→ Frame sampling (configurable interval)
→ Quality gate (blur/brightness/size/pose)
→ Face detection (TinyFaceDetector, multi-face)
→ Face tracking (IoU + centroid across frames → track_id)
→ Embedding (FaceNet 128-d)
→ Identity match (cosine vs enrolled templates, calibrated threshold)
→ Temporal evidence verification (N hits / M frames, per track, no single-frame decisions)
→ Attendance rules (session state, enrollment check, dedup, late cutoff, cooldown)
→ VERIFIED attendance  |  REVIEW case (low confidence / liveness fail)  |  UNKNOWN event
```

Hard rules: never mark from one frame · never guess below threshold · no 100%
accuracy claims · unknowns are reported, never force-matched · every decision
persists a RecognitionEvent with model version + thresholds used.

## 5. Existing-codebase gap analysis (Hajiri AI → AttendX AI)

| Area | Existing (verified working) | AttendX AI target | Phase |
| --- | --- | --- | --- |
| Auth | JWT, 2 roles, 2 portals | 6 roles, 3 portals, tenant scoping | P2 |
| Institution | — | Institutions/campuses/departments/programs/divisions/years | P1 (schema) + P3 (UI/API) |
| Students | CRUD + search + hard delete | + program/division/batch/enrollmentNo, bulk import/export, lifecycle | P3 |
| Faculty | TEACHER user only | Faculty profiles, assignments, schedules | P3 |
| Courses/Timetable | — | Catalog, timetable, conflict detection, calendar, holidays | P4 |
| Cameras | Registry (WEBCAM/RTSP/VIDEO) | + classroom mapping, health events, mock adapter, diagnostics | P5 |
| Recognition | Detect→embed→match→mark (live) | + tracking, temporal evidence, calibration, eval harness | P6–P7 |
| Sessions | ACTIVE/CLOSED | SCHEDULED→OPEN→PROCESSING→REVIEW_REQUIRED→CLOSED | P4/P7 |
| Review queue | — | ReviewCase workflow (accept/reject/escalate) | P7 |
| Disputes | — | Student dispute + HOD resolution | P4/P9 |
| Notifications | — | In-app + email stub + preferences | P8 |
| Analytics | Dashboard/analytics/reports | + shortage lists, comparisons, camera uptime, CSV/Excel/PDF | P9 |
| AI assistant | — | Tool-calling over safe analytics (no raw SQL) | P10 |
| RAG | — | Upload→chunk→embed→retrieve→cite; permission-filtered | P10 |
| Audit | Full trail | + institution scoping, model/policy version fields | P1 (schema) |
| Tests | Lint + E2E matrix | + API integration suite + Playwright | P11 |

## 6. Non-goals / honesty boundaries

- No covert surveillance, emotion recognition, unrelated tracking, automated punitive decisions.
- No fake data presented as real; demo data is labeled and gated by DEMO_MODE.
- No biometric data or camera credentials in logs or frontend.
- RTSP stream decoding is registry + design in this environment; webcam + mock-video adapters are fully functional (documented integration path for real CCTV).
