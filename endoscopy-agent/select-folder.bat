@echo off
chcp 65001 >nul
title اختيار مجلد فيديوهات المنظار - ميدورا

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "Add-Type -AssemblyName System.Windows.Forms; ^
   $dialog = New-Object System.Windows.Forms.FolderBrowserDialog; ^
   $dialog.Description = 'اختر المجلد الذي يحفظ فيه برنامج المنظار الفيديوهات (MP4):'; ^
   $dialog.ShowNewFolderButton = $true; ^
   if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { ^
     $folder = $dialog.SelectedPath; ^
     $sysCfg = 'C:\ProgramData\MedoraEndoscopyAgent\config.json'; ^
     $localCfg = Join-Path '%~dp0' 'config.json'; ^
     $cfgPath = if (Test-Path $sysCfg) { $sysCfg } else { $localCfg }; ^
     $cfg = if (Test-Path $cfgPath) { Get-Content $cfgPath -Raw | ConvertFrom-Json } else { [PSCustomObject]@{ watchFolder=$folder; medoraServerUrl='http://127.0.0.1:4000'; agentPort=8000; secretKey='medora-endoscopy-local-2026' } }; ^
     $port = if ($cfg.agentPort) { $cfg.agentPort } else { 8000 }; ^
     $secret = if ($cfg.secretKey) { $cfg.secretKey } else { 'medora-endoscopy-local-2026' }; ^
     try { ^
       $body = @{ watchFolder = $folder } | ConvertTo-Json; ^
       Invoke-RestMethod -Uri ('http://127.0.0.1:' + $port + '/config') -Method Post -Headers @{ 'x-endoscopy-secret' = $secret } -ContentType 'application/json' -Body $body -TimeoutSec 3 | Out-Null; ^
       Write-Host ('✅ تم تحديث المجلد فوراً في الخدمة الشغالة: ' + $folder) -ForegroundColor Green; ^
     } catch { ^
       $cfg.watchFolder = $folder; ^
       $cfg | ConvertTo-Json -Depth 3 | Set-Content -Path $cfgPath -Encoding UTF8; ^
       Write-Host ('✅ تم الحفظ في ' + $cfgPath + ' وسيعمل بالمجلد الجديد فور تشغيل الأداة.') -ForegroundColor Yellow; ^
     } ^
   } else { ^
     Write-Host 'تم الإلغاء.' -ForegroundColor Yellow; ^
   }"
pause
