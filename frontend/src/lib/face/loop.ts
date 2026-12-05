// ═══════════════════════════════════════════════════════════════
// AttendX AI — Live recognition loop
//
// Drives the detect → quality → liveness → POST /api/v1/recognition/process
// cycle against a live <video> element. The server owns matching,
// thresholding, liveness gating and attendance business logic; this loop
// only produces real observations and NEVER fabricates results.
// ═══════════════════════════════════════════════════════════════

import { captureThumbnail, computeQuality, detectFaces, loadFaceEngine } from './engine'
import { LivenessTracker } from './liveness'
import type { DetectedFace, QualityReport } from './engine'
import type { ApiResponse, RecognitionFaceResult, RecognitionResponse } from '@/types'

// ── Public types ───────────────────────────────────────────────
export interface LoopLiveness {
  score: number
  passed: boolean
}

export interface LoopCallbacks {
  /** Called every processed frame (also with empty arrays when no face). */
  onFrame?: (faces: DetectedFace[], quality: QualityReport[], liveness: LoopLiveness[]) => void
  /** Called on a successful server response — data exactly as RecognitionResponse. */
  onResult: (api: RecognitionResponse) => void
  /** Called on any error (engine, network, or server-reported failure). */
  onError: (err: Error) => void
}

export interface RecognitionLoopOptions {
  /** Tick interval in ms (default 900 — keep in sync with server settings). */
  intervalMs?: number
  cameraId?: string
  sessionId?: string
}

// ── Constants ──────────────────────────────────────────────────
const DEFAULT_INTERVAL_MS = 900
const MIN_INTERVAL_MS = 250
const PROCESS_ENDPOINT = '/api/v1/recognition/process'

// ── Loop ───────────────────────────────────────────────────────
/**
 * Recognition loop bound to a live video element.
 *
 * - `start()` loads the engine if needed, then runs a setInterval-driven
 *   async loop with re-entrancy guarding (a tick never overlaps the previous).
 * - Each tick: detectFaces(video); 0 faces → onFrame([], [], []) only
 *   (no API call — avoids junk events); otherwise computes quality + liveness,
 *   fires onFrame, then POSTs FaceObservations (embedding, qualityScore,
 *   livenessScore, snapshot thumbnail) with credentials:'include'.
 * - `setIntervalMs()` / `setSession()` / `setCameraId()` can be mutated live
 *   (interval changes reschedule the timer immediately).
 * - `stop()` cancels the timer and resets liveness history.
 */
export class RecognitionLoop {
  private video: HTMLVideoElement
  private cb: LoopCallbacks
  private intervalMs: number
  private cameraId?: string
  private sessionId?: string
  private timer: ReturnType<typeof setInterval> | null = null
  private ticking = false
  private running = false
  private tracker = new LivenessTracker()

  constructor(video: HTMLVideoElement, cb: LoopCallbacks, opts: RecognitionLoopOptions = {}) {
    this.video = video
    this.cb = cb
    this.intervalMs = Math.max(MIN_INTERVAL_MS, opts.intervalMs ?? DEFAULT_INTERVAL_MS)
    this.cameraId = opts.cameraId
    this.sessionId = opts.sessionId
  }

  /** Loads the engine (idempotent) and starts the tick loop. */
  async start(): Promise<void> {
    if (this.running) return
    if (typeof window === 'undefined') {
      throw new Error('RecognitionLoop requires a browser environment')
    }
    await loadFaceEngine()
    this.tracker.reset()
    this.running = true
    this.schedule()
    // First tick immediately — gives instant feedback after loading.
    void this.tick()
  }

  /** Stops the loop and clears liveness history. Safe to call repeatedly. */
  stop(): void {
    this.running = false
    if (this.timer !== null) {
      clearInterval(this.timer)
      this.timer = null
    }
    this.tracker.reset()
  }

  isRunning(): boolean {
    return this.running
  }

  /** Change the tick interval; reschedules immediately when running. */
  setIntervalMs(ms: number): void {
    this.intervalMs = Math.max(MIN_INTERVAL_MS, ms)
    if (this.running) this.schedule()
  }

  /** Bind recognition to an attendance session (or unbind with undefined). */
  setSession(sessionId?: string): void {
    this.sessionId = sessionId
  }

  /** Tag observations with a camera id (or untag with undefined). */
  setCameraId(cameraId?: string): void {
    this.cameraId = cameraId
  }

  // ── internals ────────────────────────────────────────────────
  private schedule(): void {
    if (this.timer !== null) {
      clearInterval(this.timer)
      this.timer = null
    }
    this.timer = setInterval(() => {
      void this.tick()
    }, this.intervalMs)
  }

  private async tick(): Promise<void> {
    if (!this.running || this.ticking) return
    this.ticking = true
    try {
      const video = this.video
      // Not streaming yet (readyState < HAVE_CURRENT_DATA) → skip silently.
      if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return

      // 1) Detect (throws only if engine somehow unloaded).
      const faces = await detectFaces(video)

      // 2) No face → UI callback only, NO API call (avoids junk events).
      if (faces.length === 0) {
        this.cb.onFrame?.([], [], [])
        return
      }

      // 3) Quality + liveness per face (coords are intrinsic video px).
      const frameW = video.videoWidth
      const frameH = video.videoHeight
      const quality = faces.map((f) => computeQuality(f, frameW, frameH, video))
      const liveness = faces.map((f, i) => this.tracker.observe(i, f.box, f.landmarks, frameW))
      this.cb.onFrame?.(faces, quality, liveness)

      // 4) Submit real observations to the server (it owns matching).
      const body = {
        faces: faces.map((f, i) => ({
          embedding: f.descriptor,
          qualityScore: quality[i].score,
          livenessScore: liveness[i].score,
          snapshot: captureThumbnail(video, f.box),
        })),
        cameraId: this.cameraId,
        sessionId: this.sessionId,
      }
      const res = await fetch(PROCESS_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        credentials: 'include',
      })

      let payload: unknown = null
      try {
        payload = await res.json()
      } catch {
        // Non-JSON body → handled below via HTTP status.
      }
      const envelope = payload as ApiResponse<RecognitionResponse> | null

      if (res.ok && envelope?.success) {
        const data: RecognitionResponse = envelope.data
        const results: RecognitionFaceResult[] = data.results
        this.cb.onResult({ ...data, results })
      } else {
        const message =
          envelope && !envelope.success && envelope.error?.message
            ? envelope.error.message
            : `Recognition request failed (HTTP ${res.status})`
        this.cb.onError(new Error(message))
      }
    } catch (err) {
      this.cb.onError(err instanceof Error ? err : new Error(String(err)))
    } finally {
      this.ticking = false
    }
  }
}
