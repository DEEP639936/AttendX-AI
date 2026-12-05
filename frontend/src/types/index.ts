// ═══════════════════════════════════════════════════════════════
// AttendX AI — Shared API & Domain Types (single source of truth)
// Every API route and frontend module MUST use these types.
// ═══════════════════════════════════════════════════════════════

// ── API envelope ───────────────────────────────────────────────
export interface ApiError {
  code: string
  message: string
  details?: unknown
}
export interface ApiSuccess<T> {
  success: true
  data: T
}
export interface ApiFailure {
  success: false
  error: ApiError
}
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure

// ── Auth ───────────────────────────────────────────────────────
// Platform roles. Legacy values (ADMIN / TEACHER) are migrated by
// src/lib/bootstrap.ts at startup.
export type Role =
  | 'SUPER_ADMIN'
  | 'INSTITUTION_ADMIN'
  | 'HOD'
  | 'FACULTY'
  | 'STUDENT'
  | 'AUDITOR'

/** Roles that may sign in through the ADMIN portal. */
export const ADMIN_PORTAL_ROLES: Role[] = ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'HOD', 'AUDITOR']
/** Roles that may sign in through the USER portal (faculty + student self-service). */
export const USER_PORTAL_ROLES: Role[] = ['FACULTY', 'STUDENT']
/** Staff members (institution employees, excluding auditors). */
export const STAFF_ROLES: Role[] = ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'HOD', 'FACULTY']
/** Roles allowed to perform write (POST/PATCH/DELETE) operations on admin-gated routes. */
export const ADMIN_WRITE_ROLES: Role[] = ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'HOD']

export interface AuthUser {
  id: string
  username: string
  email: string
  name: string
  role: Role
  lastLoginAt: string | null
}
export interface LoginRequest {
  username: string // username or email
  password: string
  portal?: 'ADMIN' | 'USER' // separate admin / user sign-in portals
}
export interface LoginResponse {
  token: string
  user: AuthUser
  expiresAt: string
}

// ── Students ───────────────────────────────────────────────────
export type StudentStatus = 'ACTIVE' | 'INACTIVE'
export interface Student {
  id: string
  studentId: string
  fullName: string
  email: string | null
  phone: string | null
  department: string
  course: string
  year: number
  division: string | null
  rollNumber: string | null
  profileImage: string | null
  status: StudentStatus
  notes: string | null
  faceEnrolled: boolean // computed: has active embeddings
  embeddingCount: number // computed
  createdAt: string
  updatedAt: string
}
export interface StudentListQuery {
  search?: string
  department?: string
  course?: string
  year?: number
  status?: StudentStatus
  faceEnrolled?: boolean
  page?: number // 1-based
  pageSize?: number // default 10
}
export interface Paginated<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}
export interface StudentCreateRequest {
  studentId: string
  fullName: string
  email?: string
  phone?: string
  department: string
  course: string
  year: number
  division?: string
  rollNumber?: string
  profileImage?: string
  notes?: string
}
export type StudentUpdateRequest = Partial<StudentCreateRequest> & {
  status?: StudentStatus
}

// ── Face enrollment ────────────────────────────────────────────
export interface FaceSampleInput {
  embedding: number[] // 128-d descriptor
  qualityScore: number // 0..1
  source?: 'WEBCAM_CAPTURE' | 'IMAGE_UPLOAD'
  snapshot?: string // small data-URL thumbnail (optional)
}
export interface FaceEnrollRequest {
  samples: FaceSampleInput[]
  replace?: boolean // default true: deactivate previous embeddings
}
export interface FaceEnrollResponse {
  enrolled: number
  activeEmbeddings: number
  studentId: string
}
export interface EmbeddingInfo {
  // NEVER includes raw embedding vectors
  id: string
  modelName: string
  modelVersion: string
  dimension: number
  qualityScore: number
  source: string
  isActive: boolean
  createdAt: string
}

// ── Attendance ─────────────────────────────────────────────────
export type AttendanceStatus = 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED'
export type AttendanceMethod = 'FACE_RECOGNITION' | 'MANUAL'
export interface Attendance {
  id: string
  studentId: string // FK → students.id
  student: {
    id: string
    studentId: string
    fullName: string
    department: string
    course: string
    year: number
    division: string | null
    profileImage: string | null
  } | null
  sessionId: string | null
  date: string
  timestamp: string
  status: AttendanceStatus
  method: AttendanceMethod
  similarity: number | null
  confidence: number | null
  threshold: number | null
  cameraId: string | null
  verificationStatus: 'VERIFIED' | 'MANUAL_CORRECTED'
  modifiedByName: string | null
  note: string | null
  createdAt: string
}
export interface AttendanceListQuery {
  from?: string // YYYY-MM-DD
  to?: string
  studentId?: string
  department?: string
  status?: AttendanceStatus
  method?: AttendanceMethod
  search?: string
  page?: number
  pageSize?: number
}
export interface ManualAttendanceRequest {
  studentId: string // students.id (DB id, not STU code)
  date: string // YYYY-MM-DD
  status: AttendanceStatus
  note: string
}

// ── Sessions ───────────────────────────────────────────────────
export interface AttendanceSession {
  id: string
  name: string
  date: string
  status: 'ACTIVE' | 'CLOSED'
  cameraId: string | null
  startedAt: string
  endedAt: string | null
  attendanceCount?: number
}
export interface SessionCreateRequest {
  name: string
  cameraId?: string
  date?: string
}

// ── Recognition ────────────────────────────────────────────────
export type RecognitionOutcome =
  | 'RECOGNIZED'
  | 'UNKNOWN'
  | 'LIVENESS_FAILED'
  | 'DUPLICATE_BLOCKED'
  | 'NO_FACE'
  | 'INVALID_QUALITY'
  | 'ERROR'
export interface FaceObservation {
  embedding: number[]
  qualityScore: number
  livenessScore?: number // 0..1 (client-computed motion heuristic)
  snapshot?: string
}
export interface RecognitionRequest {
  faces: FaceObservation[]
  cameraId?: string
  sessionId?: string
}
export interface RecognitionFaceResult {
  index: number
  outcome: RecognitionOutcome
  student: {
    id: string
    studentId: string
    fullName: string
    department: string
    course: string
    year: number
    profileImage: string | null
  } | null
  similarity: number | null // cosine similarity 0..1
  faceMatchScore: number | null // similarity*100 for display
  threshold: number
  livenessStatus: 'PASSED' | 'FAILED' | 'DISABLED'
  livenessScore: number | null
  qualityScore?: number | null
  attendanceAction:
    | 'RECORDED'
    | 'ALREADY_MARKED'
    | 'NOT_RECORDED'
    | 'BLOCKED_LIVENESS'
    | 'BLOCKED_UNKNOWN'
  message: string
}
export interface RecognitionResponse {
  results: RecognitionFaceResult[]
  faceCount: number
  processedAt: string
  latencyMs: number
}
export interface RecognitionEventItem {
  id: string
  studentId: string | null
  studentName: string | null
  outcome: RecognitionOutcome
  faceMatchScore: number | null
  livenessStatus: string | null
  faceCount: number
  createdAt: string
}

// ── Cameras ────────────────────────────────────────────────────
export interface Camera {
  id: string
  name: string
  source: string // NEVER includes credentials for RTSP in responses
  type: 'WEBCAM' | 'RTSP' | 'VIDEO'
  status: 'OFFLINE' | 'CONFIGURED' | 'ERROR'
  location: string | null
  description: string | null
  resolution: string | null
  fps: number | null
  isActive: boolean
  lastActiveAt: string | null
  createdAt: string
}
export interface CameraCreateRequest {
  name: string
  source: string
  type: Camera['type']
  location?: string
  description?: string
  resolution?: string
  fps?: number
}

// ── Analytics ──────────────────────────────────────────────────
export interface DashboardStats {
  totalStudents: number
  presentToday: number
  absentToday: number
  attendanceRateToday: number // 0..100
  recognitionEvents24h: number
  unknownDetections24h: number
  activeCameras: number
  systemHealth: 'HEALTHY' | 'DEGRADED' | 'ERROR'
  databaseOk: boolean
  aiModel: { name: string; version: string; dimension: number; loaded: boolean }
}
export interface AttendanceTrendPoint {
  date: string
  present: number
  absent: number
  rate: number
}
export interface DepartmentStat {
  department: string
  total: number
  present: number
  rate: number
}
export interface StudentAttendanceStat {
  studentId: string
  studentCode: string
  fullName: string
  department: string
  presentDays: number
  totalDays: number
  rate: number
}
export interface AnalyticsOverview {
  trend: AttendanceTrendPoint[] // last 14 days
  departmentStats: DepartmentStat[]
  topAttendees: StudentAttendanceStat[]
  lowAttendance: StudentAttendanceStat[]
  hourly: { hour: number; count: number }[] // recognition volume by hour (today)
}

// ── Audit ──────────────────────────────────────────────────────
export interface AuditLogItem {
  id: string
  actorName: string
  actorRole: string | null
  action: string
  resource: string
  resourceId: string | null
  detail: string | null
  createdAt: string
}

// ── Settings ───────────────────────────────────────────────────
export interface SystemSettings {
  recognitionThreshold: number // cosine 0.5..0.95
  livenessEnabled: boolean
  livenessMinScore: number // 0..1
  attendanceCooldownSeconds: number
  frameProcessIntervalMs: number
  attendanceCutoffTime: string // HH:mm → LATE after this
  demoMode: boolean
}

// ── System ─────────────────────────────────────────────────────
export interface SystemHealth {
  status: 'HEALTHY' | 'DEGRADED' | 'ERROR'
  backend: { ok: boolean; uptimeSeconds: number }
  database: { ok: boolean; latencyMs: number }
  aiModel: { ok: boolean; name: string; version: string; dimension: number }
  version: string
  time: string
}
