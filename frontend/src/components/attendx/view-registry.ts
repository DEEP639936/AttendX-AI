// ═══════════════════════════════════════════════════════════════
// AttendX AI — View registry (SPA navigation model)
//
// Single source of truth for the app's views, sidebar nav items and
// role-based visibility. The lead page (src/app/page.tsx) consumes
// ViewKey + NAV_ITEMS to wire view switching.
// ═══════════════════════════════════════════════════════════════

import {
  LayoutDashboard,
  ScanFace,
  Users,
  CalendarCheck,
  BarChart3,
  FileDown,
  Camera,
  ScrollText,
  Settings,
  Sparkles,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Role } from '@/types'

export type ViewKey =
  | 'dashboard'
  | 'live'
  | 'students'
  | 'attendance'
  | 'analytics'
  | 'assistant'
  | 'reports'
  | 'cameras'
  | 'audit'
  | 'settings'

export interface NavItem {
  key: ViewKey
  label: string
  icon: LucideIcon
  roles: Role[]
  description: string
}

export const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'HOD', 'FACULTY', 'STUDENT', 'AUDITOR'], description: 'Attendance overview & system KPIs' },
  { key: 'live', label: 'Live Attendance', icon: ScanFace, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'HOD', 'FACULTY'], description: 'Real-time face recognition attendance' },
  { key: 'students', label: 'Students', icon: Users, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'HOD', 'FACULTY'], description: 'Student registry & face enrollment' },
  { key: 'attendance', label: 'Attendance Records', icon: CalendarCheck, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'HOD', 'FACULTY', 'STUDENT'], description: 'Browse, correct & manage attendance' },
  { key: 'analytics', label: 'Analytics', icon: BarChart3, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'HOD', 'FACULTY', 'AUDITOR'], description: 'Trends, departments & at-risk students' },
  { key: 'assistant', label: 'AI Assistant', icon: Sparkles, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'HOD', 'FACULTY', 'AUDITOR'], description: 'RAG-powered Q&A over live attendance data' },
  { key: 'reports', label: 'Reports', icon: FileDown, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'HOD', 'FACULTY', 'AUDITOR'], description: 'Export attendance reports (CSV/JSON)' },
  { key: 'cameras', label: 'Cameras', icon: Camera, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'HOD', 'FACULTY'], description: 'Camera registry & heartbeat status' },
  { key: 'audit', label: 'Audit Logs', icon: ScrollText, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'HOD', 'AUDITOR'], description: 'Security & activity trail' },
  { key: 'settings', label: 'Settings', icon: Settings, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'HOD', 'AUDITOR'], description: 'Recognition & system configuration' },
]

/** Nav items visible for the given role. */
export function navItemsForRole(role: Role): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role))
}

/** Label for a view (falls back to a humanized key). */
export function viewLabel(key: ViewKey): string {
  return NAV_ITEMS.find((n) => n.key === key)?.label ?? key
}
