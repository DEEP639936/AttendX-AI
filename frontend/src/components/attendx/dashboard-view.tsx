'use client'

// ═══════════════════════════════════════════════════════════════
// AttendX AI — Dashboard view
// Real data: /api/v1/analytics/dashboard, /analytics/overview?days=14,
// /attendance/today, /recognition/events?limit=8, /audit-logs (ADMIN)
// ═══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Activity,
  BadgeCheck,
  Camera,
  CheckCircle2,
  Clock,
  FileDown,
  HelpCircle,
  PencilLine,
  Play,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  type LucideIcon,
} from 'lucide-react'
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip as ReTooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { apiGet } from '@/lib/api-client'
import { formatDate, formatTime, pct, timeAgo } from '@/lib/format'
import { useAuthStore } from '@/store/auth-store'
import type { ViewKey } from '@/components/attendx/view-registry'
import { navItemsForRole } from '@/components/attendx/view-registry'
import {
  EmptyState,
  ErrorState,
  LoadingCards,
  PageHeader,
  SectionCard,
  StatCard,
  TableSkeleton,
  fadeUp,
  initialsOf,
  staggerContainer,
  staggerItem,
} from '@/components/attendx/shared'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type {
  AnalyticsOverview,
  Attendance,
  AttendanceStatus,
  AuditLogItem,
  DashboardStats,
  RecognitionEventItem,
  RecognitionOutcome,
} from '@/types'
import { ADMIN_PORTAL_ROLES } from '@/types'

// ── API helpers ────────────────────────────────────────────────
const fetchDashboard = () => apiGet<DashboardStats>('/api/v1/analytics/dashboard')
const fetchOverview = () => apiGet<AnalyticsOverview>('/api/v1/analytics/overview?days=14')
const fetchToday = () => apiGet<Attendance[]>('/api/v1/attendance/today')
const fetchEvents = () => apiGet<RecognitionEventItem[]>('/api/v1/recognition/events?limit=8')
const fetchAudit = () =>
  apiGet<{ items: AuditLogItem[] }>('/api/v1/audit-logs?pageSize=8')

type Status = 'loading' | 'ready' | 'error'

/**
 * Tiny fetch-on-mount resource hook: loading/ready/error + manual reload.
 * All setState happens in async callbacks (never synchronously in the effect).
 */
function useResource<T>(fetcher: () => Promise<T>, enabled = true) {
  const [data, setData] = useState<T | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  // Manual reload — event-handler setState is fine.
  const reload = useCallback(() => {
    setStatus('loading')
    setError(null)
    setTick((t) => t + 1)
  }, [])

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    const run = async () => {
      try {
        const d = await fetcher()
        if (!cancelled) {
          setData(d)
          setStatus('ready')
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load data')
          setStatus('error')
        }
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [enabled, fetcher, tick])

  return { data, status, error, reload }
}

// ── Badge helpers ──────────────────────────────────────────────
const STATUS_BADGE: Record<AttendanceStatus, string> = {
  PRESENT: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400',
  LATE: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-400',
  ABSENT: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-400',
  EXCUSED: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
}

const OUTCOME_META: Record<RecognitionOutcome, { icon: LucideIcon; cls: string }> = {
  RECOGNIZED: { icon: CheckCircle2, cls: 'text-emerald-600 bg-emerald-100 dark:text-emerald-400 dark:bg-emerald-500/15' },
  UNKNOWN: { icon: ShieldAlert, cls: 'text-rose-600 bg-rose-100 dark:text-rose-400 dark:bg-rose-500/15' },
  LIVENESS_FAILED: { icon: ShieldAlert, cls: 'text-amber-600 bg-amber-100 dark:text-amber-400 dark:bg-amber-500/15' },
  DUPLICATE_BLOCKED: { icon: BadgeCheck, cls: 'text-slate-500 bg-slate-200 dark:text-slate-400 dark:bg-slate-700' },
  NO_FACE: { icon: HelpCircle, cls: 'text-slate-500 bg-slate-200 dark:text-slate-400 dark:bg-slate-700' },
  INVALID_QUALITY: { icon: HelpCircle, cls: 'text-amber-600 bg-amber-100 dark:text-amber-400 dark:bg-amber-500/15' },
  ERROR: { icon: ShieldAlert, cls: 'text-rose-600 bg-rose-100 dark:text-rose-400 dark:bg-rose-500/15' },
}

// ── Chart tooltip ──────────────────────────────────────────────
interface TrendRow {
  date: string
  present: number
  absent: number
  rate: number
}

function ChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean
  payload?: Array<{ name?: string; value?: number | string; color?: string }>
  label?: string | number
}) {
  if (!active || !payload || payload.length === 0) return null
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      <div className="mb-1 font-semibold text-foreground">{formatDate(String(label))}</div>
      {payload.map((p) => (
        <div key={p.name} className="flex items-center gap-2 py-0.5">
          <span className="inline-block size-2 rounded-full" style={{ background: p.color }} />
          <span className="capitalize text-muted-foreground">{p.name}:</span>
          <span className="font-semibold tabular-nums text-foreground">{p.value}</span>
        </div>
      ))}
    </div>
  )
}

// ── Dashboard view ─────────────────────────────────────────────
export interface DashboardViewProps {
  onNavigate?: (v: ViewKey) => void
}

export function DashboardView({ onNavigate }: DashboardViewProps) {
  const user = useAuthStore((s) => s.user)
  const isAdmin = !!user && ADMIN_PORTAL_ROLES.includes(user.role)

  // Role-aware action gating — keep header actions in sync with the sidebar
  // registry so STUDENT/AUDITOR never see dead buttons (ViewRouter would just
  // bounce them back to dashboard).
  const canOpen = (key: ViewKey): boolean =>
    !!user && navItemsForRole(user.role).some((n) => n.key === key)

  const stats = useResource(fetchDashboard)
  const overview = useResource(fetchOverview)
  const today = useResource(fetchToday)
  const events = useResource(fetchEvents)
  const audit = useResource(fetchAudit, isAdmin)

  const anyLoading = [stats, overview, today, events].some((r) => r.status === 'loading')
  const allFailed = [stats, overview, today, events].every((r) => r.status === 'error')

  const trend = useMemo<TrendRow[]>(() => overview.data?.trend ?? [], [overview.data])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description={`Real-time attendance overview for ${formatDate(new Date())}`}
      >
        {canOpen('live') ? (
          <Button
            onClick={() => onNavigate?.('live')}
            className="h-10 gap-2 shadow-ink transition-all hover:-translate-y-px"
          >
            <Play className="size-4" aria-hidden="true" />
            Start Live Attendance
          </Button>
        ) : null}
        {canOpen('students') ? (
          <Button
            variant="outline"
            onClick={() => onNavigate?.('students')}
            className="h-10 gap-2 border-border transition-all hover:-translate-y-px hover:border-[#C5A46D]/50 hover:bg-accent"
          >
            <UserPlus className="size-4" aria-hidden="true" />
            Add Student
          </Button>
        ) : null}
        {canOpen('reports') ? (
          <Button variant="outline" onClick={() => onNavigate?.('reports')} className="h-10 gap-2">
            <FileDown className="size-4" aria-hidden="true" />
            Export Report
          </Button>
        ) : null}
      </PageHeader>

      {allFailed ? (
        <ErrorState
          message="Could not load dashboard data from the server."
          onRetry={() => {
            stats.reload()
            overview.reload()
            today.reload()
            events.reload()
          }}
        />
      ) : anyLoading ? (
        <LoadingCards count={8} />
      ) : (
        <motion.div
          variants={staggerContainer}
          initial="initial"
          animate="animate"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <motion.div variants={staggerItem}>
            <StatCard
              label="Total Students"
              value={stats.data?.totalStudents ?? 0}
              icon={Users}
              loading={stats.status === 'loading'}
              hint="Active in registry"
            />
          </motion.div>
          <motion.div variants={staggerItem}>
            <StatCard
              label="Present Today"
              value={stats.data?.presentToday ?? 0}
              icon={UserCheck}
              tone="success"
              loading={stats.status === 'loading'}
              hint="Marked via face recognition or manually"
            />
          </motion.div>
          <motion.div variants={staggerItem}>
            <StatCard
              label="Absent Today"
              value={stats.data?.absentToday ?? 0}
              icon={UserX}
              tone="danger"
              loading={stats.status === 'loading'}
              hint="Not yet marked today"
            />
          </motion.div>
          <motion.div variants={staggerItem}>
            <StatCard
              label="Attendance Rate"
              value={pct(stats.data?.attendanceRateToday ?? 0)}
              icon={TrendingUp}
              tone="success"
              loading={stats.status === 'loading'}
              hint="Today across all departments"
            />
          </motion.div>
          <motion.div variants={staggerItem}>
            <StatCard
              label="Recognition Events"
              value={stats.data?.recognitionEvents24h ?? 0}
              icon={Activity}
              loading={stats.status === 'loading'}
              hint="Last 24 hours"
            />
          </motion.div>
          <motion.div variants={staggerItem}>
            <StatCard
              label="Unknown Detections"
              value={stats.data?.unknownDetections24h ?? 0}
              icon={HelpCircle}
              tone="warning"
              loading={stats.status === 'loading'}
              hint="Unmatched faces — last 24h"
            />
          </motion.div>
          <motion.div variants={staggerItem}>
            <StatCard
              label="Active Cameras"
              value={stats.data?.activeCameras ?? 0}
              icon={Camera}
              loading={stats.status === 'loading'}
              hint="Registered & configured"
            />
          </motion.div>
          <motion.div variants={staggerItem}>
            <StatCard
              label="System Health"
              value={stats.data?.systemHealth ?? '—'}
              icon={ShieldCheck}
              tone={
                stats.data?.systemHealth === 'HEALTHY'
                  ? 'success'
                  : stats.data?.systemHealth === 'DEGRADED'
                    ? 'warning'
                    : 'danger'
              }
              loading={stats.status === 'loading'}
              hint={
                stats.data?.databaseOk
                  ? 'Database OK · facenet128-resnet'
                  : 'Database unreachable'
              }
            />
          </motion.div>
        </motion.div>
      )}

      {/* Trend chart */}
      <motion.div {...fadeUp}>
        <Card className="rounded-xl border bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="text-base lg:text-lg">Attendance Trend</CardTitle>
            <CardDescription>Present vs absent students — last 14 days</CardDescription>
          </CardHeader>
          <CardContent>
            {overview.status === 'loading' ? (
              <div className="h-72 w-full animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
            ) : overview.status === 'error' ? (
              <ErrorState message={overview.error ?? 'Failed to load trend'} onRetry={overview.reload} />
            ) : trend.length === 0 ? (
              <EmptyState
                icon={TrendingUp}
                title="No trend data yet"
                description="Once attendance starts being recorded, a 14-day trend will appear here."
              />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={trend} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <defs>
                      <linearGradient id="presentFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10b981" stopOpacity={0.28} />
                        <stop offset="100%" stopColor="#10b981" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} vertical={false} />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(v: string) => formatDate(v).replace(/, \d{4}/, '')}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ReTooltip content={<ChartTooltip />} />
                    <Area
                      type="monotone"
                      name="present"
                      dataKey="present"
                      stroke="#10b981"
                      strokeWidth={2}
                      fill="url(#presentFill)"
                    />
                    <Line
                      type="monotone"
                      name="absent"
                      dataKey="absent"
                      stroke="#f43f5e"
                      strokeWidth={2}
                      dot={{ r: 2.5, fill: '#f43f5e' }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </motion.div>

      {/* Today's attendance + recognition events */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <motion.div {...fadeUp}>
          <Card className="rounded-xl border bg-card shadow-sm">
            <CardHeader>
              <CardTitle className="text-base lg:text-lg">Recent Attendance — Today</CardTitle>
              <CardDescription>Live marks as they are recorded</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {today.status === 'loading' ? (
                <TableSkeleton rows={5} cols={5} />
              ) : today.status === 'error' ? (
                <div className="p-4">
                  <ErrorState message={today.error ?? 'Failed to load attendance'} onRetry={today.reload} />
                </div>
              ) : (today.data?.length ?? 0) === 0 ? (
                <div className="p-4">
                  <EmptyState
                    icon={UserCheck}
                    title="No attendance recorded today"
                    description="Start the Live Attendance view to begin marking students."
                    action={
                      canOpen('live') ? (
                        <Button
                          size="sm"
                          className="bg-primary text-primary-foreground hover:bg-primary/90"
                          onClick={() => onNavigate?.('live')}
                        >
                          <Play className="size-3.5" aria-hidden="true" />
                          Go to Live Attendance
                        </Button>
                      ) : undefined
                    }
                  />
                </div>
              ) : (
                <div className="max-h-96 overflow-y-auto [scrollbar-width:thin]">
                  <Table>
                    <TableHeader className="sticky top-0 z-10 bg-card shadow-[0_1px_0_0_var(--border)]">
                      <TableRow>
                        <TableHead>Student</TableHead>
                        <TableHead className="hidden md:table-cell">Department</TableHead>
                        <TableHead>Time</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Face Match</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(today.data ?? []).map((a) => (
                        <TableRow key={a.id}>
                          <TableCell>
                            <div className="flex items-center gap-2.5">
                              <Avatar className="size-8">
                                {a.student?.profileImage ? (
                                  <AvatarImage src={a.student.profileImage} alt={a.student.fullName} />
                                ) : null}
                                <AvatarFallback className="bg-[#C5A46D]/15 text-[11px] font-semibold text-[#8C6F3F] dark:text-[#E2C189]">
                                  {a.student ? initialsOf(a.student.fullName) : '?'}
                                </AvatarFallback>
                              </Avatar>
                              <div className="min-w-0">
                                <div className="truncate text-sm font-medium">
                                  {a.student?.fullName ?? 'Unknown student'}
                                </div>
                                <div className="truncate text-xs text-muted-foreground">
                                  {a.student?.studentId ?? '—'}
                                  {a.method === 'MANUAL' ? (
                                    <span className="ml-1.5 inline-flex items-center gap-0.5 text-amber-600">
                                      <PencilLine className="size-3" aria-hidden="true" /> manual
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                            {a.student?.department ?? '—'}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm tabular-nums">
                            {formatTime(a.timestamp)}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className={STATUS_BADGE[a.status]}>
                              {a.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right text-sm tabular-nums">
                            {a.similarity != null ? pct(a.similarity) : <span className="text-muted-foreground">—</span>}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>

        <motion.div {...fadeUp}>
          <Card className="rounded-xl border bg-card shadow-sm">
            <CardHeader>
              <CardTitle className="text-base lg:text-lg">Recent Recognition Events</CardTitle>
              <CardDescription>Latest outcomes from the recognition pipeline</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {events.status === 'loading' ? (
                <TableSkeleton rows={5} cols={3} />
              ) : events.status === 'error' ? (
                <div className="p-4">
                  <ErrorState message={events.error ?? 'Failed to load events'} onRetry={events.reload} />
                </div>
              ) : (events.data?.length ?? 0) === 0 ? (
                <div className="p-4">
                  <EmptyState
                    icon={Activity}
                    title="No recognition events yet"
                    description="Events appear here the moment the live camera processes a face."
                  />
                </div>
              ) : (
                <div className="max-h-96 overflow-y-auto [scrollbar-gutter:stable]">
                  <ul className="divide-y px-4 pb-2">
                    {(events.data ?? []).map((ev) => {
                      const meta = OUTCOME_META[ev.outcome] ?? OUTCOME_META.ERROR
                      const Icon = meta.icon
                      return (
                        <li key={ev.id} className="flex items-center gap-3 py-2.5">
                          <span
                            className={`flex size-9 shrink-0 items-center justify-center rounded-full ${meta.cls}`}
                          >
                            <Icon className="size-4.5" aria-hidden="true" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-medium">
                              {ev.studentName ?? 'Unknown person'}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {ev.outcome === 'RECOGNIZED'
                                ? `Recognized · match ${ev.faceMatchScore != null ? pct(ev.faceMatchScore) : '—'}`
                                : ev.outcome === 'DUPLICATE_BLOCKED'
                                  ? 'Duplicate blocked (already marked)'
                                  : ev.outcome === 'LIVENESS_FAILED'
                                    ? 'Liveness check failed'
                                    : 'No confident match'}
                              {ev.livenessStatus ? ` · liveness ${ev.livenessStatus.toLowerCase()}` : ''}
                            </div>
                          </div>
                          <div className="shrink-0 text-xs text-muted-foreground" title={new Date(ev.createdAt).toLocaleString()}>
                            {timeAgo(ev.createdAt)}
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* Activity timeline (ADMIN only) */}
      {isAdmin ? (
        <motion.div {...fadeUp}>
          <Card className="rounded-xl border bg-card shadow-sm">
            <CardHeader>
              <CardTitle className="text-base lg:text-lg">Activity Timeline</CardTitle>
              <CardDescription>Latest actions from the audit trail</CardDescription>
            </CardHeader>
            <CardContent>
              {audit.status === 'loading' ? (
                <TableSkeleton rows={4} cols={3} />
              ) : audit.status === 'error' ? (
                <ErrorState message={audit.error ?? 'Failed to load audit logs'} onRetry={audit.reload} />
              ) : (audit.data?.items.length ?? 0) === 0 ? (
                <EmptyState
                  icon={ScrollText}
                  title="No activity yet"
                  description="Administrative actions will be logged here."
                />
              ) : (
                <div className="max-h-96 space-y-0 overflow-y-auto pl-2 [scrollbar-width:thin]">
                  <ol className="relative ml-3 border-l-2 border-slate-200 dark:border-slate-700">
                    {(audit.data?.items ?? []).map((log) => (
                      <li key={log.id} className="relative pb-5 pl-6 last:pb-1">
                        <span
                          className="absolute -left-[7px] top-1 flex size-3.5 items-center justify-center rounded-full border-2 border-emerald-500 bg-white dark:bg-slate-950"
                          aria-hidden="true"
                        />
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="text-sm font-semibold">{log.action.replaceAll('_', ' ').toLowerCase()}</span>
                          <span className="text-xs text-muted-foreground">
                            by {log.actorName}
                            {log.actorRole ? ` (${log.actorRole.toLowerCase()})` : ''}
                          </span>
                          <span className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground">
                            <Clock className="size-3" aria-hidden="true" />
                            {timeAgo(log.createdAt)}
                          </span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {log.resource}
                          {log.resourceId ? ` · ${log.resourceId}` : ''}
                          {log.detail ? ` — ${log.detail}` : ''}
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>
      ) : null}
    </div>
  )
}
