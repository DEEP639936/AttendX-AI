# ═══════════════════════════════════════════════════════════════
# AttendX AI — one-command setup (Windows / PowerShell)
#   .\setup.ps1
# ═══════════════════════════════════════════════════════════════
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
Set-Location $root

Write-Host "──────────────────────────────────────────────────────"
Write-Host " AttendX AI — setup"
Write-Host "──────────────────────────────────────────────────────"

# ── prerequisites ───────────────────────────────────────────────
try { $py = (python3 --version 2>$null) ?? (python --version) } catch { $py = $null }
if (-not $py) { Write-Host "ERROR: Python 3.11+ is required" -ForegroundColor Red; exit 1 }
Write-Host "• $py detected"

# ── 1. Python backend + ml package ─────────────────────────────
Write-Host "• Backend: creating venv + installing requirements.txt ..."
Push-Location "$root\backend"
if (-not (Test-Path ".venv")) { python3 -m venv .venv 2>$null; if (-not (Test-Path ".venv")) { python -m venv .venv } }
$pyExe = if (Test-Path ".venv\Scripts\python.exe") { ".venv\Scripts\python.exe" } else { "python" }
& $pyExe -m pip install --quiet --upgrade pip
& $pyExe -m pip install --quiet -r requirements.txt
if (-not (Test-Path ".env")) { Copy-Item ".env.example" ".env"; Write-Host "  → backend\.env created (SQLite demo database; MySQL URL inside)" }
Pop-Location

# ── 2. Frontend ────────────────────────────────────────────────
Write-Host "• Frontend: installing dependencies ..."
Push-Location "$root\frontend"
if (-not (Test-Path "node_modules")) { npm install }
if ((-not (Test-Path ".env.local")) -and (Test-Path "..\.env.example")) { Copy-Item "..\.env.example" ".env.local" }
Pop-Location

Write-Host "──────────────────────────────────────────────────────"
Write-Host " Setup complete."
Write-Host "   Next:  .\start.ps1          (backend :8000 + frontend :3000)"
Write-Host "   MySQL: docker compose up --build"
Write-Host "   Login: admin / Admin@123  (Admin portal)"
Write-Host "──────────────────────────────────────────────────────"
