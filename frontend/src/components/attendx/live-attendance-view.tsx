'use client'

// ═══════════════════════════════════════════════════════════════
// AttendX AI — Live Attendance (flagship view)
//
// REAL client-side face recognition: camera → face-api.js (128-d
// FaceNet descriptors) → RecognitionLoop → POST /recognition/process
// → per-face results + live event feed. No simulation.
// ═══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BadgeCheck,
  Camera as CameraIcon,
  CheckCircle2,
  ChevronsUpDown,
  HelpCircle,
  ImagePlus,
  Loader2,
  Play,
  ScanFace,
  ShieldAlert,
  Square,
  Video,
  X,
  type LucideIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { apiGet, apiPost } from '@/lib/api-client'
import { formatTime, pct } from '@/lib/format'
import { drawFaceBoxes, loadFaceEngine, samplesFromImageFiles, RecognitionLoop } from '@/lib/face'
import type { DetectedFace } from '@/lib/face'
import { PageHeader, SectionCard, initialsOf } from '@/components/attendx/shared'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import type {
  AttendanceSession,
  RecognitionFaceResult,
  RecognitionOutcome,
  RecognitionResponse,
  SystemSettings,
} from '@/types'

// ── Constants ──────────────────────────────────────────────────
const INTERVAL_OPTIONS = [400, 700, 900, 1500]
const MAX_UPLOAD_FILES = 5

type Phase = 'idle' | 'starting' | 'running'

interface FeedEntry {
  id: string
  at: string
  name: string | null
  outcome: RecognitionOutcome
  matchPct: number | null
  action: string
}

interface SessionStats {
  frames: number
  responses: number
  latencySum: number
  recognized: number
  unknown: number
}

const ZERO_STATS: SessionStats = { frames: 0, responses: 0, latencySum: 0, recognized: 0, unknown: 0 }

const OUTCOME_UI: Record<RecognitionOutcome, { icon: LucideIcon; cls: string }> = {
  RECOGNIZED: { icon: CheckCircle2, cls: 'text-emerald-600 bg-emerald-100 dark:text-emerald-400 dark:bg-emerald-500/15' },
  UNKNOWN: { icon: ShieldAlert, cls: 'text-rose-600 bg-rose-100 dark:text-rose-400 dark:bg-rose-500/15' },
  LIVENESS_FAILED: { icon: ShieldAlert, cls: 'text-amber-600 bg-amber-100 dark:text-amber-400 dark:bg-amber-500/15' },
  DUPLICATE_BLOCKED: { icon: BadgeCheck, cls: 'text-slate-500 bg-slate-200 dark:text-slate-400 dark:bg-slate-700' },
  NO_FACE: { icon: HelpCircle, cls: 'text-slate-500 bg-slate-200 dark:text-slate-400 dark:bg-slate-700' },
  INVALID_QUALITY: { icon: HelpCircle, cls: 'text-amber-600 bg-amber-100 dark:text-amber-400 dark:bg-amber-500/15' },
  ERROR: { icon: ShieldAlert, cls: 'text-rose-600 bg-rose-100 dark:text-rose-400 dark:bg-rose-500/15' },
}

const ACTION_LABEL: Record<RecognitionFaceResult['attendanceAction'], { text: string; cls: string }> = {
  RECORDED: { text: 'Recorded ✓', cls: 'text-emerald-700 dark:text-emerald-400' },
  ALREADY_MARKED: { text: 'Already marked', cls: 'text-amber-700 dark:text-amber-400' },
  NOT_RECORDED: { text: 'Not recorded', cls: 'text-slate-500' },
  BLOCKED_LIVENESS: { text: 'Blocked — liveness', cls: 'text-amber-700 dark:text-amber-400' },
  BLOCKED_UNKNOWN: { text: 'Blocked — unknown', cls: 'text-rose-700 dark:text-rose-400' },
}

// ── Camera error messages ──────────────────────────────────────
function friendlyCameraError(err: unknown): string {
  if (err instanceof DOMException || (typeof err === 'object' && err !== null && 'name' in err)) {
    const name = (err as { name?: string }).name
    switch (name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return 'Camera permission denied — enable camera access in your browser and try again.'
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return 'No camera device found on this machine.'
      case 'NotReadableError':
      case 'TrackStartError':
        return 'Camera is already in use by another application. Close it and retry.'
      case 'OverconstrainedError':
        return 'The selected camera does not support the requested settings. Try the default camera.'
      default:
        break
    }
  }
  return err instanceof Error ? err.message : 'Failed to start the camera.'
}

// ── Per-face result card ───────────────────────────────────────
function ResultCard({ r }: { r: RecognitionFaceResult }) {
  if (r.outcome === 'UNKNOWN' || !r.student) {
    return (
      <div className="rounded-lg border border-slate-700 bg-slate-900 p-3.5 text-slate-100 shadow-sm">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-rose-500/20">
            <ShieldAlert className="size-4.5 text-rose-400" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold">Unknown Person</div>
            <div className="text-xs text-slate-400">
              attendance NOT recorded · below match threshold ({Math.round(r.threshold * 100)}%)
            </div>
          </div>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-400">
          This face did not match any enrolled student with sufficient confidence. Enroll the person
          or increase camera quality, then try again.
        </p>
      </div>
    )
  }

  const s = r.student
  const action = ACTION_LABEL[r.attendanceAction]
  const liveness =
    r.livenessStatus === 'PASSED'
      ? { text: 'Passed', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400' }
      : r.livenessStatus === 'FAILED'
        ? { text: 'Failed', cls: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-400' }
        : { text: 'Disabled', cls: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300' }

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.25 }}
      className="rounded-lg border bg-card p-3.5 shadow-sm"
    >
      <div className="flex items-center gap-2.5">
        <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-emerald-100 text-xs font-semibold text-emerald-700">
          {s.profileImage ? (
            <img src={s.profileImage} alt={s.fullName} className="size-full object-cover" />
          ) : (
            initialsOf(s.fullName)
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{s.fullName}</div>
          <Badge variant="outline" className="mt-0.5 border-emerald-200 bg-emerald-50 px-1.5 py-0 text-[10px] font-mono text-emerald-700">
            {s.studentId}
          </Badge>
        </div>
      </div>

      <Separator className="my-2.5" />

      <dl className="space-y-1.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <dt className="text-muted-foreground">Face Match</dt>
          <dd className="font-semibold tabular-nums text-foreground">
            {r.faceMatchScore != null ? pct(r.faceMatchScore) : '—'}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-muted-foreground">Liveness</dt>
          <dd>
            <Badge variant="outline" className={cn('px-1.5 py-0 text-[10px]', liveness.cls)}>
              {liveness.text}
            </Badge>
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-muted-foreground">Attendance</dt>
          <dd className={cn('font-semibold', action.cls)}>{action.text}</dd>
        </div>
      </dl>

      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{r.message}</p>
    </motion.div>
  )
}

// ── Live view ──────────────────────────────────────────────────
export function LiveAttendanceView() {
  // elements / loop refs
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const loopRef = useRef<RecognitionLoop | null>(null)
  const latestResultsRef = useRef<RecognitionFaceResult[]>([])
  const lastToastAtRef = useRef(0)
  const feedIdRef = useRef(0)

  // settings & data
  const [settings, setSettings] = useState<SystemSettings | null>(null)
  const [sessions, setSessions] = useState<AttendanceSession[]>([])

  // camera state
  const [phase, setPhase] = useState<Phase>('idle')
  const [engineMsg, setEngineMsg] = useState('Loading face engine…')
  const [statusLine, setStatusLine] = useState<string | null>(null)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [deviceId, setDeviceId] = useState<string>('default')

  // controls
  const [intervalMs, setIntervalMs] = useState<number | null>(null)
  const [sessionId, setSessionId] = useState<string>('')
  const [newSessionOpen, setNewSessionOpen] = useState(false)
  const [newSessionName, setNewSessionName] = useState('')
  const [creatingSession, setCreatingSession] = useState(false)

  // results / feed / stats
  const [results, setResults] = useState<RecognitionFaceResult[]>([])
  const [feed, setFeed] = useState<FeedEntry[]>([])
  const [stats, setStats] = useState<SessionStats>(ZERO_STATS)

  // fallback (image) recognition
  const [fallbackOpen, setFallbackOpen] = useState(false)
  const [fallbackBusy, setFallbackBusy] = useState(false)
  const [fallbackNote, setFallbackNote] = useState<string | null>(null)
  const [fallbackResults, setFallbackResults] = useState<Array<{ key: string; resp: RecognitionResponse }>>([])

  // ── Load settings + active sessions once ─────────────────────
  useEffect(() => {
    let cancelled = false
    apiGet<SystemSettings>('/api/v1/settings')
      .then((s) => {
        if (cancelled) return
        setSettings(s)
        setIntervalMs((prev) => prev ?? s.frameProcessIntervalMs)
      })
      .catch(() => {
        if (!cancelled) setIntervalMs((prev) => prev ?? 900)
      })
    apiGet<{ items: AttendanceSession[] }>('/api/v1/sessions?status=ACTIVE&pageSize=100')
      .then((p) => {
        if (!cancelled) setSessions(p.items)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  // ── Feed helper ──────────────────────────────────────────────
  const pushFeed = useCallback((resp: RecognitionResponse) => {
    setFeed((prev) => {
      const next: FeedEntry[] = resp.results.map((r) => {
        feedIdRef.current += 1
        return {
          id: `evt-${feedIdRef.current}`,
          at: new Date().toISOString(),
          name: r.student?.fullName ?? null,
          outcome: r.outcome,
          matchPct: r.faceMatchScore,
          action: r.attendanceAction,
        }
      })
      return [...next.reverse(), ...prev].slice(0, 50)
    })
  }, [])

  // ── Loop callbacks (stable) ──────────────────────────────────
  const handleFrame = useCallback((faces: DetectedFace[]) => {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (!video || !canvas) return
    drawFaceBoxes(canvas, video, faces, (i) => {
      const r = latestResultsRef.current.find((rr) => rr.index === i)
      if (!r) return undefined
      if (r.student) {
        return `${r.student.fullName}${r.faceMatchScore != null ? ` · ${Math.round(r.faceMatchScore)}%` : ''}`
      }
      return 'Unknown'
    })
  }, [])

  const handleResult = useCallback(
    (resp: RecognitionResponse) => {
      latestResultsRef.current = resp.results
      setResults(resp.results)
      setStats((prev) => ({
        frames: prev.frames + resp.faceCount,
        responses: prev.responses + 1,
        latencySum: prev.latencySum + resp.latencyMs,
        recognized: prev.recognized + resp.results.filter((r) => r.attendanceAction === 'RECORDED').length,
        unknown: prev.unknown + resp.results.filter((r) => r.outcome === 'UNKNOWN').length,
      }))
      pushFeed(resp)
      for (const r of resp.results) {
        if (r.attendanceAction === 'RECORDED' && r.student) {
          toast.success(`Attendance recorded — ${r.student.fullName}`, {
            description: `${pct(r.faceMatchScore ?? 0)} face match · ${formatTime(resp.processedAt)}`,
          })
        }
      }
      setStatusLine(null)
    },
    [pushFeed]
  )

  const handleError = useCallback((err: Error) => {
    setStatusLine(err.message)
    const now = Date.now()
    if (now - lastToastAtRef.current > 5000) {
      lastToastAtRef.current = now
      toast.error('Recognition error', { description: err.message })
    }
  }, [])

  // ── Camera control ───────────────────────────────────────────
  const stopCamera = useCallback(() => {
    loopRef.current?.stop()
    loopRef.current = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    const canvas = canvasRef.current
    if (canvas) {
      const ctx = canvas.getContext('2d')
      ctx?.clearRect(0, 0, canvas.width, canvas.height)
    }
    latestResultsRef.current = []
    setResults([])
    setPhase('idle')
    setEngineMsg('Loading face engine…')
  }, [])

  const startCamera = useCallback(
    async (id: string) => {
      if (phase === 'running' || phase === 'starting') return
      const video = videoRef.current
      if (!video) return
      setPhase('starting')
      setStatusLine(null)

      try {
        // 1) Engine (idempotent; progress shown in the overlay).
        await loadFaceEngine((msg) => setEngineMsg(msg))

        // 2) Camera stream.
        setEngineMsg('Starting camera…')
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            ...(id !== 'default' ? { deviceId: { exact: id } } : { facingMode: 'user' }),
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        })
        streamRef.current = stream
        video.srcObject = stream
        await video.play().catch(() => undefined)

        // 3) Populate device list (labels available after permission).
        try {
          const all = await navigator.mediaDevices.enumerateDevices()
          setDevices(all.filter((d) => d.kind === 'videoinput'))
        } catch {
          // non-fatal
        }

        // 4) Recognition loop (server owns matching).
        setEngineMsg('Face engine ready')
        const loop = new RecognitionLoop(
          video,
          {
            onFrame: handleFrame,
            onResult: handleResult,
            onError: handleError,
          },
          {
            intervalMs: intervalMs ?? 900,
            sessionId: sessionId || undefined,
          }
        )
        loopRef.current = loop
        await loop.start()
        setPhase('running')
        setStatusLine(null)
      } catch (err) {
        streamRef.current?.getTracks().forEach((t) => t.stop())
        streamRef.current = null
        setPhase('idle')
        const msg = friendlyCameraError(err)
        setStatusLine(msg)
        toast.error('Camera unavailable', { description: msg })
      }
    },
    [phase, intervalMs, sessionId, handleFrame, handleResult, handleError]
  )

  // Cleanup on unmount.
  useEffect(() => {
    return () => {
      loopRef.current?.stop()
      loopRef.current = null
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
  }, [])

  // ── Control actions ──────────────────────────────────────────
  const changeDevice = (value: string) => {
    setDeviceId(value)
    if (phase === 'running' || phase === 'starting') {
      // Restart the stream on the new device; the loop keeps running.
      streamRef.current?.getTracks().forEach((t) => t.stop())
      void (async () => {
        setPhase('starting')
        setEngineMsg('Switching camera…')
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: {
              ...(value !== 'default' ? { deviceId: { exact: value } } : { facingMode: 'user' }),
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          })
          streamRef.current = stream
          if (videoRef.current) {
            videoRef.current.srcObject = stream
            await videoRef.current.play().catch(() => undefined)
          }
          setPhase('running')
        } catch (err) {
          stopCamera()
          const msg = friendlyCameraError(err)
          setStatusLine(msg)
          toast.error('Camera unavailable', { description: msg })
        }
      })()
    }
  }

  const changeInterval = (value: string) => {
    const ms = Number(value)
    setIntervalMs(ms)
    loopRef.current?.setIntervalMs(ms)
  }

  const refreshSessions = () => {
    apiGet<{ items: AttendanceSession[] }>('/api/v1/sessions?status=ACTIVE&pageSize=100')
      .then((p) => setSessions(p.items))
      .catch(() => toast.error('Could not refresh sessions'))
  }

  const changeSession = (value: string) => {
    if (value === '__new__') {
      setNewSessionOpen(true)
      return
    }
    const id = value === '__none__' ? '' : value
    setSessionId(id)
    loopRef.current?.setSession(id || undefined)
  }

  const createSession = () => {
    const name = newSessionName.trim()
    if (name.length < 3) {
      toast.error('Session name too short', { description: 'Use at least 3 characters.' })
      return
    }
    setCreatingSession(true)
    apiPost<AttendanceSession>('/api/v1/sessions', { name })
      .then((s) => {
        setSessions((prev) => [s, ...prev])
        setSessionId(s.id)
        loopRef.current?.setSession(s.id)
        setNewSessionOpen(false)
        setNewSessionName('')
        toast.success(`Session "${s.name}" started`, { description: 'Recognition results will be linked to it.' })
      })
      .catch((err: unknown) => {
        toast.error('Could not create session', {
          description: err instanceof Error ? err.message : 'Please try again.',
        })
      })
      .finally(() => setCreatingSession(false))
  }

  // ── Image fallback recognition ───────────────────────────────
  const runFallback = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return
    const files = Array.from(fileList).slice(0, MAX_UPLOAD_FILES)
    if (fileList.length > MAX_UPLOAD_FILES) {
      toast.info(`Only the first ${MAX_UPLOAD_FILES} photos are processed per batch.`)
    }
    setFallbackBusy(true)
    setFallbackNote(null)
    setFallbackResults([])
    try {
      const batch = await samplesFromImageFiles(files, (done, total) =>
        setFallbackNote(`Analyzing photo ${done} of ${total}…`)
      )
      const all: Array<{ key: string; resp: RecognitionResponse }> = []
      let processed = 0
      for (const sample of batch.samples) {
        setFallbackNote(`Matching face ${processed + 1} of ${batch.samples.length}…`)
        try {
          const resp = await apiPost<RecognitionResponse>('/api/v1/recognition/process', {
            faces: [
              {
                embedding: sample.embedding,
                qualityScore: sample.qualityScore,
                snapshot: sample.snapshot,
              },
            ],
            // Keep photo-based recognition session-linked like the live loop.
            sessionId: sessionId ?? undefined,
          })
          all.push({ key: `fb-${processed}-${Date.now()}`, resp })
          for (const r of resp.results) {
            if (r.attendanceAction === 'RECORDED' && r.student) {
              toast.success(`Attendance recorded — ${r.student.fullName}`)
            }
          }
        } catch (err) {
          batch.errors.push(err instanceof Error ? err.message : 'Matching request failed')
        }
        processed += 1
      }
      setFallbackResults(all)
      const matched = all.reduce((n, f) => n + f.resp.results.filter((r) => r.outcome === 'RECOGNIZED').length, 0)
      setFallbackNote(
        `${batch.samples.length} photo${batch.samples.length === 1 ? '' : 's'} analyzed · ${matched} recognized` +
          (batch.errors.length > 0 ? ` · ${batch.errors.length} skipped` : '')
      )
      if (batch.errors.length > 0) {
        for (const e of batch.errors) toast.warning('Photo skipped', { description: e })
      }
      if (batch.samples.length === 0 && batch.errors.length === 0) {
        setFallbackNote('No usable face samples found in the selected photos.')
      }
    } finally {
      setFallbackBusy(false)
    }
  }

  const avgLatency = stats.responses > 0 ? Math.round(stats.latencySum / stats.responses) : 0
  const threshold = settings?.recognitionThreshold ?? 0.82
  const intervalValue = intervalMs != null ? String(intervalMs) : '900'
  const intervalChoices = Array.from(new Set([...INTERVAL_OPTIONS, intervalMs ?? 900])).sort((a, b) => a - b)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Live Attendance"
        description="Real-time face recognition — faces are detected, embedded (128-d FaceNet) and matched against enrolled students."
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_380px] xl:gap-6">
        {/* ── LEFT: camera panel ─────────────────────────────── */}
        <div className="space-y-4">
          <Card className="overflow-hidden rounded-xl border bg-card shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base lg:text-lg">
                <Video className="size-4.5 text-[#B08D57] dark:text-[#E2C189]" aria-hidden="true" />
                Live Camera
                <span
                  className={cn(
                    'ml-auto inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium',
                    phase === 'running'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300'
                      : 'border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                  )}
                >
                  <span
                    className={cn(
                      'inline-block size-1.5 rounded-full',
                      phase === 'running' ? 'animate-pulse bg-emerald-500' : 'bg-slate-400'
                    )}
                    aria-hidden="true"
                  />
                  {phase === 'running' ? 'Live' : phase === 'starting' ? 'Starting…' : 'Stopped'}
                </span>
              </CardTitle>
              <CardDescription>
                Video stays un-mirrored so face boxes map exactly to what the camera sees.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 p-4 pt-0 lg:p-6 lg:pt-0">
              {/* Video + overlay */}
              <div className="relative overflow-hidden rounded-xl border bg-slate-950">
                <div className={cn('relative', phase === 'running' ? '' : 'aspect-video')}>
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className={cn(
                      'block w-full',
                      phase === 'running' ? '' : 'hidden'
                    )}
                  />
                  <canvas
                    ref={canvasRef}
                    className={cn(
                      'pointer-events-none absolute inset-0 size-full',
                      phase === 'running' ? '' : 'hidden'
                    )}
                  />
                </div>

                {/* Idle placeholder */}
                {phase === 'idle' ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
                    <div className="flex size-20 items-center justify-center rounded-2xl bg-slate-800/80 ring-1 ring-slate-700">
                      <ScanFace className="size-10 text-slate-400" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-200">Camera stopped</p>
                      <p className="mt-1 max-w-xs text-xs text-slate-400">
                        Start the camera to begin real-time recognition. Faces are processed on this
                        device and matched server-side.
                      </p>
                    </div>
                    <Button
                      onClick={() => void startCamera(deviceId)}
                      className="h-11 gap-2 bg-primary px-6 text-primary-foreground hover:bg-primary/90"
                    >
                      <Play className="size-4" aria-hidden="true" />
                      Start Camera
                    </Button>
                  </div>
                ) : null}

                {/* Starting overlay */}
                {phase === 'starting' ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/80 backdrop-blur-sm">
                    <Loader2 className="size-8 animate-spin text-[#E2C189]" aria-hidden="true" />
                    <p className="text-sm font-medium text-slate-200">{engineMsg}</p>
                    <p className="text-xs text-slate-400">First load downloads ~6 MB of model weights.</p>
                  </div>
                ) : null}
              </div>

              {/* Status / error line */}
              {statusLine ? (
                <Alert variant="destructive" role="alert">
                  <ShieldAlert className="size-4" aria-hidden="true" />
                  <AlertDescription>{statusLine}</AlertDescription>
                </Alert>
              ) : null}

              {/* Controls */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Camera (webcam)</Label>
                  <Select value={deviceId} onValueChange={changeDevice} disabled={phase === 'starting'}>
                    <SelectTrigger className="h-10 w-full" aria-label="Camera device">
                      <SelectValue placeholder="Default camera" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="default">Default camera</SelectItem>
                      {devices.map((d, i) => (
                        <SelectItem key={d.deviceId || `dev-${i}`} value={d.deviceId || `dev-${i}`}>
                          {d.label || `Camera ${i + 1}`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Processing interval</Label>
                  <Select
                    value={intervalValue}
                    onValueChange={changeInterval}
                    disabled={phase === 'starting'}
                  >
                    <SelectTrigger className="h-10 w-full" aria-label="Processing interval">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {intervalChoices.map((ms) => (
                        <SelectItem key={ms} value={String(ms)}>
                          {ms} ms
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Attendance session</Label>
                  <Select
                    value={sessionId || '__none__'}
                    onValueChange={changeSession}
                    disabled={phase === 'starting'}
                  >
                    <SelectTrigger className="h-10 w-full" aria-label="Attendance session">
                      <SelectValue placeholder="No session" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">No session</SelectItem>
                      {sessions.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name} · {formatTime(s.startedAt)}
                        </SelectItem>
                      ))}
                      <SelectItem value="__new__" className="font-medium text-[#8C6F3F] dark:text-[#E2C189]">
                        + New session…
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-end gap-2">
                  {phase === 'running' ? (
                    <Button
                      variant="outline"
                      onClick={stopCamera}
                      className="h-10 flex-1 gap-2 border-rose-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Square className="size-4" aria-hidden="true" />
                      Stop
                    </Button>
                  ) : (
                    <Button
                      onClick={() => void startCamera(deviceId)}
                      disabled={phase === 'starting'}
                      className="h-10 flex-1 gap-2 bg-primary text-primary-foreground hover:bg-primary/90"
                    >
                      <Play className="size-4" aria-hidden="true" />
                      Start
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={refreshSessions}
                    aria-label="Refresh sessions"
                    className="size-10 shrink-0 text-muted-foreground"
                  >
                    <ChevronsUpDown className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>

              {/* Badges */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Badge variant="outline" className="border-[#C5A46D]/35 bg-[#C5A46D]/10 text-[#8C6F3F] dark:border-[#C5A46D]/30 dark:bg-[#C5A46D]/10 dark:text-[#E2C189]">
                  Match threshold: {Math.round(threshold * 100)}% cosine
                </Badge>
                <Badge
                  variant="outline"
                  className={
                    settings?.livenessEnabled
                      ? 'border-[#C5A46D]/35 bg-[#C5A46D]/10 text-[#8C6F3F] dark:border-[#C5A46D]/30 dark:bg-[#C5A46D]/10 dark:text-[#E2C189]'
                      : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }
                >
                  Liveness {settings?.livenessEnabled ? 'enabled' : 'disabled'}
                  {settings?.livenessEnabled ? ` (min ${Math.round((settings?.livenessMinScore ?? 0.35) * 100)}%)` : ''}
                </Badge>
                {settings ? (
                  <Badge variant="outline" className="border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
                    Cutoff {settings.attendanceCutoffTime} · cooldown {settings.attendanceCooldownSeconds}s
                  </Badge>
                ) : null}
              </div>
            </CardContent>
          </Card>

          {/* Image recognition fallback */}
          <Collapsible open={fallbackOpen} onOpenChange={setFallbackOpen}>
            <SectionCard>
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="flex w-full items-center gap-3 rounded-xl p-4 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:p-5"
                  aria-expanded={fallbackOpen}
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 dark:bg-amber-950/60">
                    <ImagePlus className="size-4.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">Image recognition (fallback)</span>
                    <span className="block text-xs text-muted-foreground">
                      Upload 1–5 photos — the same engine matches still faces against enrolled students
                      (no liveness on stills).
                    </span>
                  </span>
                  <ChevronsUpDown
                    className={cn('size-4 shrink-0 text-muted-foreground transition-transform', fallbackOpen && 'rotate-180')}
                    aria-hidden="true"
                  />
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <CardContent className="space-y-3 border-t pt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
                      <ImagePlus className="size-4" aria-hidden="true" />
                      Choose photos
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="sr-only"
                        aria-label="Upload photos for recognition"
                        disabled={fallbackBusy}
                        onChange={(e) => {
                          void runFallback(e.target.files)
                          e.target.value = ''
                        }}
                      />
                    </label>
                    {fallbackBusy ? (
                      <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="size-4 animate-spin text-[#B08D57] dark:text-[#E2C189]" aria-hidden="true" />
                        {fallbackNote ?? 'Processing…'}
                      </span>
                    ) : null}
                  </div>

                  {fallbackNote && !fallbackBusy ? (
                    <p className="text-xs text-muted-foreground">{fallbackNote}</p>
                  ) : null}

                  {fallbackResults.length > 0 ? (
                    <div className="grid max-h-96 grid-cols-1 gap-3 overflow-y-auto sm:grid-cols-2 [scrollbar-width:thin]">
                      {fallbackResults.map((f) =>
                        f.resp.results.map((r, i) => <ResultCard key={`${f.key}-${i}`} r={r} />)
                      )}
                    </div>
                  ) : null}
                </CardContent>
              </CollapsibleContent>
            </SectionCard>
          </Collapsible>
        </div>

        {/* ── RIGHT: results column ──────────────────────────── */}
        <div className="space-y-4">
          {/* Stats strip */}
          <Card className="rounded-xl border bg-card shadow-sm">
            <CardContent className="p-4">
              <div className="grid grid-cols-4 gap-2 text-center">
                <div>
                  <div className="text-lg font-bold tabular-nums">{stats.frames}</div>
                  <div className="text-[11px] leading-tight text-muted-foreground">Frames processed</div>
                </div>
                <div>
                  <div className="text-lg font-bold tabular-nums">{avgLatency} ms</div>
                  <div className="text-[11px] leading-tight text-muted-foreground">Avg latency</div>
                </div>
                <div>
                  <div className="text-lg font-bold tabular-nums text-emerald-600">{stats.recognized}</div>
                  <div className="text-[11px] leading-tight text-muted-foreground">Recorded</div>
                </div>
                <div>
                  <div className="text-lg font-bold tabular-nums text-rose-600">{stats.unknown}</div>
                  <div className="text-[11px] leading-tight text-muted-foreground">Unknown</div>
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setStats(ZERO_STATS)}
                className="mt-2 h-7 w-full gap-1 text-xs text-muted-foreground"
              >
                <X className="size-3" aria-hidden="true" />
                Reset counters
              </Button>
            </CardContent>
          </Card>

          {/* Recognition Results */}
          <Card className="rounded-xl border bg-card shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Recognition Results</CardTitle>
              <CardDescription>Per-face outcome from the latest processed frame</CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-0">
              {results.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center">
                  <ScanFace className="size-7 text-slate-300" aria-hidden="true" />
                  <p className="text-xs text-muted-foreground">
                    {phase === 'running'
                      ? 'Looking for faces… results appear the moment a face is detected.'
                      : 'Start the camera — live per-face results will appear here.'}
                  </p>
                </div>
              ) : (
                <div className="max-h-[26rem] space-y-3 overflow-y-auto pr-1 [scrollbar-width:thin]">
                  <AnimatePresence initial={false}>
                    {results.map((r) => (
                      <ResultCard key={`res-${r.index}-${r.student?.id ?? 'unknown'}`} r={r} />
                    ))}
                  </AnimatePresence>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Live Event Feed */}
          <Card className="rounded-xl border bg-card shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Live Event Feed</CardTitle>
              <CardDescription>Last 50 recognition outcomes this visit</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {feed.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
                  <CameraIcon className="size-7 text-slate-300" aria-hidden="true" />
                  <p className="text-xs text-muted-foreground">No events yet — the feed fills as faces are processed.</p>
                </div>
              ) : (
                <div className="max-h-96 overflow-y-auto [scrollbar-gutter:stable]">
                  <ul className="divide-y px-4 pb-3">
                    {feed.map((ev) => {
                      const meta = OUTCOME_UI[ev.outcome] ?? OUTCOME_UI.ERROR
                      const Icon = meta.icon
                      return (
                        <li key={ev.id} className="flex items-center gap-3 py-2.5">
                          <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-full', meta.cls)}>
                            <Icon className="size-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-medium">
                              {ev.name ?? 'Unknown person'}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {ev.outcome.toLowerCase().replaceAll('_', ' ')}
                              {ev.matchPct != null ? ` · ${pct(ev.matchPct)}` : ''} · {ACTION_LABEL[ev.action as RecognitionFaceResult['attendanceAction']]?.text ?? ev.action}
                            </div>
                          </div>
                          <span className="shrink-0 text-xs text-muted-foreground">{formatTime(ev.at)}</span>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* New session dialog */}
      <Dialog open={newSessionOpen} onOpenChange={setNewSessionOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>New attendance session</DialogTitle>
            <DialogDescription>
              Recognition results will be linked to this session. It starts immediately and stays ACTIVE.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="session-name">Session name</Label>
            <Input
              id="session-name"
              placeholder="e.g. CSE 3rd Year · Morning lecture"
              value={newSessionName}
              onChange={(e) => setNewSessionName(e.target.value)}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !creatingSession) createSession()
              }}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewSessionOpen(false)} disabled={creatingSession}>
              Cancel
            </Button>
            <Button
              onClick={createSession}
              disabled={creatingSession || newSessionName.trim().length < 3}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {creatingSession ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              Create session
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
