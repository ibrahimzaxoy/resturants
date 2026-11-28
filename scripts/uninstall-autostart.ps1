# Stops the background restaurant server and removes the auto-start task and firewall rule.
# Run in PowerShell as Administrator:
#   powershell -ExecutionPolicy Bypass -File scripts\uninstall-autostart.ps1
#Requires -RunAsAdministrator

$TaskName = 'Restaurant Server'
$root = Split-Path -Parent $PSScriptRoot

if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName $TaskName
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
}

# Stopping the task can leave the runner or node running, so end the ones that belong to this folder.
Get-CimInstance Win32_Process |
  Where-Object { $_.CommandLine -and $_.CommandLine -like "*$root*" -and $_.CommandLine -match 'run-server\.ps1|server\.js' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
  Where-Object { $_.CommandLine -match 'server\.js' -and (Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue).Path } |
  Where-Object { (Invoke-CimMethod -InputObject $_ -MethodName GetOwner).User -eq 'SYSTEM' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

Get-NetFirewallRule -DisplayName $TaskName -ErrorAction SilentlyContinue | Remove-NetFirewallRule
Write-Host 'Removed. Start the server by hand with "npm start" from now on.'
