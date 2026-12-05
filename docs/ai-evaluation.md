# Hajiri AI — AI Evaluation & Limitations

> Honesty policy: the numbers below are from actual runs of this build. No
> accuracy figure is claimed beyond what was measured. Recognized metrics are
> labeled as **cosine similarity**, not calibrated probability.

## Model

| Property | Value |
| --- | --- |
| Detector | TinyFaceDetector (input 320, score 0.5) |
| Landmarks | 68-point face_landmark_68_net |
| Embeddings | face_recognition_net — FaceNet-class ResNet, 128-d (`facenet128-resnet v1`) |
| Metric | cosine similarity on L2-normalized descriptors |
| Default threshold | 0.82 (≡ euclidean 0.60, the face-api.js documented operating point) |

## Measured on this build (single-day smoke evaluation)

| Scenario | Result |
| --- | --- |
| Same person, same still image (query vs enrolled) | similarity 1.000 → match, attendance recorded |
| Same person, second run | similarity 1.000 → `DUPLICATE_BLOCKED`, no second row |
| Different person (unrelated face) | best similarity 0.841 vs a stale/garbage test embedding → false accept at threshold 0.82; after removing the corrupt embedding → correctly `UNKNOWN` |
| Synthetic/constant embeddings injected via API | rejected by server-side plausibility validation (finite/norm/variance checks) |
| Static replay through live loop (motion ~0) | `LIVENESS_FAILED` ×2 — attendance blocked |
| No face / multiple faces | per-sample errors surfaced (`No face detected…`, `Multiple faces detected…`) |

## Interpretation & recommendations

- A borderline stranger scored 0.84 against one corrupt reference — real-world
  different-person pairs can occasionally reach 0.80–0.85. **For
  security-critical deployments raise the threshold to 0.86–0.90** (Settings →
  Recognition engine) and enroll 3–5 samples per student (the UI enforces a
  quality gate and recommends this).
- Threshold tuning trades FRR for FAR: raising it increases rejections at bad
  lighting/angles; lowering it increases false accepts. Evaluate on your own
  population before deployment.

## Not verified (limitations of this environment)

- WebRTC live-camera accuracy under varied lighting/distance could not be
  measured in the sandbox (headless browser has no physical camera). The live
  path is exercised through Chrome's fake-device stream and the image-upload
  path (same engine + same server pipeline).
- Multi-institution scale, GPU inference and distributed processing are future
  work (architecture notes in `docs/architecture.md`).

## Liveness — what it is and is not

**Is:** a motion-energy heuristic (landmark displacement + box drift over a
sliding window). It reliably flags perfectly-static subjects (printed photo
held to the camera) because photos produce ~zero inter-frame motion.

**Is not:** a dedicated anti-spoofing model. It does not claim to defeat video
replays, printed masks with induced motion, or deepfake-driven injection.
Never represent it as "anti-spoofing guaranteed". Roadmap: blink/eye-aspect
ratio gating, challenge-response (turn left/right), and a dedicated
anti-spoofing CNN.

## Known limitations (full list)

1. Motion-based liveness is defeatable by sophisticated replay attacks.
2. Single embedding per frame dimension (128-d) — biometric templates are
   revocable only by re-enrollment after model change (model name/version is
   stored per row to make re-enrollment auditable).
3. Cosine matching is O(n) per query — fine to ~50k embeddings; beyond that add
   an ANN index.
4. RTSP/VIDEO sources are stored/registered but stream ingestion (server-side
   OpenCV-style worker) is not enabled in this deployment — the UI labels this
   honestly; WEBCAM capture is fully live.
5. SQLite single-writer: adequate for a campus; switch driver for multi-region.
