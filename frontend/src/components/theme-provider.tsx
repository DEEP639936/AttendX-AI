'use client'

// ═══════════════════════════════════════════════════════════════
// AttendX AI — Theme provider (next-themes)
// Class-based dark mode; persisted to localStorage; system default.
// ═══════════════════════════════════════════════════════════════

import * as React from 'react'
import { ThemeProvider as NextThemesProvider } from 'next-themes'

export function ThemeProvider(props: React.ComponentProps<typeof NextThemesProvider>) {
  return <NextThemesProvider {...props} />
}
