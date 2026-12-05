# Hajiri AI — Architecture

## High-level data flow

```
Webcam / uploaded image            (browser, HTTPS required)
        ↓
getUserMedia / Image element
        ↓
face-api.js — TinyFaceDetector     src/lib/face/engine.ts
        ↓
68-point landmarks                 (face_landmark_68_net)
        ↓
Quality validation                 blur / brightness / size / edge  → computeQuality()
        ↓
Liveness heuristic                 motion energy over sliding window → LivenessTracker
        ↓
128-d FaceNet embedding            (face_recognition_net)  ← NEVER leaves as image
        ↓
POST /api/v1/recognition/process   {faces:[{embedding, qualityScore, livenessScore}]}
        ↓
Server pipeline                    src/lib/recognition.ts
  1. payload plausibility check    (zod: finite, unit-ish norm, variance)
  2. quality gate                  (qualityScore ≥ 0.25)
  3. liveness gate                 (server-side threshold, settings-driven)
  4. cosine matching               L2-normalized dot product vs active embeddings
  5. threshold decision            sim ≥ recognitionThreshold → student, else UNKNOWN
  6. attendance engine             duplicate(day-unique) + cooldown + LATE cutoff
  7. persistence                   Attendance + RecognitionEvent rows
        ↓
Response → UI result cards (Face Match % · Liveness · Attendance action)
```

## Layers

| Layer | Location | Responsibility |
| --- | --- | --- |
| Presentation | `src/components/attendai/**` | SPA views at `/` (single page route), shadcn/ui, framer-motion |
| API | `src/app/api/v1/**` | Versioned REST handlers, envelope `{success,data\|error}`, cookie/Bearer JWT |
| Services | `src/lib/recognition.ts`, `src/lib/settings.ts`, `src/lib/audit.ts`, `src/lib/bootstrap.ts` | Matching engine, settings, audit, seeding |
| Repositories | Prisma via `src/lib/db.ts` | All SQL; models in `prisma/schema.prisma` |
| AI (client) | `src/lib/face/**` | Engine loader, detection+embeddings, quality, liveness, loop, enrollment sampling |

## Recognition engine (why client-side inference)

The runtime mandates a TypeScript stack, so the DeepFace/FaceNet plan is
fulfilled with **face-api.js — a TensorFlow.js port of the same FaceNet-class
architecture** producing 128-d embeddings (`facenet128-resnet`). Inference in
the browser gives real-time FPS without server GPU cost; the server stays the
authority for identity decisions, thresholds and attendance rules. The client
never sends images for recognition — only vectors + an optional small thumbnail.

## Matching metric

- Embeddings stored raw (128 floats, JSON TEXT) — portable across drivers.
- At match time both sides are L2-normalized; similarity = cosine (dot product).
- Default threshold **0.82** — the exact cosine equivalent of the documented
  face-api.js standard euclidean threshold 0.60 (`cos = 1 − d²/2`).
- Configurable at runtime via Settings (`recognition.threshold`).
- **Below threshold ⇒ UNKNOWN. The system never force-matches.**

## Duplicate prevention (two independent layers)

1. **DB constraint** — `Attendance @@unique([studentId, date])`: hard backstop.
2. **Recognition cooldown** — `recognition.cooldownSeconds` (default 180 s)
   consulted before record creation; plus in-flight re-check to close race gaps.

## Attendance decision

```
face detected + quality ok + identity matched + liveness passed
+ no attendance for (student, date) + rules satisfied
⇒ Attendance row (status PRESENT, or LATE after settings cutoff time)
```

Manual corrections/inserts by ADMIN/TEACHER require a note and are written to
the audit log with old→new status.

## Liveness

`LivenessTracker` (client) computes motion energy per tracked face:
`0.6 · mean landmark displacement (normalized by box width) + 0.4 · center
drift (normalized by frame width)`, averaged over a 6-observation sliding
window, scaled ×40 → score 0..1. Score < `liveness.minScore` (default 0.35)
⇒ `LIVENESS_FAILED` ⇒ attendance blocked. This is a **motion heuristic, not a
dedicated anti-spoofing model** — limitations documented in
`docs/ai-evaluation.md`.

## Security model

- bcrypt (cost 10) password hashing; JWT HS256 in an httpOnly SameSite cookie
  (`attendai_token`), also accepted as `Authorization: Bearer`.
- `requireAuth` re-validates the user on every request (revocation-friendly);
  `requireRole` gates ADMIN/TEACHER actions.
- Rate limiting: login 10/min/IP, recognition 240/min/IP (in-memory buckets).
- Zod validation on every body; 8 MB payload cap; biometric plausibility check
  on embeddings (finite, near-unit norm, non-zero variance).
- Raw embeddings never leave the server; embedding list endpoints return
  metadata only; recognition event lists never include snapshots; RTSP
  credentials are scrubbed from every camera response.
- Audit log records auth, student, enrollment, attendance, camera, settings and
  demo actions with actor + metadata.
