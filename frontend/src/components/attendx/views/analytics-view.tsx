'use client'

// ═══════════════════════════════════════════════════════════════
// AttendX AI — Analytics view
// Trend / department / hourly charts (recharts) + top & low
// attendee lists + system KPI row. Real data only.
// ═══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useMemo, useState } from 'react'
import { BarChart3, EyeOff, GraduationCap, Radio, RefreshCw, TriangleAlert, TrendingUp, Users } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { AnalyticsOverview, DashboardStats } from '@/types'
import { ApiError, apiGet } from '@/lib/api-client'
import { pct } from '@/lib/format'
import { EmptyState, ErrorState, PageHeader, StatCard } from '@/components/attendx/shared'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { StudentAvatar } from './common'

const EMERALD = '#10b981'
const ROSE = '#f43f5e'
const AMBER = '#f59e0b'

const RANGES = ['7', '14', '30', '60'] as const

// ── Minimal typed tooltip shared by all charts ─────────────────
interface TooltipEntry {
  name?: string
  value?: number | string
  color?: string
}

function ChartTooltip({ active, label, payload }: { active?: boolean; label?: string | number; payload?: TooltipEntry[] }) {
  if (!active || !payload || payload.length === 0) return null
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium text-foreground">{label}</p>
      {payload.map((entry, i) => (
        <p key={i} className="flex items-center gap-2 text-muted-foreground">
          <span className="size-2 rounded-full" style={{ background: entry.color ?? EMERALD }} aria-hidden />
          {entry.name}:{' '}
          <span className="font-medium text-foreground">
            {typeof entry.value === 'number' ? Math.round(entry.value * 10) / 10 : entry.value}
          </span>
        </p>
      ))}
    </div>
  )
}

export function AnalyticsView() {
  const [days, setDays] = useState<string>('14')
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null)
  const [dash, setDash] = useState<DashboardStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [ov, db] = await Promise.all([
        apiGet<AnalyticsOverview>(`/api/v1/analytics/overview?days=${days}`),
        apiGet<DashboardStats>('/api/v1/analytics/dashboard'),
      ])
      setOverview(ov)
      setDash(db)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load analytics')
    } finally {
      setLoading(false)
    }
  }, [days])

  useEffect(() => {
    void load()
  }, [load, reloadTick])

  const trendData = useMemo(
    () =>
      (overview?.trend ?? []).map((p) => ({
        ...p,
        label: format(parseISO(`${p.date}T00:00:00`), 'MMM d'),
      })),
    [overview]
  )

  const hourlyData = useMemo(() => {
    const map = new Map<number, number>()
    for (const h of overview?.hourly ?? []) map.set(h.hour, h.count)
    return Array.from({ length: 24 }, (_, hour) => ({ hour, count: map.get(hour) ?? 0 }))
  }, [overview])

  const bestDepartment = useMemo(() => {
    const stats = overview?.departmentStats ?? []
    if (stats.length === 0) return null
    return stats.reduce((best, cur) => (cur.rate > best.rate ? cur : best), stats[0])
  }, [overview])

  const noStudents = dash !== null && dash.totalStudents === 0
  const hasAnyData =
    trendData.some((t) => t.present > 0 || t.absent > 0) ||
    (overview?.departmentStats.length ?? 0) > 0 ||
    (overview?.topAttendees.length ?? 0) > 0

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        description="Attendance trends, department comparison, recognition volume and students who need attention — all computed from real records."
      >
        <div className="flex items-center gap-2">
          <Select value={days} onValueChange={setDays}>
            <SelectTrigger className="h-11 w-[150px]" aria-label="Analytics range">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RANGES.map((r) => (
                <SelectItem key={r} value={r}>
                  Last {r} days
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" className="min-h-11" onClick={() => setReloadTick((t) => t + 1)}>
            <RefreshCw className="size-4" /> Refresh
          </Button>
        </div>
      </PageHeader>

      {error && !overview ? (
        <ErrorState message={error} onRetry={() => setReloadTick((t) => t + 1)} />
      ) : noStudents ? (
        <EmptyState
          icon={GraduationCap}
          title="Nothing to analyze yet"
          description="Add students & mark attendance to see analytics."
        />
      ) : (
        <>
          {/* ── KPI row ─────────────────────────────────────────── */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Attendance rate today"
              value={dash ? pct(dash.attendanceRateToday, 1) : '—'}
              icon={TrendingUp}
              tone="success"
              hint={dash ? `${dash.presentToday} present · ${dash.absentToday} absent` : undefined}
              loading={loading}
            />
            <StatCard
              label="Best department"
              value={bestDepartment ? bestDepartment.department : '—'}
              icon={Users}
              hint={bestDepartment ? `${pct(bestDepartment.rate, 1)} attendance rate` : 'No department data'}
              loading={loading}
            />
            <StatCard
              label="Recognition events (24h)"
              value={dash ? dash.recognitionEvents24h : '—'}
              icon={Radio}
              hint="Face matches processed by the engine"
              loading={loading}
            />
            <StatCard
              label="Unknown detections (24h)"
              value={dash ? dash.unknownDetections24h : '—'}
              icon={EyeOff}
              tone={dash && dash.unknownDetections24h > 0 ? 'danger' : 'default'}
              hint="Faces below the match threshold — never force-matched"
              loading={loading}
            />
          </div>

          {/* ── Trend + Department ──────────────────────────────── */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
            <Card className="rounded-xl border bg-card shadow-sm xl:col-span-3">
              <CardHeader>
                <CardTitle>Attendance trend</CardTitle>
                <CardDescription>
                  Present vs absent per day with the attendance rate (last {days} days)
                </CardDescription>
              </CardHeader>
              <CardContent>
                {loading ? (
                  <Skeleton className="h-[280px] w-full" />
                ) : trendData.length === 0 ? (
                  <p className="py-16 text-center text-sm text-muted-foreground">No trend data for this range.</p>
                ) : (
                  <div className="h-[280px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={trendData} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} vertical={false} />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
                        <YAxis yAxisId="left" allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                        <YAxis
                          yAxisId="right"
                          orientation="right"
                          domain={[0, 100]}
                          tick={{ fontSize: 11 }}
                          tickLine={false}
                          axisLine={false}
                          unit="%"
                        />
                        <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
                        <Bar yAxisId="left" dataKey="present" name="Present" stackId="day" fill={EMERALD} radius={[0, 0, 3, 3]} maxBarSize={36} />
                        <Bar yAxisId="left" dataKey="absent" name="Absent" stackId="day" fill={ROSE} radius={[3, 3, 0, 0]} maxBarSize={36} />
                        <Line
                          yAxisId="right"
                          type="monotone"
                          dataKey="rate"
                          name="Rate %"
                          stroke={AMBER}
                          strokeWidth={2}
                          dot={false}
                          activeDot={{ r: 4 }}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="rounded-xl border bg-card shadow-sm xl:col-span-2">
              <CardHeader>
                <CardTitle>Department comparison</CardTitle>
                <CardDescription>Attendance rate per department</CardDescription>
              </CardHeader>
              <CardContent>
                {loading ? (
                  <Skeleton className="h-[280px] w-full" />
                ) : (overview?.departmentStats.length ?? 0) === 0 ? (
                  <p className="py-16 text-center text-sm text-muted-foreground">No department data yet.</p>
                ) : (
                  <div className="h-[280px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        layout="vertical"
                        data={overview?.departmentStats ?? []}
                        margin={{ top: 4, right: 16, bottom: 0, left: 8 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} horizontal={false} />
                        <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} unit="%" />
                        <YAxis type="category" dataKey="department" width={64} tick={{ fontSize: 12 }} tickLine={false} axisLine={false} />
                        <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
                        <Bar dataKey="rate" name="Rate %" fill={EMERALD} radius={[0, 4, 4, 0]} maxBarSize={26} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* ── Top / Low attendees ─────────────────────────────── */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card className="rounded-xl border bg-card shadow-sm">
              <CardHeader>
                <CardTitle>Top attendees</CardTitle>
                <CardDescription>Highest attendance rate over the selected range</CardDescription>
              </CardHeader>
              <CardContent>
                {loading ? (
                  <div className="space-y-4">
                    {Array.from({ length: 4 }, (_, i) => (
                      <Skeleton key={i} className="h-12 w-full" />
                    ))}
                  </div>
                ) : (overview?.topAttendees.length ?? 0) === 0 ? (
                  <p className="py-10 text-center text-sm text-muted-foreground">No attendance recorded yet.</p>
                ) : (
                  <ul className="space-y-4">
                    {overview?.topAttendees.map((s, i) => (
                      <li key={s.studentId} className="flex items-center gap-3">
                        <span className="w-5 shrink-0 text-center font-mono text-xs text-muted-foreground">
                          {i + 1}
                        </span>
                        <StudentAvatar fullName={s.fullName} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="truncate text-sm font-medium">{s.fullName}</p>
                            <span className="font-mono text-xs text-emerald-600 dark:text-emerald-400">
                              {pct(s.rate, 0)}
                            </span>
                          </div>
                          <Progress value={s.rate} className="mt-1 h-2 [&>div]:bg-emerald-500" aria-hidden />
                          <p className="mt-1 truncate text-xs text-muted-foreground">
                            {s.department} · {s.presentDays}/{s.totalDays} days present
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card className="rounded-xl border bg-card shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  Needs attention
                  <TriangleAlert className="size-4 text-rose-500" />
                </CardTitle>
                <CardDescription>Lowest attendance rate over the selected range</CardDescription>
              </CardHeader>
              <CardContent>
                {loading ? (
                  <div className="space-y-4">
                    {Array.from({ length: 4 }, (_, i) => (
                      <Skeleton key={i} className="h-12 w-full" />
                    ))}
                  </div>
                ) : (overview?.lowAttendance.length ?? 0) === 0 ? (
                  <p className="py-10 text-center text-sm text-muted-foreground">
                    No low-attendance students — nice!
                  </p>
                ) : (
                  <ul className="space-y-4">
                    {overview?.lowAttendance.map((s) => (
                      <li key={s.studentId} className="flex items-center gap-3">
                        <StudentAvatar fullName={s.fullName} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="truncate text-sm font-medium">{s.fullName}</p>
                            <Badge
                              variant="outline"
                              className={
                                s.rate < 75
                                  ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300'
                                  : 'text-muted-foreground'
                              }
                            >
                              {pct(s.rate, 0)}
                            </Badge>
                          </div>
                          <Progress value={s.rate} className="mt-1 h-2 [&>div]:bg-rose-500" aria-hidden />
                          <p className="mt-1 truncate text-xs text-muted-foreground">
                            {s.department} · {s.presentDays}/{s.totalDays} days present
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          {/* ── Hourly recognition ──────────────────────────────── */}
          <Card className="rounded-xl border bg-card shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BarChart3 className="size-4 text-[#B08D57] dark:text-[#E2C189]" />
                Recognition volume by hour (today)
              </CardTitle>
              <CardDescription>How many faces the engine processed at each hour — peaks show class start times</CardDescription>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-[240px] w-full" />
              ) : (
                <div className="h-[240px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={hourlyData} margin={{ top: 8, right: 8, bottom: 0, left: -22 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} vertical={false} />
                      <XAxis
                        dataKey="hour"
                        tickFormatter={(h: number) => String(h).padStart(2, '0')}
                        tick={{ fontSize: 10 }}
                        tickLine={false}
                        axisLine={false}
                        interval={1}
                      />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                      <Tooltip
                        content={<ChartTooltip />}
                        cursor={{ fill: 'rgba(148,163,184,0.08)' }}
                        labelFormatter={(h) => `${String(h).padStart(2, '0')}:00`}
                      />
                      <Bar dataKey="count" name="Events" fill={EMERALD} radius={[3, 3, 0, 0]} maxBarSize={22} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
              {!loading && !hasAnyData && (
                <p className="mt-2 text-center text-xs text-muted-foreground">
                  Charts stay empty until students are enrolled and attendance is recorded.
                </p>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
