'use client'

// ═══════════════════════════════════════════════════════════════
// AttendX AI — Face enrollment dialog
// Two modes: live webcam capture (real face-api.js detection +
// quality gating) and photo upload batch extraction. Produces
// REAL 128-d samples via the client face engine and enrolls them
// through POST /api/v1/students/:id/face.
// ═══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, ImagePlus, Loader2, RefreshCw, ScanFace, TriangleAlert, X } from 'lucide-react'
import { toast } from 'sonner'
import type { FaceEnrollResponse } from '@/types'
import {
  captureEnrollmentSample,
  computeQuality,
  detectFaces,
  drawFaceBoxes,
  isEngineReady,
  loadFaceEngine,
  samplesFromImageFiles,
  summarizeQuality,
} from '@/lib/face'
import type { EnrollmentSample, QualityReport } from '@/lib/face'
import { ApiError, apiPost } from '@/lib/api-client'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import { PRIMARY_BTN } from './common'

const MAX_SAMPLES = 8
const RECOMMENDED_MIN = 3

export interface FaceEnrollmentDialogProps {
  student: { id: string; studentId: string; fullName: string; profileImage: string | null } | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onEnrolled: () => void
}

type CameraState = 'idle' | 'starting' | 'live' | 'error'

export function FaceEnrollmentDialog({ student, open, onOpenChange, onEnrolled }: FaceEnrollmentDialogProps) {
  // ── Engine state ───────────────────────────────────────────────
  const [engineStatus, setEngineStatus] = useState('')
  const [engineReady, setEngineReady] = useState(false)
  const [engineError, setEngineError] = useState<string | null>(null)

  // ── Mode + camera ──────────────────────────────────────────────
  const [mode, setMode] = useState<'webcam' | 'upload'>('webcam')
  const [cameraState, setCameraState] = useState<CameraState>('idle')
  const [cameraError, setCameraError] = useState<string | null>(null)

  // ── Live preview guidance ─────────────────────────────────────
  const [guidance, setGuidance] = useState('Waiting for the camera…')

  // ── Samples + submission ───────────────────────────────────────
  const [samples, setSamples] = useState<EnrollmentSample[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null)
  const [uploadErrors, setUploadErrors] = useState<string[]>([])

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const detectingRef = useRef(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // ── Camera helpers ─────────────────────────────────────────────
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    const video = videoRef.current
    if (video) video.srcObject = null
    setCameraState('idle')
    setGuidance('Waiting for the camera…')
  }, [])

  const startCamera = useCallback(async () => {
    if (streamRef.current) return
    setCameraError(null)
    setCameraState('starting')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      })
      streamRef.current = stream
      const video = videoRef.current
      if (video) {
        video.srcObject = stream
        try {
          await video.play()
        } catch {
          // autoplay may reject until a user gesture — capture button still works
        }
      }
      setCameraState('live')
    } catch (err) {
      const name = err instanceof DOMException ? err.name : ''
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setCameraError(
          'Camera access was denied. Allow camera permission in your browser, or switch to the "Upload photos" tab instead.'
        )
      } else if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NotReadableError') {
        setCameraError('No usable camera was found on this device. Switch to the "Upload photos" tab instead.')
      } else {
        setCameraError(err instanceof Error ? err.message : 'Could not start the camera')
      }
      setCameraState('error')
    }
  }, [])

  // ── Load engine when the dialog opens ─────────────────────────
  useEffect(() => {
    if (!open) return
    let cancelled = false
    setEngineError(null)
    if (isEngineReady()) {
      setEngineReady(true)
      return
    }
    setEngineReady(false)
    setEngineStatus('Loading face engine…')
    loadFaceEngine((msg) => {
      if (!cancelled) setEngineStatus(msg)
    })
      .then(() => {
        if (!cancelled) setEngineReady(true)
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setEngineError(err instanceof Error ? err.message : 'Failed to load the face engine')
        }
      })
    return () => {
      cancelled = true
    }
  }, [open])

  // ── Reset + stop camera when the dialog closes ────────────────
  useEffect(() => {
    if (open) return
    stopCamera()
    setSamples([])
    setUploadErrors([])
    setUploadProgress(null)
    setSubmitting(false)
    setMode('webcam')
    setCameraError(null)
  }, [open, stopCamera])

  // ── Unmount safety ─────────────────────────────────────────────
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop())
        streamRef.current = null
      }
    }
  }, [])

  // ── Auto-start webcam when tab + engine are ready ─────────────
  useEffect(() => {
    if (!open || mode !== 'webcam' || !engineReady || cameraState !== 'idle') return
    void startCamera()
  }, [open, mode, engineReady, cameraState, startCamera])

  // ── Live detection preview (~600ms interval) ───────────────────
  useEffect(() => {
    if (!open || mode !== 'webcam' || cameraState !== 'live' || !engineReady) return
    let cancelled = false

    const tick = async () => {
      const video = videoRef.current
      const canvas = canvasRef.current
      if (!video || !canvas || detectingRef.current) return
      if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return

      detectingRef.current = true
      try {
        const faces = await detectFaces(video)
        if (cancelled) return
        const vW = video.videoWidth
        const vH = video.videoHeight
        const qualities: QualityReport[] = faces.map((f) => computeQuality(f, vW, vH, video))
        drawFaceBoxes(
          canvas,
          video,
          faces,
          (i) => {
            const q = qualities[i]
            if (!q) return undefined
            const pctLabel = `${Math.round(q.score * 100)}%`
            return q.issues.length > 0 ? `${pctLabel} · ${q.issues[0]}` : pctLabel
          },
          'cover' // preview <video> uses object-cover inside an aspect-video box
        )
        if (faces.length === 0) {
          setGuidance('No face detected — center your face in the frame')
        } else if (faces.length > 1) {
          setGuidance('Multiple faces detected — ensure only one person is in frame')
        } else {
          setGuidance(summarizeQuality(qualities[0]))
        }
      } finally {
        detectingRef.current = false
      }
    }

    void tick()
    const intervalId = window.setInterval(() => void tick(), 600)
    return () => {
      cancelled = true
      window.clearInterval(intervalId)
      detectingRef.current = false
    }
  }, [open, mode, cameraState, engineReady])

  // ── Sample capture ─────────────────────────────────────────────
  const handleCapture = async () => {
    const video = videoRef.current
    if (!video || video.readyState < 2) {
      toast.error('Camera is not ready yet — give it a second')
      return
    }
    if (samples.length >= MAX_SAMPLES) {
      toast.warning(`You can enroll at most ${MAX_SAMPLES} samples`)
      return
    }
    const result = await captureEnrollmentSample(video)
    if ('error' in result) {
      toast.error(result.error)
      return
    }
    setSamples((prev) => [...prev, result])
    toast.success(
      `Sample captured — quality ${Math.round(result.qualityScore * 100)}%${
        result.issues.length > 0 ? ` (${result.issues[0]})` : ''
      }`
    )
  }

  // ── Photo upload ───────────────────────────────────────────────
  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return
    setUploading(true)
    setUploadErrors([])
    try {
      const { samples: extracted, errors } = await samplesFromImageFiles(Array.from(fileList), (done, total) =>
        setUploadProgress({ done, total })
      )
      setUploadErrors(errors)
      setSamples((prev) => {
        const room = Math.max(0, MAX_SAMPLES - prev.length)
        if (extracted.length > room) {
          toast.warning(`Kept the first ${room} sample(s) — max ${MAX_SAMPLES}`)
        }
        return [...prev, ...extracted.slice(0, room)]
      })
      if (extracted.length > 0) {
        toast.success(`Extracted ${extracted.length} face sample${extracted.length === 1 ? '' : 's'} from photos`)
      }
    } finally {
      setUploading(false)
      setUploadProgress(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  // ── Enroll ─────────────────────────────────────────────────────
  const handleEnroll = async () => {
    if (!student || samples.length === 0 || submitting) return
    setSubmitting(true)
    try {
      const res = await apiPost<FaceEnrollResponse>(`/api/v1/students/${student.id}/face`, {
        samples: samples.map((s) => ({
          embedding: s.embedding,
          qualityScore: s.qualityScore,
          source: s.source,
          snapshot: s.snapshot,
        })),
        replace: true,
      })
      toast.success(
        `Enrolled ${res.enrolled} face sample${res.enrolled === 1 ? '' : 's'} for ${student.fullName}`
      )
      onEnrolled()
      onOpenChange(false)
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Face enrollment failed — please try again'
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  const removeSample = (index: number) => {
    setSamples((prev) => prev.filter((_, i) => i !== index))
  }

  const camLive = cameraState === 'live'
  const camBusy = cameraState === 'starting'
  const goodGuidance = guidance === 'Good capture quality'

  return (
    <Dialog
      open={open && student !== null}
      onOpenChange={(next) => {
        if (!next) stopCamera()
        onOpenChange(next)
      }}
    >
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanFace className="size-5 text-[#B08D57] dark:text-[#E2C189]" />
            Enroll face — {student?.fullName ?? ''}
          </DialogTitle>
          <DialogDescription>
            Student ID <span className="font-mono font-medium">{student?.studentId}</span> · 128-d FaceNet
            embeddings · {RECOMMENDED_MIN}–5 samples recommended (max {MAX_SAMPLES}). Enrolling replaces any
            previous samples.
          </DialogDescription>
        </DialogHeader>

        {/* Engine loading / error */}
        {!engineReady && !engineError && (
          <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin text-[#B08D57] dark:text-[#E2C189]" />
            <span>{engineStatus || 'Loading face engine…'}</span>
          </div>
        )}
        {engineError && (
          <Alert variant="destructive">
            <TriangleAlert className="size-4" />
            <AlertDescription className="flex items-center justify-between gap-2">
              <span>{engineError}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setEngineError(null)
                  setEngineStatus('Loading face engine…')
                  loadFaceEngine((msg) => setEngineStatus(msg))
                    .then(() => setEngineReady(true))
                    .catch((e: unknown) =>
                      setEngineError(e instanceof Error ? e.message : 'Failed to load the face engine')
                    )
                }}
              >
                <RefreshCw className="size-3.5" /> Retry
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {engineReady && (
          <Tabs
            value={mode}
            onValueChange={(v) => {
              if (v === 'upload') stopCamera()
              setMode(v === 'upload' ? 'upload' : 'webcam')
            }}
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="webcam" className="gap-1.5">
                <Camera className="size-4" /> Webcam capture
              </TabsTrigger>
              <TabsTrigger value="upload" className="gap-1.5">
                <ImagePlus className="size-4" /> Upload photos
              </TabsTrigger>
            </TabsList>

            {/* ── Webcam mode ─────────────────────────────────── */}
            <TabsContent value="webcam" className="mt-3 space-y-3">
              <div className="relative aspect-video w-full overflow-hidden rounded-xl border bg-slate-900">
                <video
                  ref={videoRef}
                  muted
                  playsInline
                  className="absolute inset-0 h-full w-full object-cover"
                  aria-label="Live camera preview for face enrollment"
                />
                <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />

                {cameraState !== 'live' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/80 p-6 text-center">
                    {camBusy ? (
                      <>
                        <Loader2 className="size-6 animate-spin text-[#E2C189]" />
                        <p className="text-sm text-slate-200">Starting camera…</p>
                      </>
                    ) : cameraState === 'error' ? (
                      <>
                        <TriangleAlert className="size-6 text-rose-400" />
                        <p className="max-w-sm text-sm text-slate-200">{cameraError}</p>
                        <Button variant="outline" size="sm" onClick={() => void startCamera()}>
                          <RefreshCw className="size-3.5" /> Try again
                        </Button>
                      </>
                    ) : (
                      <>
                        <Camera className="size-6 text-slate-400" />
                        <p className="text-sm text-slate-300">Camera is off</p>
                        <Button variant="outline" size="sm" onClick={() => void startCamera()}>
                          Start camera
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Guidance banner */}
              <Alert
                className={cn(
                  goodGuidance
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300'
                )}
              >
                <ScanFace className="size-4" />
                <AlertDescription>{camLive ? guidance : 'Start the camera to begin capture'}</AlertDescription>
              </Alert>
            </TabsContent>

            {/* ── Upload mode ─────────────────────────────────── */}
            <TabsContent value="upload" className="mt-3 space-y-3">
              <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed p-6 text-center">
                <ImagePlus className="size-8 text-[#B08D57] dark:text-[#E2C189]" />
                <p className="text-sm text-muted-foreground">
                  Select clear, well-lit face photos (JPG/PNG). 3–5 photos from different angles enroll best.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => void handleFiles(e.target.files)}
                  aria-label="Choose face photos to upload"
                />
                <Button
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading || !student}
                  className="min-h-11"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="size-4 animate-spin" /> Processing…
                    </>
                  ) : (
                    <>
                      <ImagePlus className="size-4" /> Choose photos
                    </>
                  )}
                </Button>
              </div>

              {uploadProgress && (
                <div className="space-y-1">
                  <Progress value={uploadProgress.total === 0 ? 0 : (uploadProgress.done / uploadProgress.total) * 100} />
                  <p className="text-xs text-muted-foreground">
                    Processing {uploadProgress.done}/{uploadProgress.total} photos…
                  </p>
                </div>
              )}

              {uploadErrors.length > 0 && (
                <Alert className="border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">
                  <TriangleAlert className="size-4" />
                  <AlertDescription>
                    <p className="mb-1 font-medium">Some photos were rejected:</p>
                    <ul className="max-h-28 list-disc space-y-0.5 overflow-y-auto pl-4 text-xs">
                      {uploadErrors.map((e) => (
                        <li key={e}>{e}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}
            </TabsContent>
          </Tabs>
        )}

        {/* ── Samples list (shared by both modes) ─────────────── */}
        {engineReady && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">
                Samples: <span className="font-mono">{samples.length}</span>
                <span className="ml-2 text-xs font-normal text-muted-foreground">
                  {samples.length < RECOMMENDED_MIN
                    ? `${RECOMMENDED_MIN - samples.length} more recommended for robust matching`
                    : 'Ready to enroll'}
                </span>
              </p>
              <Progress value={(samples.length / MAX_SAMPLES) * 100} className="h-1.5 w-28" aria-hidden />
            </div>

            {samples.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {samples.map((s, i) => (
                  <div
                    key={`${i}-${s.qualityScore}`}
                    className="group relative flex items-center gap-2 rounded-lg border bg-muted/30 p-1.5 pr-2"
                  >
                    <Avatar className="size-12 rounded-md border">
                      {s.snapshot ? <AvatarImage src={s.snapshot} alt={`Sample ${i + 1}`} /> : null}
                      <AvatarFallback className="rounded-md bg-[#C5A46D]/15 text-[#8C6F3F] dark:text-[#E2C189]">
                        <ScanFace className="size-5" />
                      </AvatarFallback>
                    </Avatar>
                    <div className="space-y-1">
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[10px]',
                          s.qualityScore >= 0.75
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300'
                        )}
                      >
                        {Math.round(s.qualityScore * 100)}%
                      </Badge>
                      <p className="text-[10px] text-muted-foreground">
                        {s.source === 'WEBCAM_CAPTURE' ? 'Webcam' : 'Upload'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeSample(i)}
                      className="absolute -right-1.5 -top-1.5 flex size-6 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-sm transition-colors hover:bg-rose-50 hover:text-rose-600"
                      aria-label={`Remove sample ${i + 1}`}
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              {mode === 'webcam' && (
                <Button
                  variant="outline"
                  onClick={() => void handleCapture()}
                  disabled={!camLive || camBusy || submitting || samples.length >= MAX_SAMPLES}
                  className="min-h-11"
                >
                  <Camera className="size-4" /> Capture sample
                </Button>
              )}
              <Button
                onClick={() => void handleEnroll()}
                disabled={samples.length === 0 || submitting || !engineReady}
                className={cn('min-h-11', PRIMARY_BTN)}
              >
                {submitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" /> Enrolling…
                  </>
                ) : (
                  <>
                    <ScanFace className="size-4" />
                    Enroll {samples.length} sample{samples.length === 1 ? '' : 's'}
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
