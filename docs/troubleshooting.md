# Hajiri AI — Troubleshooting

## Login / auth
| Symptom | Cause → Fix |
| --- | --- |
| `Invalid username or password` | Wrong credentials. Dev bootstrap: `admin` / `Admin@123` (from `DEFAULT_ADMIN_*`). The bootstrap admin is created ONLY when the users table is empty. |
| `Too many requests` | Login rate limit (10/min/IP). Wait 60 s. |
| Redirected to login on every action | `JWT_SECRET` changed/rotated (all sessions invalidated) or cookie blocked. Same-site deployments need no special config; cross-site requires HTTPS. |
| 403 on admin actions | Logged in as TEACHER/STUDENT — role gates are enforced server-side. |

## Camera & recognition
| Symptom | Cause → Fix |
| --- | --- |
| `No camera device found` / permission error | Browser needs camera permission AND a secure context (https:// or localhost). In embedded previews, open the app in a full tab and allow the camera. |
| Face engine stuck on "Loading…" | `/vendor/face-api.js` and `/models/*` must be reachable. Check DevTools Network for 404s (deployments must serve the `public/` folder). |
| Everyone shows `UNKNOWN` | Threshold too strict, or enrollment samples were low quality. Check student → Face Embeddings (quality %). Re-enroll with 3–5 well-lit samples; consider threshold 0.78–0.82. |
| Stranger matched to a student | Threshold too lax for the population — raise to 0.86–0.90 and re-enroll affected students. |
| `Liveness failed` for a real person | Very still posture or low FPS. Reduce `liveness.minScore` (Settings) or disable liveness for controlled kiosk rooms. |
| Recognition feels slow | Increase frame interval (Settings → 1500 ms) or reduce video resolution (720p is plenty). Inference cost is client-side (WebGL/WASM). |

## Attendance
| Symptom | Cause → Fix |
| --- | --- |
| `Attendance already marked` | Working as designed (1 record/student/day). Correct it from Attendance Records if needed (audited). |
| Recognition marked LATE unexpectedly | After the cutoff time in Settings → Attendance rules (`attendance.cutoffTime`, default 09:30). |
| Manual mark rejected | A note (≥3 chars) is mandatory for every manual action — this feeds the audit trail. |

## Database / ops
| Symptom | Cause → Fix |
| --- | --- |
| Health endpoint shows ERROR | DB unreachable — check `DATABASE_URL` and that the `db/` folder is writable. The API never reports HEALTHY when the DB probe fails. |
| `P2025` style errors | Record deleted concurrently — UI surfaces 404; refresh. |
| Need to reset demo data | Settings → Demo & Data → "Clear generated attendance" (demoMode only). |

## Data hygiene (learned during development)
Test artifacts left by scripts (students with synthetic embeddings) can poison
matching — the matching set only includes **active** embeddings of **active**
students. Deactivate suspicious students, then re-test. The server rejects
implausible embeddings (zero/constant vectors) with `VALIDATION_ERROR`.
