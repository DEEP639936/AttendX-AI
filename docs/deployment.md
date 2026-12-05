# Hajiri AI — Deployment & Operations

## Deployment targets

### 1. Single-node (this repository, standalone output)

The Next.js app is configured with `output: "standalone"` — the build produces a
self-contained server in `.next/standalone`.

```bash
bun install
bun run build
NODE_ENV=production bun .next/standalone/server.js   # serves API + SPA
```

Requirements:
- `.env` with a strong `JWT_SECRET` (see `.env.example`), `DEMO_MODE=false`,
  `DATABASE_URL=file:/abs/path/db/custom.db`
- `public/` (models + vendor bundle) must be reachable — the standalone copy
  script in `package.json` already copies `public` into the standalone dir.
- Put the app behind a TLS-terminating reverse proxy (Caddy/Nginx). HTTPS is
  REQUIRED for webcam access (`getUserMedia` is a secure-context API).

### 2. Docker

```bash
cp .env.example .env    # fill real values (never commit .env)
docker compose up --build
```

`docker-compose.yml` builds the app image, mounts `db/` for the SQLite file and
injects secrets via `env_file`. Health check hits `/api/v1/system/health`.

### 3. Cloudflare D1 (production database target)

The Prisma schema is deliberately D1-portable (plain SQLite types, no
DB-specific features, JSON stored as TEXT). Migration path:

1. Export the schema: `npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script > sql/schema.sql`
2. Apply to D1: `npx wrangler d1 execute ATTENDAI --file=sql/schema.sql --remote`
3. Because D1 is accessed over HTTP (not a filesystem), run the app behind a
   service boundary: either
   - deploy the Next.js app on a host with filesystem SQLite (simplest), or
   - introduce a thin `DatabaseGateway` interface (repositories already isolate
     all queries in API route handlers) and swap the Prisma driver with a D1
     HTTP client (`@miniflare/d1` locally, REST API in production).

The business logic never touches SQL directly outside `src/lib/*` and route
handlers, so the swap is contained.

## Environment variables

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | ✅ | SQLite file URL (`file:./db/custom.db`) |
| `JWT_SECRET` | ✅ prod | 64+ random chars: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `JWT_EXPIRATION_MINUTES` | – | default 720 |
| `DEMO_MODE` | ✅ prod=false | gates demo-data endpoints & UI tools |
| `DEFAULT_ADMIN_USERNAME/EMAIL/PASSWORD` | first boot | bootstrap admin created only when users table is empty |
| `RECOGNITION_THRESHOLD` | – | cosine 0.82 default (≈ euclidean 0.60) |
| `LIVENESS_ENABLED` | – | `true` default |
| `ATTENDANCE_COOLDOWN_SECONDS` | – | 180 default |
| `FRAME_PROCESS_INTERVAL_MS` | – | 900 default |

## Post-deploy verification

1. `GET /api/v1/system/health` → `status: HEALTHY` (database probe + model metadata)
2. Log in with the bootstrap admin → immediately change its password
   (Users management API/UI or SQL).
3. Open the app over HTTPS, enroll a face, run live recognition end-to-end.
4. Confirm `Audit Logs` records LOGIN / STUDENT_CREATED / FACE_ENROLLED events.

## Operational notes

- SQLite file lives in `db/custom.db` — schedule file-level backups; the DB is
  small (embeddings are 128 floats stored as JSON text).
- Model weights (~6.6 MB) are static files under `public/models` — serve via CDN
  or cache headers for large deployments.
- Recognition inference runs in the browser (WebGL/WASM): client hardware is the
  scaling dimension, the server only stores/matches vectors (O(n) cosine scan;
  add an ANN index if you exceed ~50k embeddings).
- Rotating `JWT_SECRET` invalidates all sessions immediately.
