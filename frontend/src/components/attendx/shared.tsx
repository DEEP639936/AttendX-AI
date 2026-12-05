'use client'

// ═══════════════════════════════════════════════════════════════
// AttendX AI — Shared presentational building blocks
// (PageHeader, StatCard, EmptyState, ErrorState, LoadingCards,
//  TableSkeleton + small helpers reused across every view)
// ═══════════════════════════════════════════════════════════════

import { forwardRef } from 'react'
import { motion } from 'framer-motion'
import { RefreshCw, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

// ── Motion presets ─────────────────────────────────────────────
export const fadeUp = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.35, ease: 'easeOut' as const },
}

export const staggerContainer = {
  animate: { transition: { staggerChildren: 0.05 } },
}

export const staggerItem = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' as const } },
}

// ── PageHeader ─────────────────────────────────────────────────
export interface PageHeaderProps {
  title: string
  description?: string
  children?: React.ReactNode
}

export function PageHeader({ title, description, children }: PageHeaderProps) {
  return (
    <motion.div {...fadeUp} className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="space-y-1">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="hidden h-8 w-1 rounded-full bg-gradient-to-b from-[#E7CE9A] to-[#B08D57] sm:block"
          />
          <h1 className="font-display text-2xl font-semibold tracking-tight lg:text-3xl">{title}</h1>
        </div>
        {description ? (
          <p className="text-sm text-muted-foreground lg:text-base">{description}</p>
        ) : null}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </motion.div>
  )
}

// ── StatCard ───────────────────────────────────────────────────
type StatTone = 'default' | 'success' | 'warning' | 'danger'

const TONE_CLASSES: Record<StatTone, { tile: string; value: string }> = {
  default: { tile: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300', value: 'text-foreground' },
  success: { tile: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400', value: 'text-emerald-700 dark:text-emerald-400' },
  warning: { tile: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400', value: 'text-amber-700 dark:text-amber-400' },
  danger: { tile: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400', value: 'text-rose-700 dark:text-rose-400' },
}

export interface StatCardProps {
  label: string
  value: string | number
  icon: LucideIcon
  tone?: StatTone
  hint?: string
  loading?: boolean
}

export function StatCard({ label, value, icon: Icon, tone = 'default', hint, loading }: StatCardProps) {
  const toneCls = TONE_CLASSES[tone]
  return (
    <Card className="group relative overflow-hidden rounded-xl border bg-card shadow-sm transition-all duration-300 hover:shadow-ink hover:border-[#C5A46D]/40">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#C5A46D]/60 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100"
      />
      <CardContent className="p-4 lg:p-5">
        {loading ? (
          <div className="flex items-start justify-between gap-3">
            <div className="w-full space-y-2.5">
              <Skeleton className="h-8 w-20" />
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-3 w-28" />
            </div>
            <Skeleton className="size-10 shrink-0 rounded-lg" />
          </div>
        ) : (
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className={cn('text-2xl font-bold tabular-nums lg:text-3xl', toneCls.value)}>{value}</div>
              <div className="mt-1 truncate text-sm font-medium text-foreground/80">{label}</div>
              {hint ? <div className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</div> : null}
            </div>
            <div className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg lg:size-11', toneCls.tile)}>
              <Icon className="size-5" aria-hidden="true" />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// ── EmptyState ─────────────────────────────────────────────────
export interface EmptyStateProps {
  icon?: LucideIcon
  title: string
  description?: string
  action?: React.ReactNode
  className?: string
}

export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed bg-card/50 px-6 py-10 text-center',
        className
      )}
    >
      {Icon ? (
        <div className="flex size-12 items-center justify-center rounded-full bg-muted">
          <Icon className="size-6 text-muted-foreground" aria-hidden="true" />
        </div>
      ) : null}
      <div className="space-y-1">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        {description ? <p className="mx-auto max-w-sm text-xs text-muted-foreground">{description}</p> : null}
      </div>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  )
}

// ── ErrorState ─────────────────────────────────────────────────
export interface ErrorStateProps {
  message: string
  onRetry?: () => void
  className?: string
}

export function ErrorState({ message, onRetry, className }: ErrorStateProps) {
  return (
    <Alert variant="destructive" className={cn('border-rose-200 bg-rose-50 dark:bg-rose-950/30', className)}>
      <RefreshCw className="size-4" aria-hidden="true" />
      <AlertTitle>Something went wrong</AlertTitle>
      <AlertDescription className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="min-w-0 break-words">{message}</span>
        {onRetry ? (
          <Button size="sm" variant="outline" onClick={onRetry} className="h-8 gap-1.5 border-rose-300 text-rose-700 hover:bg-rose-100">
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Retry
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  )
}

// ── LoadingCards ───────────────────────────────────────────────
export function LoadingCards({ count = 4, className }: { count?: number; className?: string }) {
  return (
    <div className={cn('grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4', className)}>
      {Array.from({ length: count }).map((_, i) => (
        <Card key={i} className="rounded-xl border bg-card shadow-sm">
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="w-full space-y-2.5">
                <Skeleton className="h-8 w-20" />
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-3 w-28" />
              </div>
              <Skeleton className="size-10 shrink-0 rounded-lg" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

// ── TableSkeleton ──────────────────────────────────────────────
export function TableSkeleton({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div className="space-y-2.5 p-4">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex items-center gap-4">
          {Array.from({ length: cols }).map((__, c) => (
            <Skeleton
              key={c}
              className={cn('h-9', c === 0 ? 'w-48 max-w-[30%]' : 'flex-1')}
              style={{ opacity: 1 - r * 0.12 }}
            />
          ))}
        </div>
      ))}
    </div>
  )
}

// ── SectionCard (small internal convenience, exported) ─────────
export const SectionCard = forwardRef<HTMLDivElement, React.ComponentProps<typeof Card>>(
  function SectionCard({ className, ...props }, ref) {
    return <Card ref={ref} className={cn('rounded-xl border bg-card shadow-sm', className)} {...props} />
  }
)

// ── Initials helper ────────────────────────────────────────────
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}
