// ═══════════════════════════════════════════════════════════════
// AttendX AI — Face enrollment sampler
//
// Produces real, quality-gated 128-d samples for POST /api/v1/students/:id
// (or /api/v1/face) enrollment: webcam captures and uploaded photos.
// ═══════════════════════════════════════════════════════════════

import { captureThumbnail, computeQuality, detectFaces, isEngineReady, loadFaceEngine } from './engine'
import type { DetectedFace, FaceSource, QualityReport } from './engine'

// ── Public types ───────────────────────────────────────────────
export type EnrollmentSampleSource = 'WEBCAM_CAPTURE' | 'IMAGE_UPLOAD'

export interface EnrollmentSample {
  /** 128-d FaceNet descriptor */
  embedding: number[]
  /** 0..1 (already gated: ≥ 0.5) */
  qualityScore: number
  source: EnrollmentSampleSource
  /** small JPEG data-URL thumbnail (optional) */
  snapshot?: string
  /** quality issues detected at capture time (empty = clean) */
  issues: string[]
}

export type EnrollmentCaptureResult = EnrollmentSample | { error: string }

export interface EnrollmentBatchResult {
  samples: EnrollmentSample[]
  errors: string[]
}

// ── Helpers ────────────────────────────────────────────────────
function getIntrinsicSize(source: FaceSource): { w: number; h: number } {
  if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
    return { w: source.naturalWidth, h: source.naturalHeight }
  }
  if (typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement) {
    return { w: source.videoWidth, h: source.videoHeight }
  }
  return { w: source.width, h: source.height }
}

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not decode image file'))
    img.src = url
  })
}

// ── Single capture ─────────────────────────────────────────────
/**
 * Detects exactly one face in the source and returns a quality-gated
 * enrollment sample. Never throws for user-facing problems — returns
 * `{ error }` with an actionable message instead:
 *  - 0 faces   → 'No face detected — center your face in the frame'
 *  - >1 faces  → 'Multiple faces detected — ensure only one person is in frame'
 *  - quality < 0.5 → the quality issues joined with '; '
 *
 * The source element must be playing/loaded (videoWidth/naturalWidth > 0).
 * `source` determines the sample source tag: <img> → IMAGE_UPLOAD,
 * <video> → WEBCAM_CAPTURE.
 */
export async function captureEnrollmentSample(
  source: HTMLVideoElement | HTMLImageElement
): Promise<EnrollmentCaptureResult> {
  if (typeof window === 'undefined') {
    return { error: 'Enrollment capture requires a browser environment' }
  }

  // Ensure the engine is ready (idempotent, safe to call repeatedly).
  if (!isEngineReady()) {
    try {
      await loadFaceEngine()
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : 'Failed to load the face engine',
      }
    }
  }

  let faces: DetectedFace[]
  try {
    faces = await detectFaces(source)
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Face detection failed' }
  }

  if (faces.length === 0) {
    return { error: 'No face detected — center your face in the frame' }
  }
  if (faces.length > 1) {
    return { error: 'Multiple faces detected — ensure only one person is in frame' }
  }

  const face = faces[0]
  const { w, h } = getIntrinsicSize(source)
  if (!w || !h) {
    return { error: 'Source is not ready yet — try again in a moment' }
  }

  const quality: QualityReport = computeQuality(face, w, h, source)
  if (quality.score < 0.5) {
    return { error: quality.issues.join('; ') || 'Capture quality too low — try again' }
  }

  const sampleSource: EnrollmentSampleSource =
    typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement
      ? 'IMAGE_UPLOAD'
      : 'WEBCAM_CAPTURE'

  return {
    embedding: face.descriptor,
    qualityScore: quality.score,
    source: sampleSource,
    snapshot: captureThumbnail(source, face.box),
    issues: quality.issues,
  }
}

// ── Human hint ─────────────────────────────────────────────────
/** Human-readable one-liner for a quality report. */
export function summarizeQuality(q: QualityReport): string {
  if (q.issues.length === 0) return 'Good capture quality'
  return q.issues.join('; ')
}

// ── Batch upload ───────────────────────────────────────────────
/**
 * Processes a batch of uploaded image files into enrollment samples.
 * Per-file failures are collected (never abort the batch) as
 * `"<filename>: <reason>"`. Object URLs are always revoked.
 * Only samples with qualityScore ≥ 0.5 are returned.
 */
export async function samplesFromImageFiles(
  files: File[],
  onProgress?: (done: number, total: number) => void
): Promise<EnrollmentBatchResult> {
  const samples: EnrollmentSample[] = []
  const errors: string[] = []

  if (typeof window === 'undefined') {
    return { samples, errors: ['Image enrollment requires a browser environment'] }
  }

  const total = files.length
  let done = 0

  for (const file of files) {
    const url = URL.createObjectURL(file)
    try {
      const img = await loadHtmlImage(url)
      const result = await captureEnrollmentSample(img)
      if ('error' in result) {
        errors.push(`${file.name}: ${result.error}`)
      } else if (result.qualityScore >= 0.5) {
        samples.push(result)
      } else {
        errors.push(`${file.name}: capture quality too low (${Math.round(result.qualityScore * 100)}%)`)
      }
    } catch (err) {
      errors.push(`${file.name}: ${err instanceof Error ? err.message : 'Failed to read image'}`)
    } finally {
      URL.revokeObjectURL(url)
      done++
      onProgress?.(done, total)
    }
  }

  return { samples, errors }
}
