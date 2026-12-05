'use client'

// ═══════════════════════════════════════════════════════════════
// AttendX AI — Reports view
// Preview (JSON, page 1), CSV download (real DB rows) and an
// honest browser-print "Save as PDF" flow.
// ═══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useState } from 'react'
import { Download, FileText, Loader2, Printer, Search, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { format, subDays } from 'date-fns'
import type { Attendance, AttendanceStatus, Paginated } from '@/types'
import { ApiError, apiDownload, apiGet } from '@/lib/api-client'
import { formatDate, formatDateTime, formatTime, pct } from '@/lib/format'
import { EmptyState, ErrorState, PageHeader, TableSkeleton } from '@/components/attendx/shared'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { AttendanceStatusBadge, PRIMARY_BTN, MethodBadge, VerificationBadge } from './common'

const ALL = '__all__'
const todayStr = () => format(new Date(), 'yyyy-MM-dd')

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function ReportsView() {
  const [from, setFrom] = useState(format(subDays(new Date(), 29), 'yyyy-MM-dd'))
  const [to, setTo] = useState(todayStr())
  const [department, setDepartment] = useState('')
  const [status, setStatus] = useState('')
  const [departments, setDepartments] = useState<string[]>([])

  const [preview, setPreview] = useState<Paginated<Attendance> | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [downloading, setDownloading] = useState(false)
  const [printing, setPrinting] = useState(false)

  const filterParams = useCallback(
    (extra?: Record<string, string>) => {
      const params = new URLSearchParams()
      if (from) params.set('from', from)
      if (to) params.set('to', to)
      if (department) params.set('department', department)
      if (status) params.set('status', status)
      for (const [k, v] of Object.entries(extra ?? {})) params.set(k, v)
      return params
    },
    [from, to, department, status]
  )

  // Department options — cheap distinct lookup (no full roster download)
  useEffect(() => {
    let cancelled = false
    apiGet<string[]>('/api/v1/students?distinct=department')
      .then((list) => {
        if (!cancelled) {
          setDepartments(
            list.map((d) => d.trim()).filter(Boolean).sort((a, b) => a.localeCompare(b))
          )
        }
      })
      .catch(() => undefined) // non-fatal
    return () => {
      cancelled = true
    }
  }, [])

  const handlePreview = async () => {
    setPreviewLoading(true)
    setPreviewError(null)
    try {
      const params = filterParams({ format: 'json', page: '1', pageSize: '20' })
      const data = await apiGet<Paginated<Attendance>>(`/api/v1/reports/attendance?${params.toString()}`)
      setPreview(data)
    } catch (err) {
      setPreviewError(err instanceof ApiError ? err.message : 'Failed to load the preview')
    } finally {
      setPreviewLoading(false)
    }
  }

  const handleDownloadCsv = async () => {
    setDownloading(true)
    try {
      const params = filterParams({ format: 'csv' })
      const { blob, filename } = await apiDownload(`/api/v1/reports/attendance?${params.toString()}`)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      toast.success(`Downloaded ${filename}`)
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Export failed — please try again')
    } finally {
      setDownloading(false)
    }
  }

  const handlePrint = async () => {
    setPrinting(true)
    try {
      const params = filterParams({ format: 'json', page: '1', pageSize: '500' })
      const data = await apiGet<Paginated<Attendance>>(`/api/v1/reports/attendance?${params.toString()}`)
      if (data.items.length === 0) {
        toast.error('No records in this range — nothing to print')
        return
      }
      const rows = data.items
        .map(
          (a) => `<tr>
            <td>${escapeHtml(a.date)}</td>
            <td>${escapeHtml(a.student ? `${a.student.studentId} — ${a.student.fullName}` : '—')}</td>
            <td>${escapeHtml(a.student?.department ?? '—')}</td>
            <td>${escapeHtml(a.status)}</td>
            <td>${escapeHtml(a.method === 'FACE_RECOGNITION' ? 'Face' : 'Manual')}</td>
            <td>${escapeHtml(formatTime(a.timestamp))}</td>
            <td>${a.confidence !== null ? escapeHtml(pct(a.confidence, 1)) : '—'}</td>
            <td>${escapeHtml(a.verificationStatus === 'VERIFIED' ? 'Verified' : 'Corrected')}</td>
          </tr>`
        )
        .join('')

      const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>AttendX — Attendance Report</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif; color: #16171b; margin: 32px; }
  h1 { font-size: 20px; margin: 0 0 4px; letter-spacing: -0.02em; }
  .meta { color: #5c5f66; font-size: 12px; margin-bottom: 18px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border: 1px solid #d5d2c8; padding: 6px 8px; text-align: left; }
  th { background: #16171c; color: #f4f1ea; font-weight: 600; }
  tr:nth-child(even) td { background: #f7f5f0; }
  .note { margin-top: 16px; color: #777b84; font-size: 11px; }
  @media print { body { margin: 12px; } }
</style>
</head>
<body>
  <h1>AttendX — Attendance Report</h1>
  <p class="meta">
    Range: ${escapeHtml(from)} to ${escapeHtml(to)} ·
    Department: ${escapeHtml(department || 'All')} ·
    Status: ${escapeHtml(status || 'All')} ·
    Generated: ${escapeHtml(formatDateTime(new Date()))} ·
    ${data.total} total record(s) — this print shows the first ${rows.length}
  </p>
  <table>
    <thead>
      <tr>
        <th>Date</th><th>Student</th><th>Dept</th><th>Status</th>
        <th>Method</th><th>Time</th><th>Match</th><th>Verification</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <p class="note">Contains real database records only. Use your browser's print dialog and choose "Save as PDF" to keep a copy.</p>
</body>
</html>`

      // NOTE: do NOT pass 'noopener' in the features string — per spec it makes
      // window.open() return null even when the popup succeeds. Detach opener
      // afterwards instead (same security effect, working reference).
      const win = window.open('', '_blank', 'width=1000,height=720')
      if (!win) {
        toast.error('Popup blocked — allow popups for this page to print the report')
        return
      }
      win.opener = null
      win.document.open()
      win.document.write(html)
      win.document.close()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not prepare the print view')
    } finally {
      setPrinting(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        description="Attendance exports straight from the database — preview in-app, download as CSV, or print to PDF."
      />

      {/* ── Filters ─────────────────────────────────────────────── */}
      <Card className="rounded-xl border bg-card shadow-sm">
        <CardHeader>
          <CardTitle>Filters</CardTitle>
          <CardDescription>Defaults to the last 30 days. Exports always reflect these filters.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <label htmlFor="report-from" className="text-xs font-medium text-muted-foreground">
              From
            </label>
            <Input
              id="report-from"
              type="date"
              value={from}
              max={to || undefined}
              onChange={(e) => setFrom(e.target.value)}
              className="h-11 w-full sm:w-40"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="report-to" className="text-xs font-medium text-muted-foreground">
              To
            </label>
            <Input
              id="report-to"
              type="date"
              value={to}
              min={from || undefined}
              onChange={(e) => setTo(e.target.value)}
              className="h-11 w-full sm:w-40"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Department</label>
            <Select value={department || ALL} onValueChange={(v) => setDepartment(v === ALL ? '' : v)}>
              <SelectTrigger className="h-11 w-full sm:w-44" aria-label="Department filter">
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
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Status</label>
            <Select value={status || ALL} onValueChange={(v) => setStatus(v === ALL ? '' : (v as AttendanceStatus))}>
              <SelectTrigger className="h-11 w-full sm:w-40" aria-label="Status filter">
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
          </div>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => void handlePreview()}
              disabled={previewLoading}
            >
              {previewLoading ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
              Preview
            </Button>
            <Button
              className={cn('min-h-11', PRIMARY_BTN)}
              onClick={() => void handleDownloadCsv()}
              disabled={downloading}
            >
              {downloading ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
              Download CSV
            </Button>
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => void handlePrint()}
              disabled={printing}
            >
              {printing ? <Loader2 className="size-4 animate-spin" /> : <Printer className="size-4" />}
              Print / Save as PDF
            </Button>
          </div>
        </CardContent>
      </Card>

      <Alert className="border-[#C5A46D]/30 bg-[#C5A46D]/[0.08] text-[#8C6F3F] dark:border-[#C5A46D]/25 dark:bg-[#C5A46D]/[0.08] dark:text-[#E2C189]">
        <ShieldCheck className="size-4" />
        <AlertDescription>
          Exports contain real database records only. CSV downloads are capped at 10,000 rows per file;
          the print view shows the first 500.
        </AlertDescription>
      </Alert>

      {/* ── Preview ─────────────────────────────────────────────── */}
      <Card className="rounded-xl border bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="size-4 text-[#B08D57] dark:text-[#E2C189]" />
            Preview
          </CardTitle>
          <CardDescription>
            {preview
              ? `Showing ${preview.items.length} of ${preview.total} record${preview.total === 1 ? '' : 's'} — download for the full data set.`
              : 'Press Preview to load the first page (20 records) for these filters.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {previewError ? (
            <ErrorState message={previewError} onRetry={() => void handlePreview()} />
          ) : previewLoading && !preview ? (
            <TableSkeleton rows={8} cols={7} />
          ) : !preview ? (
            <EmptyState
              icon={FileText}
              title="No preview yet"
              description="Choose a date range and press Preview to inspect the records before exporting."
            />
          ) : preview.items.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No records in this range"
              description="Try widening the date range or clearing the department/status filters."
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Student</TableHead>
                    <TableHead>Dept</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead>Time</TableHead>
                    <TableHead>Match</TableHead>
                    <TableHead>Verification</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.items.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell className="whitespace-nowrap">{formatDate(a.date)}</TableCell>
                      <TableCell>
                        <p className="font-medium">{a.student?.fullName ?? 'Unknown'}</p>
                        <p className="font-mono text-xs text-muted-foreground">{a.student?.studentId ?? '—'}</p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm">{a.student?.department ?? '—'}</TableCell>
                      <TableCell>
                        <AttendanceStatusBadge status={a.status} />
                      </TableCell>
                      <TableCell>
                        <MethodBadge method={a.method} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{formatTime(a.timestamp)}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {a.confidence !== null ? pct(a.confidence, 1) : '—'}
                      </TableCell>
                      <TableCell>
                        <VerificationBadge status={a.verificationStatus} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
