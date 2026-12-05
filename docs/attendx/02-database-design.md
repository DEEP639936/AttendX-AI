# AttendX AI — Phase 0: Database Design (v2 ERD)

Engine: Prisma + SQLite in this environment; **portable to MySQL 8 / D1** —
only primitive types + string JSON, FKs, unique constraints, indexes, tenant
scoping on every institution-owned row.

## Entity map (v2 additions marked ★)

```
Institution (tenant root) ★
 ├── Campus ★                      (multiple per institution)
 ├── Department ★                  (campus optional, HOD link)
 ├── Program ★                     (department, level, duration)
 ├── AcademicYear ★                (is-current flag)
 ├── Division ★                    (program+year+semester section, e.g. "A")
 ├── Classroom ★                   (campus, capacity)
 ├── Camera ─────────────── Classroom ★      CameraHealthEvent ★
 ├── Course (department, code) ── FacultyAssignment ★ ── TimetableEntry ★
 │        └── CourseEnrollment ★ (student↔course↔year, unique)
 ├── CalendarEvent ★ (holidays/exams/events)
 ├── User (institutionId ★, role: SUPER_ADMIN|INSTITUTION_ADMIN|HOD|FACULTY|STUDENT|AUDITOR)
 │     ├── FacultyProfile ★ (userId, employeeNo, designation, department)
 │     └── Notification ★ / NotificationPreference ★
 ├── Student (institutionId ★, enrollmentNo ★, programId ★, divisionId ★,
 │     │      semester ★, userId ★→portal login, biometricConsent ★)
 │     ├── FaceEmbedding (128-d template, model version, consent-linked)
 │     └── Attendance (daily record: unique studentId+date — legacy daily view)
 ├── AttendanceSession (institutionId ★, courseId ★, divisionId ★, facultyId ★,
 │     │      timetableEntryId ★, status: SCHEDULED→OPEN→PROCESSING→
 │     │      REVIEW_REQUIRED→CLOSED, stats, policy/model version)
 │     ├── AttendanceRecord ★ (unique sessionId+studentId, status:
 │     │      PRESENT|LATE|ABSENT|EXCUSED|PENDING_REVIEW|DISPUTED,
 │     │      method, evidence JSON, markedBy, reason)
 │     ├── RecognitionEvent (pipeline audit: outcome, scores, thresholds)
 │     └── ReviewCase ★ (reason: LOW_CONFIDENCE|LIVENESS_FAILED|AMBIGUOUS_MATCH,
 │            status OPEN/ACCEPTED/REJECTED/ESCALATED, assignee, resolution)
 ├── AttendanceDispute ★ (student→record, status, decision + decider)
 ├── Document ★ / RagChunk ★ (RAG knowledge base, embedding JSON, citations)
 └── AuditLog (institutionId ★, prev/new state, reason, actor)
SystemSetting (global key/value; per-institution overrides in JSON settings)
```

## Key integrity rules

1. **Duplicate attendance prevention** — `AttendanceRecord @@unique([sessionId, studentId])`
   (DB backstop) + engine-level dedup (cooldown + status check) + legacy daily
   `Attendance @@unique([studentId, date])` retained.
2. **Tenant isolation** — every institution-owned table carries `institutionId`;
   all repository queries filter by the actor's institution; FKs prevent cross-tenant links.
3. **Biometric hygiene** — `FaceEmbedding` is the only biometric store (templates,
   not images); deleting a student cascades templates; consent fields + revocation
   timestamps on `Student`; snapshots are optional, small, and stripped from list APIs.
4. **Session lifecycle** — status transitions validated in the service layer
   (`SCHEDULED→OPEN→PROCESSING→REVIEW_REQUIRED→CLOSED`), each transition audited.
5. **Timetable conflicts** — service-level check: same classroom OR same faculty
   OR same division overlapping on (dayOfWeek, start–end) within effective dates.
6. **Soft+hard delete policy** — students hard-delete with cascade (existing
   verified behavior); audit logs always survive with actor metadata.

## Indexing plan

- Every `institutionId` FK indexed; `departmentId`, `divisionId`, `courseId` indexed.
- `AttendanceRecord(sessionId, studentId)` unique + `studentId` index (history scans).
- `RecognitionEvent(createdAt, outcome)` for feeds; `TimetableEntry(dayOfWeek)` for today's schedule.
- `RagChunk(documentId, chunkIndex)`; cosine scan is in-process (≤50k chunks), Qdrant adapter behind an interface for scale-out.
- Full-text-ish search uses indexed `LIKE` prefixes on names/codes (SQLite) — MySQL migration swaps to FULLTEXT.
