# Makes the restaurant server start automatically when Windows starts, even before anyone logs in,
# and restart by itself if it stops. Run once on the restaurant computer, in PowerShell as Administrator:
#   powershell -ExecutionPolicy Bypass -File scripts\install-autostart.ps1
#Requires -RunAsAdministrator

$TaskName = 'Restaurant Server'
$root = Split-Path -Parent $PSScriptRoot
$runner = Join-Path $PSScriptRoot 'run-server.ps1'
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { throw 'Node.js was not found. Install Node.js 22.13 or newer first.' }

# Port from .env (PORT=...) if set, otherwise 3000; needed for the firewall rule.
$port = 3000
$envFile = Join-Path $root '.env'
if (Test-Path $envFile) {
  $line = Select-String -Path $envFile -Pattern '^\s*PORT\s*=\s*(\d+)' | Select-Object -First 1
  if ($line) { $port = [int]$line.Matches[0].Groups[1].Value }
}

$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$runner`" -NodePath `"$node`"" `
  -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
# No time limit; if the runner itself ever dies, Windows starts it again every minute.
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings `
  -Description "Runs $root\server.js" -Force | Out-Null

# A background service gets no "allow access?" popup, so phones on the Wi-Fi need this rule to connect.
Get-NetFirewallRule -DisplayName $TaskName -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -DisplayName $TaskName -Direction Inbound -Protocol TCP -LocalPort $port -Action Allow -Profile Private, Domain | Out-Null

Start-ScheduledTask -TaskName $TaskName
Write-Host "Installed. The server now runs in the background on port $port and starts with Windows."
Write-Host "Log file: $root\logs\server.log"
Write-Host 'Note: the Wi-Fi network must be set to Private in Windows settings, or phones cannot connect.'
