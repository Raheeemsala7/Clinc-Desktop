@echo off
setlocal
title Select Endoscopy Videos Folder - Medora

set "AGENT_DIR=%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "Add-Type -AssemblyName System.Windows.Forms; ^
   $dialog = New-Object System.Windows.Forms.FolderBrowserDialog; ^
   $dialog.Description = 'Select the folder where the endoscopy software saves MP4 videos:'; ^
   $dialog.ShowNewFolderButton = $true; ^
   if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { ^
     $folder = $dialog.SelectedPath; ^
     $sysCfg = 'C:\ProgramData\MedoraEndoscopyAgent\config.json'; ^
     $localCfg = Join-Path $env:AGENT_DIR 'config.json'; ^
     $cfgPath = if (Test-Path $sysCfg) { $sysCfg } else { $localCfg }; ^
     $cfg = if (Test-Path $cfgPath) { Get-Content $cfgPath -Raw | ConvertFrom-Json } else { [PSCustomObject]@{ watchFolder=$folder; medoraServerUrl='auto'; medoraServerPort=4000; autoDiscovery=$true; agentPort=8000; secretKey='medora-endoscopy-local-2026' } }; ^
     $port = if ($cfg.agentPort) { $cfg.agentPort } else { 8000 }; ^
     $secret = if ($cfg.secretKey) { $cfg.secretKey } else { 'medora-endoscopy-local-2026' }; ^
     try { ^
       $body = @{ watchFolder = $folder } | ConvertTo-Json; ^
       Invoke-RestMethod -Uri ('http://127.0.0.1:' + $port + '/config') -Method Post -Headers @{ 'x-endoscopy-secret' = $secret } -ContentType 'application/json' -Body $body -TimeoutSec 3 | Out-Null; ^
       Write-Host ('[OK] Updated running service folder to: ' + $folder) -ForegroundColor Green; ^
     } catch { ^
       $cfg.watchFolder = $folder; ^
       $json = $cfg | ConvertTo-Json -Depth 3; ^
       [System.IO.File]::WriteAllText($cfgPath, $json, (New-Object System.Text.UTF8Encoding($false))); ^
       Write-Host ('[OK] Saved folder to ' + $cfgPath + ' (will apply when agent starts).') -ForegroundColor Yellow; ^
     } ^
   } else { ^
     Write-Host 'Cancelled.' -ForegroundColor Yellow; ^
   }"
pause
endlocal
