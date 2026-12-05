# Frontend — feature components

`attendx/` contains every feature view of the application:

| File / folder | Role |
| --- | --- |
| `landing-view.tsx` | Public marketing site (hero, features, product tour, membership plans, FAQ) |
| `login-view.tsx` | Dual-portal sign-in (Admin / User) |
| `app-shell.tsx` | Authenticated shell — sidebar, topbar, sticky footer |
| `dashboard-view.tsx` | KPI dashboard with trend chart and live feeds |
| `live-attendance-view.tsx` | Real-time camera recognition console |
| `view-registry.ts` | View keys + role-based navigation registry |
| `views/` | Students, Attendance, Analytics, Reports, Cameras, Audit, Settings |
| `shared.tsx` | Shared primitives (PageHeader, StatCard, Empty/Error states) |

`../ui/` holds the shadcn/ui primitives these views compose. Global design
tokens (the “Obsidian & Champagne” system — warm ivory light theme, obsidian
dark theme, champagne-gold primary; Space Grotesk display + Inter body) live
in `src/app/globals.css`.
