'use client'

// ═══════════════════════════════════════════════════════════════
// AttendX AI — Attendance management view
// Today (live records + KPI chips) and History (filters, export,
// pagination) with manual marking, corrections and ADMIN delete.
// ═══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useState } from 'react'
import {
  Check,
  ChevronsUpDown,
  Clock,
  Download,
  History,
  Loader2,
  PenLine,
  Plus,
  Search,
  ShieldOff,
  Trash2,
  TrendingUp,
  UserCheck,
} from 'lucide-react'
import { toast } from 'sonner'
import { format, subDays } from 'date-fns'
import type { Attendance, AttendanceStatus, DashboardStats, Paginated, Student } from '@/types'
import { ADMIN_WRITE_ROLES, STAFF_ROLES } from '@/types'
import { ApiError, apiDelete, apiDownload, apiGet, apiPatch, apiPost } from '@/lib/api-client'
import { formatDate, formatTime, pct } from '@/lib/format'
import { useAuthStore } from '@/store/auth-store'
import { EmptyState, ErrorState, PageHeader, StatCard, TableSkeleton } from '@/components/attendx/shared'
import { Alert, AlertDescription } from '@/components/ui/alert'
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
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import {
  AttendanceStatusBadge,
  PRIMARY_BTN,
  MethodBadge,
  PaginationBar,
  StudentAvatar,
  VerificationBadge,
} from './common'

const ALL = '__all__'
const todayStr = () => format(new Date(), 'yyyy-MM-dd')

// ═══════════════════════════════════════════════════════════════
// AttendanceView
// ═══════════════════════════════════════════════════════════════
export function AttendanceView() {
  const role = useAuthStore((s) => s.user?.role)
  const canManage = !!role && STAFF_ROLES.includes(role)
  const isAdmin = !!role && ADMIN_WRITE_ROLES.includes(role)

  const [tab, setTab] = useState<'today' | 'history'>('today')

  // ── Today ──────────────────────────────────────────────────────
  const [todayData, setTodayData] = useState<Attendance[] | null>(null)
  const [todayLoading, setTodayLoading] = useState(true)
  const [todayError, setTodayError] = useState<string | null>(null)
  const [dash, setDash] = useState<DashboardStats | null>(null)

  // ── History ────────────────────────────────────────────────────
  const [histFilters, setHistFilters] = useState<{
    from: string
    to: string
    search: string
    department: string
    status: string
    method: string
    page: number
  }>({
    from: format(subDays(new Date(), 13), 'yyyy-MM-dd'),
    to: todayStr(),
    search: '',
    department: '',
    status: '',
    method: '',
    page: 1,
  })
  const [histSearchInput, setHistSearchInput] = useState('')
  const [hist, setHist] = useState<Paginated<Attendance> | null>(null)
  const [histLoading, setHistLoading] = useState(true)
  const [histError, setHistError] = useState<string | null>(null)
  const [departments, setDepartments] = useState<string[]>([])
  const [exporting, setExporting] = useState(false)

  // ── Dialogs ────────────────────────────────────────────────────
  const [manualOpen, setManualOpen] = useState(false)
  const [correctTarget, setCorrectTarget] = useState<Attendance | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Attendance | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Debounced history search
  useEffect(() => {
    const t = window.setTimeout(() => {
      setHistFilters((prev) =>
        prev.search === histSearchInput ? prev : { ...prev, search: histSearchInput, page: 1 }
      )
    }, 300)
    return () => window.clearTimeout(t)
  }, [histSearchInput])

  const loadToday = useCallback(async () => {
    setTodayLoading(true)
    setTodayError(null)
    try {
      const [records, dashboard] = await Promise.all([
        apiGet<Attendance[]>('/api/v1/attendance/today'),
        apiGet<DashboardStats>('/api/v1/analytics/dashboard').catch(() => null),
      ])
      setTodayData(records)
      if (dashboard) setDash(dashboard)
    } catch (err) {
      setTodayError(err instanceof ApiError ? err.message : "Failed to load today's attendance")
    } finally {
      setTodayLoading(false)
    }
  }, [])

  const loadHistory = useCallback(async () => {
    setHistLoading(true)
    setHistError(null)
    try {
      const params = new URLSearchParams()
      if (histFilters.from) params.set('from', histFilters.from)
      if (histFilters.to) params.set('to', histFilters.to)
      if (histFilters.search.trim()) params.set('search', histFilters.search.trim())
      if (histFilters.department) params.set('department', histFilters.department)
      if (histFilters.status) params.set('status', histFilters.status)
      if (histFilters.method) params.set('method', histFilters.method)
      params.set('page', String(histFilters.page))
      params.set('pageSize', '15')
      const data = await apiGet<Paginated<Attendance>>(`/api/v1/attendance?${params.toString()}`)
      if (data.total > 0 && data.totalPages > 0 && data.page > data.totalPages) {
        setHistFilters((prev) => ({ ...prev, page: data.totalPages }))
        return
      }
      setHist(data)
    } catch (err) {
      setHistError(err instanceof ApiError ? err.message : 'Failed to load attendance history')
    } finally {
      setHistLoading(false)
    }
  }, [histFilters])

  useEffect(() => {
    void loadToday()
  }, [loadToday])

  useEffect(() => {
    void loadHistory()
  }, [loadHistory])

  // Department options — cheap distinct lookup (staff-only endpoint;
  // for STUDENT accounts this 403s and is skipped gracefully)
  useEffect(() => {
    let cancelled = false
    apiGet<string[]>('/api/v1/students?distinct=department')
      .then((list) => {
        if (!cancelled) {
          setDepartments((prev) =>
            Array.from(new Set([...prev, ...list.map((d) => d.trim()).filter(Boolean)])).sort((a, b) =>
              a.localeCompare(b)
            )
          )
        }
      })
      .catch(() => undefined) // non-fatal — filter still works without options
    return () => {
      cancelled = true
    }
  }, [])

  const refreshAll = useCallback(() => {
    void loadToday()
    void loadHistory()
  }, [loadToday, loadHistory])

  const presentCount = (todayData ?? []).filter((a) => a.status === 'PRESENT').length
  const lateCount = (todayData ?? []).filter((a) => a.status === 'LATE').length
  const markedCount = (todayData ?? []).length

  const handleExportCsv = async () => {
    setExporting(true)
    try {
      const params = new URLSearchParams()
      if (histFilters.from) params.set('from', histFilters.from)
      if (histFilters.to) params.set('to', histFilters.to)
      if (histFilters.department) params.set('department', histFilters.department)
      if (histFilters.status) params.set('status', histFilters.status)
      params.set('format', 'csv')
      const { blob, filename } = await apiDownload(`/api/v1/reports/attendance?${params.toString()}`)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      toast.success(`Exported ${filename}`)
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Export failed — please try again')
    } finally {
      setExporting(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await apiDelete(`/api/v1/attendance/${deleteTarget.id}`)
      toast.success('Attendance record deleted (recorded in the audit log)')
      setDeleteTarget(null)
      refreshAll()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to delete the record')
    } finally {
      setDeleting(false)
    }
  }

  const historyHasFilters =
    histFilters.search !== '' ||
    histFilters.department !== '' ||
    histFilters.status !== '' ||
    histFilters.method !== '' ||
    histFilters.from !== format(subDays(new Date(), 13), 'yyyy-MM-dd') ||
    histFilters.to !== todayStr()

  // ── Shared table renderer ──────────────────────────────────────
  const renderTable = (rows: Attendance[], showDate: boolean) => (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Student</TableHead>
            <TableHead>Dept</TableHead>
            {showDate && <TableHead>Date</TableHead>}
            <TableHead>Time</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Method</TableHead>
            <TableHead>Match</TableHead>
            <TableHead>Verification</TableHead>
            {canManage && <TableHead className="text-right">Actions</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((a) => (
            <TableRow key={a.id}>
              <TableCell>
                <div className="flex items-center gap-3">
                  <StudentAvatar
                    fullName={a.student?.fullName ?? '?'}
                    profileImage={a.student?.profileImage ?? null}
                  />
                  <div className="min-w-0">
                    <p className="truncate font-medium">{a.student?.fullName ?? 'Unknown student'}</p>
                    <p className="font-mono text-xs text-muted-foreground">{a.student?.studentId ?? '—'}</p>
                  </div>
                </div>
              </TableCell>
              <TableCell className="whitespace-nowrap text-sm">{a.student?.department ?? '—'}</TableCell>
              {showDate && <TableCell className="whitespace-nowrap">{formatDate(a.date)}</TableCell>}
              <TableCell className="whitespace-nowrap">{formatTime(a.timestamp)}</TableCell>
              <TableCell>
                <AttendanceStatusBadge status={a.status} />
              </TableCell>
              <TableCell>
                <MethodBadge method={a.method} />
              </TableCell>
              <TableCell>
                {a.confidence !== null ? (
                  <span className="font-mono text-xs">{pct(a.confidence, 1)}</span>
                ) : (
                  <span className="text-xs text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell>
                <VerificationBadge status={a.verificationStatus} />
              </TableCell>
              {canManage && (
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-11 px-3 text-xs sm:h-9"
                      onClick={() => setCorrectTarget(a)}
                    >
                      <PenLine className="size-3.5" /> Correct
                    </Button>
                    {isAdmin && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-11 text-rose-600 hover:bg-rose-50 hover:text-rose-700 sm:size-9 dark:hover:bg-rose-950"
                        onClick={() => setDeleteTarget(a)}
                        aria-label={`Delete record for ${a.student?.fullName ?? 'student'}`}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                  </div>
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance"
        description="Live face-recognition records for today plus a fully filterable, exportable history. Every manual change is audited."
      >
        {canManage && (
          <Button className={cn('min-h-11', PRIMARY_BTN)} onClick={() => setManualOpen(true)}>
            <Plus className="size-4" /> Mark attendance manually
          </Button>
        )}
      </PageHeader>

      <Tabs value={tab} onValueChange={(v) => setTab(v === 'history' ? 'history' : 'today')}>
        <TabsList className="grid w-full max-w-sm grid-cols-2">
          <TabsTrigger value="today" className="gap-1.5">
            <Clock className="size-4" /> Today
          </TabsTrigger>
          <TabsTrigger value="history" className="gap-1.5">
            <History className="size-4" /> History
          </TabsTrigger>
        </TabsList>

        {/* ── TODAY ──────────────────────────────────────────────── */}
        <TabsContent value="today" className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard
              label="Present today"
              value={presentCount}
              icon={UserCheck}
              tone="success"
              hint={`of ${markedCount} record${markedCount === 1 ? '' : 's'} marked`}
              loading={todayLoading && todayData === null}
            />
            <StatCard
              label="Late today"
              value={lateCount}
              icon={Clock}
              tone="warning"
              hint={`cutoff from settings`}
              loading={todayLoading && todayData === null}
            />
            <StatCard
              label="Attendance rate"
              value={dash ? pct(dash.attendanceRateToday, 1) : '—'}
              icon={TrendingUp}
              hint={dash ? `${dash.totalStudents} active student${dash.totalStudents === 1 ? '' : 's'}` : undefined}
              loading={todayLoading && todayData === null}
            />
          </div>

          {todayError && todayData !== null && (
            <Alert variant="destructive">
              <ShieldOff className="size-4" />
              <AlertDescription className="flex items-center justify-between gap-2">
                <span>{todayError}</span>
                <Button variant="outline" size="sm" onClick={() => void loadToday()}>
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          )}

          {todayLoading && todayData === null ? (
            <TableSkeleton rows={6} cols={7} />
          ) : todayError && todayData === null ? (
            <ErrorState message={todayError} onRetry={() => void loadToday()} />
          ) : markedCount === 0 ? (
            <EmptyState
              icon={Clock}
              title="No attendance marked today"
              description="Records appear automatically when faces are recognized. You can also mark attendance manually with a reason."
              action={
                canManage ? (
                  <Button className={PRIMARY_BTN} onClick={() => setManualOpen(true)}>
                    <Plus className="size-4" /> Mark attendance manually
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="rounded-xl border bg-card shadow-sm">
              {renderTable(todayData ?? [], false)}
            </div>
          )}
        </TabsContent>

        {/* ── HISTORY ────────────────────────────────────────────── */}
        <TabsContent value="history" className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="date"
              value={histFilters.from}
              max={histFilters.to || undefined}
              onChange={(e) => setHistFilters((p) => ({ ...p, from: e.target.value, page: 1 }))}
              className="h-11 w-full sm:w-40"
              aria-label="From date"
            />
            <Input
              type="date"
              value={histFilters.to}
              min={histFilters.from || undefined}
              onChange={(e) => setHistFilters((p) => ({ ...p, to: e.target.value, page: 1 }))}
              className="h-11 w-full sm:w-40"
              aria-label="To date"
            />
            <div className="relative w-full sm:w-52">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={histSearchInput}
                onChange={(e) => setHistSearchInput(e.target.value)}
                placeholder="Search student name / ID…"
                className="pl-9"
                aria-label="Search history by student"
              />
            </div>
            <Select
              value={histFilters.department || ALL}
              onValueChange={(v) => setHistFilters((p) => ({ ...p, department: v === ALL ? '' : v, page: 1 }))}
            >
              <SelectTrigger className="h-11 w-full sm:w-40" aria-label="Filter by department">
                <SelectValue placeholder="All departments" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All departments</SelectItem>
                {departments.map((d) => (
                  <SelectItem key={d} value={d}>
                    {d}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={histFilters.status || ALL}
              onValueChange={(v) =>
                setHistFilters((p) => ({ ...p, status: v === ALL ? '' : (v as AttendanceStatus), page: 1 }))
              }
            >
              <SelectTrigger className="h-11 w-full sm:w-36" aria-label="Filter by status">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All statuses</SelectItem>
                <SelectItem value="PRESENT">Present</SelectItem>
                <SelectItem value="LATE">Late</SelectItem>
                <SelectItem value="ABSENT">Absent</SelectItem>
                <SelectItem value="EXCUSED">Excused</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={histFilters.method || ALL}
              onValueChange={(v) =>
                setHistFilters((p) => ({
                  ...p,
                  method: v === ALL ? '' : (v as 'FACE_RECOGNITION' | 'MANUAL'),
                  page: 1,
                }))
              }
            >
              <SelectTrigger className="h-11 w-full sm:w-40" aria-label="Filter by method">
                <SelectValue placeholder="All methods" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All methods</SelectItem>
                <SelectItem value="FACE_RECOGNITION">Face recognition</SelectItem>
                <SelectItem value="MANUAL">Manual</SelectItem>
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              className="ml-auto min-h-11"
              onClick={() => void handleExportCsv()}
              disabled={exporting}
            >
              {exporting ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
              Export CSV
            </Button>
          </div>

          {histError && hist !== null && (
            <Alert variant="destructive">
              <ShieldOff className="size-4" />
              <AlertDescription className="flex items-center justify-between gap-2">
                <span>{histError}</span>
                <Button variant="outline" size="sm" onClick={() => void loadHistory()}>
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          )}

          {histLoading && hist === null ? (
            <TableSkeleton rows={8} cols={8} />
          ) : histError && hist === null ? (
            <ErrorState message={histError} onRetry={() => void loadHistory()} />
          ) : hist && hist.total === 0 ? (
            <EmptyState
              icon={History}
              title="No records found"
              description={
                historyHasFilters
                  ? 'Nothing matches these filters — try widening the date range or clearing filters.'
                  : 'Attendance records will appear here as they are collected.'
              }
            />
          ) : hist ? (
            <div className="rounded-xl border bg-card shadow-sm">
              {renderTable(hist.items, true)}
              <div className="border-t p-4">
                <PaginationBar
                  page={hist.page}
                  totalPages={hist.totalPages}
                  total={hist.total}
                  pageSize={hist.pageSize}
                  onPageChange={(p) => setHistFilters((prev) => ({ ...prev, page: p }))}
                />
              </div>
            </div>
          ) : null}
        </TabsContent>
      </Tabs>

      {/* ── Manual mark dialog ──────────────────────────────────── */}
      <ManualMarkDialog
        open={manualOpen}
        onOpenChange={setManualOpen}
        onSaved={refreshAll}
        onOpenHistory={() => setTab('history')}
      />

      {/* ── Correct dialog ──────────────────────────────────────── */}
      <CorrectDialog record={correctTarget} onOpenChange={(o) => !o && setCorrectTarget(null)} onSaved={refreshAll} />

      {/* ── Delete confirmation ─────────────────────────────────── */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(o) => {
          if (!o) setDeleteTarget(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this attendance record?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.student
                ? `${deleteTarget.student.fullName} · ${formatDate(deleteTarget.date)} · ${deleteTarget.status}. `
                : ''}
              This permanently removes the record. The action is recorded in the audit log with your name.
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
              {deleting ? 'Deleting…' : 'Delete record'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════
// Searchable student combobox (Command + Popover)
// ═══════════════════════════════════════════════════════════════
function StudentCombobox({
  selected,
  onSelect,
}: {
  selected: { id: string; label: string } | null
  onSelect: (value: { id: string; label: string } | null) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [options, setOptions] = useState<Student[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    const t = window.setTimeout(() => {
      setLoading(true)
      apiGet<Paginated<Student>>(
        `/api/v1/students?search=${encodeURIComponent(query)}&status=ACTIVE&pageSize=50`
      )
        .then((d) => {
          if (!cancelled) setOptions(d.items)
        })
        .catch(() => {
          if (!cancelled) setOptions([])
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }, 250)
    return () => {
      cancelled = true
      window.clearTimeout(t)
    }
  }, [open, query])

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) setQuery('')
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="h-11 w-full justify-between font-normal"
        >
          <span className={cn('truncate', !selected && 'text-muted-foreground')}>
            {selected ? selected.label : 'Select student…'}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[340px] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Search by name, ID or roll…" value={query} onValueChange={setQuery} />
          <CommandList className="max-h-60 overflow-y-auto">
            {loading && (
              <div className="flex items-center gap-2 p-3 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Searching…
              </div>
            )}
            {!loading && options.length === 0 && <CommandEmpty>No students found.</CommandEmpty>}
            {options.map((s) => (
              <CommandItem
                key={s.id}
                value={s.id}
                onSelect={() => {
                  onSelect({ id: s.id, label: `${s.studentId} — ${s.fullName}` })
                  setOpen(false)
                }}
              >
                <Check className={cn('mr-2 size-4 shrink-0', selected?.id === s.id ? 'opacity-100' : 'opacity-0')} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    <span className="font-mono">{s.studentId}</span> — {s.fullName}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {s.department} · Year {s.year}
                  </p>
                </div>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

// ═══════════════════════════════════════════════════════════════
// Manual mark dialog
// ═══════════════════════════════════════════════════════════════
function ManualMarkDialog({
  open,
  onOpenChange,
  onSaved,
  onOpenHistory,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => void
  onOpenHistory: () => void
}) {
  const [selected, setSelected] = useState<{ id: string; label: string } | null>(null)
  const [date, setDate] = useState(todayStr())
  const [status, setStatus] = useState<AttendanceStatus>('PRESENT')
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<{ student?: string; date?: string; note?: string }>({})
  const [inlineError, setInlineError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return
    setSelected(null)
    setDate(todayStr())
    setStatus('PRESENT')
    setNote('')
    setErrors({})
    setInlineError(null)
  }, [open])

  const handleSubmit = async () => {
    const errs: { student?: string; date?: string; note?: string } = {}
    if (!selected) errs.student = 'Select a student'
    if (!date) errs.date = 'Pick a date'
    if (note.trim().length < 3) errs.note = 'A reason is required (min 3 characters)'
    setErrors(errs)
    if (Object.keys(errs).length > 0 || !selected) return

    setSubmitting(true)
    setInlineError(null)
    try {
      await apiPost<Attendance>('/api/v1/attendance', {
        studentId: selected.id,
        date,
        status,
        note: note.trim(),
      })
      toast.success(`Marked ${status.toLowerCase()} for ${selected.label} on ${formatDate(date)}`)
      onSaved()
      onOpenChange(false)
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setInlineError(err.message)
        toast.error(err.message, {
          duration: 9000,
          action: { label: 'Open history', onClick: onOpenHistory },
        })
      } else {
        toast.error(err instanceof ApiError ? err.message : 'Failed to mark attendance')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Mark attendance manually</DialogTitle>
          <DialogDescription>
            Manual entries are tagged as <Badge variant="outline" className="text-[10px]">Manual</Badge> and
            recorded in the audit log with your name.
          </DialogDescription>
        </DialogHeader>

        {inlineError && (
          <Alert variant="destructive">
            <ShieldOff className="size-4" />
            <AlertDescription className="flex items-center justify-between gap-2">
              <span>{inlineError}</span>
              <Button variant="outline" size="sm" onClick={onOpenHistory}>
                Open history
              </Button>
            </AlertDescription>
          </Alert>
        )}

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Student</Label>
            <StudentCombobox
              selected={selected}
              onSelect={(v) => {
                setSelected(v)
                setErrors((p) => ({ ...p, student: undefined }))
                setInlineError(null)
              }}
            />
            {errors.student && <p className="text-xs text-rose-600 dark:text-rose-400">{errors.student}</p>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="manual-date">Date</Label>
              <Input
                id="manual-date"
                type="date"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value)
                  setErrors((p) => ({ ...p, date: undefined }))
                }}
                className="h-11"
              />
              {errors.date && <p className="text-xs text-rose-600 dark:text-rose-400">{errors.date}</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as AttendanceStatus)}>
                <SelectTrigger className="h-11 w-full" aria-label="Attendance status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PRESENT">Present</SelectItem>
                  <SelectItem value="LATE">Late</SelectItem>
                  <SelectItem value="ABSENT">Absent</SelectItem>
                  <SelectItem value="EXCUSED">Excused</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="manual-note">
              Reason <span className="text-rose-500">*</span>
            </Label>
            <Textarea
              id="manual-note"
              value={note}
              onChange={(e) => {
                setNote(e.target.value)
                setErrors((p) => ({ ...p, note: undefined }))
              }}
              placeholder="Reason for manual attendance…"
              rows={3}
            />
            <div className="flex items-center justify-between">
              {errors.note ? (
                <p className="text-xs text-rose-600 dark:text-rose-400">{errors.note}</p>
              ) : (
                <span />
              )}
              <p className={cn('text-xs', note.trim().length >= 3 ? 'text-muted-foreground' : 'text-amber-600')}>
                {note.trim().length}/3 min
              </p>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting} className="min-h-11">
            Cancel
          </Button>
          <Button onClick={() => void handleSubmit()} disabled={submitting} className={cn('min-h-11', PRIMARY_BTN)}>
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" /> Saving…
              </>
            ) : (
              'Mark attendance'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ═══════════════════════════════════════════════════════════════
// Correction dialog
// ═══════════════════════════════════════════════════════════════
function CorrectDialog({
  record,
  onOpenChange,
  onSaved,
}: {
  record: Attendance | null
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const [status, setStatus] = useState<AttendanceStatus>('PRESENT')
  const [note, setNote] = useState('')
  const [noteError, setNoteError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (record) {
      setStatus(record.status)
      setNote('')
      setNoteError(null)
    }
  }, [record])

  const handleSubmit = async () => {
    if (!record) return
    if (note.trim().length < 3) {
      setNoteError('A correction reason is required (min 3 characters)')
      return
    }
    setSubmitting(true)
    try {
      await apiPatch<Attendance>(`/api/v1/attendance/${record.id}`, { status, note: note.trim() })
      toast.success(`Attendance corrected for ${record.student?.fullName ?? 'student'} — audit log updated`)
      onSaved()
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to correct attendance')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={record !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Correct attendance</DialogTitle>
          <DialogDescription>
            {record?.student
              ? `${record.student.fullName} · ${formatDate(record.date)} · currently ${record.status.toLowerCase()}`
              : ''}
          </DialogDescription>
        </DialogHeader>

        <Alert className="border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">
          <ShieldOff className="size-4" />
          <AlertDescription>
            All corrections are recorded in the audit log with your name.
          </AlertDescription>
        </Alert>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Status</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as AttendanceStatus)}>
              <SelectTrigger className="h-11 w-full" aria-label="Corrected status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="PRESENT">Present</SelectItem>
                <SelectItem value="LATE">Late</SelectItem>
                <SelectItem value="ABSENT">Absent</SelectItem>
                <SelectItem value="EXCUSED">Excused</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="correct-note">
              Reason <span className="text-rose-500">*</span>
            </Label>
            <Textarea
              id="correct-note"
              value={note}
              onChange={(e) => {
                setNote(e.target.value)
                setNoteError(null)
              }}
              placeholder="Why is this record being corrected?"
              rows={3}
            />
            {noteError && <p className="text-xs text-rose-600 dark:text-rose-400">{noteError}</p>}
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting} className="min-h-11">
            Cancel
          </Button>
          <Button onClick={() => void handleSubmit()} disabled={submitting} className={cn('min-h-11', PRIMARY_BTN)}>
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" /> Saving…
              </>
            ) : (
              'Save correction'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
