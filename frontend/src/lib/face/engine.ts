// ═══════════════════════════════════════════════════════════════
// AttendX AI — Client-side face engine (face-api.js wrapper)
// REAL computer-vision pipeline: detection → landmarks → 128-d
// FaceNet descriptors + frame quality analysis. No simulation.
//
// Runtime: vendored IIFE build served at /vendor/face-api.js
// (exposes window.faceapi). Model weights served from /models.
// Only tiny_face_detector / face_landmark_68 / face_recognition
// are shipped — do NOT attempt other models.
// ═══════════════════════════════════════════════════════════════

import type * as FaceApiNS from '@vladmandic/face-api'

// ── Globals ────────────────────────────────────────────────────
declare global {
  interface Window {
    /** Vendored face-api IIFE build (public/vendor/face-api.js) */
    faceapi?: typeof FaceApiNS
  }
}

// ── Public types ───────────────────────────────────────────────
export type FaceSource = HTMLVideoElement | HTMLImageElement | HTMLCanvasElement

export type FaceBox = { x: number; y: number; width: number; height: number }

export interface DetectedFace {
  /** Pixel coordinates in the SOURCE frame (intrinsic video/image dimensions). */
  box: FaceBox
  /** Detector confidence 0..1 */
  score: number
  /** 128-d FaceNet descriptor */
  descriptor: number[]
  /** 68 landmark points (pixel coords in the SOURCE frame) */
  landmarks: { x: number; y: number }[]
}

export interface QualityReport {
  /** 0..1 (1 = no issues) */
  score: number
  /** Human-readable problems found (empty = perfect) */
  issues: string[]
}

export interface EngineInfo {
  name: 'facenet128-resnet'
  version: 'v1'
  dimension: 128
}

// ── Constants ──────────────────────────────────────────────────
const FACEAPI_SCRIPT_SRC = '/vendor/face-api.js'
const MODELS_BASE_URI = '/models'
const TFD_INPUT_SIZE = 320
const TFD_SCORE_THRESHOLD = 0.5

/** Below this mean absolute gradient (0..255 scale, 64×64 gray ROI) a face is considered blurry. */
const BLUR_GRADIENT_THRESHOLD = 10
/** Mean luma thresholds for the face ROI. */
const DARK_LUMA = 40
const BRIGHT_LUMA = 220
/** Face box must not touch the frame border within this many px. */
const EDGE_MARGIN_PX = 4

// Quality penalties per issue
const PENALTY_SMALL = 0.35
const PENALTY_BLUR = 0.3
const PENALTY_EXPOSURE = 0.25
const PENALTY_EDGE = 0.2

// ── Module state ───────────────────────────────────────────────
let enginePromise: Promise<void> | null = null
let engineReady = false

// ── Engine info ────────────────────────────────────────────────
/** Static descriptor of the recognition model stack. */
export function getEngineInfo(): EngineInfo {
  return { name: 'facenet128-resnet', version: 'v1', dimension: 128 }
}

/** True once the script AND all three model weight sets are loaded. */
export function isEngineReady(): boolean {
  return engineReady
}

// ── Script injection ───────────────────────────────────────────
function findInjectedScript(): HTMLScriptElement | null {
  return document.querySelector<HTMLScriptElement>(
    'script[data-attendx-faceapi], script[src="/vendor/face-api.js"]'
  )
}

function injectFaceApiScript(): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const existing = findInjectedScript()
    if (existing) {
      if (window.faceapi?.nets) {
        resolve()
        return
      }
      existing.addEventListener('load', () => {
        if (window.faceapi?.nets) resolve()
        else
          reject(
            new Error(
              'face-api script finished loading but window.faceapi is missing — the vendored IIFE build at /vendor/face-api.js looks corrupted. Re-copy the IIFE bundle from @vladmandic/face-api/dist/face-api.js.'
            )
          )
      })
      existing.addEventListener('error', () => {
        reject(new Error(`Failed to load ${FACEAPI_SCRIPT_SRC} — file missing or unreachable.`))
      })
      return
    }

    const script = document.createElement('script')
    script.src = FACEAPI_SCRIPT_SRC
    script.async = true
    script.dataset.attendxFaceapi = 'true'
    script.onload = () => {
      // The IIFE assigns `var faceapi = ...` at top level → window.faceapi.
      if (window.faceapi?.nets) {
        resolve()
      } else {
        reject(
          new Error(
            'face-api script finished loading but window.faceapi is missing — the vendored IIFE build at /vendor/face-api.js looks corrupted. Re-copy the IIFE bundle from @vladmandic/face-api/dist/face-api.js.'
          )
        )
      }
    }
    script.onerror = () => {
      reject(
        new Error(
          `Failed to load ${FACEAPI_SCRIPT_SRC} — make sure the vendored bundle exists in public/vendor and is served correctly.`
        )
      )
    }
    document.head.appendChild(script)
  })
}

// ── Engine loading (idempotent singleton) ──────────────────────
/**
 * Loads the face-api runtime + all three model weight sets.
 * Idempotent: concurrent callers share one promise; subsequent
 * calls resolve immediately once ready. Failed loads allow retry.
 *
 * Progress messages (best-effort, UX only):
 *  - 'Loading face-api runtime…'
 *  - 'Loading tiny face detector…'
 *  - 'Loading 68-point face landmarks…'
 *  - 'Loading face recognition (128-d)…'
 *  - 'Warming up…'
 *  - 'Face engine ready'
 */
export async function loadFaceEngine(onProgress?: (msg: string) => void): Promise<void> {
  if (typeof window === 'undefined') {
    throw new Error('Face engine can only be loaded in a browser environment')
  }
  if (engineReady) return
  if (enginePromise) return enginePromise

  enginePromise = (async () => {
    onProgress?.('Loading face-api runtime…')
    await injectFaceApiScript()
    const faceapi = window.faceapi
    if (!faceapi) throw new Error('window.faceapi unavailable after script load')

    const models: Array<{ label: string; net: { loadFromUri(uri: string): Promise<void>; isLoaded: boolean } }> = [
      { label: 'Loading tiny face detector…', net: faceapi.nets.tinyFaceDetector },
      { label: 'Loading 68-point face landmarks…', net: faceapi.nets.faceLandmark68Net },
      { label: 'Loading face recognition (128-d)…', net: faceapi.nets.faceRecognitionNet },
    ]
    for (const model of models) {
      if (model.net.isLoaded) continue
      onProgress?.(model.label)
      await model.net.loadFromUri(MODELS_BASE_URI)
    }

    onProgress?.('Warming up…')
    try {
      // One throwaway inference forces TFJS backend init + WebGL shader
      // compilation so the first live frame is not slowed down.
      const warm = document.createElement('canvas')
      warm.width = 64
      warm.height = 64
      const wctx = warm.getContext('2d')
      if (wctx) {
        wctx.fillStyle = '#808080'
        wctx.fillRect(0, 0, warm.width, warm.height)
      }
      await faceapi
        .detectAllFaces(
          warm,
          new faceapi.TinyFaceDetectorOptions({ inputSize: TFD_INPUT_SIZE, scoreThreshold: TFD_SCORE_THRESHOLD })
        )
        .withFaceLandmarks()
        .withFaceDescriptors()
    } catch (err) {
      console.warn('[AttendX AI] engine warmup skipped:', err)
    }

    engineReady = true
    onProgress?.('Face engine ready')
  })()

  try {
    await enginePromise
  } catch (err) {
    // Allow a later retry after a failed load.
    enginePromise = null
    engineReady = false
    throw err
  }
}

// ── Detection ──────────────────────────────────────────────────
/**
 * Detects all faces in the source and computes landmarks + 128-d descriptors.
 * Coordinates are in the source's intrinsic pixel space (videoWidth /
 * naturalWidth), NOT CSS pixels.
 *
 * Throws 'Face engine not loaded' if loadFaceEngine() has not completed.
 * Per-call inference errors are logged and returned as [] (never throws
 * for "no face").
 */
export async function detectFaces(source: FaceSource): Promise<DetectedFace[]> {
  if (typeof window === 'undefined' || !window.faceapi || !engineReady) {
    throw new Error('Face engine not loaded')
  }
  const faceapi = window.faceapi
  try {
    const results = await faceapi
      .detectAllFaces(
        source,
        new faceapi.TinyFaceDetectorOptions({ inputSize: TFD_INPUT_SIZE, scoreThreshold: TFD_SCORE_THRESHOLD })
      )
      .withFaceLandmarks()
      .withFaceDescriptors()

    return results.map((r) => ({
      box: {
        x: r.detection.box.x,
        y: r.detection.box.y,
        width: r.detection.box.width,
        height: r.detection.box.height,
      },
      score: r.detection.score,
      descriptor: Array.from(r.descriptor),
      landmarks: r.landmarks.positions.map((p) => ({ x: p.x, y: p.y })),
    }))
  } catch (err) {
    console.warn('[AttendX AI] face detection failed for this frame:', err)
    return []
  }
}

// ── Internal pixel helpers ─────────────────────────────────────
function getSourceSize(source: FaceSource): { w: number; h: number } {
  if (typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement) {
    return { w: source.videoWidth, h: source.videoHeight }
  }
  if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
    return { w: source.naturalWidth, h: source.naturalHeight }
  }
  return { w: source.width, h: source.height }
}

interface RoiGray {
  gray: Float32Array
  size: number
}

/**
 * Draws the face ROI from the source onto a size×size canvas and returns
 * per-pixel luma. Returns null when the source is not ready or the canvas
 * is tainted (cross-origin) — pixel checks are then skipped gracefully.
 */
function readRoiGray(source: FaceSource, box: FaceBox, size: number): RoiGray | null {
  try {
    const { w: srcW, h: srcH } = getSourceSize(source)
    if (!srcW || !srcH) return null
    const sx = Math.max(0, Math.floor(box.x))
    const sy = Math.max(0, Math.floor(box.y))
    const sw = Math.min(srcW - sx, Math.ceil(box.width))
    const sh = Math.min(srcH - sy, Math.ceil(box.height))
    if (sw <= 2 || sh <= 2) return null

    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, size, size)
    const data = ctx.getImageData(0, 0, size, size).data

    const gray = new Float32Array(size * size)
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      gray[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
    }
    return { gray, size }
  } catch {
    return null
  }
}

// ── Quality analysis ───────────────────────────────────────────
/**
 * REAL quality checks on a detected face:
 *  - face size  (≥ 9% of frame width AND ≥ 60 px)
 *  - blur       (mean absolute horizontal+vertical gradient of a 64×64 gray ROI)
 *  - exposure   (mean luma of the ROI: <40 'Too dark', >220 'Too bright')
 *  - framing    (box touching the frame border within 4 px → 'Move fully into frame')
 *
 * Penalties: small −0.35, blur −0.3, exposure −0.25, edge −0.2; clamped 0..1.
 *
 * `source` is optional but STRONGLY recommended — without it the blur and
 * exposure checks are skipped (no pixels available) and only geometric
 * checks run. Callers (loop.ts / enroll.ts) always pass the video/image.
 *
 * `frameW`/`frameH` must be the source's INTRINSIC dimensions
 * (video.videoWidth / img.naturalWidth), matching DetectedFace.box coords.
 */
export function computeQuality(
  face: DetectedFace,
  frameW: number,
  frameH: number,
  source?: FaceSource
): QualityReport {
  if (typeof window === 'undefined') {
    return { score: 0, issues: ['Face quality analysis requires a browser environment'] }
  }

  const issues: string[] = []
  let score = 1
  const { box } = face

  // 1) Face too small → heavy penalty (bad descriptors downstream)
  if (box.width < 0.09 * frameW || box.width < 60) {
    issues.push('Face too small — move closer')
    score -= PENALTY_SMALL
  }

  // 2) Touching the frame edge → subject partially out of view
  if (
    box.x < EDGE_MARGIN_PX ||
    box.y < EDGE_MARGIN_PX ||
    box.x + box.width > frameW - EDGE_MARGIN_PX ||
    box.y + box.height > frameH - EDGE_MARGIN_PX
  ) {
    issues.push('Move fully into frame')
    score -= PENALTY_EDGE
  }

  // 3) Pixel checks (blur / exposure) — need the actual source frame
  if (source) {
    const roi = readRoiGray(source, box, 64)
    if (roi) {
      const { gray, size } = roi

      // Exposure: mean luma of the ROI
      let lumaSum = 0
      for (let i = 0; i < gray.length; i++) lumaSum += gray[i]
      const meanLuma = lumaSum / gray.length
      if (meanLuma < DARK_LUMA) {
        issues.push('Too dark')
        score -= PENALTY_EXPOSURE
      } else if (meanLuma > BRIGHT_LUMA) {
        issues.push('Too bright')
        score -= PENALTY_EXPOSURE
      }

      // Sharpness: mean absolute central-difference gradient (Laplacian-ish).
      // Flat / defocused / motion-blurred faces have very low gradient energy.
      let gradSum = 0
      let count = 0
      for (let y = 1; y < size - 1; y++) {
        for (let x = 1; x < size - 1; x++) {
          const idx = y * size + x
          const gx = Math.abs(gray[idx + 1] - gray[idx - 1])
          const gy = Math.abs(gray[idx + size] - gray[idx - size])
          gradSum += gx + gy
          count++
        }
      }
      const meanGrad = count > 0 ? gradSum / count : 0
      if (meanGrad < BLUR_GRADIENT_THRESHOLD) {
        issues.push('Image looks blurry — hold still & improve lighting')
        score -= PENALTY_BLUR
      }
    }
  }

  return { score: Math.min(1, Math.max(0, score)), issues }
}

// ── Thumbnail capture ──────────────────────────────────────────
/**
 * Captures the face ROI as a small JPEG data-URL (max side ≤ maxSize,
 * never upscaled). Used for privacy-friendly event snapshots.
 * Returns undefined on any failure (cross-origin taint, source not ready).
 */
export function captureThumbnail(source: FaceSource, box: FaceBox, maxSize = 96): string | undefined {
  if (typeof window === 'undefined') return undefined
  try {
    const { w: srcW, h: srcH } = getSourceSize(source)
    if (!srcW || !srcH) return undefined
    const sx = Math.max(0, Math.floor(box.x))
    const sy = Math.max(0, Math.floor(box.y))
    const sw = Math.min(srcW - sx, Math.ceil(box.width))
    const sh = Math.min(srcH - sy, Math.ceil(box.height))
    if (sw <= 1 || sh <= 1) return undefined

    const scale = Math.min(1, maxSize / Math.max(sw, sh))
    const w = Math.max(8, Math.round(sw * scale))
    const h = Math.max(8, Math.round(sh * scale))

    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, w, h)
    return canvas.toDataURL('image/jpeg', 0.6)
  } catch {
    return undefined
  }
}

// ── Overlay drawing ────────────────────────────────────────────
function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.arcTo(x + w, y, x + w, y + radius, radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius)
  ctx.lineTo(x + radius, y + h)
  ctx.arcTo(x, y + h, x, y + h - radius, radius)
  ctx.lineTo(x, y + radius)
  ctx.arcTo(x, y, x + radius, y, radius)
  ctx.closePath()
}

/**
 * Draws detection overlays onto a canvas sized to the video's client area
 * (× devicePixelRatio). The video element is displayed UNMIRRORED, so box
 * coordinates map directly from intrinsic video space to canvas space.
 *
 * `fit` must match the CSS `object-fit` used by the video element:
 *   • 'natural' — video rendered at its intrinsic aspect ratio (`block w-full`),
 *     so client area == displayed video area.
 *   • 'cover'   — video uses `object-cover` inside a fixed-aspect container;
 *     the stream is uniformly scaled to COVER the box and center-cropped, so
 *     overlay boxes must apply the same transform to stay aligned.
 * Labels are optional; a chip above each box shows the text
 * (dark background, white 12px text). Safe to call every animation frame.
 */
export type VideoFit = 'natural' | 'cover'

export function drawFaceBoxes(
  canvas: HTMLCanvasElement,
  video: HTMLVideoElement,
  faces: DetectedFace[],
  labels?: (i: number) => string | undefined,
  fit: VideoFit = 'natural'
): void {
  if (typeof window === 'undefined') return
  const dpr = window.devicePixelRatio || 1
  const clientW = video.clientWidth
  const clientH = video.clientHeight
  const videoW = video.videoWidth
  const videoH = video.videoHeight
  if (!clientW || !clientH || !videoW || !videoH) return

  const W = Math.round(clientW * dpr)
  const H = Math.round(clientH * dpr)
  if (canvas.width !== W) canvas.width = W
  if (canvas.height !== H) canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  ctx.clearRect(0, 0, W, H)

  // Map intrinsic video coords → displayed canvas coords for the chosen fit.
  let originX: number, originY: number, scale: number
  if (fit === 'cover') {
    // object-cover: uniform scale = max(W/vw, H/vh), centered crop.
    scale = Math.max(W / videoW, H / videoH)
    originX = (W - videoW * scale) / 2
    originY = (H - videoH * scale) / 2
  } else {
    // natural layout: the client area already matches the displayed video.
    scale = W / videoW
    originX = 0
    originY = 0
  }

  for (let i = 0; i < faces.length; i++) {
    const face = faces[i]
    const x = face.box.x * scale + originX
    const y = face.box.y * scale + originY
    const w = face.box.width * scale
    const h = face.box.height * scale

    ctx.lineWidth = 2 * dpr
    ctx.strokeStyle = '#10b981'
    roundRectPath(ctx, x, y, w, h, Math.min(12 * dpr, w / 2, h / 2))
    ctx.stroke()

    const label = labels?.(i)
    if (label) {
      const fontSize = 12 * dpr
      ctx.font = `600 ${fontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`
      ctx.textBaseline = 'top'
      const padX = 6 * dpr
      const padY = 4 * dpr
      const textW = ctx.measureText(label).width
      const chipW = textW + padX * 2
      const chipH = fontSize + padY * 2
      let chipY = y - chipH - 4 * dpr
      if (chipY < 0) chipY = y + 4 * dpr // flip below the box top when clipped
      const chipX = Math.max(0, Math.min(x, W - chipW))

      ctx.fillStyle = 'rgba(2, 6, 23, 0.78)'
      roundRectPath(ctx, chipX, chipY, chipW, chipH, 4 * dpr)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.fillText(label, chipX + padX, chipY + padY)
    }
  }
}
