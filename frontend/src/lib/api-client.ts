// ═══════════════════════════════════════════════════════════════
// AttendX AI — Frontend API client
//
// Thin typed wrapper around fetch that:
//  - always sends credentials (httpOnly cookie `attendx_token`)
//  - speaks the shared ApiResponse envelope ({success,data}|{success:false,error})
//  - throws ApiError with status + code on failure (never returns a failure)
// ═══════════════════════════════════════════════════════════════

import type { ApiResponse } from '@/types'

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export type ApiMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export interface ApiOptions {
  method?: ApiMethod
  body?: unknown
  signal?: AbortSignal
}

interface RequestLike {
  ok: boolean
  status: number
  headers: Headers
  json(): Promise<unknown>
  blob(): Promise<Blob>
}

/** Parse the shared envelope; returns { data } or throws ApiError. */
async function parseEnvelope<T>(res: RequestLike): Promise<T> {
  let payload: unknown = null
  try {
    payload = await res.json()
  } catch {
    // Non-JSON body → fall through to status-based error.
  }

  const envelope = payload as ApiResponse<T> | null
  if (res.ok && envelope && envelope.success) {
    return envelope.data
  }

  if (envelope && !envelope.success && envelope.error) {
    throw new ApiError(
      res.status,
      envelope.error.code || 'API_ERROR',
      envelope.error.message || 'The request could not be completed.',
      envelope.error.details
    )
  }

  throw new ApiError(res.status, 'API_ERROR', `Request failed (HTTP ${res.status}).`)
}

/** Core request helper — resolves with the envelope `data` or throws ApiError. */
export async function api<T>(path: string, opts?: ApiOptions): Promise<T> {
  const method = opts?.method ?? 'GET'
  let res: RequestLike
  try {
    res = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: 'include',
      signal: opts?.signal,
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Cannot reach the AttendX AI server. Check your connection.'
    )
  }
  return parseEnvelope<T>(res)
}

export const apiGet = <T,>(path: string) => api<T>(path)
export const apiPost = <T,>(path: string, body?: unknown) => api<T>(path, { method: 'POST', body })
export const apiPut = <T,>(path: string, body?: unknown) => api<T>(path, { method: 'PUT', body })
export const apiPatch = <T,>(path: string, body?: unknown) => api<T>(path, { method: 'PATCH', body })
export const apiDelete = <T,>(path: string) => api<T>(path, { method: 'DELETE' })

/**
 * Downloads a binary/CSV response (e.g. report export).
 * Resolves with the Blob and the filename parsed from Content-Disposition
 * (falls back to a sensible default). Throws ApiError on failure responses.
 */
export async function apiDownload(path: string): Promise<{ blob: Blob; filename: string }> {
  let res: Response
  try {
    res = await fetch(path, { credentials: 'include' })
  } catch {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Cannot reach the AttendX AI server. Check your connection.'
    )
  }

  if (!res.ok) {
    let payload: unknown = null
    try {
      payload = await res.json()
    } catch {
      // ignore non-JSON error body
    }
    const envelope = payload as ApiResponse<unknown> | null
    if (envelope && !envelope.success && envelope.error) {
      throw new ApiError(res.status, envelope.error.code, envelope.error.message, envelope.error.details)
    }
    throw new ApiError(res.status, 'API_ERROR', `Download failed (HTTP ${res.status}).`)
  }

  const blob = await res.blob()

  let filename = 'attendx-export'
  const disposition = res.headers.get('Content-Disposition') ?? ''
  const match = disposition.match(/filename\*?=(?:UTF-8''|")?([^";]+)"?/i)
  if (match?.[1]) {
    try {
      filename = decodeURIComponent(match[1])
    } catch {
      filename = match[1]
    }
  }

  return { blob, filename }
}

/**
 * Triggers a client-side file download for a Blob (used with apiDownload).
 */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Give the browser a tick to start the download before revoking.
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
