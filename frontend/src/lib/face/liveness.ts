// ═══════════════════════════════════════════════════════════════
// AttendX AI — Client-side liveness heuristic (passive motion analysis)
//
// REAL signal, no randomness: a live face exhibits constant micro-movements
// (landmark jitter, head drift). A static photo held up to the camera
// produces a nearly frozen landmark field → motion energy ≈ 0 → fails.
// ═══════════════════════════════════════════════════════════════

import type { FaceBox } from './engine'

// ── Types ──────────────────────────────────────────────────────
export interface LivenessReading {
  /** 0..1 motion-energy score (0.5 = neutral / insufficient data) */
  score: number
  /** score ≥ minScore */
  passed: boolean
}

interface Observation {
  /** box center x (source px) */
  cx: number
  /** box center y (source px) */
  cy: number
  /** box width (source px) — normalization baseline */
  boxW: number
  /** normalized mean landmark displacement vs the PREVIOUS observation
   *  (mean pairwise delta / box width). null for the very first observation. */
  dispNorm: number | null
  /** flat [x0,y0,x1,y1,…] landmark snapshot for the next pairwise comparison */
  points: Float32Array | null
  /** timestamp of this observation (ms, monotonic where available) */
  t: number
}

interface Slot {
  samples: Observation[]
  lastSeen: number
}

// ── Constants ──────────────────────────────────────────────────
/** Slots not observed for longer than this are expired (face left and re-entered). */
const STALE_AFTER_MS = 3000
/** Weight of landmark displacement vs box-center drift in the motion mix. */
const LANDMARK_WEIGHT = 0.6
const DRIFT_WEIGHT = 0.4
/** Multiplier turning average motion energy into a 0..1 score. */
const MOTION_SCALE = 40
/** Neutral score while there is not enough data to judge. */
const NEUTRAL_SCORE = 0.5

function now(): number {
  if (typeof performance !== 'undefined') return performance.now()
  return Date.now()
}

// ── Tracker ────────────────────────────────────────────────────
/**
 * Sliding-window motion tracker, one slot per face index within a frame.
 *
 * Per observation the tracker stores box center, box width, the normalized
 * mean landmark displacement vs the previous frame, and the inter-frame
 * timestamp. Motion energy per interval:
 *
 *   motion = 0.6 · (mean landmark delta / boxWidth)          ← intrinsic motion
 *          + 0.4 · (box-center drift px / frameWidth)        ← global motion
 *
 * Score = clamp(avg(motion over window) × 40, 0, 1).
 *
 * First observation of a slot (or right after a stale-slot reset) yields the
 * NEUTRAL score 0.5 with passed = true — intentionally lenient so users are
 * not blocked during the first seconds of tracking; genuine photo spoofing
 * fails within a few frames as real interval samples accumulate.
 *
 * Coordinates must be in the source's intrinsic pixel space (videoWidth),
 * matching DetectedFace.box / DetectedFace.landmarks.
 */
export class LivenessTracker {
  private slots = new Map<number, Slot>()

  constructor(
    private windowSize = 6,
    private minScore = 0.35
  ) {}

  /**
   * Records one observation for `faceIndex` and returns the current
   * liveness reading for that slot.
   */
  observe(
    faceIndex: number,
    box: FaceBox,
    landmarks: { x: number; y: number }[],
    frameW: number
  ): LivenessReading {
    const t = now()

    // Auto-expire stale slots: a face that disappeared for >3s restarts fresh
    // (prevents a spoof photo "inheriting" a live person's motion history).
    const existing = this.slots.get(faceIndex)
    let slot: Slot
    if (existing && t - existing.lastSeen <= STALE_AFTER_MS) {
      slot = existing
    } else {
      slot = { samples: [], lastSeen: t }
      this.slots.set(faceIndex, slot)
    }
    slot.lastSeen = t

    const prev = slot.samples.length > 0 ? slot.samples[slot.samples.length - 1] : null
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2
    const boxW = Math.max(box.width, 1)

    // Normalized mean landmark displacement vs previous frame
    let dispNorm: number | null = null
    if (prev && landmarks.length > 0 && prev.points) {
      const n = Math.min(landmarks.length, prev.points.length / 2)
      if (n > 0) {
        let sum = 0
        for (let i = 0; i < n; i++) {
          const dx = landmarks[i].x - prev.points[i * 2]
          const dy = landmarks[i].y - prev.points[i * 2 + 1]
          sum += Math.sqrt(dx * dx + dy * dy)
        }
        dispNorm = sum / n / boxW
      }
    }

    slot.samples.push({
      cx,
      cy,
      boxW,
      dispNorm,
      points: landmarks.length > 0 ? Float32Array.from(landmarks.flatMap((p) => [p.x, p.y])) : null,
      t,
    })
    while (slot.samples.length > this.windowSize) slot.samples.shift()

    // Aggregate motion over the window: for each pair of consecutive
    // observations compute the weighted motion energy.
    let motionSum = 0
    let intervals = 0
    for (let i = 1; i < slot.samples.length; i++) {
      const cur = slot.samples[i]
      const prior = slot.samples[i - 1]
      const drift =
        Math.sqrt((cur.cx - prior.cx) ** 2 + (cur.cy - prior.cy) ** 2) / Math.max(frameW, 1)
      const motion = LANDMARK_WEIGHT * (cur.dispNorm ?? 0) + DRIFT_WEIGHT * drift
      motionSum += motion
      intervals++
    }

    if (intervals === 0) {
      // First observation → neutral, do not block the first seconds.
      return { score: NEUTRAL_SCORE, passed: true }
    }

    const score = Math.min(1, Math.max(0, (motionSum / intervals) * MOTION_SCALE))
    return { score, passed: score >= this.minScore }
  }

  /** Clears one slot (faceIndex) or the whole tracker when omitted. */
  reset(faceIndex?: number): void {
    if (faceIndex === undefined) this.slots.clear()
    else this.slots.delete(faceIndex)
  }
}
