'use client'

// ═══════════════════════════════════════════════════════════════
// AttendX AI — Students management view
// List + filters + pagination, add/edit dialog, details dialog
// (overview / face embeddings / attendance history), face
// enrollment, activate/deactivate, permanent delete (ADMIN).
// ═══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Eye,
  MoreHorizontal,
  Pencil,
  Plus,
  ScanFace,
  Search,
  ShieldOff,
  Trash2,
  UserCheck,
  UserRoundCheck,
  UserRoundX,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import type { Attendance, EmbeddingInfo, Paginated, Student, StudentStatus } from '@/types'
import { ADMIN_WRITE_ROLES, STAFF_ROLES } from '@/types'
import { ApiError, apiDelete, apiGet, apiPost, apiPut } from '@/lib/api-client'
import { formatDate, formatDateTime, formatTime, pct, timeAgo } from '@/lib/format'
import { useAuthStore } from '@/store/auth-store'
import { EmptyState, ErrorState, PageHeader, TableSkeleton } from '@/components/attendx/shared'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { FaceEnrollmentDialog } from './face-enrollment-dialog'
import { AttendanceStatusBadge, PRIMARY_BTN, MethodBadge, PaginationBar, StudentAvatar } from './common'

// ── Local API shapes ───────────────────────────────────────────
interface StudentDetailResponse {
  student: Student
  embeddings: EmbeddingInfo[]
  attendance: Attendance[]
}

const ALL = '__all__'
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function mergeDepartments(prev: string[], incoming: string[]): string[] {
  const set = new Set(prev)
  for (const d of incoming) {
    const v = d.trim()
    if (v) set.add(v)
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b))
}

// ═══════════════════════════════════════════════════════════════
// StudentsView
// ═══════════════════════════════════════════════════════════════
export function StudentsView() {
  const role = useAuthStore((s) => s.user?.role)
  const isAdmin = !!role && ADMIN_WRITE_ROLES.includes(role)
  const canManage = !!role && STAFF_ROLES.includes(role)

  const [filters, setFilters] = useState<{
    search: string
    department: string
    status: StudentStatus | ''
    faceEnrolled: '' | 'true' | 'false'
    page: number
    pageSize: number
  }>({ search: '', department: '', status: '', faceEnrolled: '', page: 1, pageSize: 10 })
  const [searchInput, setSearchInput] = useState('')

  const [list, setList] = useState<Paginated<Student> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [mutatingId, setMutatingId] = useState<string | null>(null)

  const [departments, setDepartments] = useState<string[]>([])

  // Dialogs
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Student | null>(null)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [detailsId, setDetailsId] = useState<string | null>(null)
  const [detailsRefresh, setDetailsRefresh] = useState(0)
  const [enrollStudent, setEnrollStudent] = useState<Student | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Debounced search (300ms)
  useEffect(() => {
    const t = window.setTimeout(() => {
      setFilters((prev) => (prev.search === searchInput ? prev : { ...prev, search: searchInput, page: 1 }))
    }, 300)
    return () => window.clearTimeout(t)
  }, [searchInput])

  const buildQuery = useCallback(
    (overrides?: { page?: number; pageSize?: number }) => {
      const f = { ...filters, ...overrides }
      const params = new URLSearchParams()
      if (f.search.trim()) params.set('search', f.search.trim())
      if (f.department) params.set('department', f.department)
      if (f.status) params.set('status', f.status)
      if (f.faceEnrolled) params.set('faceEnrolled', f.faceEnrolled)
      params.set('page', String(f.page))
      params.set('pageSize', String(f.pageSize))
      return params
    },
    [filters]
  )

  const loadList = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await apiGet<Paginated<Student>>(`/api/v1/students?${buildQuery().toString()}`)
      if (data.total > 0 && data.totalPages > 0 && data.page > data.totalPages) {
        setFilters((prev) => ({ ...prev, page: data.totalPages }))
        return
      }
      setList(data)
      setDepartments((prev) => mergeDepartments(prev, data.items.map((s) => s.department)))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load students')
    } finally {
      setLoading(false)
    }
  }, [buildQuery])

  useEffect(() => {
    void loadList()
  }, [loadList])

  // Department options — cheap distinct lookup (no full roster download)
  useEffect(() => {
    let cancelled = false
    apiGet<string[]>('/api/v1/students?distinct=department')
      .then((list) => {
        if (!cancelled) setDepartments((prev) => mergeDepartments(prev, list))
      })
      .catch(() => undefined) // non-fatal — options still grow from list responses
    return () => {
      cancelled = true
    }
  }, [])

  // ── Actions ────────────────────────────────────────────────────
  const toggleStatus = async (student: Student) => {
    const nextStatus: StudentStatus = student.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
    setMutatingId(student.id)
    try {
      await apiPut<Student>(`/api/v1/students/${student.id}`, { status: nextStatus })
      toast.success(
        nextStatus === 'ACTIVE'
          ? `${student.fullName} activated`
          : `${student.fullName} deactivated — face matching disabled`
      )
      void loadList()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to update the student')
    } finally {
      setMutatingId(null)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await apiDelete(`/api/v1/students/${deleteTarget.id}`)
      toast.success(`${deleteTarget.fullName} permanently deleted`, {
        description: 'Their face data and attendance records were removed.',
      })
      setDeleteTarget(null)
      void loadList()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to delete the student')
    } finally {
      setDeleting(false)
    }
  }

  const openDetails = (student: Student) => {
    setDetailsId(student.id)
    setDetailsOpen(true)
  }

  const total = list?.total ?? 0
  const hasActiveFilters =
    filters.search !== '' || filters.department !== '' || filters.status !== '' || filters.faceEnrolled !== ''

  return (
    <div className="space-y-6">
      <PageHeader
        title="Students"
        description="Manage student records, face enrollment and status. Biometric data never leaves your browser — only 128-d embeddings are stored."
      >
        {canManage && (
          <Button
            className={cn('min-h-11', PRIMARY_BTN)}
            onClick={() => {
              setEditing(null)
              setFormOpen(true)
            }}
          >
            <Plus className="size-4" /> Add Student
          </Button>
        )}
      </PageHeader>

      {/* ── Toolbar ─────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search name, ID or roll…"
            className="pl-9"
            aria-label="Search students"
          />
        </div>
        <Select
          value={filters.department || ALL}
          onValueChange={(v) => setFilters((p) => ({ ...p, department: v === ALL ? '' : v, page: 1 }))}
        >
          <SelectTrigger className="h-11 w-full sm:w-44" aria-label="Filter by department">
            <SelectValue placeholder="All departments" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All departments</SelectItem>
            {departments.map((d) => (
              <SelectItem key={d} value={d}>
                {d}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={filters.status || ALL}
          onValueChange={(v) => setFilters((p) => ({ ...p, status: v === ALL ? '' : (v as StudentStatus), page: 1 }))}
        >
          <SelectTrigger className="h-11 w-full sm:w-36" aria-label="Filter by status">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All statuses</SelectItem>
            <SelectItem value="ACTIVE">Active</SelectItem>
            <SelectItem value="INACTIVE">Inactive</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={filters.faceEnrolled || ALL}
          onValueChange={(v) =>
            setFilters((p) => ({ ...p, faceEnrolled: v === ALL ? '' : (v as 'true' | 'false'), page: 1 }))
          }
        >
          <SelectTrigger className="h-11 w-full sm:w-44" aria-label="Filter by face enrollment">
            <SelectValue placeholder="Face: all" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Face: all</SelectItem>
            <SelectItem value="true">Enrolled</SelectItem>
            <SelectItem value="false">Not enrolled</SelectItem>
          </SelectContent>
        </Select>
        <div className="ml-auto flex items-center gap-2">
          <Select
            value={String(filters.pageSize)}
            onValueChange={(v) => setFilters((p) => ({ ...p, pageSize: Number(v), page: 1 }))}
          >
            <SelectTrigger className="h-11 w-[110px]" aria-label="Rows per page">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[10, 25, 50].map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n} / page
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* ── Inline refresh error (stale data still visible) ─────── */}
      {error && list && (
        <Alert variant="destructive">
          <ShieldOff className="size-4" />
          <AlertDescription className="flex items-center justify-between gap-2">
            <span>{error}</span>
            <Button variant="outline" size="sm" onClick={() => void loadList()}>
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* ── Table ───────────────────────────────────────────────── */}
      {loading && !list ? (
        <TableSkeleton rows={6} cols={7} />
      ) : error && !list ? (
        <ErrorState message={error} onRetry={() => void loadList()} />
      ) : !list || total === 0 ? (
        <EmptyState
          icon={Users}
          title={hasActiveFilters ? 'No students match your filters' : 'No students yet'}
          description={
            hasActiveFilters
              ? 'Try clearing the search or choosing different filters.'
              : 'Add your first student, then enroll their face to enable recognition attendance.'
          }
          action={
            canManage ? (
              <Button
                className={PRIMARY_BTN}
                onClick={() => {
                  setEditing(null)
                  setFormOpen(true)
                }}
              >
                <Plus className="size-4" /> Add Student
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="rounded-xl border bg-card shadow-sm">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Student</TableHead>
                  <TableHead>ID</TableHead>
                  <TableHead>Department / Course</TableHead>
                  <TableHead>Roll</TableHead>
                  <TableHead>Face</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.items.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <StudentAvatar fullName={s.fullName} profileImage={s.profileImage} />
                        <div className="min-w-0">
                          <p className="truncate font-medium">{s.fullName}</p>
                          <p className="truncate text-xs text-muted-foreground">{s.email ?? '—'}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="font-mono text-[11px]">
                        {s.studentId}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <p className="font-medium">{s.department}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {s.course} · Year {s.year}
                        {s.division ? ` · Div ${s.division}` : ''}
                      </p>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{s.rollNumber ?? '—'}</TableCell>
                    <TableCell>
                      {s.faceEnrolled ? (
                        <Badge
                          variant="outline"
                          className="border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300"
                        >
                          <ScanFace className="size-3" /> Enrolled ({s.embeddingCount})
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-muted-foreground">
                          Not enrolled
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      {s.status === 'ACTIVE' ? (
                        <Badge
                          variant="outline"
                          className="border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300"
                        >
                          Active
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-muted-foreground">
                          Inactive
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-11 sm:size-9"
                            disabled={mutatingId === s.id}
                            aria-label={`Actions for ${s.fullName}`}
                          >
                            <MoreHorizontal className="size-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          <DropdownMenuItem onSelect={() => openDetails(s)}>
                            <Eye className="size-4" /> View details
                          </DropdownMenuItem>
                          {canManage && (
                            <DropdownMenuItem
                              onSelect={() => {
                                setEditing(s)
                                setFormOpen(true)
                              }}
                            >
                              <Pencil className="size-4" /> Edit
                            </DropdownMenuItem>
                          )}
                          {canManage && (
                            <DropdownMenuItem
                              onSelect={() => {
                                setEnrollStudent(s)
                              }}
                            >
                              <ScanFace className="size-4" />
                              {s.faceEnrolled ? 'Re-enroll face' : 'Enroll face'}
                            </DropdownMenuItem>
                          )}
                          {canManage && (
                            <DropdownMenuItem
                              disabled={mutatingId === s.id}
                              onSelect={() => void toggleStatus(s)}
                            >
                              {s.status === 'ACTIVE' ? (
                                <>
                                  <UserRoundX className="size-4" /> Deactivate
                                </>
                              ) : (
                                <>
                                  <UserRoundCheck className="size-4" /> Activate
                                </>
                              )}
                            </DropdownMenuItem>
                          )}
                          {isAdmin && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-rose-600 focus:text-rose-600 dark:text-rose-400"
                                onSelect={() => setDeleteTarget(s)}
                              >
                                <Trash2 className="size-4" /> Delete
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Separator />
          <div className="p-4">
            <PaginationBar
              page={list.page}
              totalPages={list.totalPages}
              total={list.total}
              pageSize={list.pageSize}
              onPageChange={(p) => setFilters((prev) => ({ ...prev, page: p }))}
            />
          </div>
        </div>
      )}

      {/* ── Add / edit dialog ───────────────────────────────────── */}
      <StudentFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editing={editing}
        onSaved={() => void loadList()}
      />

      {/* ── Details dialog (key remounts internal state per student) */}
      <StudentDetailsDialog
        key={detailsId ?? 'none'}
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
        studentId={detailsId}
        refreshKey={detailsRefresh}
        onEdit={(s) => {
          setDetailsOpen(false)
          setEditing(s)
          setFormOpen(true)
        }}
        onEnrollFace={(s) => {
          setDetailsOpen(false)
          setEnrollStudent(s)
        }}
      />

      {/* ── Face enrollment ─────────────────────────────────────── */}
      <FaceEnrollmentDialog
        student={enrollStudent}
        open={enrollStudent !== null}
        onOpenChange={(open) => {
          if (!open) setEnrollStudent(null)
        }}
        onEnrolled={() => {
          void loadList()
          setDetailsRefresh((k) => k + 1)
        }}
      />

      {/* ── Delete confirmation ─────────────────────────────────── */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleteTarget?.fullName}?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the student along with all of their face embeddings and
              attendance records. The student will no longer be recognized by cameras. This action
              cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 text-white hover:bg-rose-700"
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault()
                void confirmDelete()
              }}
            >
              {deleting ? 'Deleting…' : 'Delete student'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════
// Add / Edit student form dialog
// ═══════════════════════════════════════════════════════════════
interface StudentFormValues {
  studentId: string
  fullName: string
  email: string
  phone: string
  department: string
  course: string
  year: string
  division: string
  rollNumber: string
  notes: string
}

const EMPTY_FORM: StudentFormValues = {
  studentId: '',
  fullName: '',
  email: '',
  phone: '',
  department: '',
  course: '',
  year: '',
  division: '',
  rollNumber: '',
  notes: '',
}

function StudentFormDialog({
  open,
  onOpenChange,
  editing,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editing: Student | null
  onSaved: () => void
}) {
  const [values, setValues] = useState<StudentFormValues>(EMPTY_FORM)
  const [errors, setErrors] = useState<Partial<Record<keyof StudentFormValues, string>>>({})
  const [submitError, setSubmitError] = useState<{ code: string; message: string } | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return
    setErrors({})
    setSubmitError(null)
    if (editing) {
      setValues({
        studentId: editing.studentId,
        fullName: editing.fullName,
        email: editing.email ?? '',
        phone: editing.phone ?? '',
        department: editing.department,
        course: editing.course,
        year: String(editing.year),
        division: editing.division ?? '',
        rollNumber: editing.rollNumber ?? '',
        notes: editing.notes ?? '',
      })
    } else {
      setValues(EMPTY_FORM)
    }
  }, [open, editing])

  const set = (key: keyof StudentFormValues, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }))
    setErrors((prev) => ({ ...prev, [key]: undefined }))
  }

  const validate = (): boolean => {
    const errs: Partial<Record<keyof StudentFormValues, string>> = {}
    if (!values.studentId.trim()) errs.studentId = 'Student ID is required'
    if (!values.fullName.trim()) errs.fullName = 'Full name is required'
    if (!values.department.trim()) errs.department = 'Department is required'
    if (!values.course.trim()) errs.course = 'Course is required'
    if (!values.year) errs.year = 'Year is required'
    if (values.email.trim() && !EMAIL_RE.test(values.email.trim())) errs.email = 'Enter a valid email address'
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  const handleSubmit = async () => {
    if (!validate() || submitting) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      const payload = {
        fullName: values.fullName.trim(),
        email: values.email.trim() || undefined,
        phone: values.phone.trim() || undefined,
        department: values.department.trim(),
        course: values.course.trim(),
        year: Number(values.year),
        division: values.division.trim() || undefined,
        rollNumber: values.rollNumber.trim() || undefined,
        notes: values.notes.trim() || undefined,
      }
      if (editing) {
        await apiPut<Student>(`/api/v1/students/${editing.id}`, payload)
        toast.success(`Student ${values.studentId} updated`)
      } else {
        await apiPost<Student>('/api/v1/students', { ...payload, studentId: values.studentId.trim() })
        toast.success(`Student ${values.studentId.trim()} created`)
      }
      onSaved()
      onOpenChange(false)
    } catch (err) {
      if (err instanceof ApiError) {
        setSubmitError({ code: err.code, message: err.message })
      } else {
        setSubmitError({ code: 'UNKNOWN', message: 'Something went wrong — please try again' })
      }
    } finally {
      setSubmitting(false)
    }
  }

  const field = (key: keyof StudentFormValues, label: string, node: ReactNode) => (
    <div className="space-y-1.5">
      <Label htmlFor={`student-${key}`}>
        {label}
        {['studentId', 'fullName', 'department', 'course', 'year'].includes(key) && (
          <span className="ml-0.5 text-rose-500">*</span>
        )}
      </Label>
      {node}
      {errors[key] && <p className="text-xs text-rose-600 dark:text-rose-400">{errors[key]}</p>}
    </div>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{editing ? `Edit ${editing.fullName}` : 'Add student'}</DialogTitle>
          <DialogDescription>
            {editing
              ? 'Update the student record. Student ID cannot be changed.'
              : 'Create a new student record. You can enroll their face right after.'}
          </DialogDescription>
        </DialogHeader>

        {submitError && (
          <Alert variant="destructive">
            <ShieldOff className="size-4" />
            <AlertDescription>
              <p>{submitError.message}</p>
              <p className="mt-0.5 font-mono text-[11px] opacity-80">{submitError.code}</p>
            </AlertDescription>
          </Alert>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {field(
            'studentId',
            'Student ID',
            <Input
              id="student-studentId"
              value={values.studentId}
              onChange={(e) => set('studentId', e.target.value)}
              placeholder="e.g. STU101"
              disabled={editing !== null}
              className="font-mono"
            />
          )}
          {field(
            'fullName',
            'Full name',
            <Input
              id="student-fullName"
              value={values.fullName}
              onChange={(e) => set('fullName', e.target.value)}
              placeholder="e.g. Priya Patel"
            />
          )}
          {field(
            'email',
            'Email',
            <Input
              id="student-email"
              type="email"
              value={values.email}
              onChange={(e) => set('email', e.target.value)}
              placeholder="student@college.edu"
            />
          )}
          {field(
            'phone',
            'Phone',
            <Input
              id="student-phone"
              value={values.phone}
              onChange={(e) => set('phone', e.target.value)}
              placeholder="+91 98765 43210"
            />
          )}
          {field(
            'department',
            'Department',
            <Input
              id="student-department"
              value={values.department}
              onChange={(e) => set('department', e.target.value)}
              placeholder="e.g. CSE"
            />
          )}
          {field(
            'course',
            'Course',
            <Input
              id="student-course"
              value={values.course}
              onChange={(e) => set('course', e.target.value)}
              placeholder="e.g. B.Tech CSE"
            />
          )}
          {field(
            'year',
            'Year',
            <Select value={values.year} onValueChange={(v) => set('year', v)}>
              <SelectTrigger id="student-year" className="w-full" aria-label="Year">
                <SelectValue placeholder="Select year" />
              </SelectTrigger>
              <SelectContent>
                {[1, 2, 3, 4, 5, 6].map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    Year {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {field(
            'division',
            'Division',
            <Input
              id="student-division"
              value={values.division}
              onChange={(e) => set('division', e.target.value)}
              placeholder="e.g. A"
            />
          )}
          {field(
            'rollNumber',
            'Roll number',
            <Input
              id="student-rollNumber"
              value={values.rollNumber}
              onChange={(e) => set('rollNumber', e.target.value)}
              placeholder="e.g. CSE-3-042"
            />
          )}
          {field(
            'notes',
            'Notes',
            <Textarea
              id="student-notes"
              value={values.notes}
              onChange={(e) => set('notes', e.target.value)}
              placeholder="Anything worth remembering…"
              rows={2}
            />
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting} className="min-h-11">
            Cancel
          </Button>
          <Button onClick={() => void handleSubmit()} disabled={submitting} className={cn('min-h-11', PRIMARY_BTN)}>
            {submitting ? 'Saving…' : editing ? 'Save changes' : 'Create student'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ═══════════════════════════════════════════════════════════════
// Student details dialog (Overview / Face Embeddings / History)
// ═══════════════════════════════════════════════════════════════
function StudentDetailsDialog({
  open,
  onOpenChange,
  studentId,
  refreshKey,
  onEdit,
  onEnrollFace,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  studentId: string | null
  refreshKey: number
  onEdit: (student: Student) => void
  onEnrollFace: (student: Student) => void
}) {
  const [tab, setTab] = useState('overview')
  const [detail, setDetail] = useState<StudentDetailResponse | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [detailRetry, setDetailRetry] = useState(0)

  const [histPage, setHistPage] = useState(1)
  const [hist, setHist] = useState<Paginated<Attendance> | null>(null)
  const [histLoading, setHistLoading] = useState(false)
  const [histError, setHistError] = useState<string | null>(null)
  const [histRetry, setHistRetry] = useState(0)

  // Detail loader (re-runs when the dialog opens, after face enrollment or on retry)
  const loadDetail = useCallback(async () => {
    if (!studentId) return
    setDetailLoading(true)
    setDetailError(null)
    try {
      setDetail(await apiGet<StudentDetailResponse>(`/api/v1/students/${studentId}`))
    } catch (err) {
      setDetailError(err instanceof ApiError ? err.message : 'Failed to load student details')
    } finally {
      setDetailLoading(false)
    }
  }, [studentId])

  useEffect(() => {
    if (open && studentId) void loadDetail()
  }, [open, studentId, refreshKey, detailRetry, loadDetail])

  // Attendance history loader (lazy — only when the tab is active)
  const loadHistory = useCallback(async () => {
    if (!studentId) return
    setHistLoading(true)
    setHistError(null)
    try {
      setHist(
        await apiGet<Paginated<Attendance>>(
          `/api/v1/students/${studentId}/attendance?page=${histPage}&pageSize=20`
        )
      )
    } catch (err) {
      setHistError(err instanceof ApiError ? err.message : 'Failed to load attendance history')
    } finally {
      setHistLoading(false)
    }
  }, [studentId, histPage])

  useEffect(() => {
    if (open && studentId && tab === 'attendance') void loadHistory()
  }, [open, studentId, tab, histRetry, loadHistory])

  const s = detail?.student ?? null

  const infoRow = (label: string, value: ReactNode) => (
    <div className="space-y-0.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="text-sm font-medium">{value ?? '—'}</div>
    </div>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        {detailLoading && !detail ? (
          <div className="flex items-center justify-center py-16">
            <p className="text-sm text-muted-foreground">Loading student…</p>
          </div>
        ) : detailError && !detail ? (
          <ErrorState message={detailError} onRetry={() => setDetailRetry((r) => r + 1)} />
        ) : s ? (
          <>
            <DialogHeader>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <StudentAvatar fullName={s.fullName} profileImage={s.profileImage} className="size-14" />
                <div className="min-w-0 flex-1">
                  <DialogTitle className="truncate">{s.fullName}</DialogTitle>
                  <DialogDescription className="flex flex-wrap items-center gap-1.5 pt-1">
                    <Badge variant="outline" className="font-mono text-[11px]">
                      {s.studentId}
                    </Badge>
                    {s.status === 'ACTIVE' ? (
                      <Badge
                        variant="outline"
                        className="border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300"
                      >
                        Active
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-muted-foreground">
                        Inactive
                      </Badge>
                    )}
                    <Badge variant="secondary">{s.department}</Badge>
                    <Badge variant="outline">{s.course}</Badge>
                    <Badge variant="outline">Year {s.year}</Badge>
                    {s.division && <Badge variant="outline">Div {s.division}</Badge>}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <Tabs value={tab} onValueChange={setTab}>
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="face">
                  Face Embeddings
                  {detail && detail.embeddings.filter((e) => e.isActive).length > 0 && (
                    <Badge variant="secondary" className="ml-1.5 px-1.5 text-[10px]">
                      {detail.embeddings.filter((e) => e.isActive).length}
                    </Badge>
                  )}
                </TabsTrigger>
                <TabsTrigger value="attendance">Attendance</TabsTrigger>
              </TabsList>

              {/* ── Overview ───────────────────────────────────── */}
              <TabsContent value="overview" className="pt-4">
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  {infoRow('Email', s.email)}
                  {infoRow('Phone', s.phone)}
                  {infoRow('Roll number', s.rollNumber)}
                  {infoRow('Department', s.department)}
                  {infoRow('Course', s.course)}
                  {infoRow('Year', `Year ${s.year}`)}
                  {infoRow('Division', s.division)}
                  {infoRow('Face enrolled', s.faceEnrolled ? `Yes (${s.embeddingCount} active)` : 'No')}
                  {infoRow('Status', s.status)}
                  {infoRow('Created', formatDate(s.createdAt))}
                  {infoRow('Last updated', timeAgo(s.updatedAt))}
                  {infoRow('Student since', formatDateTime(s.createdAt))}
                </div>
                {s.notes && (
                  <>
                    <Separator className="my-4" />
                    <div>
                      <p className="mb-1 text-xs text-muted-foreground">Notes</p>
                      <p className="text-sm">{s.notes}</p>
                    </div>
                  </>
                )}
                <Separator className="my-4" />
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="outline" className="min-h-11" onClick={() => onEdit(s)}>
                    <Pencil className="size-4" /> Edit student
                  </Button>
                  <Button className={cn('min-h-11', PRIMARY_BTN)} onClick={() => onEnrollFace(s)}>
                    <ScanFace className="size-4" />
                    {s.faceEnrolled ? 'Re-enroll face' : 'Enroll face'}
                  </Button>
                </div>
              </TabsContent>

              {/* ── Face embeddings ────────────────────────────── */}
              <TabsContent value="face" className="pt-4">
                {detail && detail.embeddings.length === 0 ? (
                  <EmptyState
                    icon={ScanFace}
                    title="No face samples enrolled"
                    description="Enroll 3–5 webcam captures or photos so this student can be recognized automatically."
                    action={
                      <Button className={PRIMARY_BTN} onClick={() => onEnrollFace(s)}>
                        <ScanFace className="size-4" /> Enroll face
                      </Button>
                    }
                  />
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-sm text-muted-foreground">
                        {detail?.embeddings.filter((e) => e.isActive).length ?? 0} active ·{' '}
                        {detail?.embeddings.length ?? 0} total
                      </p>
                      <Button variant="outline" size="sm" className="min-h-11" onClick={() => onEnrollFace(s)}>
                        <ScanFace className="size-4" />
                        {s.faceEnrolled ? 'Re-enroll face' : 'Enroll face'}
                      </Button>
                    </div>
                    <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                      {detail?.embeddings.map((e) => (
                        <div key={e.id} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                          <div className="min-w-0 space-y-1">
                            <p className="font-mono text-xs font-medium">
                              {e.modelName} · {e.modelVersion} · {e.dimension}-d
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {e.source.replace(/_/g, ' ').toLowerCase()} · {formatDateTime(e.createdAt)}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <Badge variant="outline" className="text-[11px]">
                              Quality {pct(e.qualityScore * 100, 0)}
                            </Badge>
                            {e.isActive ? (
                              <Badge
                                variant="outline"
                                className="border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300"
                              >
                                Active
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-muted-foreground">
                                Replaced
                              </Badge>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </TabsContent>

              {/* ── Attendance history ─────────────────────────── */}
              <TabsContent value="attendance" className="pt-4">
                {histError && hist === null ? (
                  <ErrorState message={histError} onRetry={() => setHistRetry((r) => r + 1)} />
                ) : histLoading && !hist ? (
                  <TableSkeleton rows={5} cols={5} />
                ) : hist && hist.items.length === 0 ? (
                  <EmptyState
                    icon={UserCheck}
                    title="No attendance yet"
                    description="Records appear here once this student is recognized or manually marked."
                  />
                ) : hist ? (
                  <div className="space-y-3">
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Date</TableHead>
                            <TableHead>Time</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Method</TableHead>
                            <TableHead>Match</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {hist.items.map((a) => (
                            <TableRow key={a.id}>
                              <TableCell className="whitespace-nowrap">{formatDate(a.date)}</TableCell>
                              <TableCell className="whitespace-nowrap">{formatTime(a.timestamp)}</TableCell>
                              <TableCell>
                                <AttendanceStatusBadge status={a.status} />
                              </TableCell>
                              <TableCell>
                                <MethodBadge method={a.method} />
                              </TableCell>
                              <TableCell>
                                {a.confidence !== null ? pct(a.confidence, 1) : a.similarity !== null ? pct(a.similarity * 100, 1) : '—'}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                    <PaginationBar
                      page={hist.page}
                      totalPages={hist.totalPages}
                      total={hist.total}
                      pageSize={hist.pageSize}
                      onPageChange={setHistPage}
                    />
                  </div>
                ) : null}
              </TabsContent>
            </Tabs>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
