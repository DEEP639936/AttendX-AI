'use client'

// ═══════════════════════════════════════════════════════════════
// AttendX — App shell (sidebar / topbar / footer)
//
// Identity: the sidebar is a constant obsidian column (#0C0D10) with
// champagne-gold active states — the brand anchor of the product.
// The content canvas adapts to light (warm ivory) / dark (obsidian).
//
// Desktop: fixed sidebar (w-64). Mobile (<lg): Sheet drawer.
// Full light/dark support via next-themes (topbar + user menu).
// ═══════════════════════════════════════════════════════════════

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import { motion } from 'framer-motion'
import { LogOut, Menu, ShieldCheck, Sparkles, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { apiGet } from '@/lib/api-client'
import { useAuthStore } from '@/store/auth-store'
import { NAV_ITEMS, navItemsForRole, viewLabel } from '@/components/attendx/view-registry'
import type { ViewKey } from '@/components/attendx/view-registry'
import { initialsOf } from '@/components/attendx/shared'
import { ThemeToggle } from '@/components/theme-toggle'
import type { SystemHealth } from '@/types'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

// ── Brand ──────────────────────────────────────────────────────
function Brand() {
  return (
    <div className="flex items-center gap-3">
      <Image
        src="/attendx-mark.svg"
        alt="AttendX logo"
        width={40}
        height={40}
        className="size-10 shrink-0 rounded-[10px]"
        priority
      />
      <div className="min-w-0">
        <div className="font-display text-lg font-semibold leading-tight tracking-tight text-[#EDEBE4]">
          AttendX<span className="text-gold-gradient">&nbsp;AI</span>
        </div>
        <div className="truncate text-[10px] font-medium uppercase tracking-[0.14em] text-[#777B84]">
          Attendance Platform
        </div>
      </div>
    </div>
  )
}

// ── Role badge tones (gold-family on obsidian) ─────────────────
const ROLE_BADGE: Record<string, string> = {
  SUPER_ADMIN: 'border-[#C5A46D]/40 bg-[#C5A46D]/12 text-[#E2C189]',
  INSTITUTION_ADMIN: 'border-[#C5A46D]/40 bg-[#C5A46D]/12 text-[#E2C189]',
  HOD: 'border-[#C5A46D]/30 bg-[#C5A46D]/10 text-[#D5B987]',
  FACULTY: 'border-[#A6A9B0]/30 bg-[#A6A9B0]/10 text-[#D5D3CC]',
  STUDENT: 'border-[#A6A9B0]/25 bg-[#A6A9B0]/8 text-[#A6A9B0]',
  AUDITOR: 'border-[#34D399]/30 bg-[#34D399]/10 text-[#6EE7B7]',
}

// ── Nav list (shared by desktop sidebar + mobile sheet) ────────
function NavList({
  active,
  onNavigate,
  onItemActivate,
}: {
  active: ViewKey
  onNavigate: (v: ViewKey) => void
  onItemActivate?: () => void
}) {
  const user = useAuthStore((s) => s.user)
  const items = navItemsForRole(user?.role ?? 'STUDENT')

  return (
    <nav aria-label="Main navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-4 [scrollbar-width:thin]">
      {items.map((item) => {
        const Icon: LucideIcon = item.icon
        const isActive = item.key === active
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => {
              onNavigate(item.key)
              onItemActivate?.()
            }}
            aria-current={isActive ? 'page' : undefined}
            className={cn(
              'relative flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C5A46D]/60',
              isActive
                ? 'bg-[#C5A46D]/[0.10] text-[#E2C189]'
                : 'text-[#9BA0AB] hover:bg-[#17191E] hover:text-[#EDEBE4]'
            )}
          >
            {isActive ? (
              <motion.span
                layoutId="attendx-nav-indicator"
                className="absolute left-0 top-1/2 h-6 w-[3px] -translate-y-1/2 rounded-r-full bg-gradient-to-b from-[#E7CE9A] to-[#B08D57]"
                transition={{ type: 'spring', stiffness: 400, damping: 32 }}
              />
            ) : null}
            <Icon
              className={cn('size-4.5 shrink-0 transition-transform duration-200', !isActive && 'group-hover:scale-105')}
              aria-hidden="true"
            />
            <span className="truncate">{item.label}</span>
            {isActive ? (
              <span className="ml-auto size-1.5 shrink-0 rounded-full bg-[#C5A46D]" aria-hidden="true" />
            ) : null}
          </button>
        )
      })}
    </nav>
  )
}

// ── Sidebar user block ─────────────────────────────────────────
function SidebarUserBlock({ onLogout }: { onLogout: () => void }) {
  const user = useAuthStore((s) => s.user)
  if (!user) return null
  return (
    <div className="p-3">
      <Separator className="mb-3 bg-[#1F2127]" />
      <div className="flex items-center gap-3 rounded-lg border border-[#1F2127] bg-[#101114] p-2.5">
        <Avatar className="size-9 border border-[#2A2D34]">
          <AvatarFallback className="bg-[#C5A46D]/15 text-xs font-semibold text-[#E2C189]">
            {initialsOf(user.name)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-[#EDEBE4]">{user.name}</div>
          <span
            className={cn(
              'mt-0.5 inline-flex rounded border px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide',
              ROLE_BADGE[user.role] ?? ROLE_BADGE.STUDENT
            )}
          >
            {user.role}
          </span>
        </div>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={onLogout}
              aria-label="Sign out"
              className="size-9 shrink-0 text-[#777B84] hover:bg-[#17191E] hover:text-[#E15D6B]"
            >
              <LogOut className="size-4" aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top">Sign out</TooltipContent>
        </Tooltip>
      </div>
    </div>
  )
}

// ── Health dot ─────────────────────────────────────────────────
function SystemStatusDot() {
  const [health, setHealth] = useState<SystemHealth | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    apiGet<SystemHealth>('/api/v1/system/health')
      .then((h) => {
        if (!cancelled) setHealth(h)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const ok = !failed && health?.status === 'HEALTHY'
  const label = failed
    ? 'System unreachable'
    : health
      ? health.status === 'HEALTHY'
        ? 'System healthy'
        : `System ${health.status.toLowerCase()}`
      : 'Checking system status…'

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="status"
          aria-label={label}
          className="relative flex size-5 cursor-default items-center justify-center"
        >
          <span
            className={cn(
              'absolute inline-flex size-4 rounded-full opacity-60',
              ok ? 'animate-ping bg-emerald-400' : 'bg-rose-400'
            )}
          />
          <span
            className={cn(
              'relative inline-flex size-2.5 rounded-full',
              ok ? 'bg-emerald-500' : 'bg-rose-500'
            )}
          />
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="size-3.5" aria-hidden="true" />
          {label}
        </span>
      </TooltipContent>
    </Tooltip>
  )
}

// ── User dropdown (topbar) ─────────────────────────────────────
function TopbarUserMenu({ onLogout }: { onLogout: () => void }) {
  const user = useAuthStore((s) => s.user)
  if (!user) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className="h-10 gap-2 px-1.5 sm:px-2"
          aria-label="Account menu"
        >
          <Avatar className="size-8 border border-border">
            <AvatarFallback className="bg-[#C5A46D]/15 text-xs font-semibold text-[#8C6F3F] dark:text-[#E2C189]">
              {initialsOf(user.name)}
            </AvatarFallback>
          </Avatar>
          <span className="hidden max-w-32 truncate text-sm font-medium sm:inline">{user.name}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="space-y-0.5">
          <div className="text-sm font-semibold">{user.name}</div>
          <div className="truncate text-xs font-normal text-muted-foreground">@{user.username} · {user.email}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="flex items-center justify-between py-1.5">
          <span className="text-xs font-normal text-muted-foreground">Role</span>
          <Badge variant="outline" className="border-[#C5A46D]/40 bg-[#C5A46D]/10 text-[10px] text-[#8C6F3F] dark:text-[#E2C189]">
            {user.role}
          </Badge>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={onLogout}
          className="gap-2"
        >
          <LogOut className="size-4" aria-hidden="true" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// ── AppShell ───────────────────────────────────────────────────
export interface AppShellProps {
  active: ViewKey
  onNavigate: (v: ViewKey) => void
  children: React.ReactNode
}

export function AppShell({ active, onNavigate, children }: AppShellProps) {
  const router = useRouter()
  const logout = useAuthStore((s) => s.logout)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  const handleLogout = () => {
    void logout()
      .then(() => {
        toast.success('Signed out', { description: 'Your session has ended.' })
        router.refresh()
      })
      .catch((err: unknown) => {
        toast.error('Sign out failed', {
          description: err instanceof Error ? err.message : 'Please try again.',
        })
      })
  }

  const sidebarInner = (onItemActivate?: () => void) => (
    <>
      <div className="px-4 pb-2 pt-5">
        <Brand />
      </div>
      <NavList active={active} onNavigate={onNavigate} onItemActivate={onItemActivate} />
      <div className="px-3 pb-1">
        <div className="gold-hairline rounded-xl border border-[#C5A46D]/15 bg-gradient-to-br from-[#C5A46D]/[0.08] to-transparent p-3">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#E2C189]">
            <Sparkles className="size-3.5" aria-hidden="true" />
            AI Engine
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-[#9BA0AB]">
            128-d FaceNet · liveness checks · real-time matching
          </p>
        </div>
      </div>
      <SidebarUserBlock onLogout={handleLogout} />
    </>
  )

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Desktop sidebar — constant obsidian column */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-[#1F2127] bg-[#0C0D10] lg:flex">
        {sidebarInner()}
      </aside>

      {/* Mobile sheet sidebar lives in the topbar (hamburger) */}

      {/* Content column */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        {/* Topbar */}
        <header className="glass-light sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-border px-4 sm:gap-4 lg:px-8 dark:border-[#1F2127] dark:bg-[#101114]/80">
          {/* Mobile hamburger → Sheet drawer sidebar */}
          <div className="lg:hidden">
            <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="size-11" aria-label="Open navigation menu">
                  <Menu className="size-5" aria-hidden="true" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-64 gap-0 border-[#1F2127] bg-[#0C0D10] p-0 [&>button]:text-[#777B84]">
                <SheetHeader className="sr-only">
                  <SheetTitle>Navigation</SheetTitle>
                </SheetHeader>
                {sidebarInner(() => setMobileNavOpen(false))}
              </SheetContent>
            </Sheet>
          </div>

          <h2 className="min-w-0 flex-1 truncate font-display text-base font-semibold tracking-tight lg:text-lg">
            {viewLabel(active)}
          </h2>

          <div className="flex items-center gap-1.5 sm:gap-3">
            <SystemStatusDot />
            <ThemeToggle />
            <TopbarUserMenu onLogout={handleLogout} />
          </div>
        </header>

        {/* Main */}
        <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 lg:px-8">
          {children}
        </main>

        {/* Footer — sticks to viewport bottom when content is short */}
        <footer className="mt-auto border-t border-border/70 bg-card/50 px-4 py-4 lg:px-8">
          <div className="mx-auto flex max-w-[1600px] flex-col items-center justify-between gap-1.5 text-center text-xs text-muted-foreground sm:flex-row sm:text-left">
            <span>AttendX — Smart Attendance Platform for Institutions</span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block size-1.5 rounded-full bg-[#C5A46D]" aria-hidden="true" />
              AttendX v2.0
            </span>
          </div>
        </footer>
      </div>
    </div>
  )
}

// Re-exports for the lead page convenience.
export { NAV_ITEMS }
export type { ViewKey }
