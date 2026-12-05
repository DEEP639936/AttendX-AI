# api/ — API Contract & Integration Layer

The single source of truth for everything that crosses the
frontend ⇄ backend boundary. **Nothing in this folder is runtime code** —
it is the machine-generated + hand-curated contract that the Next.js
frontend (`../frontend`) and the Python backend (`../backend`) both obey.

## Contents

| File | What it is |
|------|------------|
| `openapi.json` | Full **OpenAPI 3.1** spec, generated straight from the FastAPI app (40 operations, 15 tags). |
| `ENDPOINTS.md` | Human-readable endpoint reference — every route, method, description, RBAC notes. |
| `postman_collection.json` | **Postman v2.1** collection (baseUrl variable + per-tag folders). Log in first; the httpOnly cookie is stored automatically. |
| `examples.http` | VS Code / JetBrains REST-client walkthrough of the golden-path flows. |

Regenerate after any route change:

```bash
cd backend
env -u DATABASE_URL python3 scripts/export_api_artifacts.py
# or with the venv: backend/.venv/bin/python3 scripts/export_api_artifacts.py
```

## Live docs

When the backend is running, it also serves:

- Swagger UI — `http://127.0.0.1:8000/api/docs`
- Raw spec — `http://127.0.0.1:8000/api/openapi.json`

## Contract rules (enforced by both sides)

1. **Envelope** — every `/api/v1` response is
   `{ "success": true, "data": ... }` or
   `{ "success": false, "error": { "code": "...", "message": "..." } }`.
2. **Auth** — JWT (HS256) in the httpOnly cookie `attendx_token`; bcrypt
   cost-10 password hashes; per-IP login rate limiting.
3. **RBAC** — 6 roles (`SUPER_ADMIN`, `INSTITUTION_ADMIN`, `HOD`,
   `FACULTY`, `STUDENT`, `AUDITOR`); guards run server-side on every
   route; students are data-scoped to their own records.
4. **Proxying** — the frontend never talks to `:8000` directly: Next.js
   rewrites proxy `/api/v1/*` to the FastAPI service (same origin, so
   cookies flow without CORS). Configure with `BACKEND_URL`.
5. **Privacy** — raw biometric images never leave the browser; only
   numeric 128-d embeddings are stored; RTSP credentials are masked in
   every response.
