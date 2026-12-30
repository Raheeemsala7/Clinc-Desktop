# Run as Administrator via UNINSTALL.bat to completely remove Medora Endoscopy Agent
$TaskName = "MedoraEndoscopyAgent"
$InstallDir = "C:\ProgramData\MedoraEndoscopyAgent"

try {
    Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue | Out-Null
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue | Out-Null
} catch {}

Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like "*agent.js*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

Remove-NetFirewallRule -DisplayName "Medora Endoscopy Stream" -ErrorAction SilentlyContinue | Out-Null

if (Test-Path $InstallDir) {
    Remove-Item -Path $InstallDir -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host "[OK] MedoraEndoscopyAgent service and files removed completely." -ForegroundColor Green
