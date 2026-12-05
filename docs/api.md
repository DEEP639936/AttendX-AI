# AttendX AI — REST API Reference (v1)

> Machine-generated spec: **`api/openapi.json`** · Human reference:
> **`api/ENDPOINTS.md`** · Live Swagger UI: `http://127.0.0.1:8000/api/docs`
> · Postman: `api/postman_collection.json` · REST client: `api/examples.http`

Base URL: `/api/v1` (served by the Python FastAPI backend; the Next.js
server transparently proxies `/api/v1/*` to it — see `next.config.ts`).

## Conventions

**Envelope** — every response:

```json
{ "success": true, "data": { ... } }
{ "success": false, "error": { "code": "STRING_CODE", "message": "human readable" } }
```

**Auth** — JWT (HS256, PyJWT) in the httpOnly cookie `attendx_token`
(`SameSite=Lax`; `secure` is set automatically behind HTTPS). Issued by
`POST /auth/login`; bcrypt cost-10 password hashing; per-IP rate limiting
(login 10/min, recognition 240/min). Request bodies are validated by
Pydantic; 8 MB body cap; uniform errors never leak stack traces.

**RBAC** — six roles. Admin portal: `SUPER_ADMIN`, `INSTITUTION_ADMIN`,
`HOD`, `AUDITOR`. User portal: `FACULTY`, `STUDENT`. `AUDITOR` is
read-only everywhere. STUDENT tokens are data-scoped to their own
records server-side.

**Privacy** — raw biometric images are never stored; only numeric
128-d FaceNet embeddings (and never returned). RTSP credentials are
masked (`***`) in every response.

## Endpoints

### Auth
| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| POST | `/auth/login` | – | `{username, password, portal: ADMIN\|USER}`. Rate-limited; audits LOGIN |
| POST | `/auth/logout` | any | Clears cookie, audits LOGOUT |
| GET | `/auth/me` | any | Current `AuthUser` |

### Students
| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/students` | staff/auditor | Query: `search, department, course, year, status, faceEnrolled, distinct, page, pageSize` → `Paginated<Student>` |
| POST | `/students` | ADMIN_WRITE | `StudentCreateRequest` → 201; 409 `DUPLICATE_STUDENT_ID` / `DUPLICATE_EMAIL` |
| GET | `/students/{studentIdValue}` | staff/auditor | → `{student, embeddings, attendance}` (metadata only, never vectors) |
| PUT | `/students/{studentIdValue}` | ADMIN_WRITE | Partial update, audited |
| DELETE | `/students/{studentIdValue}` | ADMIN | **Hard delete** — cascades embeddings + attendance; recognition events keep an audit trail (`SetNull`) |
| POST | `/students/{studentIdValue}/face` | ADMIN_WRITE | `{samples: [{embedding[128], qualityScore, source?, snapshot?}], replace?}` — server-side biometric plausibility validation |
| GET | `/students/{studentIdValue}/face` | staff/auditor | Embedding metadata only |
| GET | `/students/{studentIdValue}/attendance` | staff/auditor | `Paginated<Attendance>` |

### Attendance
| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/attendance` | staff/auditor | Filters: `date, from, to, studentId, status, session, page, pageSize` |
| GET | `/attendance/today` | staff/auditor | Today's rows + summary (scoped for STUDENT) |
| POST | `/attendance` | ADMIN_WRITE | Manual mark — `{studentId, status, reason}`; audited |
| PATCH | `/attendance/{recordId}` | ADMIN_WRITE | Correction — requires reason; audited |
| DELETE | `/attendance/{recordId}` | ADMIN | Audited |

### Recognition
| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| POST | `/recognition/process` | staff | `{embedding, qualityScore?, livenessScore?, sessionId?, snapshot?}` → match ≥ threshold + liveness gate + cooldown; outcomes: `PRESENT`/`LATE`/`DUPLICATE_BLOCKED`/`UNKNOWN`/`LIVENESS_FAILED` |
| GET | `/recognition/events` | staff/auditor | Paginated event feed with student + outcome |

### Sessions
| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/sessions` | staff/auditor | Paginated |
| POST | `/sessions` | ADMIN_WRITE | `{name, courseCode?, cameraId?}` |
| GET / PATCH | `/sessions/{id}` | staff / ADMIN_WRITE | Live session detail / lifecycle |

### Analytics & reports
| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/analytics/dashboard` | staff/auditor | KPIs, trend, dept stats, recent events |
| GET | `/analytics/overview` | staff/auditor | Extended overview aggregations |
| GET | `/reports/attendance` | staff/auditor | Report rows (JSON) |

### Cameras
| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET / POST | `/cameras` | staff / ADMIN_WRITE | RTSP URL masked in responses |
| PATCH / DELETE | `/cameras/{id}` | ADMIN_WRITE | Audited |

### ML (deep-learning risk model — `ml/risk_model.py`)
| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/ml/risk-scores` | staff/auditor | Per-student probability + band + engineered features (30-day window) |
| POST | `/ml/risk/retrain` | ADMIN | Refit on observed outcomes; audited `AI_MODEL_TRAINED` |

### AI Assistant (NLP + RAG + LLM)
| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| POST | `/assistant/chat` | staff/auditor | `{message, history?}` → `{answer, provider, llmFallback, sources[], nlp{intent, confidence, slots}}` |
| GET | `/assistant/capabilities` | staff/auditor | Live self-description of the AI stack |

### Settings · Audit · Demo · System
| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET / PUT | `/settings` | staff / ADMIN_WRITE | Threshold, liveness, cooldown, cutoff, demo mode |
| GET | `/audit-logs` | staff/auditor (auditor-scoped view) | Paginated, filterable |
| POST / DELETE | `/demo/seed` | ADMIN | Seed / clear demo data (gated by `DEMO_MODE`) |
| GET | `/system/health` | – | DB probe + AI-model metadata + uptime |
