// ═══════════════════════════════════════════════════════════════
// AttendX AI — Global auth store (zustand)
//
// Auth is cookie-based (httpOnly `attendx_token`), so the client
// only mirrors "who am I" state; every fetch uses credentials:'include'
// (see src/lib/api-client.ts).
// ═══════════════════════════════════════════════════════════════

import { create } from 'zustand'
import { ApiError, apiPost, apiGet } from '@/lib/api-client'
import type { AuthUser, LoginResponse } from '@/types'

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated'
/** Login portal — keeps admin and user sign-in flows separate. */
export type LoginPortal = 'ADMIN' | 'USER'

interface AuthState {
  user: AuthUser | null
  status: AuthStatus
  /** POST /api/v1/auth/login — sets user + authenticated; throws ApiError on failure. */
  login: (username: string, password: string, portal: LoginPortal) => Promise<void>
  /** POST /api/v1/auth/logout — resets to unauthenticated. */
  logout: () => Promise<void>
  /** GET /api/v1/auth/me — restores the session; on 401 → unauthenticated. */
  fetchMe: () => Promise<void>
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  status: 'loading',

  login: async (username, password, portal) => {
    const data = await apiPost<LoginResponse>('/api/v1/auth/login', { username, password, portal })
    set({ user: data.user, status: 'authenticated' })
  },

  logout: async () => {
    try {
      await apiPost('/api/v1/auth/logout')
    } finally {
      set({ user: null, status: 'unauthenticated' })
    }
  },

  fetchMe: async () => {
    try {
      const user = await apiGet<AuthUser>('/api/v1/auth/me')
      set({ user, status: 'authenticated' })
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) {
        // Anything other than a clean 401 (network, 5xx) — log for diagnosis.
        console.warn('[AttendX AI] session restore failed:', err)
      }
      set({ user: null, status: 'unauthenticated' })
    }
  },
}))
