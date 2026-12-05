'use client'

// ═══════════════════════════════════════════════════════════════
// AttendX AI — Single Page Application shell (the ONLY page route)
// Login (dual portal) → AppShell → view switching (Dashboard / Live /
// Students / Attendance / Analytics / AI Assistant / Reports /
// Cameras / Audit / Settings)
// ═══════════════════════════════════════════════════════════════

import { useEffect, useState } from 'react'
import Image from 'next/image'
import { AnimatePresence, motion } from 'framer-motion'
import { Loader2 } from 'lucide-react'

import { useAuthStore } from '@/store/auth-store'
import { NAV_ITEMS, viewLabel } from '@/components/attendx/view-registry'
import type { ViewKey } from '@/components/attendx/view-registry'
import type { Role } from '@/types'
import { LoginView } from '@/components/attendx/login-view'
import { LandingView } from '@/components/attendx/landing-view'
import { AppShell } from '@/components/attendx/app-shell'
import { DashboardView } from '@/components/attendx/dashboard-view'
import { LiveAttendanceView } from '@/components/attendx/live-attendance-view'
import { StudentsView } from '@/components/attendx/views/students-view'
import { AttendanceView } from '@/components/attendx/views/attendance-view'
import { AnalyticsView } from '@/components/attendx/views/analytics-view'
import { AssistantView } from '@/components/attendx/views/assistant-view'
import { ReportsView } from '@/components/attendx/views/reports-view'
import { CamerasView } from '@/components/attendx/views/cameras-view'
import { AuditView } from '@/components/attendx/views/audit-view'
import { SettingsView } from '@/components/attendx/views/settings-view'

function Splash() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-background">
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.4 }}
        className="relative size-20 overflow-hidden rounded-2xl shadow-ink ring-1 ring-[#C5A46D]/30"
      >
        <Image src="/attendx-mark.svg" alt="AttendX logo" fill sizes="80px" className="object-cover" priority />
      </motion.div>
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin text-[#C5A46D]" aria-hidden="true" />
        <span>Starting AttendX…</span>
      </div>
    </div>
  )
}

function ViewRouter({
  view,
  onNavigate,
  role,
}: {
  view: ViewKey
  onNavigate: (v: ViewKey) => void
  role?: Role
}) {
  // Render-time role guard: fall back to dashboard for illegal views.
  const legal = role ? NAV_ITEMS.find((n) => n.key === view)?.roles.includes(role) : true
  const effective = legal ? view : 'dashboard'
  switch (effective) {
    case 'dashboard':
      return <DashboardView onNavigate={onNavigate} />
    case 'live':
      return <LiveAttendanceView />
    case 'students':
      return <StudentsView />
    case 'attendance':
      return <AttendanceView />
    case 'analytics':
      return <AnalyticsView />
    case 'assistant':
      return <AssistantView />
    case 'reports':
      return <ReportsView />
    case 'cameras':
      return <CamerasView />
    case 'audit':
      return <AuditView />
    case 'settings':
      return <SettingsView />
    default:
      return <DashboardView onNavigate={onNavigate} />
  }
}

export default function AttendXAIPage() {
  const { user, status, fetchMe } = useAuthStore()
  const [view, setView] = useState<ViewKey>('dashboard')
  // Public marketing site ↔ portal login are both rendered for guests.
  const [authScreen, setAuthScreen] = useState<'landing' | 'login'>('landing')

  // Restore session on first mount (validates the httpOnly cookie JWT)
  useEffect(() => {
    void fetchMe()
  }, [fetchMe])

  // Entering the login portal always starts at the top of the page.
  useEffect(() => {
    if (authScreen === 'login') window.scrollTo({ top: 0 })
  }, [authScreen])

  if (status === 'loading') return <Splash />

  if (status === 'unauthenticated' || !user) {
    return authScreen === 'login' ? (
      <LoginView onBack={() => setAuthScreen('landing')} />
    ) : (
      <LandingView onSignIn={() => setAuthScreen('login')} />
    )
  }

  return (
    <AppShell active={view} onNavigate={setView}>
      <AnimatePresence mode="wait">
        <motion.div
          key={view}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
        >
          <div className="sr-only" aria-live="polite">
            {viewLabel(view)} view
          </div>
          <ViewRouter view={view} onNavigate={setView} role={user.role} />
        </motion.div>
      </AnimatePresence>
    </AppShell>
  )
}
