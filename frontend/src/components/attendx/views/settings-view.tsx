'use client'

// ═══════════════════════════════════════════════════════════════
// AttendX AI — System settings view
// ADMIN: edit recognition engine, attendance rules, demo tools,
// plus live system health. Non-admins get a read-only summary.
// Saves send ONLY the changed keys (PUT /api/v1/settings).
// ═══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  Database,
  FlaskConical,
  Loader2,
  RotateCcw,
  Save,
  ScanFace,
  Settings2,
  ShieldCheck,
  Sparkles,
  Timer,
} from 'lucide-react'
import { toast } from 'sonner'
import type { SystemHealth, SystemSettings } from '@/types'
import { ADMIN_WRITE_ROLES } from '@/types'
import { ApiError, apiDelete, apiGet, apiPost, apiPut } from '@/lib/api-client'
import { pct } from '@/lib/format'
import { useAuthStore } from '@/store/auth-store'
import { ErrorState, LoadingCards, PageHeader, StatCard } from '@/components/attendx/shared'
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { PRIMARY_BTN } from './common'

// ── Local API shapes ───────────────────────────────────────────
interface DemoSeedResponse {
  studentsCreated: number
  attendanceCreated: number
  totals: { students: number; attendanceRecords: number }
}
interface DemoClearResponse {
  deleted: number
}

function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400)
  const h = Math.floor((seconds % 86400) / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${m}m`
  return `${m}m ${Math.floor(seconds % 60)}s`
}

export function SettingsView() {
  const role = useAuthStore((s) => s.user?.role)
  const isAdmin = !!role && ADMIN_WRITE_ROLES.includes(role)

  const [saved, setSaved] = useState<SystemSettings | null>(null)
  const [form, setForm] = useState<SystemSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)

  const [saving, setSaving] = useState(false)

  const [health, setHealth] = useState<SystemHealth | null>(null)
  const [healthLoading, setHealthLoading] = useState(true)

  const [seeding, setSeeding] = useState(false)
  const [clearOpen, setClearOpen] = useState(false)
  const [clearing, setClearing] = useState(false)

  // ── Load settings + health ─────────────────────────────────────
  const loadSettings = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await apiGet<SystemSettings>('/api/v1/settings')
      setSaved(data)
      setForm(data)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load settings')
    } finally {
      setLoading(false)
    }
  }, [])

  const loadHealth = useCallback(async () => {
    setHealthLoading(true)
    try {
      const data = await apiGet<SystemHealth>('/api/v1/system/health')
      setHealth(data)
    } catch {
      setHealth(null) // non-fatal — the card shows an offline state
    } finally {
      setHealthLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadSettings()
  }, [loadSettings, reloadTick])

  useEffect(() => {
    void loadHealth()
  }, [loadHealth])

  const dirty =
    saved !== null &&
    form !== null &&
    (form.recognitionThreshold !== saved.recognitionThreshold ||
      form.frameProcessIntervalMs !== saved.frameProcessIntervalMs ||
      form.livenessEnabled !== saved.livenessEnabled ||
      form.livenessMinScore !== saved.livenessMinScore ||
      form.attendanceCooldownSeconds !== saved.attendanceCooldownSeconds ||
      form.attendanceCutoffTime !== saved.attendanceCutoffTime ||
      form.demoMode !== saved.demoMode)

  const set = <K extends keyof SystemSettings>(key: K, value: SystemSettings[K]) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev))
  }

  const handleSave = async () => {
    if (!saved || !form || !dirty || saving) return
    // Only send changed keys — the backend rejects empty updates.
    const patch: Partial<SystemSettings> = {}
    if (form.recognitionThreshold !== saved.recognitionThreshold)
      patch.recognitionThreshold = form.recognitionThreshold
    if (form.frameProcessIntervalMs !== saved.frameProcessIntervalMs)
      patch.frameProcessIntervalMs = form.frameProcessIntervalMs
    if (form.livenessEnabled !== saved.livenessEnabled) patch.livenessEnabled = form.livenessEnabled
    if (form.livenessMinScore !== saved.livenessMinScore) patch.livenessMinScore = form.livenessMinScore
    if (form.attendanceCooldownSeconds !== saved.attendanceCooldownSeconds)
      patch.attendanceCooldownSeconds = form.attendanceCooldownSeconds
    if (form.attendanceCutoffTime !== saved.attendanceCutoffTime) patch.attendanceCutoffTime = form.attendanceCutoffTime
    if (form.demoMode !== saved.demoMode) patch.demoMode = form.demoMode
    if (Object.keys(patch).length === 0) return

    setSaving(true)
    try {
      const updated = await apiPut<SystemSettings>('/api/v1/settings', patch)
      setSaved(updated)
      setForm(updated)
      toast.success('Settings saved')
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to save settings')
    } finally {
      setSaving(false)
    }
  }

  const handleSeed = async () => {
    setSeeding(true)
    try {
      const res = await apiPost<DemoSeedResponse>('/api/v1/demo/seed', { students: 8, attendanceDays: 14 })
      toast.success(
        `Generated ${res.studentsCreated} student${res.studentsCreated === 1 ? '' : 's'} and ${res.attendanceCreated} attendance record${res.attendanceCreated === 1 ? '' : 's'}`,
        { description: `Database now holds ${res.totals.students} students and ${res.totals.attendanceRecords} records.` }
      )
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Demo generation failed')
    } finally {
      setSeeding(false)
    }
  }

  const handleClear = async () => {
    setClearing(true)
    try {
      const res = await apiDelete<DemoClearResponse>('/api/v1/demo/seed')
      toast.success(`Cleared ${res.deleted} generated attendance record${res.deleted === 1 ? '' : 's'}`, {
        description: 'Manual attendance records were left untouched.',
      })
      setClearOpen(false)
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Cleanup failed')
    } finally {
      setClearing(false)
    }
  }

  // ── Loading / error ────────────────────────────────────────────
  if (loading && saved === null) {
    return (
      <div className="space-y-6">
        <PageHeader title="Settings" description="Recognition engine, attendance rules and system tools." />
        <LoadingCards count={3} />
      </div>
    )
  }
  if (error && saved === null) {
    return (
      <div className="space-y-6">
        <PageHeader title="Settings" description="Recognition engine, attendance rules and system tools." />
        <ErrorState message={error} onRetry={() => setReloadTick((t) => t + 1)} />
      </div>
    )
  }
  if (!saved || !form) return null

  const healthBadge =
    health === null ? (
      <Badge variant="outline" className="text-muted-foreground">
        Unreachable
      </Badge>
    ) : health.status === 'HEALTHY' ? (
      <Badge
        variant="outline"
        className="border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300"
      >
        Healthy
      </Badge>
    ) : health.status === 'DEGRADED' ? (
      <Badge
        variant="outline"
        className="border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300"
      >
        Degraded
      </Badge>
    ) : (
      <Badge
        variant="outline"
        className="border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300"
      >
        Error
      </Badge>
    )

  // ══ Non-admin read-only summary ════════════════════════════════
  if (!isAdmin) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Settings"
          description="Current system configuration. Only administrators can change these values."
        />
        <Alert>
          <ShieldCheck className="size-4" />
          <AlertTitle>Read-only</AlertTitle>
          <AlertDescription>Only administrators can change settings.</AlertDescription>
        </Alert>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard label="Match threshold" value={pct(form.recognitionThreshold * 100, 0)} icon={ScanFace} hint="Cosine similarity" />
          <StatCard label="Frame interval" value={`${form.frameProcessIntervalMs} ms`} icon={Timer} hint="Recognition loop cadence" />
          <StatCard
            label="Liveness"
            value={form.livenessEnabled ? `On · min ${pct(form.livenessMinScore * 100, 0)}` : 'Off'}
            icon={Activity}
            tone={form.livenessEnabled ? 'success' : 'warning'}
            hint="Anti-spoofing motion check"
          />
          <StatCard label="Cooldown" value={`${form.attendanceCooldownSeconds}s`} icon={Timer} hint="Between duplicate recognitions" />
          <StatCard label="Late cutoff" value={form.attendanceCutoffTime} icon={Timer} hint="After this, arrivals count as late" />
          <StatCard label="Demo mode" value={form.demoMode ? 'On' : 'Off'} icon={FlaskConical} tone={form.demoMode ? 'warning' : 'default'} hint="Demo-data tools" />
        </div>
      </div>
    )
  }

  // ══ Admin editor ═══════════════════════════════════════════════
  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Tune the recognition engine, attendance rules, demo tools — all changes are audited."
      >
        <div className="flex items-center gap-2">
          {dirty && (
            <Badge
              variant="outline"
              className="border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300"
            >
              Unsaved changes
            </Badge>
          )}
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => setForm(saved)}
            disabled={!dirty || saving}
          >
            <RotateCcw className="size-4" /> Reset
          </Button>
          <Button
            className={cn('min-h-11', PRIMARY_BTN)}
            onClick={() => void handleSave()}
            disabled={!dirty || saving}
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            Save changes
          </Button>
        </div>
      </PageHeader>

      {/* ── a. Recognition engine ──────────────────────────────── */}
      <Card className="rounded-xl border bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ScanFace className="size-4 text-[#B08D57] dark:text-[#E2C189]" /> Recognition engine
          </CardTitle>
          <CardDescription>
            Model: <span className="font-mono text-xs">facenet128-resnet · 128-d · v1</span> (runs in the browser)
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <div className="flex items-baseline justify-between">
              <Label>Match threshold</Label>
              <span className="font-mono text-sm font-medium">{pct(form.recognitionThreshold * 100, 0)}</span>
            </div>
            <Slider
              value={[form.recognitionThreshold]}
              min={0.5}
              max={0.95}
              step={0.01}
              onValueChange={(v) => set('recognitionThreshold', v[0])}
              aria-label="Recognition threshold"
            />
            <p className="text-xs text-muted-foreground">
              Cosine similarity; 0.82 ≈ euclidean 0.60 for facenet128. Higher = stricter (fewer false matches,
              more unknowns).
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline justify-between">
              <Label>Frame processing interval</Label>
              <span className="font-mono text-sm font-medium">{form.frameProcessIntervalMs} ms</span>
            </div>
            <Slider
              value={[form.frameProcessIntervalMs]}
              min={200}
              max={2000}
              step={50}
              onValueChange={(v) => set('frameProcessIntervalMs', v[0])}
              aria-label="Frame processing interval"
            />
            <p className="text-xs text-muted-foreground">
              How often the live loop samples the camera. Lower = faster recognition, higher CPU usage.
            </p>
          </div>

          <Separator />

          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <Label htmlFor="liveness-switch">Liveness check</Label>
              <p className="text-xs text-muted-foreground">
                Rejects static photos held to the camera using a motion heuristic.
              </p>
            </div>
            <Switch
              id="liveness-switch"
              checked={form.livenessEnabled}
              onCheckedChange={(checked) => set('livenessEnabled', checked)}
            />
          </div>

          {form.livenessEnabled && (
            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <Label>Minimum liveness score</Label>
                <span className="font-mono text-sm font-medium">{pct(form.livenessMinScore * 100, 0)}</span>
              </div>
              <Slider
                value={[form.livenessMinScore]}
                min={0}
                max={1}
                step={0.05}
                onValueChange={(v) => set('livenessMinScore', v[0])}
                aria-label="Minimum liveness score"
              />
              <p className="text-xs text-muted-foreground">
                Frames below this motion score are treated as LIVENESS_FAILED and never mark attendance.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── b. Attendance rules ────────────────────────────────── */}
      <Card className="rounded-xl border bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Settings2 className="size-4 text-[#B08D57] dark:text-[#E2C189]" /> Attendance rules
          </CardTitle>
          <CardDescription>Duplicate prevention and the late-arrival cutoff.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="cooldown-input">Cooldown between recognitions</Label>
            <div className="flex items-center gap-2">
              <Input
                id="cooldown-input"
                type="number"
                min={0}
                max={3600}
                value={form.attendanceCooldownSeconds}
                onChange={(e) => {
                  const n = Number(e.target.value)
                  set('attendanceCooldownSeconds', Number.isNaN(n) ? 0 : Math.min(3600, Math.max(0, Math.round(n))))
                }}
                className="h-11"
              />
              <span className="text-sm text-muted-foreground">seconds</span>
            </div>
            <p className="text-xs text-muted-foreground">
              A student already marked within this window is reported as DUPLICATE_BLOCKED (0–3600).
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cutoff-input">Late cutoff time</Label>
            <Input
              id="cutoff-input"
              type="time"
              value={form.attendanceCutoffTime}
              onChange={(e) => set('attendanceCutoffTime', e.target.value)}
              className="h-11"
            />
            <p className="text-xs text-muted-foreground">
              Arrivals recorded after this time are marked LATE instead of PRESENT.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* ── c. Demo & data ─────────────────────────────────────── */}
      <Card className="rounded-xl border bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FlaskConical className="size-4 text-[#B08D57] dark:text-[#E2C189]" /> Demo &amp; data
          </CardTitle>
          <CardDescription>Tools for generating and clearing realistic sample data.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <Label htmlFor="demo-switch">Demo mode</Label>
              <p className="text-xs text-muted-foreground">
                Enables demo-data tools. MUST stay off in production.
              </p>
            </div>
            <Switch id="demo-switch" checked={form.demoMode} onCheckedChange={(checked) => set('demoMode', checked)} />
          </div>

          {form.demoMode && (
            <>
              <Separator />
              <Alert className="border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">
                <Sparkles className="size-4" />
                <AlertTitle>Demo tools enabled</AlertTitle>
                <AlertDescription>
                  Generation creates real database rows (8 students, ~14 weekdays of attendance at ~88%
                  presence). Cleanup deletes ALL face-recognition attendance — manual records are kept.
                </AlertDescription>
              </Alert>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" className="min-h-11" onClick={() => void handleSeed()} disabled={seeding}>
                  {seeding ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                  Generate demo students &amp; attendance
                </Button>
                <Button
                  variant="outline"
                  className="min-h-11 border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-700 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950"
                  onClick={() => setClearOpen(true)}
                  disabled={clearing}
                >
                  {clearing ? <Loader2 className="size-4 animate-spin" /> : <RotateCcw className="size-4" />}
                  Clear generated attendance
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* ── d. System ──────────────────────────────────────────── */}
      <Card className="rounded-xl border bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Database className="size-4 text-[#B08D57] dark:text-[#E2C189]" /> System
          </CardTitle>
          <CardDescription>Live backend health — refresh the page to re-check.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {healthLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Checking system health…
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              {healthBadge}
              <span className="text-sm text-muted-foreground">
                Database latency:{' '}
                <span className="font-mono font-medium text-foreground">
                  {health ? `${health.database.latencyMs} ms` : '—'}
                </span>
              </span>
              <span className="text-sm text-muted-foreground">
                Backend uptime:{' '}
                <span className="font-mono font-medium text-foreground">
                  {health ? formatUptime(health.backend.uptimeSeconds) : '—'}
                </span>
              </span>
              <span className="text-sm text-muted-foreground">
                Version:{' '}
                <span className="font-mono font-medium text-foreground">{health ? health.version : '—'}</span>
              </span>
            </div>
          )}
          <div className="rounded-lg border bg-muted/30 p-4">
            <p className="flex items-center gap-2 font-medium">
              <ScanFace className="size-4 text-[#B08D57] dark:text-[#E2C189]" /> AI model
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              <span className="font-mono">facenet128-resnet · 128-d · v1</span> — FaceNet embeddings computed
              client-side via TensorFlow.js; matching runs server-side with cosine similarity.
            </p>
            {health && (
              <p className="mt-1 text-xs text-muted-foreground">
                Database: {health.database.ok ? 'connected' : 'unreachable'} · Backend:{' '}
                {health.backend.ok ? 'ok' : 'degraded'} · Engine weights: {health.aiModel.ok ? 'loaded' : 'not loaded'}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ── Clear demo attendance confirmation ─────────────────── */}
      <AlertDialog open={clearOpen} onOpenChange={setClearOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear generated attendance?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes ALL attendance records with method FACE_RECOGNITION — including real
              recognition rows, not just demo ones. Manual records are kept. Students are not touched.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={clearing}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 text-white hover:bg-rose-700"
              disabled={clearing}
              onClick={(e) => {
                e.preventDefault()
                void handleClear()
              }}
            >
              {clearing ? 'Clearing…' : 'Clear attendance'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
