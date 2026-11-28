# Keeps the restaurant server running: starts it, and starts it again a few seconds after it stops or crashes.
# Output goes to logs\server.log (moved to server.log.old once it passes 5 MB).
param(
  [string]$NodePath = (Get-Command node -ErrorAction SilentlyContinue).Source
)

$root = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $root 'logs'
New-Item -ItemType Directory -Force $logDir | Out-Null
$log = Join-Path $logDir 'server.log'

if (-not $NodePath -or -not (Test-Path $NodePath)) {
  Add-Content $log "[$(Get-Date -Format s)] Node.js not found. Install it or pass -NodePath."
  exit 1
}

Set-Location $root
while ($true) {
  if ((Test-Path $log) -and (Get-Item $log).Length -gt 5MB) { Move-Item $log "$log.old" -Force }
  Add-Content $log "[$(Get-Date -Format s)] Starting server"
  & cmd /c "`"$NodePath`" --no-warnings server.js >> `"$log`" 2>&1"
  Add-Content $log "[$(Get-Date -Format s)] Server stopped (exit code $LASTEXITCODE). Restarting in 5 seconds."
  Start-Sleep -Seconds 5
}
