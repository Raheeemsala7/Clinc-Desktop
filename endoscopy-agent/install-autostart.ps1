# تشغيل هذا السكريبت كمسؤول (Run as Administrator) على جهاز المنظار مرة واحدة فقط
param(
    [string]$WatchFolder = "D:\EndoscopyVideos",
    [string]$MedoraServerUrl = "http://192.168.1.10:4000",
    [int]$AgentPort = 5050
)

$ErrorActionPreference = "Stop"
$AgentDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ConfigPath = Join-Path $AgentDir "config.json"

Write-Host "=========================================================" -ForegroundColor Cyan
Write-Host "  تثبيت أداة ربط جهاز المنظار بمنظومة ميدورا (Medora)" -ForegroundColor Cyan
Write-Host "=========================================================" -ForegroundColor Cyan

# 1. تحديث config.json
$cfg = @{
    watchFolder     = $WatchFolder
    medoraServerUrl = $MedoraServerUrl
    agentPort       = $AgentPort
    secretKey       = "medora-endoscopy-local-2026"
} | ConvertTo-Json -Depth 3
Set-Content -Path $ConfigPath -Value $cfg -Encoding UTF8
Write-Host "[1/3] تم تحديث ملف الإعدادات: $ConfigPath" -ForegroundColor Green

# 2. فتح بورت الفايروول للبث على الشبكة المحلية
try {
    Remove-NetFirewallRule -DisplayName "Medora Endoscopy Stream" -ErrorAction SilentlyContinue | Out-Null
    New-NetFirewallRule -DisplayName "Medora Endoscopy Stream" -Direction Inbound -LocalPort $AgentPort -Protocol TCP -Action Allow -Profile Any | Out-Null
    Write-Host "[2/3] تم فتح المنفذ $AgentPort في جدار الحماية (Windows Firewall)." -ForegroundColor Green
} catch {
    Write-Host "[تحذير] لم نتمكن من فتح الفايروول تلقائياً (شغّل السكريبت كمسؤول): $_" -ForegroundColor Yellow
}

# 3. إنشاء مهمة تشغيل تلقائي في الخلفية عند تشغيل الويندوز بدون شاشة سوداء
$NodePath = Join-Path $AgentDir "node.exe"
if (-not (Test-Path $NodePath)) {
    $Bundled = Join-Path $AgentDir "..\desktop\resources\bin\node.exe"
    if (Test-Path $Bundled) {
        Copy-Item $Bundled $NodePath -Force
    } else {
        $NodeCmd = Get-Command node -ErrorAction SilentlyContinue
        if ($NodeCmd) { $NodePath = $NodeCmd.Source }
    }
}

if (-not (Test-Path $NodePath)) {
    Write-Host "❌ لم يتم العثور على node.exe. ضع ملف node.exe بجانب agent.js وأعد المحاولة." -ForegroundColor Red
    exit 1
}

$AgentJs = Join-Path $AgentDir "agent.js"
$Action = New-ScheduledTaskAction -Execute $NodePath -Argument "`"$AgentJs`"" -WorkingDirectory $AgentDir
$Trigger = New-ScheduledTaskTrigger -AtLogOn
$Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask -TaskName "MedoraEndoscopyAgent" -Action $Action -Trigger $Trigger -Settings $Settings -Force | Out-Null
Start-ScheduledTask -TaskName "MedoraEndoscopyAgent"

Write-Host "[3/3] تم تثبيت وتشغيل الأداة تلقائياً في الخلفية بنجاح!" -ForegroundColor Green
Write-Host ""
Write-Host "✅ جهاز المنظار الآن مربوط تلقائياً بميدورا على: $MedoraServerUrl" -ForegroundColor Cyan
