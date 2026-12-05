# AttendX AI — Phase 0: Development Plan (phases, scope, acceptance)

Working agreement per phase: objectives → files → implement → decisions →
run/verify → fix → document → honest limitations. A phase is "done" only when
lint+types are clean, the dev server renders, and the golden paths are verified
in a real browser.

| Phase | Scope | Acceptance criteria |
| --- | --- | --- |
| **P0 — Plan** (done) | Audit, architecture decision, ERD, journeys, threat model, plan | Docs complete + reviewed |
| **P1 — Foundation** (this) | Rebrand → AttendX AI; schema v2 (all entities + role migration); midnight-navy design tokens; logo/favicon | App fully working as before, new role names active, new tables live, brand applied everywhere, lint+types clean, browser smoke test |
| P2 — Auth & RBAC | 6 roles, 3 portals (Admin/Faculty/Student), tenant guard middleware, user management UI | Portal↔role matrix tested; cross-tenant access denied; all routes gated |
| P3 — Institution & people | Institutions/campuses/departments/programs/divisions CRUD + students v2 + faculty profiles + bulk import/export | Full academic tree editable; CSV import verified; tenant scoping verified |
| P4 — Timetable & sessions | Courses, timetable builder + conflict detection, calendar/holidays, session lifecycle SCHEDULED→CLOSED, manual attendance, corrections | Conflict detection tested; lifecycle transitions enforced+audited |
| P5 — Cameras | Registry v2 (classroom mapping), mock camera adapter, health monitor + events, diagnostics | Mock adapter streams verified end-to-end; health events recorded |
| P6 — Vision core | Tracking, calibration, enrollment v2 (consent flow), eval harness with labeled set | Multi-face tracked across frames; eval report with honest metrics |
| P7 — Attendance engine | Temporal evidence (N/M frames), review queue workflow, policy config, model versioning | No single-frame marks; low-confidence → review; queue accept/reject audited |
| P8 — Realtime & notifications | WebSocket gateway (mini-service), live dashboards, notification center + preferences | Live session updates seen in 2 browsers; notifications delivered+read |
| P9 — Student portal & analytics | Student portal v2, disputes, shortage warnings, reports CSV/Excel/PDF | Student sees own data only; exports verified correct |
| P10 — Assistant & RAG | LLMAdapter + safe tools, RAG upload→chunk→embed→retrieve→cite, permissions | Assistant answers from real DB data (no SQL); "not found" honesty; citations |
| P11 — Hardening | API integration tests, Playwright E2E, a11y pass, structured logging, perf | Test suite green; axe-core no criticals; logs PII-free |
| P12 — Ship | Docker/compose, CI docs, deployment guide, PDF handbook, final report | Clean clone → boot verified; docs complete |

## Definition of Done (global)
1. Feature code + typed API contract updated.
2. Zod validation + role/tenant guard on every new route.
3. Audit log for every sensitive action.
4. Loading/empty/error states in UI.
5. Lint + typecheck clean; dev.log clean.
6. Browser-verified golden path (desktop + mobile).
7. Worklog + phase docs updated; limitations listed honestly.
