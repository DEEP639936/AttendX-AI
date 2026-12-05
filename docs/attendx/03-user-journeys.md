# AttendX AI — Phase 0: User Journeys

## Roles → portals

| Role | Portal | Core surfaces |
| --- | --- | --- |
| SUPER_ADMIN | Admin | Institutions onboarding, global settings, all tenants (support view) |
| INSTITUTION_ADMIN | Admin | Institution config, academic tree, users, cameras, analytics, audit |
| HOD | Admin | Department dashboards, review queue, disputes, department analytics |
| FACULTY | Faculty | Today's timetable, live sessions, roster, corrections, reports |
| STUDENT | Student | My attendance %, subject-wise, timetable, disputes, notifications |
| AUDITOR | Admin (read-only) | Read-only dashboards, exports, audit trail |

## Journey 1 — Institution onboarding (Super Admin)
Create institution → campuses → departments → programs → academic year →
invite Institution Admin → admin configures divisions, courses, classrooms,
cameras, attendance policy (thresholds, late cutoff, review rules).

## Journey 2 — Faculty runs a class (the golden path)
1. Login (Faculty portal) → dashboard shows today's timetable + camera status.
2. Opens the scheduled class → session auto-created `SCHEDULED` → `OPEN`.
3. Live attendance: webcam/mock camera processes faces; each verified student
   flips to PRESENT in real time (WebSocket); low-confidence goes to review;
   unknowns logged, never matched.
4. Reviews review-queue items (accept/reject with reason) → `PROCESSING`.
5. Marks manual exceptions (absent/excused, reason required) → closes session.
6. Exports the roster; audit trail records every change.

## Journey 3 — Student checks & disputes
Login (Student portal) → sees attendance %, subject-wise breakdown, shortage
warnings (< policy threshold, default 75%) → opens a disputed record → submits
correction request with reason → HOD approves/rejects → status + notification.

## Journey 4 — Admin analytics
Overview KPIs → department/course/semester comparisons → shortage list →
trends (day/week/month) → camera uptime + AI processing stats → export CSV/Excel/PDF.

## Journey 5 — Assistant & knowledge base
- Ask "Which students are below 75%?" → LLM calls the **safe analytics tool**
  (never raw SQL) → grounded answer with numbers from the DB.
- Admin uploads "Attendance Policy.pdf" → chunked/embedded → everyone (scoped)
  can ask policy questions → answer cites the document; if not found, says so.

## Journey 6 — Privacy lifecycle
Student declines biometric consent → marked EXEMPT → faculty uses manual
attendance; student revokes consent → templates deleted (cascade), event
audited; retention job purges expired snapshots per policy.
