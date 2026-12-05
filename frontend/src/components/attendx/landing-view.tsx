'use client'

// ═══════════════════════════════════════════════════════════════
// AttendX — Public marketing site (single dark-first canvas)
//
// Identity: “Obsidian & Champagne” — obsidian canvases, midnight
// charcoal panels, champagne-gold accents, Space Grotesk display type.
// Sections: navbar → hero (interactive 3D product preview) → trust
// strip → features → product showcase (real screenshots) → how it
// works (live pipeline console) → membership plans → testimonials →
// FAQ → final CTA → footer.
//
// "Sign in" hands control back to page.tsx which mounts the portal
// login. All motion respects prefers-reduced-motion.
// ═══════════════════════════════════════════════════════════════

import { useEffect, useState } from 'react'
import Image from 'next/image'
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  type HTMLMotionProps,
} from 'framer-motion'
import {
  ArrowRight,
  BarChart3,
  Check,
  ChevronRight,
  FileDown,
  GraduationCap,
  Lock,
  Menu,
  ScanFace,
  ScrollText,
  ShieldCheck,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useAuthStore } from '@/store/auth-store'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

// ── Palette anchors (landing is a fixed dark canvas) ───────────
const INK = '#14151A'
const GOLD = '#C5A46D'
const GOLD_BRIGHT = '#D8BC85'
const IVORY = '#EDEBE4'
const SILVER = '#A6A9B0'
const GRAPHITE = '#777B84'

// ── Motion helpers (reduced-motion aware) ──────────────────────
function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: React.ReactNode
  className?: string
  delay?: number
}) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 22 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-64px' }}
      transition={{ duration: 0.55, ease: [0.21, 0.65, 0.35, 1], delay }}
    >
      {children}
    </motion.div>
  )
}

// ── Section shell ──────────────────────────────────────────────
function Section({
  id,
  children,
  className,
}: {
  id?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <section id={id} className={cn('relative scroll-mt-24 py-16 sm:py-20 lg:py-24', className)}>
      <div className="relative mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">{children}</div>
    </section>
  )
}

function SectionHeading({
  kicker,
  title,
  description,
  align = 'center',
}: {
  kicker: string
  title: string
  description?: string
  align?: 'center' | 'left'
}) {
  return (
    <Reveal
      className={cn(
        'flex flex-col gap-4',
        align === 'center' ? 'items-center text-center' : 'items-start text-left'
      )}
    >
      <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#C5A46D]">
        <span className="h-px w-6 bg-gradient-to-r from-transparent to-[#C5A46D]/70" aria-hidden="true" />
        {kicker}
        <span className="h-px w-6 bg-gradient-to-l from-transparent to-[#C5A46D]/70" aria-hidden="true" />
      </span>
      <h2 className="max-w-2xl font-display text-3xl font-semibold tracking-tight text-[#EDEBE4] sm:text-4xl lg:text-[2.75rem] lg:leading-[1.15]">
        {title}
      </h2>
      {description ? (
        <p className="max-w-2xl text-base leading-relaxed text-[#A6A9B0]">{description}</p>
      ) : null}
    </Reveal>
  )
}

// ── 3D tilt (pointer-driven, spring-smoothed) ──────────────────
function useTilt(maxDeg = 5) {
  const reduce = useReducedMotion()
  const rx = useMotionValue(0)
  const ry = useMotionValue(0)
  const srx = useSpring(rx, { stiffness: 120, damping: 16 })
  const sry = useSpring(ry, { stiffness: 120, damping: 16 })
  const transform = useMotionTemplate`perspective(1500px) rotateX(${srx}deg) rotateY(${sry}deg)`

  const onMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (reduce) return
    const rect = e.currentTarget.getBoundingClientRect()
    const px = (e.clientX - rect.left) / rect.width - 0.5
    const py = (e.clientY - rect.top) / rect.height - 0.5
    ry.set(px * maxDeg * 2)
    rx.set(-py * maxDeg * 2)
  }
  const onMouseLeave = () => {
    rx.set(0)
    ry.set(0)
  }
  return { transform, onMouseMove, onMouseLeave }
}

/** Wraps children in a pointer-tracked 3D scene. */
function TiltCard({
  children,
  className,
  maxDeg = 5,
}: {
  children: React.ReactNode
  className?: string
  maxDeg?: number
}) {
  const reduce = useReducedMotion()
  const { transform, onMouseMove, onMouseLeave } = useTilt(maxDeg)
  return (
    <div className={cn('scene-3d', className)} onMouseMove={onMouseMove} onMouseLeave={onMouseLeave}>
      <motion.div style={reduce ? undefined : { transform }} className="preserve-3d">
        {children}
      </motion.div>
    </div>
  )
}

// ── Brand ──────────────────────────────────────────────────────
function BrandLockup({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <Image
        src="/attendx-mark.svg"
        alt="AttendX logo"
        width={32}
        height={32}
        className="size-8 rounded-[9px]"
        priority
      />
      <span className={cn('font-display font-semibold tracking-tight text-[#EDEBE4]', compact ? 'text-base' : 'text-lg')}>
        AttendX<span className="text-gold-gradient">&nbsp;AI</span>
      </span>
    </span>
  )
}

// ── Hero product preview (pure CSS/SVG, 3D-tilted) ─────────────
const SPARK_POINTS = [42, 38, 44, 36, 40, 33, 37, 28, 32, 24, 27, 18]

function MiniSparkline({ points, stroke = GOLD }: { points: number[]; stroke?: string }) {
  const w = 120
  const h = 36
  const max = Math.max(...points)
  const min = Math.min(...points)
  const step = w / (points.length - 1)
  const y = (v: number) => h - 4 - ((v - min) / Math.max(1, max - min)) * (h - 8)
  const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${(i * step).toFixed(1)},${y(p).toFixed(1)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-9 w-full" preserveAspectRatio="none" aria-hidden="true">
      <path d={d} fill="none" stroke={stroke} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function HeroMockup() {
  return (
    <div className="relative">
      {/* ambient gold light + grid */}
      <div
        aria-hidden="true"
        className="glow-gold pointer-events-none absolute -inset-16 -z-10"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-10 -z-10 bg-grid-dark opacity-70 [mask-image:radial-gradient(ellipse_60%_60%_at_50%_40%,black_20%,transparent_75%)]"
      />

      <TiltCard maxDeg={5.5}>
        <div className="grain gold-hairline relative overflow-hidden rounded-xl border border-white/10 bg-[#101114] shadow-ink-lg">
          {/* browser chrome */}
          <div className="flex items-center gap-3 border-b border-white/[0.06] bg-white/[0.03] px-4 py-2.5">
            <span className="flex gap-1.5" aria-hidden="true">
              <span className="size-2.5 rounded-full bg-[#2A2D34]" />
              <span className="size-2.5 rounded-full bg-[#2A2D34]" />
              <span className="size-2.5 rounded-full bg-[#2A2D34]" />
            </span>
            <span className="mx-auto flex items-center gap-2 rounded-md border border-white/[0.06] bg-black/30 px-3 py-1 font-mono text-[10px] text-[#777B84]">
              <Lock className="size-2.5 text-[#C5A46D]" aria-hidden="true" />
              app.attendx.ai/overview
            </span>
            <span className="flex items-center gap-1.5 rounded-full border border-[#C5A46D]/25 bg-[#C5A46D]/10 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#E2C189]">
              <span className="relative flex size-1.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#C5A46D] opacity-60" />
                <span className="relative inline-flex size-1.5 rounded-full bg-[#C5A46D]" />
              </span>
              Live
            </span>
          </div>

          <div className="flex">
            {/* mini sidebar */}
            <div className="hidden w-12 flex-col items-center gap-3 border-r border-white/[0.06] bg-[#0C0D10] py-4 sm:flex" aria-hidden="true">
              <span className="flex size-7 items-center justify-center rounded-md bg-[#C5A46D]/15 text-[#E2C189]">
                <ScanFace className="size-3.5" />
              </span>
              {[BarChart3, Users, ScrollText].map((I, i) => (
                <span key={i} className="flex size-7 items-center justify-center rounded-md text-[#55585F]">
                  <I className="size-3.5" />
                </span>
              ))}
              <span className="mt-auto size-6 rounded-full border border-[#C5A46D]/40 bg-[#C5A46D]/10 text-[9px] font-bold leading-6 text-center text-[#E2C189]">
                AX
              </span>
            </div>

            {/* main canvas */}
            <div className="min-w-0 flex-1 p-4 sm:p-5">
              <div className="flex items-baseline justify-between gap-3">
                <div>
                  <p className="font-display text-sm font-semibold text-[#EDEBE4] sm:text-base">Attendance Overview</p>
                  <p className="mt-0.5 text-[10px] text-[#777B84]">Tuesday · 14 campuses synced</p>
                </div>
                <p className="hidden font-mono text-[9px] text-[#55585F] sm:block">UPDATED 09:41</p>
              </div>

              {/* KPI tiles */}
              <div className="mt-3.5 grid grid-cols-3 gap-2.5">
                {[
                  { label: 'Present', value: '438', delta: '+4.2%' },
                  { label: 'Late', value: '21', delta: '-1.3%' },
                  { label: 'Rate', value: '96.4%', delta: '+0.8%' },
                ].map((k) => (
                  <div key={k.label} className="rounded-lg border border-white/[0.06] bg-white/[0.03] p-2.5">
                    <p className="text-[9px] font-medium uppercase tracking-wider text-[#777B84]">{k.label}</p>
                    <p className="mt-1 font-display text-lg font-semibold tabular-nums text-[#EDEBE4] sm:text-xl">{k.value}</p>
                    <p className={cn('mt-0.5 text-[9px] font-semibold tabular-nums', k.delta.startsWith('+') ? 'text-[#34D399]' : 'text-[#E2C189]')}>
                      {k.delta} vs last week
                    </p>
                  </div>
                ))}
              </div>

              {/* chart */}
              <div className="mt-3 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-medium text-[#A6A9B0]">Presence — last 12 days</p>
                  <p className="font-mono text-[9px] text-[#C5A46D]">▲ 99.2% match</p>
                </div>
                <div className="mt-1.5">
                  <MiniSparkline points={SPARK_POINTS} />
                </div>
                <div className="mt-1 flex justify-between font-mono text-[8px] text-[#55585F]" aria-hidden="true">
                  {['D-11', 'D-8', 'D-5', 'D-2', 'Today'].map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </div>
              </div>

              {/* recognition feed */}
              <div className="mt-3 space-y-1.5">
                {[
                  { n: 'Aarav Sharma', id: 'STU-0142', t: '09:38', s: 'Present', conf: '99.2%' },
                  { n: 'Meera Nair', id: 'STU-0188', t: '09:38', s: 'Present', conf: '98.7%' },
                  { n: 'Rohit Verma', id: 'STU-0093', t: '09:39', s: 'Late', conf: '97.9%' },
                ].map((r) => (
                  <div key={r.id} className="flex items-center gap-2.5 rounded-lg border border-white/[0.05] bg-white/[0.02] px-2.5 py-1.5">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#C5A46D]/12 font-mono text-[8px] font-bold text-[#E2C189]">
                      {r.n.split(' ').map((p) => p[0]).join('')}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10px] font-medium text-[#EDEBE4]">{r.n}</p>
                      <p className="font-mono text-[8px] text-[#55585F]">{r.id} · {r.t}</p>
                    </div>
                    <span className="font-mono text-[9px] tabular-nums text-[#777B84]">{r.conf}</span>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[8px] font-semibold',
                        r.s === 'Present' ? 'bg-[#34D399]/12 text-[#34D399]' : 'bg-[#E2A45F]/15 text-[#E2A45F]'
                      )}
                    >
                      {r.s}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* floating proof chips (layered depth) */}
        <motion.div
          animate={{ y: [0, -7, 0] }}
          transition={{ duration: 5.5, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -right-3 -top-5 z-10 hidden items-center gap-2.5 rounded-lg border border-white/10 bg-[#181A20]/95 px-3 py-2 shadow-ink-lg backdrop-blur sm:flex"
        >
          <span className="flex size-7 items-center justify-center rounded-full bg-[#34D399]/15">
            <ScanFace className="size-3.5 text-[#34D399]" aria-hidden="true" />
          </span>
          <div>
            <p className="text-[10px] font-semibold text-[#EDEBE4]">Matched · 99.2%</p>
            <p className="font-mono text-[8px] text-[#777B84]">STU-0142 · liveness PASS</p>
          </div>
        </motion.div>
        <motion.div
          animate={{ y: [0, 7, 0] }}
          transition={{ duration: 6.5, repeat: Infinity, ease: 'easeInOut', delay: 0.8 }}
          className="absolute -left-4 bottom-8 z-10 hidden items-center gap-2.5 rounded-lg border border-white/10 bg-[#181A20]/95 px-3 py-2 shadow-ink-lg backdrop-blur sm:flex"
        >
          <span className="flex size-7 items-center justify-center rounded-full bg-[#C5A46D]/15">
            <ShieldCheck className="size-3.5 text-[#E2C189]" aria-hidden="true" />
          </span>
          <div>
            <p className="text-[10px] font-semibold text-[#EDEBE4]">Tamper-proof audit</p>
            <p className="font-mono text-[8px] text-[#777B84]">action attributed · 09:38:12</p>
          </div>
        </motion.div>
      </TiltCard>
    </div>
  )
}

// ── Navbar ─────────────────────────────────────────────────────
const NAV_LINKS = [
  { label: 'Features', href: '#features' },
  { label: 'Product', href: '#showcase' },
  { label: 'How it works', href: '#how-it-works' },
  { label: 'Pricing', href: '#pricing' },
  { label: 'FAQ', href: '#faq' },
]

function LandingNavbar({ onSignIn }: { onSignIn: () => void }) {
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <header className="fixed inset-x-0 top-0 z-50">
      <div
        className={cn(
          'transition-all duration-300',
          scrolled ? 'glass-dark border-b border-white/[0.06] shadow-ink' : 'border-b border-transparent bg-transparent'
        )}
      >
        <nav
          aria-label="Marketing navigation"
          className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8"
        >
          <a href="#top" className="flex items-center" aria-label="AttendX home">
            <BrandLockup />
          </a>

          <div className="hidden items-center gap-1 lg:flex">
            {NAV_LINKS.map((l) => (
              <a
                key={l.href}
                href={l.href}
                className="rounded-md px-3.5 py-2 text-sm font-medium text-[#A6A9B0] transition-colors hover:bg-white/[0.04] hover:text-[#EDEBE4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C5A46D]/60"
              >
                {l.label}
              </a>
            ))}
          </div>

          <div className="flex items-center gap-2.5">
            <Button
              onClick={onSignIn}
              size="sm"
              className="h-9 gap-1.5 rounded-md bg-[#C5A46D] px-4 text-[13px] font-semibold text-[#14151A] shadow-[0_1px_0_rgba(255,255,255,0.25)_inset,0_6px_20px_-6px_rgba(197,164,109,0.55)] transition-all hover:-translate-y-px hover:bg-[#D8BC85]"
            >
              Sign in
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Button>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-label={open ? 'Close menu' : 'Open menu'}
              className="flex size-9 items-center justify-center rounded-md border border-white/10 text-[#A6A9B0] transition-colors hover:bg-white/[0.04] hover:text-[#EDEBE4] lg:hidden"
            >
              {open ? <X className="size-4.5" /> : <Menu className="size-4.5" />}
            </button>
          </div>
        </nav>
      </div>

      {/* mobile menu */}
      {open ? (
        <div className="glass-dark border-b border-white/[0.06] lg:hidden">
          <nav aria-label="Mobile navigation" className="mx-auto max-w-7xl space-y-1 px-4 py-3 sm:px-6">
            {NAV_LINKS.map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className="flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium text-[#A6A9B0] hover:bg-white/[0.04] hover:text-[#EDEBE4]"
              >
                {l.label}
                <ChevronRight className="size-4 text-[#55585F]" aria-hidden="true" />
              </a>
            ))}
          </nav>
        </div>
      ) : null}
    </header>
  )
}

// ── Hero ───────────────────────────────────────────────────────
function Hero({ onSignIn }: { onSignIn: () => void }) {
  return (
    <div id="top" className="relative overflow-hidden pt-16">
      {/* top ambience */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-[radial-gradient(ellipse_55%_50%_at_50%_-10%,rgba(197,164,109,0.13),transparent_70%)]"
      />

      <div className="relative mx-auto grid w-full max-w-7xl grid-cols-1 items-center gap-14 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-[1.02fr_1fr] lg:gap-12 lg:pb-24 lg:pt-20 lg:px-8">
        <div className="max-w-2xl">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="inline-flex items-center gap-2.5 rounded-full border border-[#C5A46D]/25 bg-[#C5A46D]/[0.07] py-1.5 pl-2 pr-3.5 text-xs font-medium text-[#E2C189]"
          >
            <span className="flex items-center gap-1 rounded-full bg-[#C5A46D]/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider">
              <span className="relative flex size-1.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#C5A46D] opacity-60" />
                <span className="relative inline-flex size-1.5 rounded-full bg-[#C5A46D]" />
              </span>
              New
            </span>
            Liveness v2 — anti-spoofing for every mark
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.06 }}
            className="mt-6 font-display text-[2.6rem] font-semibold leading-[1.06] tracking-tight text-[#EDEBE4] sm:text-6xl lg:text-[4.2rem]"
          >
            Attendance
            <br />
            that marks{' '}
            <span className="relative inline-block">
              <span className="text-gold-gradient italic">itself.</span>
              <svg
                viewBox="0 0 220 12"
                className="absolute -bottom-1 left-0 w-full"
                aria-hidden="true"
                preserveAspectRatio="none"
              >
                <motion.path
                  d="M3 9 C 60 3, 150 3, 217 7"
                  fill="none"
                  stroke="#C5A46D"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.9, delay: 0.7, ease: 'easeOut' }}
                  opacity="0.6"
                />
              </svg>
            </span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.14 }}
            className="mt-6 max-w-xl text-base leading-relaxed text-[#A6A9B0] sm:text-lg"
          >
            AttendX recognizes faces in real time, verifies liveness, and writes tamper-proof
            attendance — so roll-call disappears and every lecture starts on time.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.22 }}
            className="mt-9 flex flex-wrap items-center gap-3"
          >
            <Button
              onClick={onSignIn}
              className="group h-12 gap-2 rounded-md bg-[#C5A46D] px-6 text-[15px] font-semibold text-[#14151A] shadow-[0_1px_0_rgba(255,255,255,0.3)_inset,0_10px_30px_-8px_rgba(197,164,109,0.6)] transition-all hover:-translate-y-px hover:bg-[#D8BC85] hover:shadow-[0_1px_0_rgba(255,255,255,0.3)_inset,0_14px_34px_-8px_rgba(197,164,109,0.7)]"
            >
              Open the live demo
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              className="h-12 gap-2 rounded-md border border-white/10 bg-white/[0.02] px-6 text-[15px] font-medium text-[#EDEBE4] transition-all hover:-translate-y-px hover:border-white/20 hover:bg-white/[0.05]"
              onClick={() => document.querySelector('#how-it-works')?.scrollIntoView({ behavior: 'smooth' })}
            >
              See how it works
            </Button>
          </motion.div>

          <motion.dl
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.3 }}
            className="mt-12 grid max-w-lg grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4 sm:gap-x-4"
          >
            {[
              { v: '99.2%', l: 'match accuracy' },
              { v: '<200ms', l: 'recognition' },
              { v: '6', l: 'role portals' },
              { v: '100%', l: 'audit trail' },
            ].map((s) => (
              <div key={s.l} className="border-l border-white/[0.08] pl-3.5">
                <dt className="sr-only">{s.l}</dt>
                <dd className="font-display text-2xl font-semibold tabular-nums tracking-tight text-[#EDEBE4]">{s.v}</dd>
                <dd className="mt-1 text-[11px] font-medium uppercase tracking-wider text-[#777B84]">{s.l}</dd>
              </div>
            ))}
          </motion.dl>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 30, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.75, delay: 0.18, ease: [0.21, 0.65, 0.35, 1] }}
          className="relative"
        >
          <HeroMockup />
        </motion.div>
      </div>
    </div>
  )
}

// ── Trust strip ────────────────────────────────────────────────
function TrustStrip() {
  const items = [
    'Schools & K-12',
    'Engineering Colleges',
    'Universities',
    'Coaching Institutes',
    'Polytechnics',
    'Business Schools',
  ]
  return (
    <div className="border-y border-white/[0.06] bg-white/[0.015]">
      <div className="mx-auto flex w-full max-w-7xl flex-col items-center gap-4 px-4 py-7 sm:px-6 lg:flex-row lg:gap-8 lg:px-8">
        <p className="flex shrink-0 items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#777B84]">
          <GraduationCap className="size-4 text-[#C5A46D]" aria-hidden="true" />
          Built for every kind of institution
        </p>
        <ul className="flex flex-wrap items-center justify-center gap-2 lg:justify-end">
          {items.map((t) => (
            <li
              key={t}
              className="rounded-full border border-white/[0.07] bg-white/[0.03] px-3.5 py-1.5 text-xs font-medium text-[#A6A9B0]"
            >
              {t}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

// ── Features ───────────────────────────────────────────────────
const FEATURES: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: ScanFace,
    title: 'Real-time face recognition',
    body: '128-dimension FaceNet embeddings match enrolled students in under 200ms — right in the browser, no extra hardware.',
  },
  {
    icon: ShieldCheck,
    title: 'Liveness anti-spoofing',
    body: 'Neutral-face calibration and liveness scoring gate every mark. Photos and replay attacks fail loudly and are logged.',
  },
  {
    icon: BarChart3,
    title: 'Live analytics & at-risk alerts',
    body: 'Attendance trends by day, department and course — with at-risk students surfaced before they fall behind.',
  },
  {
    icon: Lock,
    title: 'Privacy-first biometrics',
    body: 'Enrollment runs on-device; only numeric embeddings are stored. Consent, revocation and deletion are built in.',
  },
  {
    icon: Users,
    title: 'Six role-based portals',
    body: 'Super admin, institution admin, HOD, faculty, student and auditor — each with a purpose-built, scoped experience.',
  },
  {
    icon: ScrollText,
    title: 'Tamper-proof audit trail',
    body: 'Every create, correction and deletion is attributed and timestamped. Attendance you can defend in a review board.',
  },
]

function Features() {
  return (
    <Section id="features">
      <SectionHeading
        kicker="Capabilities"
        title="Everything attendance needs — nothing it doesn't"
        description="One platform replaces the register, the spreadsheet and the follow-up chase."
      />
      <div className="mt-14 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
        {FEATURES.map((f, i) => (
          <Reveal key={f.title} delay={i * 0.055}>
            <div className="group relative flex h-full flex-col rounded-xl border border-white/[0.07] bg-[#14161B] p-6 transition-all duration-300 hover:-translate-y-1 hover:border-[#C5A46D]/30 hover:bg-[#16181E] hover:shadow-ink-lg">
              <div className="flex items-start justify-between">
                <span className="flex size-11 items-center justify-center rounded-lg border border-[#C5A46D]/20 bg-[#C5A46D]/[0.08] text-[#E2C189] transition-colors duration-300 group-hover:border-[#C5A46D]/40 group-hover:bg-[#C5A46D]/[0.14]">
                  <f.icon className="size-5" aria-hidden="true" />
                </span>
                <span className="font-display text-sm font-semibold tabular-nums text-[#3A3D45] transition-colors group-hover:text-[#C5A46D]/70">
                  {String(i + 1).padStart(2, '0')}
                </span>
              </div>
              <h3 className="mt-5 font-display text-[17px] font-semibold tracking-tight text-[#EDEBE4]">{f.title}</h3>
              <p className="mt-2.5 flex-1 text-sm leading-relaxed text-[#A6A9B0]">{f.body}</p>
              <span
                aria-hidden="true"
                className="mt-5 h-px w-0 self-start bg-gradient-to-r from-[#C5A46D]/60 to-transparent transition-all duration-500 group-hover:w-full"
              />
            </div>
          </Reveal>
        ))}
      </div>
    </Section>
  )
}

// ── Product showcase (real screenshots) ────────────────────────
function BrowserFrame({ src, alt, label }: { src: string; alt: string; label: string }) {
  return (
    <figure className="group/frame gold-hairline overflow-hidden rounded-xl border border-white/[0.08] bg-[#101114] shadow-ink-lg transition-transform duration-500 hover:-translate-y-1.5">
      <div className="flex items-center gap-2 border-b border-white/[0.06] bg-white/[0.03] px-4 py-2.5">
        <span className="size-2.5 rounded-full bg-[#2A2D34]" aria-hidden="true" />
        <span className="size-2.5 rounded-full bg-[#2A2D34]" aria-hidden="true" />
        <span className="size-2.5 rounded-full bg-[#2A2D34]" aria-hidden="true" />
        <span className="ml-3 flex items-center gap-1.5 font-mono text-[10px] text-[#777B84]">
          <Lock className="size-2.5 text-[#C5A46D]" aria-hidden="true" />
          {label}
        </span>
      </div>
      <Image
        src={src}
        alt={alt}
        width={1600}
        height={1000}
        className="h-auto w-full"
        sizes="(max-width: 1024px) 100vw, 50vw"
      />
    </figure>
  )
}

function Showcase() {
  return (
    <Section id="showcase" className="border-y border-white/[0.06] bg-[#0E0F13]">
      <SectionHeading
        kicker="Product tour"
        title="A control room for attendance"
        description="Real screens from the app — dashboards, registries and the live recognition console."
      />
      <div className="mt-14 space-y-6">
        <Reveal>
          <TiltCard maxDeg={2}>
            <BrowserFrame
              src="/landing/ss-dashboard.png"
              alt="AttendX admin dashboard with attendance KPIs, trend chart, recent marks and recognition events"
              label="app.attendx.ai — Admin dashboard"
            />
          </TiltCard>
        </Reveal>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Reveal delay={0.05}>
            <TiltCard maxDeg={2}>
              <BrowserFrame
                src="/landing/ss-live.png"
                alt="Live attendance view with camera feed and recognition results"
                label="Live Attendance console"
              />
            </TiltCard>
          </Reveal>
          <Reveal delay={0.1}>
            <TiltCard maxDeg={2}>
              <BrowserFrame
                src="/landing/ss-students.png"
                alt="Student registry with search, filters and face enrollment actions"
                label="Student registry"
              />
            </TiltCard>
          </Reveal>
          <Reveal delay={0.15}>
            <TiltCard maxDeg={2}>
              <BrowserFrame
                src="/landing/ss-analytics.png"
                alt="Analytics view with trends, department breakdown and at-risk students"
                label="Analytics"
              />
            </TiltCard>
          </Reveal>
          <Reveal delay={0.2}>
            <TiltCard maxDeg={2}>
              <BrowserFrame
                src="/landing/ss-dashboard-dark.png"
                alt="Dashboard in obsidian dark mode"
                label="Dark mode"
              />
            </TiltCard>
          </Reveal>
        </div>
      </div>
    </Section>
  )
}

// ── Live pipeline console (custom visual — no stock art) ───────
const PIPELINE = ['Detect', 'Quality', 'Embed', 'Match', 'Liveness', 'Mark']

function PipelineConsole() {
  const reduce = useReducedMotion()
  const [active, setActive] = useState(reduce ? PIPELINE.length - 1 : 0)

  useEffect(() => {
    if (reduce) return
    const t = setInterval(() => {
      setActive((a) => (a + 1) % PIPELINE.length)
    }, 1050)
    return () => clearInterval(t)
  }, [reduce])

  const dotPos = reduce ? 100 : (active / (PIPELINE.length - 1)) * 100

  return (
    <div className="grain gold-hairline relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#0C0D10] shadow-ink-lg">
      {/* console title bar */}
      <div className="flex items-center justify-between border-b border-white/[0.06] bg-white/[0.03] px-4 py-2.5">
        <span className="flex items-center gap-2 font-mono text-[10px] text-[#777B84]">
          <span className="size-1.5 rounded-full bg-[#34D399]" aria-hidden="true" />
          recognition-pipeline · rtsp-cam-02
        </span>
        <span className="font-mono text-[9px] uppercase tracking-wider text-[#55585F]">realtime</span>
      </div>

      <div className="p-5 sm:p-6">
        {/* stage track */}
        <div className="relative">
          <div className="absolute left-0 right-0 top-[22px] h-px bg-white/[0.08]" aria-hidden="true" />
          <motion.span
            aria-hidden="true"
            className="absolute top-[22px] h-px bg-gradient-to-r from-[#C5A46D]/70 to-[#C5A46D]/10"
            style={{ left: 0, width: `${dotPos}%` }}
            transition={{ type: 'spring', stiffness: 90, damping: 20 }}
          />
          <motion.span
            aria-hidden="true"
            className="absolute top-[19px] size-1.5 rounded-full bg-[#E7CE9A] shadow-[0_0_12px_2px_rgba(197,164,109,0.55)]"
            animate={{ left: `calc(${dotPos}% - 3px)` }}
            transition={{ type: 'spring', stiffness: 120, damping: 18 }}
          />
          <ol className="relative grid grid-cols-6">
            {PIPELINE.map((s, i) => {
              const done = reduce ? true : i <= active
              return (
                <li key={s} className="flex flex-col items-center gap-2.5">
                  <span
                    className={cn(
                      'z-10 flex size-11 items-center justify-center rounded-full border font-display text-[13px] font-semibold transition-all duration-300',
                      done
                        ? 'border-[#C5A46D]/50 bg-[#C5A46D]/12 text-[#E2C189] shadow-[0_0_18px_-4px_rgba(197,164,109,0.5)]'
                        : 'border-white/[0.08] bg-[#101114] text-[#55585F]'
                    )}
                  >
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span
                    className={cn(
                      'text-center text-[10px] font-medium tracking-wide transition-colors sm:text-[11px]',
                      done ? 'text-[#E2C189]' : 'text-[#55585F]'
                    )}
                  >
                    {s}
                  </span>
                </li>
              )
            })}
          </ol>
        </div>

        {/* telemetry */}
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3.5">
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-medium text-[#A6A9B0]">match confidence</span>
              <span className="font-mono font-semibold text-[#E2C189]">0.912</span>
            </div>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/[0.07]">
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-[#B08D57] to-[#E7CE9A]"
                initial={false}
                animate={{ width: reduce ? '91%' : ['64%', '91%', '78%', '91%'] }}
                transition={{ duration: 3.2, repeat: reduce ? 0 : Infinity, ease: 'easeInOut' }}
              />
            </div>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3.5">
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-medium text-[#A6A9B0]">liveness score</span>
              <span className="font-mono font-semibold text-[#34D399]">0.973</span>
            </div>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/[0.07]">
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-[#2C8A67] to-[#34D399]"
                initial={false}
                animate={{ width: reduce ? '97%' : ['88%', '97%', '93%', '97%'] }}
                transition={{ duration: 3.6, repeat: reduce ? 0 : Infinity, ease: 'easeInOut' }}
              />
            </div>
          </div>
        </div>

        {/* log feed */}
        <div className="mt-4 rounded-lg border border-white/[0.06] bg-black/40 p-3.5 font-mono text-[10px] leading-relaxed text-[#777B84]">
          <p><span className="text-[#55585F]">09:38:11.204</span>  frame 1042 · det <span className="text-[#EDEBE4]">1 face</span> · q 0.93</p>
          <p><span className="text-[#55585F]">09:38:11.318</span>  embed 128-d · match <span className="text-[#E2C189]">STU-0142</span> · cos 0.912</p>
          <p><span className="text-[#55585F]">09:38:11.402</span>  liveness <span className="text-[#34D399]">PASS</span> · marked <span className="text-[#34D399]">PRESENT</span></p>
        </div>
      </div>
    </div>
  )
}

// ── How it works ───────────────────────────────────────────────
const STEPS: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: Users,
    title: 'Enroll faces once',
    body: 'Capture 3–5 samples per student by webcam or photo upload. Quality checks guide the operator; only numeric embeddings are stored.',
  },
  {
    icon: ScanFace,
    title: 'Start a live session',
    body: 'Open the camera, pick a session — detection, quality gating and liveness run on every frame in real time.',
  },
  {
    icon: ShieldCheck,
    title: 'AI verifies & marks',
    body: 'Confident matches are marked present or late automatically. Unknown or low-confidence faces never get guessed — they land in review.',
  },
  {
    icon: FileDown,
    title: 'Review, export & audit',
    body: 'Correct anything manually (fully audited), then export CSV or print-to-PDF reports for exactly the range you need.',
  },
]

function HowItWorks() {
  return (
    <Section id="how-it-works">
      <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-2 lg:gap-16">
        <div>
          <SectionHeading
            align="left"
            kicker="How it works"
            title="From enrollment to audited records in four steps"
            description="The recognition pipeline is deliberately conservative: it never guesses an identity, and it never marks attendance without liveness."
          />
          <ol className="mt-10 space-y-8">
            {STEPS.map((s, i) => (
              <Reveal key={s.title} delay={i * 0.06}>
                <li className="relative flex gap-4 pl-1">
                  {i < STEPS.length - 1 ? (
                    <span
                      aria-hidden="true"
                      className="absolute left-[22px] top-12 h-[calc(100%-1.75rem)] w-px bg-gradient-to-b from-[#C5A46D]/40 to-transparent"
                    />
                  ) : null}
                  <span className="relative flex size-11 shrink-0 items-center justify-center rounded-lg border border-[#C5A46D]/25 bg-[#C5A46D]/[0.07] text-[#E2C189]">
                    <s.icon className="size-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 pb-1">
                    <div className="flex items-baseline gap-2.5">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#C5A46D]">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <h3 className="font-display text-[17px] font-semibold tracking-tight text-[#EDEBE4]">{s.title}</h3>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#A6A9B0]">{s.body}</p>
                  </div>
                </li>
              </Reveal>
            ))}
          </ol>
        </div>

        <Reveal delay={0.12} className="relative">
          <div
            aria-hidden="true"
            className="glow-gold pointer-events-none absolute -inset-12 -z-10"
          />
          <PipelineConsole />
        </Reveal>
      </div>
    </Section>
  )
}

// ── Pricing / membership plans ─────────────────────────────────
interface Plan {
  name: string
  tagline: string
  monthly: number | null // null = custom
  yearly: number | null
  cta: string
  popular?: boolean
  features: string[]
}

const PLANS: Plan[] = [
  {
    name: 'Starter',
    tagline: 'For single-campus classrooms getting started.',
    monthly: 0,
    yearly: 0,
    cta: 'Start free',
    features: [
      'Up to 50 students',
      '1 camera · live sessions',
      'Face recognition + manual marking',
      'Basic dashboard & CSV export',
      'Community support',
    ],
  },
  {
    name: 'Growth',
    tagline: 'For departments and schools running daily.',
    monthly: 1499,
    yearly: 14990,
    cta: 'Choose Growth',
    popular: true,
    features: [
      'Up to 1,000 students',
      '10 cameras · multi-room sessions',
      'Liveness anti-spoofing included',
      'Advanced analytics & at-risk alerts',
      'Print-to-PDF reports & audit trail',
      'Priority email support',
    ],
  },
  {
    name: 'Enterprise',
    tagline: 'For universities and multi-campus groups.',
    monthly: null,
    yearly: null,
    cta: 'Talk to sales',
    features: [
      'Unlimited students & cameras',
      'Multi-campus, multi-tenant setup',
      'SSO & custom integrations',
      'Compliance-grade audit exports',
      'Dedicated success manager + SLA',
    ],
  },
]

function Pricing({ onSignIn }: { onSignIn: () => void }) {
  const [yearly, setYearly] = useState(true)

  return (
    <Section id="pricing" className="border-y border-white/[0.06] bg-[#0E0F13]">
      <SectionHeading
        kicker="Membership plans"
        title="Simple pricing that scales with your institution"
        description="Start free, upgrade when attendance outgrows the register. No per-scan fees, ever."
      />

      {/* billing toggle */}
      <Reveal className="mt-9 flex justify-center">
        <div
          role="tablist"
          aria-label="Billing period"
          className="relative grid grid-cols-2 gap-1 rounded-lg border border-white/[0.08] bg-[#14161B] p-1"
        >
          {(['monthly', 'yearly'] as const).map((p) => {
            const active = (p === 'yearly') === yearly
            return (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setYearly(p === 'yearly')}
                className={cn(
                  'relative rounded-md px-5 py-2 text-sm font-semibold capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C5A46D]/60',
                  active ? 'text-[#14151A]' : 'text-[#A6A9B0] hover:text-[#EDEBE4]'
                )}
              >
                {active ? (
                  <motion.span
                    layoutId="billing-pill"
                    className="absolute inset-0 rounded-md bg-[#C5A46D]"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  />
                ) : null}
                <span className="relative">
                  {p}
                  {p === 'yearly' ? (
                    <span
                      className={cn(
                        'ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold',
                        active ? 'bg-black/15 text-[#14151A]' : 'bg-[#34D399]/12 text-[#34D399]'
                      )}
                    >
                      2 months free
                    </span>
                  ) : null}
                </span>
              </button>
            )
          })}
        </div>
      </Reveal>

      <div className="mt-12 grid grid-cols-1 gap-5 lg:grid-cols-3 lg:gap-6">
        {PLANS.map((plan, i) => {
          const price = yearly ? plan.yearly : plan.monthly
          return (
            <Reveal key={plan.name} delay={i * 0.08}>
              <div
                className={cn(
                  'gold-hairline relative flex h-full flex-col rounded-xl border p-6 transition-all duration-300 sm:p-7',
                  plan.popular
                    ? 'border-[#C5A46D]/45 bg-gradient-to-b from-[#C5A46D]/[0.09] to-[#14161B] shadow-ink-lg lg:-translate-y-2'
                    : 'border-white/[0.08] bg-[#14161B] hover:border-white/[0.16] hover:-translate-y-1 hover:shadow-ink-lg'
                )}
              >
                {plan.popular ? (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#C5A46D] px-3.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#14151A] shadow-[0_8px_24px_-8px_rgba(197,164,109,0.7)]">
                    Most popular
                  </span>
                ) : null}

                <h3 className="font-display text-lg font-semibold tracking-tight text-[#EDEBE4]">{plan.name}</h3>
                <p className="mt-1.5 min-h-10 text-sm text-[#A6A9B0]">{plan.tagline}</p>

                <div className="mt-6 flex items-baseline gap-1.5">
                  {price === null ? (
                    <span className="font-display text-3xl font-semibold tracking-tight text-[#EDEBE4]">Custom</span>
                  ) : (
                    <>
                      <span className="font-display text-4xl font-semibold tabular-nums tracking-tight text-[#EDEBE4]">
                        ₹{price.toLocaleString('en-IN')}
                      </span>
                      <span className="text-sm text-[#777B84]">/{yearly ? 'year' : 'month'}</span>
                    </>
                  )}
                </div>
                {price !== null && price > 0 && yearly ? (
                  <p className="mt-1.5 text-xs text-[#777B84]">
                    ≈ ₹{Math.round(price / 12).toLocaleString('en-IN')} billed monthly
                  </p>
                ) : (
                  <p className="mt-1.5 select-none text-xs text-transparent">.</p>
                )}

                <ul className="mt-7 flex-1 space-y-3.5 border-t border-white/[0.06] pt-6">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2.5 text-sm text-[#D5D3CC]">
                      <span className="mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-full bg-[#C5A46D]/15">
                        <Check className="size-3 text-[#E2C189]" aria-hidden="true" />
                      </span>
                      {f}
                    </li>
                  ))}
                </ul>

                <Button
                  onClick={onSignIn}
                  className={cn(
                    'mt-8 h-11 w-full gap-2 rounded-md font-semibold transition-all hover:-translate-y-px',
                    plan.popular
                      ? 'bg-[#C5A46D] text-[#14151A] shadow-[0_10px_30px_-10px_rgba(197,164,109,0.6)] hover:bg-[#D8BC85]'
                      : 'border border-white/[0.12] bg-white/[0.03] text-[#EDEBE4] hover:border-white/25 hover:bg-white/[0.06]'
                  )}
                >
                  {plan.cta}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </Reveal>
          )
        })}
      </div>

      <Reveal className="mt-9">
        <p className="text-center text-xs text-[#777B84]">
          Prices in INR, indicative for the demo site. Every plan includes the privacy-first biometric design and the full audit trail.
        </p>
      </Reveal>
    </Section>
  )
}

// ── Testimonials ───────────────────────────────────────────────
const TESTIMONIALS = [
  {
    quote: 'Roll-call used to eat twelve minutes of every lecture. Now it simply doesn\u2019t exist — the class starts, and attendance is already done.',
    name: 'Dr. Meera Krishnan',
    role: 'Head of Department, Computer Science',
    initials: 'MK',
  },
  {
    quote: 'The audit trail sold our examination board in one meeting. Every correction is attributable, timestamped and defensible.',
    name: 'Rajesh Iyer',
    role: 'Controller of Examinations',
    initials: 'RI',
  },
  {
    quote: 'Enrollment took one afternoon for six hundred students. Absentee reports are ready before the second period ends.',
    name: 'Fatima Sheikh',
    role: 'Principal, Senior Secondary Wing',
    initials: 'FS',
  },
]

function Testimonials() {
  return (
    <Section>
      <SectionHeading
        kicker="Loved by educators"
        title="Institutions that stopped chasing attendance"
      />
      <div className="mt-14 grid grid-cols-1 gap-5 lg:grid-cols-3 lg:gap-6">
        {TESTIMONIALS.map((t, i) => (
          <Reveal key={t.name} delay={i * 0.08}>
            <figure className="flex h-full flex-col rounded-xl border border-white/[0.07] bg-[#14161B] p-6 transition-all duration-300 hover:-translate-y-1 hover:border-[#C5A46D]/25 hover:shadow-ink-lg">
              <div className="flex gap-1" aria-label="5 out of 5 stars">
                {Array.from({ length: 5 }).map((_, s) => (
                  <svg key={s} viewBox="0 0 20 20" className="size-4 fill-[#C5A46D]" aria-hidden="true">
                    <path d="M10 1.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.5 7.7l5.9-.9L10 1.5z" />
                  </svg>
                ))}
              </div>
              <blockquote className="mt-5 flex-1 text-[15px] leading-relaxed text-[#D5D3CC]">
                &ldquo;{t.quote}&rdquo;
              </blockquote>
              <figcaption className="mt-6 flex items-center gap-3 border-t border-white/[0.06] pt-5">
                <span className="flex size-10 items-center justify-center rounded-full border border-[#C5A46D]/25 bg-[#C5A46D]/10 font-display text-xs font-bold text-[#E2C189]">
                  {t.initials}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-[#EDEBE4]">{t.name}</div>
                  <div className="truncate text-xs text-[#777B84]">{t.role}</div>
                </div>
              </figcaption>
            </figure>
          </Reveal>
        ))}
      </div>
    </Section>
  )
}

// ── FAQ ────────────────────────────────────────────────────────
const FAQS = [
  {
    q: 'How accurate is the face recognition?',
    a: 'AttendX uses 128-dimension FaceNet embeddings with a configurable cosine-similarity threshold (75% by default). Marks below the threshold are never guessed — they are recorded as unknown and routed to review, so the attendance register only contains confident, explainable decisions.',
  },
  {
    q: 'What happens with biometric data and privacy?',
    a: 'Enrollment and matching run entirely in your browser. The server stores only numeric 128-d embeddings — never raw face photos. Profile thumbnails are optional, snapshots can be disabled, and students have consent, revocation and deletion paths. Your biometric data stays in your institution.',
  },
  {
    q: 'Can someone trick it with a photo or a video?',
    a: 'Every attendance mark is gated by liveness verification: a neutral-face calibration window, frame-to-frame motion analysis and quality scoring. A static photo fails the check, the mark is refused, and the attempt is logged as a recognition event for audit.',
  },
  {
    q: 'What hardware do we need to buy?',
    a: 'Nothing special. Any laptop webcam, phone camera or IP/RTSP camera plus a modern browser is enough — the AI runs locally in the browser via WebGL. Institutions with existing CCTV can register cameras alongside live sessions.',
  },
  {
    q: 'How do reports and exports work?',
    a: 'Filter by date range, department, status or method, then download a CSV (up to 10,000 rows) or open a print-ready view and save it as PDF. Every export reflects the exact filters you set, and every manual correction is attributed in the audit log.',
  },
  {
    q: 'Who can see and change attendance records?',
    a: 'Access is role-based end to end. Students see only their own attendance; faculty manage their classes; HODs and admins see institution-wide data; auditors get read-only compliance access. Manual edits require staff roles and are always audited.',
  },
]

function Faq({ onSignIn }: { onSignIn: () => void }) {
  return (
    <Section id="faq" className="border-t border-white/[0.06] bg-[#0E0F13]">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <div>
          <SectionHeading
            align="left"
            kicker="FAQ"
            title="Questions institutions ask us first"
            description="Privacy, accuracy and honesty of the AI pipeline — answered straight."
          />
          <Reveal delay={0.1} className="mt-8">
            <div className="rounded-xl border border-white/[0.08] bg-[#14161B] p-5">
              <p className="text-sm font-semibold text-[#EDEBE4]">Still unsure?</p>
              <p className="mt-1 text-sm leading-relaxed text-[#A6A9B0]">
                Open the live demo — real data, no signup — and try every screen yourself.
              </p>
              <button
                onClick={onSignIn}
                className="mt-4 flex items-center gap-1.5 text-sm font-semibold text-[#E2C189] transition-colors hover:text-[#E7CE9A]"
              >
                Jump to sign in
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          </Reveal>
        </div>

        <Reveal delay={0.15}>
          <Accordion type="single" collapsible className="w-full">
            {FAQS.map((f, i) => (
              <AccordionItem
                key={f.q}
                value={`faq-${i}`}
                className="border-white/[0.07]"
              >
                <AccordionTrigger className="gap-4 py-5 text-left font-display text-[15px] font-semibold tracking-tight text-[#EDEBE4] hover:no-underline [&[data-state=open]>svg]:text-[#C5A46D] [&>svg]:text-[#777B84]">
                  <span className="mr-1 font-mono text-xs font-bold text-[#C5A46D]/70">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  {f.q}
                </AccordionTrigger>
                <AccordionContent className="pb-5 pl-8 text-sm leading-relaxed text-[#A6A9B0]">
                  {f.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </Reveal>
      </div>
    </Section>
  )
}

// ── Final CTA ──────────────────────────────────────────────────
function FinalCta({ onSignIn }: { onSignIn: () => void }) {
  return (
    <Section className="pb-20 sm:pb-24">
      <Reveal>
        <div className="grain gold-hairline relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#101114] px-6 py-16 text-center shadow-ink-lg sm:px-12 lg:py-20">
          <div
            aria-hidden="true"
            className="glow-gold pointer-events-none absolute inset-0"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-grid-dark opacity-60 [mask-image:radial-gradient(ellipse_50%_60%_at_50%_50%,black_20%,transparent_75%)]"
          />
          <div className="relative">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#C5A46D]/25 bg-[#C5A46D]/[0.07] px-3.5 py-1.5 text-xs font-medium text-[#E2C189]">
              <ScanFace className="size-3.5" aria-hidden="true" />
              Live demo — real data, no signup
            </p>
            <h2 className="mx-auto mt-6 max-w-2xl font-display text-3xl font-semibold tracking-tight text-[#EDEBE4] sm:text-4xl lg:text-[2.9rem] lg:leading-[1.12]">
              Your next lecture could run itself.
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-[#A6A9B0]">
              Sign in with the demo credentials below and watch attendance mark itself — enrollment,
              live recognition, analytics and the full audit trail.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Button
                onClick={onSignIn}
                className="group h-12 gap-2 rounded-md bg-[#C5A46D] px-7 text-[15px] font-semibold text-[#14151A] shadow-[0_1px_0_rgba(255,255,255,0.3)_inset,0_12px_34px_-10px_rgba(197,164,109,0.7)] transition-all hover:-translate-y-px hover:bg-[#D8BC85]"
              >
                Open the live demo
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </Button>
            </div>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-2.5 font-mono text-[11px]">
              {[
                { role: 'Admin', cred: 'admin / Admin@123' },
                { role: 'Faculty', cred: 'teacher / Teacher@123' },
              ].map((c) => (
                <span
                  key={c.role}
                  className="flex items-center gap-2 rounded-md border border-white/[0.08] bg-black/30 px-3 py-1.5"
                >
                  <span className="font-sans text-[10px] font-semibold uppercase tracking-wider text-[#777B84]">{c.role}</span>
                  <span className="text-[#E2C189]">{c.cred}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </Reveal>
    </Section>
  )
}

// ── Footer ─────────────────────────────────────────────────────
function LandingFooter({ onSignIn }: { onSignIn: () => void }) {
  const year = new Date().getFullYear()
  const linkCls =
    'text-sm text-[#A6A9B0] transition-colors hover:text-[#E2C189] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C5A46D]/60 rounded'
  return (
    <footer className="border-t border-white/[0.06] bg-[#0C0D10]">
      <div className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-10 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div className="col-span-2 lg:col-span-1">
            <BrandLockup />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-[#777B84]">
              AI-powered attendance for institutions — real-time recognition, liveness
              verification and a tamper-proof audit trail.
            </p>
            <p className="mt-5 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-[#55585F]">
              <span className="relative flex size-1.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#C5A46D] opacity-60" />
                <span className="relative inline-flex size-1.5 rounded-full bg-[#C5A46D]" />
              </span>
              All systems operational
            </p>
          </div>

          <nav aria-label="Product links">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#777B84]">Product</h3>
            <ul className="mt-4 space-y-2.5">
              <li><a href="#features" className={linkCls}>Features</a></li>
              <li><a href="#showcase" className={linkCls}>Product tour</a></li>
              <li><a href="#how-it-works" className={linkCls}>How it works</a></li>
              <li><a href="#pricing" className={linkCls}>Plans &amp; pricing</a></li>
            </ul>
          </nav>

          <nav aria-label="Portal links">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#777B84]">Portals</h3>
            <ul className="mt-4 space-y-2.5">
              <li><button onClick={onSignIn} className={linkCls}>Admin sign-in</button></li>
              <li><button onClick={onSignIn} className={linkCls}>Faculty &amp; student sign-in</button></li>
            </ul>
          </nav>

          <nav aria-label="Resource links">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#777B84]">Resources</h3>
            <ul className="mt-4 space-y-2.5">
              <li><a href="#faq" className={linkCls}>FAQ</a></li>
              <li><a href="#how-it-works" className={linkCls}>Recognition pipeline</a></li>
              <li>
                <a
                  href="/downloads/AttendX-GitHub.zip"
                  download
                  className={`${linkCls} inline-flex items-center gap-1.5`}
                >
                  <svg aria-hidden="true" className="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" x2="12" y1="15" y2="3" />
                  </svg>
                  Download source (.zip)
                </a>
              </li>
              <li><span className="text-sm text-[#55585F]">MIT licensed source</span></li>
            </ul>
          </nav>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-white/[0.06] pt-7 sm:flex-row">
          <p className="text-xs text-[#55585F]">
            © {year} AttendX — Smart Attendance Platform. Demo build; institutions shown are illustrative.
          </p>
          <p className="flex items-center gap-1.5 text-xs text-[#55585F]">
            <span className="inline-block size-1.5 rounded-full bg-[#C5A46D]" aria-hidden="true" />
            v2.0 · Built with Next.js &amp; FaceNet
          </p>
        </div>
      </div>
    </footer>
  )
}

// ── Landing view ───────────────────────────────────────────────
export function LandingView({ onSignIn }: { onSignIn: () => void }) {
  const user = useAuthStore((s) => s.user)

  // If a stale session restored while the landing was open, jump to the app.
  useEffect(() => {
    if (user) onSignIn()
  }, [user, onSignIn])

  return (
    <div className="grain relative flex min-h-screen flex-col overflow-x-clip bg-[#0C0D10] text-[#EDEBE4]">
      <LandingNavbar onSignIn={onSignIn} />
      <main className="flex-1">
        <Hero onSignIn={onSignIn} />
        <TrustStrip />
        <Features />
        <Showcase />
        <HowItWorks />
        <Pricing onSignIn={onSignIn} />
        <Testimonials />
        <Faq onSignIn={onSignIn} />
        <FinalCta onSignIn={onSignIn} />
      </main>
      <LandingFooter onSignIn={onSignIn} />
    </div>
  )
}
