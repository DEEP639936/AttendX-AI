'use client'

// ═══════════════════════════════════════════════════════════════
// AttendX AI — AI Assistant view
// RAG-powered chat over live attendance data (with NLP intent
// badges, source chips and grounded-extractive fallback hint) +
// capability panel + ML at-risk student list.
// ═══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  BrainCircuit,
  Database,
  Network,
  RefreshCw,
  Send,
  Sparkles,
  TriangleAlert,
  UserCheck,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { toast } from 'sonner'

import { ApiError, apiGet, apiPost } from '@/lib/api-client'
import { pct } from '@/lib/format'
import { cn } from '@/lib/utils'
import { EmptyState, ErrorState, PageHeader } from '@/components/attendx/shared'
import { StudentAvatar } from './common'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'

// ── API contracts (assistant + ML risk endpoints) ──────────────
interface AssistantSource {
  title: string
  score: number | null
}

interface AssistantNlp {
  intent: string
  confidence: number
  department: string | null
  status: string | null
  studentQuery: string | null
  fromDate: string | null
  toDate: string | null
}

interface AssistantChatResponse {
  answer: string
  provider: string
  llmFallback: boolean
  sources: AssistantSource[]
  nlp: AssistantNlp
}

interface AssistantCapabilities {
  nlp: Record<string, unknown>
  rag: Record<string, unknown>
  llm: { provider: string; fallback: string }
  ml: { riskModel: string; note: string }
}

type RiskBand = 'HIGH' | 'MEDIUM' | 'LOW'

interface RiskStudent {
  studentId: string
  studentCode: string
  fullName: string
  department: string
  year: number
  riskProbability: number
  riskBand: RiskBand
  features: Record<string, number>
  daysObserved: number
}

interface RiskScoresResponse {
  model: { type: string; features: string[]; trainedOn: string; samples: number; library: string }
  windowDays: number
  flaggedCount: number
  students: RiskStudent[]
}

// ── Chat model & constants ─────────────────────────────────────
interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  llmFallback?: boolean
  sources?: AssistantSource[]
  nlp?: AssistantNlp
}

const HISTORY_WINDOW = 8
const INPUT_MAX_HEIGHT = 132

const SUGGESTED_QUESTIONS = [
  'What is the attendance rate today?',
  'Which students are at risk?',
  'Attendance by department',
  'How does face recognition work?',
  'Any unknown faces recently?',
]

// Color map — destructive / amber / outline variants only.
const RISK_BADGE: Record<RiskBand, { label: string; variant: 'destructive' | 'secondary' | 'outline'; className?: string }> = {
  HIGH: { label: 'High', variant: 'destructive' },
  MEDIUM: {
    label: 'Medium',
    variant: 'secondary',
    className:
      'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300',
  },
  LOW: { label: 'Low', variant: 'outline', className: 'text-muted-foreground' },
}

let msgSeq = 0
function nextMessageId(): string {
  msgSeq += 1
  return `assistant-msg-${msgSeq}`
}

/** Flattens a capability object of unknown shape into a compact 'key: value · key: value' summary. */
function summarizeCapability(obj: Record<string, unknown> | undefined): string {
  if (!obj) return '—'
  const parts: string[] = []
  for (const [key, value] of Object.entries(obj)) {
    if (value === null || value === undefined) continue
    if (Array.isArray(value)) {
      if (value.length > 0 && value.every((v) => typeof v !== 'object')) parts.push(`${key}: ${value.join(', ')}`)
      continue
    }
    if (typeof value === 'object') continue
    parts.push(`${key}: ${String(value)}`)
  }
  return parts.length > 0 ? parts.join(' · ') : '—'
}

// ── Assistant answer meta (fallback hint + sources + NLP) ──────
function AssistantMeta({ message }: { message: ChatMessage }) {
  return (
    <div className="mt-2 space-y-1.5">
      {message.llmFallback ? (
        <div>
          <Badge
            variant="outline"
            className="border-amber-200 bg-amber-50 text-[10px] font-normal text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300"
          >
            grounded extractive answer
          </Badge>
        </div>
      ) : null}

      {message.sources && message.sources.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Sources</span>
          {message.sources.map((source, i) => (
            <Badge key={`${source.title}-${i}`} variant="outline" className="text-[10px] font-normal">
              {source.title}
              {source.score !== null ? ` · ${pct(source.score, 0)}` : ''}
            </Badge>
          ))}
        </div>
      ) : null}

      {message.nlp ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="secondary" className="text-[10px]">
            {message.nlp.intent}
          </Badge>
          <span className="text-[10px] text-muted-foreground">intent · confidence {pct(message.nlp.confidence, 0)}</span>
        </div>
      ) : null}
    </div>
  )
}

// ── Capability definition row ──────────────────────────────────
function CapabilityRow({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: LucideIcon
  label: string
  value: string
  hint?: string
}) {
  return (
    <div className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#C5A46D]/10 text-[#8C6F3F] dark:text-[#E2C189]">
        <Icon className="size-4" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
        <dd className="mt-0.5 break-words text-sm font-medium">{value}</dd>
        {hint ? <p className="mt-0.5 break-words text-xs text-muted-foreground">{hint}</p> : null}
      </div>
    </div>
  )
}

// ── View ───────────────────────────────────────────────────────
export function AssistantView() {
  // Chat state
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [chatError, setChatError] = useState<string | null>(null)
  const [lastFailedMessage, setLastFailedMessage] = useState<string | null>(null)

  // Side panels state (capabilities + ML risk scores)
  const [capabilities, setCapabilities] = useState<AssistantCapabilities | null>(null)
  const [capsLoading, setCapsLoading] = useState(true)
  const [capsError, setCapsError] = useState<string | null>(null)
  const [risk, setRisk] = useState<RiskScoresResponse | null>(null)
  const [riskLoading, setRiskLoading] = useState(true)
  const [riskError, setRiskError] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)

  const listRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)

  const loadPanels = useCallback(async () => {
    setCapsLoading(true)
    setCapsError(null)
    setRiskLoading(true)
    setRiskError(null)
    const caps = apiGet<AssistantCapabilities>('/api/v1/assistant/capabilities')
      .then((data) => setCapabilities(data))
      .catch((err: unknown) =>
        setCapsError(err instanceof ApiError ? err.message : 'Failed to load assistant capabilities')
      )
      .finally(() => setCapsLoading(false))
    const scores = apiGet<RiskScoresResponse>('/api/v1/ml/risk-scores')
      .then((data) => setRisk(data))
      .catch((err: unknown) => setRiskError(err instanceof ApiError ? err.message : 'Failed to load risk scores'))
      .finally(() => setRiskLoading(false))
    await Promise.all([caps, scores])
  }, [])

  useEffect(() => {
    void loadPanels()
  }, [loadPanels, reloadTick])

  const topRiskStudents = useMemo(
    () => [...(risk?.students ?? [])].sort((a, b) => b.riskProbability - a.riskProbability).slice(0, 5),
    [risk]
  )

  // Keep the conversation pinned to the latest message (instant, no animation).
  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, sending])

  // Auto-resize the composer textarea up to a small cap.
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, INPUT_MAX_HEIGHT)}px`
  }, [draft])

  const send = useCallback(
    async (raw?: string) => {
      const text = (raw ?? draft).trim()
      if (!text || sending) return

      // Follow-ups: send the last few turns so the assistant keeps context.
      const history = messages.slice(-HISTORY_WINDOW).map((m) => ({ role: m.role, content: m.content }))

      if (raw === undefined) setDraft('')
      setMessages((prev) => [...prev, { id: nextMessageId(), role: 'user', content: text }])
      setSending(true)
      setChatError(null)
      setLastFailedMessage(null)
      try {
        const data = await apiPost<AssistantChatResponse>('/api/v1/assistant/chat', { message: text, history })
        setMessages((prev) => [
          ...prev,
          {
            id: nextMessageId(),
            role: 'assistant',
            content: data.answer,
            llmFallback: data.llmFallback,
            sources: data.sources,
            nlp: data.nlp,
          },
        ])
      } catch (err) {
        const message = err instanceof ApiError ? err.message : 'The assistant could not answer right now — please try again.'
        setChatError(message)
        setLastFailedMessage(text)
        toast.error('Assistant request failed', { description: message })
      } finally {
        setSending(false)
        inputRef.current?.focus()
      }
    },
    [draft, messages, sending]
  )

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void send()
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Assistant"
        description="Ask questions in plain language — answers are retrieved from live attendance data, classified by an NLP intent engine and backed by an ML risk model."
      >
        <Button
          variant="outline"
          className="min-h-11"
          onClick={() => setReloadTick((t) => t + 1)}
          disabled={capsLoading || riskLoading}
        >
          <RefreshCw className="size-4" aria-hidden="true" /> Refresh
        </Button>
      </PageHeader>

      {/* Info first on mobile, chat first (2fr) + info (1fr) on lg+ */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* ── Chat ─────────────────────────────────────────────── */}
        <Card className="order-2 rounded-xl border bg-card shadow-sm lg:order-1 lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="size-4 text-[#B08D57] dark:text-[#E2C189]" aria-hidden="true" />
              Ask AttendX AI
            </CardTitle>
            <CardDescription>Grounded Q&amp;A over live attendance data — follow-up questions supported</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {/* Message log */}
            <div
              ref={listRef}
              role="log"
              aria-live="polite"
              aria-label="Conversation with the AI assistant"
              className="flex max-h-[420px] flex-col gap-4 overflow-y-auto rounded-lg bg-muted/40 p-4 [scrollbar-width:thin] lg:max-h-[520px]"
            >
              {messages.length === 0 && !sending ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-2 py-10 text-center">
                  <div className="flex size-11 items-center justify-center rounded-full bg-[#C5A46D]/15">
                    <Sparkles className="size-5 text-[#8C6F3F] dark:text-[#E2C189]" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-medium">Ask anything about attendance</p>
                  <p className="max-w-sm text-xs text-muted-foreground">
                    Attendance rates, department trends, at-risk students, camera and recognition activity — answered
                    from live records, never invented.
                  </p>
                </div>
              ) : (
                messages.map((m) =>
                  m.role === 'user' ? (
                    <div key={m.id} className="flex justify-end">
                      <div className="max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3.5 py-2.5 text-sm text-primary-foreground shadow-sm sm:max-w-[75%]">
                        <p className="whitespace-pre-wrap break-words">{m.content}</p>
                      </div>
                    </div>
                  ) : (
                    <div key={m.id} className="flex items-start gap-2.5">
                      <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#C5A46D]/15">
                        <Sparkles className="size-4 text-[#8C6F3F] dark:text-[#E2C189]" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 max-w-[85%] rounded-2xl rounded-bl-md border bg-card px-3.5 py-2.5 text-sm shadow-sm sm:max-w-[75%]">
                        <p className="whitespace-pre-wrap break-words leading-relaxed">{m.content}</p>
                        <AssistantMeta message={m} />
                      </div>
                    </div>
                  )
                )
              )}

              {/* Thinking indicator (dots animate only when motion is allowed) */}
              {sending ? (
                <div
                  className="flex items-start gap-2.5"
                  role="status"
                  aria-label="The assistant is thinking"
                >
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#C5A46D]/15">
                    <Sparkles className="size-4 text-[#8C6F3F] dark:text-[#E2C189]" aria-hidden="true" />
                  </div>
                  <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-md border bg-card px-3.5 py-3 shadow-sm">
                    <span
                      className="size-1.5 rounded-full bg-[#B08D57] motion-safe:animate-bounce"
                      style={{ animationDelay: '-0.3s' }}
                      aria-hidden="true"
                    />
                    <span
                      className="size-1.5 rounded-full bg-[#B08D57] motion-safe:animate-bounce"
                      style={{ animationDelay: '-0.15s' }}
                      aria-hidden="true"
                    />
                    <span className="size-1.5 rounded-full bg-[#B08D57] motion-safe:animate-bounce" aria-hidden="true" />
                    <span className="sr-only">Assistant is thinking…</span>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Inline error with retry */}
            {chatError ? (
              <ErrorState
                message={chatError}
                onRetry={lastFailedMessage ? () => void send(lastFailedMessage) : undefined}
              />
            ) : null}

            {/* Suggested questions */}
            <div role="group" aria-label="Suggested questions" className="flex flex-wrap gap-2">
              {SUGGESTED_QUESTIONS.map((q) => (
                <Button
                  key={q}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 rounded-full text-xs"
                  disabled={sending}
                  onClick={() => void send(q)}
                >
                  {q}
                </Button>
              ))}
            </div>

            {/* Composer */}
            <div>
              <label htmlFor="assistant-input" className="sr-only">
                Ask the AI assistant
              </label>
              <div className="flex items-end gap-2">
                <Textarea
                  id="assistant-input"
                  ref={inputRef}
                  value={draft}
                  rows={1}
                  placeholder="e.g. Which students were absent most this week?"
                  aria-label="Your question"
                  disabled={sending}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={handleKeyDown}
                  className="max-h-[132px] min-h-11 flex-1 resize-none"
                />
                <Button
                  type="button"
                  className="size-11 shrink-0"
                  disabled={sending || draft.trim().length === 0}
                  onClick={() => void send()}
                  aria-label="Send message"
                >
                  <Send className="size-4" aria-hidden="true" />
                </Button>
              </div>
              <p className="mt-2 text-[10px] text-muted-foreground">
                Enter to send · Shift+Enter for a new line · Answers are grounded in live attendance data
              </p>
            </div>
          </CardContent>
        </Card>

        {/* ── Info column (top on mobile / right on desktop) ───── */}
        <div className="order-1 space-y-4 lg:order-2 lg:col-span-1">
          {/* Capabilities */}
          <Card className="rounded-xl border bg-card shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="size-4 text-[#B08D57] dark:text-[#E2C189]" aria-hidden="true" />
                Capabilities
              </CardTitle>
              <CardDescription>What powers the assistant right now</CardDescription>
            </CardHeader>
            <CardContent>
              {capsLoading ? (
                <div className="space-y-4">
                  {Array.from({ length: 4 }, (_, i) => (
                    <div key={i} className="flex items-start gap-3">
                      <Skeleton className="size-8 rounded-lg" />
                      <div className="flex-1 space-y-1.5">
                        <Skeleton className="h-3 w-20" />
                        <Skeleton className="h-4 w-full" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : capsError ? (
                <ErrorState message={capsError} onRetry={() => setReloadTick((t) => t + 1)} />
              ) : (
                <dl className="divide-y">
                  <CapabilityRow icon={BrainCircuit} label="NLP engine" value={summarizeCapability(capabilities?.nlp)} />
                  <CapabilityRow icon={Database} label="RAG retriever" value={summarizeCapability(capabilities?.rag)} />
                  <CapabilityRow
                    icon={Sparkles}
                    label="LLM provider"
                    value={capabilities?.llm.provider ?? '—'}
                    hint={capabilities ? `fallback: ${capabilities.llm.fallback}` : undefined}
                  />
                  <CapabilityRow
                    icon={Network}
                    label="Risk model"
                    value={capabilities?.ml.riskModel ?? '—'}
                    hint={capabilities?.ml.note}
                  />
                </dl>
              )}
            </CardContent>
          </Card>

          {/* At-risk students (ML) */}
          <Card className="rounded-xl border bg-card shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TriangleAlert className="size-4 text-rose-500" aria-hidden="true" />
                At-risk students (ML)
              </CardTitle>
              <CardDescription>
                {risk ? `${risk.model.type} · ${risk.windowDays}-day observation window` : 'Predicted absence risk'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {riskLoading ? (
                <div className="space-y-4">
                  {Array.from({ length: 4 }, (_, i) => (
                    <Skeleton key={i} className="h-12 w-full" />
                  ))}
                </div>
              ) : riskError ? (
                <ErrorState message={riskError} onRetry={() => setReloadTick((t) => t + 1)} />
              ) : (
                <>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">
                      Top {topRiskStudents.length} by risk probability
                    </p>
                    <Badge variant={(risk?.flaggedCount ?? 0) > 0 ? 'destructive' : 'outline'} className="tabular-nums">
                      {risk?.flaggedCount ?? 0} flagged
                    </Badge>
                  </div>
                  {topRiskStudents.length === 0 ? (
                    <EmptyState
                      icon={UserCheck}
                      title="No students currently flagged"
                      description="The risk model found no concerning attendance patterns in the current window."
                    />
                  ) : (
                    <ul className="max-h-72 space-y-4 overflow-y-auto pr-1 [scrollbar-width:thin]">
                      {topRiskStudents.map((s) => {
                        const badge = RISK_BADGE[s.riskBand]
                        return (
                          <li key={s.studentId} className="flex items-center gap-3">
                            <StudentAvatar fullName={s.fullName} />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-baseline justify-between gap-2">
                                <p className="truncate text-sm font-medium">{s.fullName}</p>
                                <span className="font-mono text-xs text-rose-600 dark:text-rose-400">
                                  {pct(s.riskProbability, 1)}
                                </span>
                              </div>
                              <div className="mt-1 flex items-center justify-between gap-2">
                                <p className="truncate text-xs text-muted-foreground">
                                  {s.department} · {s.studentCode} · Year {s.year}
                                </p>
                                <Badge variant={badge.variant} className={cn('shrink-0 text-[10px]', badge.className)}>
                                  {badge.label}
                                </Badge>
                              </div>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
