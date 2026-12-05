'use client'

// ═══════════════════════════════════════════════════════════════
// AttendX AI — Audit log view (ADMIN only)
// Filterable, paginated trail of every privileged action.
// ═══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useState } from 'react'
import { Search, ShieldCheck } from 'lucide-react'
import type { AuditLogItem, Paginated } from '@/types'
import { ADMIN_PORTAL_ROLES } from '@/types'
import { ApiError, apiGet } from '@/lib/api-client'
import { formatDateTime } from '@/lib/format'
import { useAuthStore } from '@/store/auth-store'
import { EmptyState, ErrorState, PageHeader, TableSkeleton } from '@/components/attendx/shared'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { PaginationBar } from './common'

const ALL = '__all__'

/** Known AUDIT actions (mirrors src/lib/audit.ts AUDIT_ACTIONS). */
const AUDIT_ACTIONS = [
  'LOGIN',
  'LOGIN_FAILED',
  'LOGOUT',
  'STUDENT_CREATED',
  'STUDENT_UPDATED',
  'STUDENT_DEACTIVATED',
  'STUDENT_DELETED',
  'FACE_ENROLLED',
  'FACE_REENROLLED',
  'ATTENDANCE_MANUAL',
  'ATTENDANCE_CORRECTED',
  'ATTENDANCE_DELETED',
  'CAMERA_ADDED',
  'CAMERA_UPDATED',
  'CAMERA_REMOVED',
  'SESSION_STARTED',
  'SESSION_CLOSED',
  'SETTINGS_UPDATED',
  'DEMO_DATA_GENERATED',
] as const

// Color map — emerald / amber / rose / slate variants only.
const ACTION_BADGE: Record<string, string> = {
  LOGIN:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300',
  LOGOUT: 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300',
  LOGIN_FAILED:
    'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300',
  STUDENT_CREATED:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300',
  STUDENT_UPDATED:
    'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300',
  STUDENT_DEACTIVATED:
    'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300',
  STUDENT_DELETED:
    'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300',
  FACE_ENROLLED:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300',
  FACE_REENROLLED:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300',
  ATTENDANCE_MANUAL:
    'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300',
  ATTENDANCE_CORRECTED:
    'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300',
  ATTENDANCE_DELETED:
    'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300',
  CAMERA_ADDED:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300',
  CAMERA_UPDATED:
    'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300',
  CAMERA_REMOVED:
    'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300',
  SESSION_STARTED:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300',
  SESSION_CLOSED:
    'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300',
  SETTINGS_UPDATED:
    'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300',
  DEMO_DATA_GENERATED:
    'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300',
}

const ROLE_BADGE: Record<string, string> = {
  SUPER_ADMIN:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300',
  INSTITUTION_ADMIN:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300',
  HOD:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300',
  FACULTY:
    'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300',
  STUDENT:
    'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300',
  AUDITOR:
    'border-[#A6A9B0]/30 bg-[#A6A9B0]/10 text-[#5C5F66] dark:border-[#A6A9B0]/20 dark:bg-[#A6A9B0]/10 dark:text-[#C9CBD1]',
}

export function AuditView() {
  const role = useAuthStore((s) => s.user?.role)
  const isAdmin = !!role && ADMIN_PORTAL_ROLES.includes(role)

  const [action, setAction] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<Paginated<AuditLogItem> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Debounce search (300ms) — note: backend search is case-sensitive on SQLite
  useEffect(() => {
    const t = window.setTimeout(() => setSearch(searchInput), 300)
    return () => window.clearTimeout(t)
  }, [searchInput])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (action) params.set('action', action)
      if (search.trim()) params.set('search', search.trim())
      if (from) params.set('from', from)
      if (to) params.set('to', to)
      params.set('page', String(page))
      params.set('pageSize', '20')
      const result = await apiGet<Paginated<AuditLogItem>>(`/api/v1/audit-logs?${params.toString()}`)
      if (result.total > 0 && result.totalPages > 0 && result.page > result.totalPages) {
        setPage(result.totalPages)
        return
      }
      setData(result)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load the audit log')
    } finally {
      setLoading(false)
    }
  }, [action, search, from, to, page])

  useEffect(() => {
    if (!isAdmin) return
    void load()
  }, [isAdmin, load])

  if (!isAdmin) {
    return (
      <div className="space-y-6">
        <PageHeader title="Audit log" description="Complete trail of privileged actions." />
        <EmptyState
          icon={ShieldCheck}
          title="Administrators only"
          description="Only administrators can view the audit log. Ask an admin if you need a specific action traced."
        />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit log"
        description="Every privileged action — logins, student edits, enrollments, corrections, camera and settings changes — with actor and timestamp."
      />

      {/* ── Filters ─────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2">
        <Select value={action || ALL} onValueChange={(v) => { setAction(v === ALL ? '' : v); setPage(1) }}>
          <SelectTrigger className="h-11 w-full sm:w-60" aria-label="Filter by action">
            <SelectValue placeholder="All actions" />
          </SelectTrigger>
          <SelectContent className="max-h-72">
            <SelectItem value={ALL}>All actions</SelectItem>
            {AUDIT_ACTIONS.map((a) => (
              <SelectItem key={a} value={a}>
                {a}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="relative w-full sm:w-56">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value)
              setPage(1)
            }}
            placeholder="Search actor or resource…"
            className="pl-9"
            aria-label="Search audit log"
          />
        </div>
        <Input
          type="date"
          value={from}
          max={to || undefined}
          onChange={(e) => {
            setFrom(e.target.value)
            setPage(1)
          }}
          className="h-11 w-full sm:w-40"
          aria-label="From date"
        />
        <Input
          type="date"
          value={to}
          min={from || undefined}
          onChange={(e) => {
            setTo(e.target.value)
            setPage(1)
          }}
          className="h-11 w-full sm:w-40"
          aria-label="To date"
        />
      </div>

      {error && data !== null && (
        <p className="text-sm text-rose-600 dark:text-rose-400">
          {error} —{' '}
          <Button variant="link" size="sm" className="h-auto p-0" onClick={() => void load()}>
            retry
          </Button>
        </p>
      )}

      {/* ── Table ───────────────────────────────────────────────── */}
      {loading && data === null ? (
        <TableSkeleton rows={10} cols={5} />
      ) : error && data === null ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : data && data.total === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="No audit entries match"
          description="Try a different action, a wider date range, or clear the search. Note: search is case-sensitive."
        />
      ) : data ? (
        <Card className="rounded-xl border bg-card shadow-sm">
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Time</TableHead>
                    <TableHead>Actor</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Resource</TableHead>
                    <TableHead>Detail</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="whitespace-nowrap text-xs">{formatDateTime(item.createdAt)}</TableCell>
                      <TableCell>
                        <p className="font-medium">{item.actorName}</p>
                        {item.actorRole && (
                          <Badge variant="outline" className={cn('mt-0.5 text-[10px]', ROLE_BADGE[item.actorRole] ?? '')}>
                            {item.actorRole}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={cn('text-[10px]', ACTION_BADGE[item.action] ?? '')}>
                          {item.action}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <p className="text-sm">{item.resource}</p>
                        {item.resourceId && (
                          <p className="max-w-24 truncate font-mono text-[10px] text-muted-foreground" title={item.resourceId}>
                            {item.resourceId}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="max-w-[260px]">
                        {item.detail ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <p className="truncate text-xs text-muted-foreground">{item.detail}</p>
                            </TooltipTrigger>
                            <TooltipContent className="max-w-80 text-xs">
                              <p className="break-words">{item.detail}</p>
                            </TooltipContent>
                          </Tooltip>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="border-t p-4">
              <PaginationBar
                page={data.page}
                totalPages={data.totalPages}
                total={data.total}
                pageSize={data.pageSize}
                onPageChange={setPage}
              />
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
