'use client'

// ═══════════════════════════════════════════════════════════════
// AttendX — Sign-in (premium split-screen, dual portals)
//
// • Left: cinematic obsidian brand panel — gold ambience, grain,
//   Space Grotesk headline, product proofs (desktop only)
// • Right: theme-adaptive form — Admin portal vs User portal,
//   gold focus states, obsidian/gold primary actions
//
// NOTE: the demo-credentials hint below is rendered statically on
// purpose — this IS the demo build (backend .env has DEMO_MODE=true),
// so exposing admin / Admin@123 and teacher / Teacher@123 here is
// intended and documented.
// ═══════════════════════════════════════════════════════════════

import { useState, useTransition, type FormEvent } from 'react'
import Image from 'next/image'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ArrowLeft,
  BarChart3,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  Loader2,
  Lock,
  LogIn,
  ScanFace,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { useAuthStore, type LoginPortal } from '@/store/auth-store'
import { ApiError } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { cn } from '@/lib/utils'

interface FormErrors {
  username?: string
  password?: string
}

const PORTAL_COPY: Record<
  LoginPortal,
  { title: string; subtitle: string; placeholder: string; icon: typeof ShieldCheck; demo: { user: string; pass: string } }
> = {
  ADMIN: {
    title: 'Admin Portal',
    subtitle: 'Full system control — students, cameras, audit & settings',
    placeholder: 'admin',
    icon: ShieldCheck,
    demo: { user: 'admin', pass: 'Admin@123' },
  },
  USER: {
    title: 'User Portal',
    subtitle: 'For teachers & students — attendance and records',
    placeholder: 'teacher',
    icon: Users,
    demo: { user: 'teacher', pass: 'Teacher@123' },
  },
}

// ── Brand panel (left, desktop only) ───────────────────────────
function BrandPanel() {
  return (
    <div className="grain relative hidden overflow-hidden bg-[#0C0D10] lg:flex lg:w-[46%] xl:w-[44%]">
      {/* champagne ambience */}
      <div
        className="absolute inset-0"
        aria-hidden="true"
        style={{
          background:
            'radial-gradient(ellipse 75% 55% at 22% 8%, rgba(197,164,109,0.14), transparent 62%), radial-gradient(ellipse 65% 50% at 88% 92%, rgba(197,164,109,0.09), transparent 58%), radial-gradient(ellipse 45% 35% at 60% 45%, rgba(176,141,87,0.10), transparent 60%)',
        }}
      />
      {/* engineering grid */}
      <div
        className="absolute inset-0 bg-grid-dark [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_78%)]"
        aria-hidden="true"
      />
      {/* gold hairline */}
      <div
        className="absolute inset-y-0 right-0 w-px bg-gradient-to-b from-transparent via-[#C5A46D]/35 to-transparent"
        aria-hidden="true"
      />

      <div className="relative z-10 flex flex-col justify-between p-10 xl:p-14">
        {/* logo lockup */}
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="flex items-center gap-3"
        >
          <Image
            src="/attendx-mark.svg"
            alt="AttendX logo"
            width={44}
            height={44}
            className="size-11 rounded-xl shadow-ink"
            priority
          />
          <div>
            <div className="font-display text-lg font-semibold tracking-tight text-[#EDEBE4]">
              AttendX<span className="text-gold-gradient">&nbsp;AI</span>
            </div>
            <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#777B84]">
              Smart Attendance Platform
            </div>
          </div>
        </motion.div>

        {/* headline + proofs */}
        <div className="space-y-9">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.1 }}
            className="space-y-5"
          >
            <h2 className="font-display text-4xl font-semibold leading-[1.14] tracking-tight text-[#EDEBE4] xl:text-[2.7rem]">
              Attendance that
              <br />
              marks <span className="text-gold-gradient italic">itself.</span>
            </h2>
            <p className="max-w-md text-sm leading-relaxed text-[#A6A9B0]">
              AttendX recognizes faces in real time, verifies liveness, and writes tamper-proof
              attendance — so classrooms run themselves.
            </p>
          </motion.div>

          <motion.ul
            initial="hidden"
            animate="show"
            variants={{ show: { transition: { staggerChildren: 0.09, delayChildren: 0.25 } } }}
            className="space-y-3.5"
          >
            {[
              { icon: ScanFace, text: 'Real-time face recognition with 128-d FaceNet' },
              { icon: ShieldCheck, text: 'Liveness detection stops spoofing attempts' },
              { icon: BarChart3, text: 'Live analytics, trends & at-risk alerts' },
              { icon: GraduationCap, text: 'Built for schools, colleges & institutes' },
            ].map((f) => (
              <motion.li
                key={f.text}
                variants={{ hidden: { opacity: 0, x: -14 }, show: { opacity: 1, x: 0 } }}
                className="flex items-center gap-3 text-sm text-[#D5D3CC]"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-[#C5A46D]/25 bg-[#C5A46D]/[0.08]">
                  <f.icon className="size-4 text-[#E2C189]" aria-hidden="true" />
                </span>
                {f.text}
              </motion.li>
            ))}
          </motion.ul>
        </div>

        {/* footer strip */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.5 }}
          className="flex items-center gap-6 text-[11px] font-medium text-[#777B84]"
        >
          <span className="flex items-center gap-1.5">
            <span className="size-1.5 rounded-full bg-[#C5A46D]" aria-hidden="true" />
            99.2% match accuracy
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-1.5 rounded-full bg-[#A6A9B0]" aria-hidden="true" />
            &lt; 200ms recognition
          </span>
          <span>Multi-tenant · Privacy-first</span>
        </motion.div>
      </div>
    </div>
  )
}

// ── Portal switch ──────────────────────────────────────────────
function PortalSwitch({ portal, onChange }: { portal: LoginPortal; onChange: (p: LoginPortal) => void }) {
  return (
    <div
      role="tablist"
      aria-label="Choose login portal"
      className="relative grid grid-cols-2 gap-1 rounded-lg border border-border bg-muted/60 p-1"
    >
      {(['ADMIN', 'USER'] as const).map((p) => {
        const active = portal === p
        const Icon = PORTAL_COPY[p].icon
        return (
          <button
            key={p}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(p)}
            className={cn(
              'relative flex min-h-11 items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              active ? 'text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {active && (
              <motion.span
                layoutId="portal-pill"
                className="absolute inset-0 rounded-md bg-primary shadow-ink"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              />
            )}
            <span className="relative flex items-center gap-2">
              <Icon className="size-4" aria-hidden="true" />
              {p === 'ADMIN' ? 'Admin' : 'User'}
            </span>
          </button>
        )
      })}
    </div>
  )
}

// ── Login view ─────────────────────────────────────────────────
interface LoginViewProps {
  /** Optional escape hatch back to the public marketing site. */
  onBack?: () => void
}

export function LoginView({ onBack }: LoginViewProps) {
  const login = useAuthStore((s) => s.login)

  const [portal, setPortal] = useState<LoginPortal>('ADMIN')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState<FormErrors>({})
  const [apiError, setApiError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const copy = PORTAL_COPY[portal]

  function switchPortal(p: LoginPortal) {
    setPortal(p)
    setApiError(null)
    setErrors({})
  }

  function validate(): FormErrors {
    const next: FormErrors = {}
    const id = username.trim()
    if (!id) next.username = 'Username or email is required'
    else if (id.length < 3) next.username = 'Must be at least 3 characters'
    if (!password) next.password = 'Password is required'
    else if (password.length < 6) next.password = 'Must be at least 6 characters'
    return next
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setApiError(null)
    const next = validate()
    setErrors(next)
    if (Object.keys(next).length > 0) return

    startTransition(async () => {
      try {
        await login(username.trim(), password, portal)
        toast.success('Signed in', {
          description: `Welcome back to AttendX — ${copy.title}.`,
        })
      } catch (err) {
        const message =
          err instanceof ApiError ? err.message : 'Unable to sign in right now. Please try again.'
        setApiError(message)
        toast.error('Sign-in failed', { description: message })
      }
    })
  }

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <BrandPanel />

      {/* ── Right: sign-in column ─────────────────────────────── */}
      <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-4 py-10 sm:px-8">
        {/* warm ivory ambience (light) / champagne ambience (dark) */}
        <div
          className="pointer-events-none absolute inset-0 dark:hidden"
          aria-hidden="true"
          style={{
            background:
              'radial-gradient(ellipse 65% 50% at 82% 0%, rgba(197,164,109,0.13), transparent 60%), radial-gradient(ellipse 55% 45% at 8% 100%, rgba(176,141,87,0.10), transparent 55%)',
          }}
        />
        <div
          className="pointer-events-none absolute inset-0 hidden bg-[radial-gradient(ellipse_65%_50%_at_82%_0%,rgba(197,164,109,0.10),transparent_60%),radial-gradient(ellipse_55%_45%_at_8%_100%,rgba(176,141,87,0.08),transparent_55%)] dark:block"
          aria-hidden="true"
        />

        {/* mobile logo lockup */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="relative z-10 mb-8 flex items-center gap-3 lg:hidden"
        >
          <Image
            src="/attendx-mark.svg"
            alt="AttendX logo"
            width={40}
            height={40}
            className="size-10 rounded-xl shadow-ink"
            priority
          />
          <div className="font-display text-lg font-semibold tracking-tight">
            AttendX<span className="text-gold-gradient">&nbsp;AI</span>
          </div>
        </motion.div>

        {onBack ? (
          <motion.button
            type="button"
            onClick={onBack}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.3, delay: 0.1 }}
            className="relative z-10 mb-4 flex items-center gap-1.5 self-start rounded-md px-2 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to website
          </motion.button>
        ) : null}

        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
          className="relative z-10 w-full max-w-[26rem]"
        >
          <div className="gold-hairline rounded-xl border border-border bg-card/85 p-7 shadow-ink-lg backdrop-blur-xl sm:p-8">
            {/* Heading */}
            <div className="mb-6">
              <h1 className="font-display text-xl font-semibold tracking-tight">
                Sign in to your portal
              </h1>
              <p className="mt-1.5 text-sm text-muted-foreground">
                Admins and users sign in through separate portals.
              </p>
            </div>

            <PortalSwitch portal={portal} onChange={switchPortal} />

            {/* portal descriptor */}
            <AnimatePresence mode="wait">
              <motion.div
                key={portal}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
                className="mt-4 flex items-start gap-2.5 rounded-lg border border-[#C5A46D]/30 bg-[#C5A46D]/[0.07] px-3 py-2.5"
              >
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#B08D57] dark:text-[#E2C189]" aria-hidden="true" />
                <div className="text-xs leading-relaxed">
                  <span className="font-semibold text-[#8C6F3F] dark:text-[#E2C189]">{copy.title}</span>
                  <span className="text-[#8C6F3F]/85 dark:text-[#E2C189]/85"> — {copy.subtitle}</span>
                </div>
              </motion.div>
            </AnimatePresence>

            {apiError ? (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-4"
                role="alert"
              >
                <Alert variant="destructive">
                  <AlertDescription>{apiError}</AlertDescription>
                </Alert>
              </motion.div>
            ) : null}

            <form onSubmit={onSubmit} noValidate className="mt-5 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="login-username">Username or email</Label>
                <div className="relative">
                  <User
                    className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/70"
                    aria-hidden="true"
                  />
                  <Input
                    id="login-username"
                    name="username"
                    type="text"
                    inputMode="email"
                    autoComplete="username"
                    placeholder={copy.placeholder}
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value)
                      if (errors.username) setErrors((p) => ({ ...p, username: undefined }))
                    }}
                    aria-invalid={Boolean(errors.username)}
                    aria-describedby={errors.username ? 'login-username-error' : undefined}
                    className="h-11 pl-9"
                    disabled={pending}
                  />
                </div>
                {errors.username ? (
                  <p id="login-username-error" className="text-xs font-medium text-destructive">
                    {errors.username}
                  </p>
                ) : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="login-password">Password</Label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/70"
                    aria-hidden="true"
                  />
                  <Input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="••••••••••"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value)
                      if (errors.password) setErrors((p) => ({ ...p, password: undefined }))
                    }}
                    aria-invalid={Boolean(errors.password)}
                    aria-describedby={errors.password ? 'login-password-error' : undefined}
                    className="h-11 pl-9 pr-11"
                    disabled={pending}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {errors.password ? (
                  <p id="login-password-error" className="text-xs font-medium text-destructive">
                    {errors.password}
                  </p>
                ) : null}
              </div>

              <Button
                type="submit"
                disabled={pending}
                className="h-11 w-full gap-2 font-semibold shadow-ink transition-all hover:-translate-y-px disabled:translate-y-0 disabled:opacity-70"
              >
                {pending ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Signing in…
                  </>
                ) : (
                  <>
                    <LogIn className="size-4" aria-hidden="true" />
                    Sign in to {portal === 'ADMIN' ? 'Admin' : 'User'} Portal
                  </>
                )}
              </Button>
            </form>

            {/* Demo hint — intentional for this demo build */}
            <div className="mt-6 rounded-lg border border-border bg-muted/50 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                <Building2 className="size-3.5" aria-hidden="true" />
                Demo environment
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-md border border-border bg-card px-2.5 py-2">
                  <div className="flex items-center gap-1 font-semibold">
                    <ShieldCheck className="size-3 text-[#B08D57] dark:text-[#E2C189]" aria-hidden="true" /> Admin
                  </div>
                  <code className="mt-1 block font-mono text-[11px] text-muted-foreground">
                    admin / Admin@123
                  </code>
                </div>
                <div className="rounded-md border border-border bg-card px-2.5 py-2">
                  <div className="flex items-center gap-1 font-semibold">
                    <Users className="size-3 text-[#B08D57] dark:text-[#E2C189]" aria-hidden="true" /> User
                  </div>
                  <code className="mt-1 block font-mono text-[11px] text-muted-foreground">
                    teacher / Teacher@123
                  </code>
                </div>
              </div>
            </div>
          </div>

          <p className="mt-6 text-center text-xs text-muted-foreground/80">
            AttendX v2.0 · Attendance that runs itself.
          </p>
        </motion.div>
      </div>
    </div>
  )
}
