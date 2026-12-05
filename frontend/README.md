# Frontend — Next.js 16 + React 19 + TypeScript 5

The complete AttendX AI frontend: premium landing page, dual-portal
login (Admin / User), and a role-based workspace with live face
recognition, dashboards, students, attendance, analytics, reports,
cameras, audit trail, settings and an AI assistant.

## Run

```bash
npm install          # or: bun install
npm run dev          # http://localhost:3000  (proxies /api/v1 → :8000)
npm run build && npm start    # production (standalone output)
npm run lint
```

Requires the Python backend (`../backend`) on `:8000` — `bash ../start.sh`
runs both. In development the Next server also auto-spawns the backend
(`src/instrumentation.ts`); disable with `ATTENDX_PY_BACKEND=false`.

## Layout

```
src/app/page.tsx          entry: landing → login → workspace state machine
src/app/api/ai/chat/      LLM bridge (Node-only z-ai SDK) — Python calls it
src/app/api/healthz/      frontend health probe
src/components/attendx/   landing-view · login-view · app-shell · dashboard
src/components/attendx/views/   students · attendance · live-attendance ·
                                analytics · reports · cameras · audit ·
                                settings · assistant · face-enrollment
src/components/ui/        shadcn/ui primitives (New York style)
src/lib/face/             browser face engine (WebGL, on-device)
src/lib/api-client.ts     typed fetch wrapper for the {success,data|error} envelope
src/store/                Zustand auth store
src/types/                shared API contract types
public/models/            face-api.js weights (TinyFaceDetector, 68 landmarks,
                          FaceNet-128) — no runtime downloads needed
```

## Face pipeline (privacy by design)

1. `src/lib/face/engine.ts` loads the models and runs detection +
   68-point landmarks + 128-d FaceNet embedding **entirely in the
   browser** (WebGL). Raw frames never leave the device.
2. `src/lib/face/liveness.ts` scores motion across consecutive frames
   (photo/replay mitigation) before any submission.
3. Only the numeric embedding (+ optional quality/liveness scores) is
   posted to `/api/v1/recognition/process`, where Python does the
   matching, gating and attendance writing.

## Configuration

See `.env.example` at the repository root — `BACKEND_URL` (proxy target)
is the only setting you may need. The proxy lives in `next.config.ts`;
for Docker builds `BACKEND_URL` is passed as a build argument because
standalone output bakes the config at build time.
