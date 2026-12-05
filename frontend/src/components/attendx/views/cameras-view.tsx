'use client'

// ═══════════════════════════════════════════════════════════════
// AttendX AI — Cameras view
// Register/edit cameras (ADMIN), live webcam self-test, secure
// source masking info, activate/deactivate + delete.
// ═══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useState } from 'react'
import {
  CheckCircle2,
  Film,
  Info,
  Loader2,
  MonitorPlay,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  ShieldOff,
  Trash2,
  TriangleAlert,
  Webcam,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import type { Camera } from '@/types'
import { ADMIN_WRITE_ROLES } from '@/types'
import { ApiError, apiDelete, apiGet, apiPatch, apiPost } from '@/lib/api-client'
import { timeAgo } from '@/lib/format'
import { useAuthStore } from '@/store/auth-store'
import { EmptyState, ErrorState, LoadingCards, PageHeader } from '@/components/attendx/shared'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { PRIMARY_BTN } from './common'

type CameraType = Camera['type']
type CameraStatus = Camera['status']

const TYPE_META: Record<CameraType, { icon: typeof Webcam; label: string; placeholder: string }> = {
  WEBCAM: { icon: Webcam, label: 'Webcam', placeholder: 'webcam:0' },
  RTSP: {
    icon: MonitorPlay,
    label: 'RTSP stream',
    placeholder: 'rtsp://user:pass@ip:554/stream',
  },
  VIDEO: { icon: Film, label: 'Video file', placeholder: '/videos/lecture.mp4' },
}

const STATUS_BADGE: Record<CameraStatus, string> = {
  OFFLINE: 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300',
  CONFIGURED:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300',
  ERROR:
    'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300',
}

export function CamerasView() {
  const role = useAuthStore((s) => s.user?.role)
  const isAdmin = !!role && ADMIN_WRITE_ROLES.includes(role)

  const [cameras, setCameras] = useState<Camera[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [mutatingId, setMutatingId] = useState<string | null>(null)

  // Register / edit dialog
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Camera | null>(null)

  // Test dialog
  const [testCamera, setTestCamera] = useState<Camera | null>(null)

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<Camera | null>(null)
  const [deleting, setDeleting] = useState(false)

  const loadCameras = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await apiGet<Camera[]>('/api/v1/cameras')
      setCameras(data)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load cameras')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadCameras()
  }, [loadCameras])

  const toggleActive = async (camera: Camera) => {
    setMutatingId(camera.id)
    try {
      await apiPatch<Camera>(`/api/v1/cameras/${camera.id}`, { isActive: !camera.isActive })
      toast.success(`${camera.name} ${camera.isActive ? 'deactivated' : 'activated'}`)
      void loadCameras()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to update the camera')
    } finally {
      setMutatingId(null)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await apiDelete(`/api/v1/cameras/${deleteTarget.id}`)
      toast.success(`Camera ${deleteTarget.name} removed`)
      setDeleteTarget(null)
      void loadCameras()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to delete the camera')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cameras"
        description="Recognition sources used by live sessions. The browser never receives camera credentials — RTSP sources are stored server-side and masked."
      >
        {isAdmin && (
          <Button
            className={cn('min-h-11', PRIMARY_BTN)}
            onClick={() => {
              setEditing(null)
              setFormOpen(true)
            }}
          >
            <Plus className="size-4" /> Register Camera
          </Button>
        )}
      </PageHeader>

      <Alert className="border-[#C5A46D]/30 bg-[#C5A46D]/[0.08] text-[#8C6F3F] dark:border-[#C5A46D]/25 dark:bg-[#C5A46D]/[0.08] dark:text-[#E2C189]">
        <Info className="size-4" />
        <AlertTitle>Privacy by design</AlertTitle>
        <AlertDescription>
          Camera credentials are never exposed to the browser. RTSP sources are masked as{' '}
          <span className="font-mono">rtsp://***@…</span> in every API response.
        </AlertDescription>
      </Alert>

      {error && cameras !== null && (
        <Alert variant="destructive">
          <ShieldOff className="size-4" />
          <AlertDescription className="flex items-center justify-between gap-2">
            <span>{error}</span>
            <Button variant="outline" size="sm" onClick={() => void loadCameras()}>
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {loading && cameras === null ? (
        <LoadingCards count={3} />
      ) : error && cameras === null ? (
        <ErrorState message={error} onRetry={() => void loadCameras()} />
      ) : cameras && cameras.length === 0 ? (
        <EmptyState
          icon={Webcam}
          title="No cameras registered"
          description="Register a webcam on this device, an RTSP stream or a video file to run recognition sessions."
          action={
            isAdmin ? (
              <Button
                className={PRIMARY_BTN}
                onClick={() => {
                  setEditing(null)
                  setFormOpen(true)
                }}
              >
                <Plus className="size-4" /> Register Camera
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(cameras ?? []).map((c) => {
            const meta = TYPE_META[c.type]
            const TypeIcon = meta.icon
            return (
              <div
                key={c.id}
                className="flex flex-col rounded-xl border bg-card p-4 shadow-sm transition-shadow hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[#C5A46D]/15 text-[#8C6F3F] dark:text-[#E2C189]">
                      <TypeIcon className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-medium">{c.name}</p>
                      <p className="text-xs text-muted-foreground">{meta.label}</p>
                    </div>
                  </div>
                  <Badge variant="outline" className={STATUS_BADGE[c.status] ?? ''}>
                    {c.status}
                  </Badge>
                </div>

                <p
                  className="mt-3 truncate rounded-md bg-muted/50 px-2 py-1.5 font-mono text-xs text-muted-foreground"
                  title={c.source}
                >
                  {c.source}
                </p>

                <div className="mt-3 space-y-1.5 text-xs text-muted-foreground">
                  <p className="flex items-center gap-1.5">
                    <MonitorPlay className="size-3.5 shrink-0" aria-hidden />
                    <span className="truncate">{c.location ?? 'No location set'}</span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <RefreshCw className="size-3.5 shrink-0" aria-hidden />
                    {c.lastActiveAt ? `Last active ${timeAgo(c.lastActiveAt)}` : 'Never active'}
                  </p>
                  {c.resolution && (
                    <p className="text-[11px]">
                      {c.resolution}
                      {c.fps ? ` · ${c.fps} fps` : ''}
                    </p>
                  )}
                  {c.description && <p className="line-clamp-2 text-[11px]">{c.description}</p>}
                </div>

                <Separator className="my-3" />

                <div className="mt-auto flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-11 flex-1 text-xs sm:h-9"
                    onClick={() => setTestCamera(c)}
                  >
                    Test
                  </Button>
                  {isAdmin && (
                    <>
                      <Button
                        variant="outline"
                        size="icon"
                        className="size-11 sm:size-9"
                        onClick={() => {
                          setEditing(c)
                          setFormOpen(true)
                        }}
                        aria-label={`Edit ${c.name}`}
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        className="size-11 sm:size-9"
                        disabled={mutatingId === c.id}
                        onClick={() => void toggleActive(c)}
                        aria-label={c.isActive ? `Deactivate ${c.name}` : `Activate ${c.name}`}
                      >
                        {mutatingId === c.id ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <Power className={cn('size-4', c.isActive ? 'text-[#B08D57] dark:text-[#E2C189]' : 'text-muted-foreground')} />
                        )}
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        className="size-11 text-rose-600 hover:bg-rose-50 hover:text-rose-700 sm:size-9 dark:hover:bg-rose-950"
                        onClick={() => setDeleteTarget(c)}
                        aria-label={`Delete ${c.name}`}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* ── Register / edit dialog ──────────────────────────────── */}
      <CameraFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editing={editing}
        onSaved={() => void loadCameras()}
      />

      {/* ── Test dialog (key remounts per camera) ───────────────── */}
      <CameraTestDialog
        key={testCamera?.id ?? 'none'}
        camera={testCamera}
        onOpenChange={(o) => !o && setTestCamera(null)}
      />

      {/* ── Delete confirmation ─────────────────────────────────── */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(o) => {
          if (!o) setDeleteTarget(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {deleteTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              The camera configuration is deleted permanently. Attendance and recognition history are not
              affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 text-white hover:bg-rose-700"
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault()
                void confirmDelete()
              }}
            >
              {deleting ? 'Removing…' : 'Remove camera'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════
// Register / edit camera form
// ═══════════════════════════════════════════════════════════════
interface CameraFormValues {
  name: string
  type: CameraType
  source: string
  location: string
  resolution: string
  fps: string
  description: string
}

const EMPTY_CAMERA_FORM: CameraFormValues = {
  name: '',
  type: 'WEBCAM',
  source: '',
  location: '',
  resolution: '',
  fps: '',
  description: '',
}

function CameraFormDialog({
  open,
  onOpenChange,
  editing,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editing: Camera | null
  onSaved: () => void
}) {
  const [values, setValues] = useState<CameraFormValues>(EMPTY_CAMERA_FORM)
  const [errors, setErrors] = useState<{ name?: string; source?: string; fps?: string }>({})
  const [submitError, setSubmitError] = useState<{ code: string; message: string } | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return
    setErrors({})
    setSubmitError(null)
    if (editing) {
      setValues({
        name: editing.name,
        type: editing.type,
        source: editing.source,
        location: editing.location ?? '',
        resolution: editing.resolution ?? '',
        fps: editing.fps !== null ? String(editing.fps) : '',
        description: editing.description ?? '',
      })
    } else {
      setValues(EMPTY_CAMERA_FORM)
    }
  }, [open, editing])

  const set = <K extends keyof CameraFormValues>(key: K, value: CameraFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }))
    setErrors((prev) => ({ ...prev, [key]: undefined }))
  }

  const handleSubmit = async () => {
    const errs: { name?: string; source?: string; fps?: string } = {}
    if (!values.name.trim()) errs.name = 'Name is required'
    if (!values.source.trim()) errs.source = 'Source is required'
    if (values.fps.trim() && (Number.isNaN(Number(values.fps)) || Number(values.fps) <= 0 || Number(values.fps) > 120)) {
      errs.fps = 'FPS must be a number between 1 and 120'
    }
    setErrors(errs)
    if (Object.keys(errs).length > 0) return

    setSubmitting(true)
    setSubmitError(null)
    try {
      const payload = {
        name: values.name.trim(),
        type: values.type,
        source: values.source.trim(),
        location: values.location.trim() || undefined,
        resolution: values.resolution.trim() || undefined,
        fps: values.fps.trim() ? Number(values.fps) : undefined,
        description: values.description.trim() || undefined,
      }
      if (editing) {
        await apiPatch<Camera>(`/api/v1/cameras/${editing.id}`, payload)
        toast.success(`Camera ${payload.name} updated`)
      } else {
        await apiPost<Camera>('/api/v1/cameras', payload)
        toast.success(`Camera ${payload.name} registered`)
      }
      onSaved()
      onOpenChange(false)
    } catch (err) {
      if (err instanceof ApiError) {
        setSubmitError({ code: err.code, message: err.message })
      } else {
        setSubmitError({ code: 'UNKNOWN', message: 'Something went wrong — please try again' })
      }
    } finally {
      setSubmitting(false)
    }
  }

  const meta = TYPE_META[values.type]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? `Edit ${editing.name}` : 'Register camera'}</DialogTitle>
          <DialogDescription>
            {editing
              ? 'Update the camera configuration.'
              : 'Add a recognition source. RTSP credentials are stored server-side and never returned to the browser.'}
          </DialogDescription>
        </DialogHeader>

        {submitError && (
          <Alert variant="destructive">
            <TriangleAlert className="size-4" />
            <AlertDescription>
              <p>{submitError.message}</p>
              <p className="mt-0.5 font-mono text-[11px] opacity-80">{submitError.code}</p>
            </AlertDescription>
          </Alert>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="camera-name">
              Name <span className="text-rose-500">*</span>
            </Label>
            <Input
              id="camera-name"
              value={values.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder="e.g. Main entrance"
            />
            {errors.name && <p className="text-xs text-rose-600 dark:text-rose-400">{errors.name}</p>}
          </div>
          <div className="space-y-1.5">
            <Label>Type</Label>
            <Select value={values.type} onValueChange={(v) => set('type', v as CameraType)}>
              <SelectTrigger className="h-11 w-full" aria-label="Camera type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="WEBCAM">Webcam (this device)</SelectItem>
                <SelectItem value="RTSP">RTSP stream</SelectItem>
                <SelectItem value="VIDEO">Video file</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="camera-source">
              Source <span className="text-rose-500">*</span>
            </Label>
            <Input
              id="camera-source"
              value={values.source}
              onChange={(e) => set('source', e.target.value)}
              placeholder={meta.placeholder}
              className="font-mono"
            />
            <p className="text-xs text-muted-foreground">e.g. {meta.placeholder}</p>
            {errors.source && <p className="text-xs text-rose-600 dark:text-rose-400">{errors.source}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="camera-location">Location</Label>
            <Input
              id="camera-location"
              value={values.location}
              onChange={(e) => set('location', e.target.value)}
              placeholder="e.g. Block A — Gate 2"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="camera-resolution">Resolution</Label>
            <Input
              id="camera-resolution"
              value={values.resolution}
              onChange={(e) => set('resolution', e.target.value)}
              placeholder="e.g. 1920x1080"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="camera-fps">FPS</Label>
            <Input
              id="camera-fps"
              type="number"
              min={1}
              max={120}
              value={values.fps}
              onChange={(e) => set('fps', e.target.value)}
              placeholder="e.g. 15"
            />
            {errors.fps && <p className="text-xs text-rose-600 dark:text-rose-400">{errors.fps}</p>}
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="camera-description">Description</Label>
            <Textarea
              id="camera-description"
              value={values.description}
              onChange={(e) => set('description', e.target.value)}
              placeholder="What is this camera used for?"
              rows={2}
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting} className="min-h-11">
            Cancel
          </Button>
          <Button onClick={() => void handleSubmit()} disabled={submitting} className={cn('min-h-11', PRIMARY_BTN)}>
            {submitting ? 'Saving…' : editing ? 'Save changes' : 'Register camera'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ═══════════════════════════════════════════════════════════════
// Camera self-test dialog
// ═══════════════════════════════════════════════════════════════
function CameraTestDialog({
  camera,
  onOpenChange,
}: {
  camera: Camera | null
  onOpenChange: (open: boolean) => void
}) {
  const [state, setState] = useState<'idle' | 'testing' | 'ok' | 'fail' | 'info'>(
    camera?.type === 'WEBCAM' ? 'idle' : 'info'
  )
  const [message, setMessage] = useState('')

  const runWebcamTest = async () => {
    if (!camera) return
    setState('testing')
    setMessage('Requesting camera access (up to 3 seconds)…')
    try {
      const timeout = new Promise<never>((_, reject) => {
        window.setTimeout(() => reject(new Error('Timed out after 3 seconds — no camera frame available')), 3000)
      })
      const stream = await Promise.race([navigator.mediaDevices.getUserMedia({ video: true }), timeout])
      stream.getTracks().forEach((t) => t.stop())
      setState('ok')
      setMessage('Webcam available on this device — you can run recognition sessions from the browser.')
    } catch (err) {
      const name = err instanceof DOMException ? err.name : ''
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setState('fail')
        setMessage('Camera permission was denied. Allow camera access in the browser to use webcam sessions.')
      } else {
        setState('fail')
        setMessage(err instanceof Error ? err.message : 'Could not access a camera on this device')
      }
    }
  }

  return (
    <Dialog open={camera !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Test — {camera?.name}</DialogTitle>
          <DialogDescription>
            {camera?.type === 'WEBCAM'
              ? 'Checks whether a webcam can be opened in this browser right now.'
              : 'Server-side ingestion check.'}
          </DialogDescription>
        </DialogHeader>

        {state === 'info' && (
          <Alert>
            <Info className="size-4" />
            <AlertTitle>Server-side ingestion</AlertTitle>
            <AlertDescription>
              RTSP/Video ingestion runs server-side — the scheduled worker is not enabled in this deployment.
              Configuration is stored.
            </AlertDescription>
          </Alert>
        )}

        {state === 'idle' && (
          <p className="text-sm text-muted-foreground">
            This will briefly request your browser camera (video only, nothing is recorded or uploaded).
          </p>
        )}

        {state === 'testing' && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin text-[#B08D57] dark:text-[#E2C189]" />
            {message}
          </div>
        )}

        {state === 'ok' && (
          <Alert className="border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">
            <CheckCircle2 className="size-4" />
            <AlertTitle>Success</AlertTitle>
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        )}

        {state === 'fail' && (
          <Alert variant="destructive">
            <XCircle className="size-4" />
            <AlertTitle>Test failed</AlertTitle>
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        )}

        <DialogFooter className="gap-2">
          {camera?.type === 'WEBCAM' && state !== 'ok' && (
            <Button
              onClick={() => void runWebcamTest()}
              disabled={state === 'testing'}
              className={cn('min-h-11', PRIMARY_BTN)}
            >
              {state === 'testing' ? (
                <>
                  <Loader2 className="size-4 animate-spin" /> Testing…
                </>
              ) : (
                'Run webcam test'
              )}
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)} className="min-h-11">
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
