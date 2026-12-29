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
     $cfgPath = Join-Path '%~dp0' 'config.json'; ^
     $cfg = if (Test-Path $cfgPath) { Get-Content $cfgPath -Raw | ConvertFrom-Json } else { [PSCustomObject]@{ watchFolder=$folder; medoraServerUrl='http://127.0.0.1:4000'; agentPort=5050; secretKey='medora-endoscopy-local-2026' } }; ^
     $cfg.watchFolder = $folder; ^
     $cfg | ConvertTo-Json -Depth 3 | Set-Content -Path $cfgPath -Encoding UTF8; ^
     Write-Host ('✅ تم حفظ مجلد المنظار: ' + $folder) -ForegroundColor Green; ^
     try { ^
       $body = @{ watchFolder = $folder } | ConvertTo-Json; ^
       Invoke-RestMethod -Uri ('http://127.0.0.1:' + $cfg.agentPort + '/config') -Method Post -Headers @{ 'x-endoscopy-secret' = $cfg.secretKey } -ContentType 'application/json' -Body $body -TimeoutSec 3 | Out-Null; ^
       Write-Host '🔄 تم تحديث الأداة الشغالة فورياً بدون إعادة تشغيل!' -ForegroundColor Cyan; ^
     } catch { ^
       Write-Host 'ℹ️ تم الحفظ في config.json وسيعمل بالمجلد الجديد فور تشغيل الأداة.' -ForegroundColor Yellow; ^
     } ^
   } else { ^
     Write-Host 'تم الإلغاء.' -ForegroundColor Yellow; ^
   }"
pause
