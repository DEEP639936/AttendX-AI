// ═══════════════════════════════════════════════════════════════
// AttendX AI — Formatting helpers (dates, percentages)
// ═══════════════════════════════════════════════════════════════

function toDate(iso: string | Date): Date {
  return iso instanceof Date ? iso : new Date(iso)
}

/** 'Sep 5, 2026 · 09:14 AM' */
export function formatDateTime(iso: string | Date): string {
  const d = toDate(iso)
  if (isNaN(d.getTime())) return '—'
  const date = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  const time = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
  return `${date} · ${time}`
}

/** 'Sep 5, 2026' */
export function formatDate(iso: string | Date): string {
  const d = toDate(iso)
  if (isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

/** '09:14 AM' */
export function formatTime(iso: string | Date): string {
  const d = toDate(iso)
  if (isNaN(d.getTime())) return '—'
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
}

/** 'just now' | '4m ago' | '2h ago' | '3d ago' */
export function timeAgo(iso: string | Date): string {
  const d = toDate(iso)
  if (isNaN(d.getTime())) return '—'
  const seconds = Math.floor((Date.now() - d.getTime()) / 1000)
  if (seconds < 45) return 'just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  const weeks = Math.floor(days / 7)
  if (weeks < 5) return `${weeks}w ago`
  const months = Math.floor(days / 30)
  if (months < 12) return `${months}mo ago`
  return `${Math.floor(days / 365)}y ago`
}

/** 0.942 → '94.2%' (n given as 0..1, or already-percent when >1) */
export function pct(n: number, digits = 1): string {
  const value = n > 1 ? n : n * 100
  return `${value.toFixed(digits)}%`
}
