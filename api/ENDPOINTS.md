# AttendX AI — API Endpoint Reference

> Generated from the FastAPI OpenAPI spec (`api/openapi.json`).
> Interactive docs: `GET /api/docs` (Swagger UI) · `GET /api/openapi.json`.

All endpoints live under `/api/v1` and speak the JSON envelope
`{ "success": true, "data": ... }` or `{ "success": false, "error": { "code", "message" } }`.

Authentication: httpOnly cookie `attendx_token` (JWT, HS256) issued by
`POST /api/v1/auth/login`. Every route except `auth/login` and `system/health`
requires it, and each route enforces its own RBAC role set server-side.

Portal matrix: the **Admin portal** accepts SUPER_ADMIN / INSTITUTION_ADMIN /
HOD / AUDITOR; the **User portal** accepts FACULTY / STUDENT.

| Method | Endpoint | Description |
|--------|----------|-------------|

## analytics

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/v1/analytics/dashboard` | Dashboard |
| `GET` | `/api/v1/analytics/overview` | Overview |

## assistant

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/v1/assistant/chat` | Assistant Chat |
| `GET` | `/api/v1/assistant/capabilities` | Capabilities |

## attendance

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/v1/attendance` | List Attendance |
| `POST` | `/api/v1/attendance` | Manual Mark |
| `GET` | `/api/v1/attendance/today` | Attendance Today |
| `PATCH` | `/api/v1/attendance/{record_id}` | Correct Attendance |
| `DELETE` | `/api/v1/attendance/{record_id}` | Delete Attendance |

## audit-logs

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/v1/audit-logs` | List Audit Logs |

## auth

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/v1/auth/login` | Login |
| `POST` | `/api/v1/auth/logout` | Logout |
| `GET` | `/api/v1/auth/me` | Me |

## cameras

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/v1/cameras` | List Cameras |
| `POST` | `/api/v1/cameras` | Create Camera |
| `PATCH` | `/api/v1/cameras/{camera_id}` | Update Camera |
| `DELETE` | `/api/v1/cameras/{camera_id}` | Delete Camera |

## demo

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/v1/demo/seed` | Seed |
| `DELETE` | `/api/v1/demo/seed` | Cleanup |

## ml

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/v1/ml/risk-scores` | Risk Scores |
| `POST` | `/api/v1/ml/risk/retrain` | Retrain |

## other

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api` | Api Root |

## recognition

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/v1/recognition/process` | Process |
| `GET` | `/api/v1/recognition/events` | Events |

## reports

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/v1/reports/attendance` | Attendance Report |

## sessions

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/v1/sessions` | List Sessions |
| `POST` | `/api/v1/sessions` | Create Session |
| `GET` | `/api/v1/sessions/{session_id}` | Get Session |
| `PATCH` | `/api/v1/sessions/{session_id}` | Patch Session |

## settings

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/v1/settings` | Read Settings |
| `PUT` | `/api/v1/settings` | Put Settings |

## students

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/v1/students` | List Students |
| `POST` | `/api/v1/students` | Create Student |
| `GET` | `/api/v1/students/{student_id_value}` | Get Student |
| `PUT` | `/api/v1/students/{student_id_value}` | Update Student |
| `DELETE` | `/api/v1/students/{student_id_value}` | Delete Student |
| `POST` | `/api/v1/students/{student_id_value}/face` | Enroll Face |
| `GET` | `/api/v1/students/{student_id_value}/face` | Get Face Embeddings |
| `GET` | `/api/v1/students/{student_id_value}/attendance` | Student Attendance |

## system

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/v1/system/health` | Health |
