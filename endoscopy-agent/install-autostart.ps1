# تشغيل هذا السكريبت كمسؤول (Run as Administrator) على جهاز المنظار مرة واحدة فقط
# يقوم بتثبيت الأداة كخدمة نظام مخفية تماماً (NT AUTHORITY\SYSTEM) تعمل مع إقلاع الويندوز
# بدون أي نافذة سوداء وبدون إمكانية إغلاقها أو العبث بملفاتها بالخطأ.
param(
    [string]$WatchFolder = "D:\EndoscopyVideos",
    [string]$MedoraServerUrl = "auto",
    [int]$AgentPort = 8000,
    [string]$InstallDir = "C:\ProgramData\MedoraEndoscopyAgent"
)

$ErrorActionPreference = "Stop"

$isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator
)
if (-not $isAdmin) {
    Write-Host "❌ يجب تشغيل هذا السكريبت كمسؤول (Run as Administrator) أو عبر الضغط مرتين على INSTALL.bat." -ForegroundColor Red
    exit 1
}

$SourceDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$TaskName = "MedoraEndoscopyAgent"

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host "  تثبيت خدمة ربط جهاز المنظار المخفية (SYSTEM) - ميدورا (Medora)" -ForegroundColor Cyan
Write-Host "=================================================================" -ForegroundColor Cyan

# 1. إيقاف أي نسخة سابقة شغالة قبل التحديث
try {
    Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue | Out-Null
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue | Out-Null
} catch {}

Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like "*agent.js*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

# 2. تجهيز مجلد الخدمة المخفي في ProgramData ونسخ الملفات الأساسية
if (-not (Test-Path $InstallDir)) {
    New-Item -Path $InstallDir -ItemType Directory -Force | Out-Null
}

Copy-Item -Path (Join-Path $SourceDir "agent.js") -Destination (Join-Path $InstallDir "agent.js") -Force

# نسخ node.exe المدمج داخل مجلد الخدمة بحيث لا يحتاج الجهاز لتثبيت Node.js إطلاقاً
$TargetNode = Join-Path $InstallDir "node.exe"
$SourceNodeCandidates = @(
    (Join-Path $SourceDir "node.exe"),
    (Join-Path $SourceDir "..\desktop\resources\bin\node.exe")
)
$CopiedNode = $false
foreach ($cand in $SourceNodeCandidates) {
    if (Test-Path $cand) {
        Copy-Item -Path $cand -Destination $TargetNode -Force
        $CopiedNode = $true
        break
    }
}
if (-not $CopiedNode -and -not (Test-Path $TargetNode)) {
    $NodeCmd = Get-Command node -ErrorAction SilentlyContinue
    if ($NodeCmd) {
        Copy-Item -Path $NodeCmd.Source -Destination $TargetNode -Force
        $CopiedNode = $true
    }
}
if (-not (Test-Path $TargetNode)) {
    Write-Host "❌ لم يتم العثور على node.exe بجانب install-autostart.ps1." -ForegroundColor Red
    exit 1
}

# الاحتفاظ بمجلد المراقبة القديم إذا كان مثبتاً مسبقاً ولم يُمرّر مجلد مخصص
$ConfigPath = Join-Path $InstallDir "config.json"
if ((Test-Path $ConfigPath) -and ($WatchFolder -eq "D:\EndoscopyVideos")) {
    try {
        $prevCfg = Get-Content -Path $ConfigPath -Raw | ConvertFrom-Json
        if ($prevCfg.watchFolder) {
            $WatchFolder = $prevCfg.watchFolder
        }
    } catch {}
}

$cfg = @{
    watchFolder      = $WatchFolder
    medoraServerUrl  = $MedoraServerUrl
    medoraServerPort = 4000
    autoDiscovery    = $true
    agentPort        = $AgentPort
    secretKey        = "medora-endoscopy-local-2026"
} | ConvertTo-Json -Depth 3
Set-Content -Path $ConfigPath -Value $cfg -Encoding UTF8

# إخفاء المجلد وحماية الملفات من تعديل المستخدم العادي
try {
    $dirItem = Get-Item -Path $InstallDir -Force
    $dirItem.Attributes = $dirItem.Attributes -bor [System.IO.FileAttributes]::Hidden -bor [System.IO.FileAttributes]::System
    icacls $InstallDir /inheritance:r /grant:r "SYSTEM:(OI)(CI)F" "Administrators:(OI)(CI)F" "Users:(OI)(CI)RX" | Out-Null
} catch {
    Write-Host "[تنبيه] تعذر تطبيق صلاحيات الحماية بالكامل: $_" -ForegroundColor Yellow
}
Write-Host "[1/4] تم نسخ node.exe وملفات الخدمة في المجلد المخفي: $InstallDir" -ForegroundColor Green

# 3. فتح منفذ الفايروول 8000
try {
    Remove-NetFirewallRule -DisplayName "Medora Endoscopy Stream" -ErrorAction SilentlyContinue | Out-Null
    New-NetFirewallRule `
        -DisplayName "Medora Endoscopy Stream" `
        -Direction Inbound `
        -LocalPort $AgentPort `
        -Protocol TCP `
        -Action Allow `
        -Profile Any | Out-Null
    Write-Host "[2/4] تم فتح المنفذ $AgentPort في جدار الحماية (Windows Firewall)." -ForegroundColor Green
} catch {
    Write-Host "[تحذير] تعذر فتح الفايروول تلقائياً: $_" -ForegroundColor Yellow
}

# 4. تسجيل مهمة نظام بصلاحية SYSTEM (Session 0 — مخفية 100% بدون أي نافذة سوداء وتعمل عند الإقلاع)
$AgentJs = Join-Path $InstallDir "agent.js"
$Action = New-ScheduledTaskAction -Execute $TargetNode -Argument "`"$AgentJs`"" -WorkingDirectory $InstallDir
$Trigger = New-ScheduledTaskTrigger -AtStartup
$Principal = New-ScheduledTaskPrincipal -UserId "NT AUTHORITY\SYSTEM" -LogonType ServiceAccount -RunLevel Highest
$Settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit ([TimeSpan]::Zero) `
    -RestartCount 999 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -MultipleInstances IgnoreNew `
    -Hidden

Register-ScheduledTask `
    -TaskName $TaskName `
    -Action $Action `
    -Trigger $Trigger `
    -Principal $Principal `
    -Settings $Settings `
    -Description "Medora Endoscopy LAN Video Watcher & Range Streamer (Hidden SYSTEM Service)" `
    -Force | Out-Null

Start-ScheduledTask -TaskName $TaskName
Write-Host "[3/4] تم تسجيل وتشغيل الخدمة بصلاحية SYSTEM المخفية بنجاح." -ForegroundColor Green

# 5. انتظار لحظة للاكتشاف التلقائي ثم التحقق من الخدمة
Start-Sleep -Seconds 3
try {
    $health = Invoke-RestMethod -Uri "http://127.0.0.1:$AgentPort/health" -TimeoutSec 5
    if ($health.ok) {
        Write-Host "[4/4] الخدمة نشطة ومخفية بنجاح!" -ForegroundColor Green
        Write-Host "      • عنوان جهاز المنظار : $($health.agentUrl)" -ForegroundColor Cyan
        Write-Host "      • لابتوب الدكتور     : $($health.medoraServerUrl) (متصل: $($health.medoraConnected))" -ForegroundColor Cyan
        Write-Host "      • المجلد المراقب     : $($health.watchFolder)" -ForegroundColor Cyan
    }
} catch {
    Write-Host "⚠️ تم تسجيل الخدمة بنجاح — جاري بدء التشغيل في الخلفية." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "✅ تم التركيب بنجاح! يمكنك نزع الفلاشة الآن؛ افتح ميدورا على لابتوب الدكتور واضغط (مسار المجلد) لتحديد مجلد الفيديوهات." -ForegroundColor Green
