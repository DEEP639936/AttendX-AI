'use client'

// ═══════════════════════════════════════════════════════════════
// AttendX AI — shared view primitives (badges, avatars, pagination)
// Used by every management view in this folder.
// ═══════════════════════════════════════════════════════════════

import { ChevronLeft, ChevronRight, PenLine, ScanFace } from 'lucide-react'
import type { AttendanceMethod, AttendanceStatus } from '@/types'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** Brand primary action button (obsidian ink in light, champagne gold in dark). */
export const PRIMARY_BTN = 'bg-primary text-primary-foreground hover:bg-primary/90'

// ── Initials + avatar ──────────────────────────────────────────
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const first = parts[0].charAt(0)
  const second = parts.length > 1 ? parts[parts.length - 1].charAt(0) : ''
  return (first + second).toUpperCase()
}

export function StudentAvatar({
  fullName,
  profileImage,
  className,
}: {
  fullName: string
  profileImage?: string | null
  className?: string
}) {
  return (
    <Avatar className={cn('size-9 shrink-0 border bg-background', className)}>
      {profileImage ? <AvatarImage src={profileImage} alt={fullName} /> : null}
      <AvatarFallback className="bg-[#C5A46D]/15 text-[11px] font-semibold text-[#8C6F3F] dark:text-[#E2C189]">
        {initialsOf(fullName)}
      </AvatarFallback>
    </Avatar>
  )
}

// ── Attendance badges ──────────────────────────────────────────
const STATUS_BADGE: Record<AttendanceStatus, string> = {
  PRESENT:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300',
  LATE: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300',
  ABSENT:
    'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300',
  EXCUSED: 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300',
}

export function AttendanceStatusBadge({ status }: { status: AttendanceStatus }) {
  return (
    <Badge variant="outline" className={STATUS_BADGE[status] ?? ''}>
      {status.charAt(0) + status.slice(1).toLowerCase()}
    </Badge>
  )
}

const METHOD_BADGE: Record<AttendanceMethod, string> = {
  FACE_RECOGNITION:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300',
  MANUAL:
    'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300',
}

export function MethodBadge({ method }: { method: AttendanceMethod }) {
  return (
    <Badge variant="outline" className={METHOD_BADGE[method] ?? ''}>
      {method === 'FACE_RECOGNITION' ? <ScanFace className="size-3" /> : <PenLine className="size-3" />}
      {method === 'FACE_RECOGNITION' ? 'Face' : 'Manual'}
    </Badge>
  )
}

export function VerificationBadge({ status }: { status: 'VERIFIED' | 'MANUAL_CORRECTED' }) {
  return (
    <Badge variant="outline" className="text-[11px]">
      {status === 'VERIFIED' ? 'Verified' : 'Corrected'}
    </Badge>
  )
}

// ── Pagination footer ──────────────────────────────────────────
function pageWindow(page: number, totalPages: number): (number | 'ellipsis')[] {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1)
  const out: (number | 'ellipsis')[] = [1]
  const lo = Math.max(2, page - 1)
  const hi = Math.min(totalPages - 1, page + 1)
  if (lo > 2) out.push('ellipsis')
  for (let p = lo; p <= hi; p++) out.push(p)
  if (hi < totalPages - 1) out.push('ellipsis')
  out.push(totalPages)
  return out
}

export function PaginationBar({
  page,
  totalPages,
  total,
  pageSize,
  onPageChange,
  className,
}: {
  page: number
  totalPages: number
  total: number
  pageSize: number
  onPageChange: (page: number) => void
  className?: string
}) {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(page * pageSize, total)
  const pages = pageWindow(page, Math.max(1, totalPages))

  return (
    <div className={cn('flex flex-col items-center justify-between gap-3 sm:flex-row', className)}>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        Showing <span className="font-medium text-foreground">{from}</span>–
        <span className="font-medium text-foreground">{to}</span> of{' '}
        <span className="font-medium text-foreground">{total}</span>
      </p>
      <div className="flex items-center gap-1" role="navigation" aria-label="Pagination">
        <Button
          variant="outline"
          size="icon"
          className="size-11 sm:size-9"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft className="size-4" />
        </Button>
        {pages.map((p, i) =>
          p === 'ellipsis' ? (
            <span key={`ellipsis-${i}`} className="px-1 text-sm text-muted-foreground" aria-hidden>
              …
            </span>
          ) : (
            <Button
              key={p}
              variant="outline"
              size="icon"
              className={cn('size-11 text-sm sm:size-9', p === page && PRIMARY_BTN)}
              onClick={() => onPageChange(p)}
              aria-label={`Page ${p}`}
              aria-current={p === page ? 'page' : undefined}
            >
              {p}
            </Button>
          )
        )}
        <Button
          variant="outline"
          size="icon"
          className="size-11 sm:size-9"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="Next page"
        >
          <ChevronRight className="size-4" />
        </Button>
      </div>
    </div>
  )
}
