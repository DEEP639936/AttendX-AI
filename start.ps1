# ═══════════════════════════════════════════════════════════════
# AttendX AI — run backend (:8000) + frontend (:3000), Windows.
#   .\start.ps1     (two separate windows; close them to stop)
# ═══════════════════════════════════════════════════════════════
$root = $PSScriptRoot
Set-Location $root

Write-Host "AttendX AI starting"
Write-Host "  backend  -> http://127.0.0.1:8000   (Swagger UI: /api/docs)"
Write-Host "  frontend -> http://localhost:3000"
Write-Host "  login    -> admin / Admin@123 (Admin portal)"

$pyExe = "$root\backend\.venv\Scripts\python.exe"
if (-not (Test-Path $pyExe)) { $pyExe = "python" }

# Backend window (env: strip a stray DATABASE_URL so backend/.env wins)
$envDotenv = "$root\backend\.env"
Start-Process -WorkingDirectory "$root\backend" -FilePath $pyExe `
  -ArgumentList "-m","uvicorn","app.main:app","--host","0.0.0.0","--port","8000"

# Frontend window
Start-Process -WorkingDirectory "$root\frontend" -FilePath "cmd" `
  -ArgumentList "/c","npm run dev"

Write-Host ""
Write-Host "Two windows opened. Close them (or Ctrl+C inside) to stop."
Write-Host "Press Enter to open the app in your browser ..."
Read-Host | Out-Null
Start-Process "http://localhost:3000"
