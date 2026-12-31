# Run as Administrator on the Endoscopy PC (once) via INSTALL.bat
# Installs Medora Endoscopy Agent as a hidden NT AUTHORITY\SYSTEM Scheduled Task
# that starts automatically on Windows boot with zero visible console window.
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
    Write-Host "[ERROR] Please run this script as Administrator (double-click INSTALL.bat)." -ForegroundColor Red
    exit 1
}

# Normalize Doctor Server URL input (auto / bare IP / IP:port / full URL)
$MedoraServerUrl = if ($MedoraServerUrl) { $MedoraServerUrl.Trim() } else { "auto" }
if ([string]::IsNullOrWhiteSpace($MedoraServerUrl) -or $MedoraServerUrl.ToLower() -eq "auto") {
    $MedoraServerUrl = "auto"
} elseif ($MedoraServerUrl -notmatch '^https?://') {
    if ($MedoraServerUrl -match ':\d+$') {
        $MedoraServerUrl = "http://$MedoraServerUrl"
    } else {
        $MedoraServerUrl = "http://${MedoraServerUrl}:4000"
    }
}

$SourceDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$TaskName = "MedoraEndoscopyAgent"

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host "  Medora Endoscopy Agent - Hidden SYSTEM Service Installer" -ForegroundColor Cyan
Write-Host "=================================================================" -ForegroundColor Cyan

# 1. Stop any existing instance before updating and wait for file handles to release
try {
    Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue | Out-Null
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue | Out-Null
} catch {}

$runningAgents = Get-CimInstance Win32_Process -Filter "Name = 'node.exe' OR Name = 'ffmpeg.exe'" -ErrorAction SilentlyContinue |
    Where-Object {
        ($_.CommandLine -like "*agent.js*") -or
        ($_.ExecutablePath -and $_.ExecutablePath -like "$InstallDir*")
    }
foreach ($proc in $runningAgents) {
    try {
        Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
        & taskkill /F /PID $proc.ProcessId 2>$null | Out-Null
    } catch {}
}

# Wait briefly until Windows releases mapped node.exe / ffmpeg.exe handles
for ($waitIdx = 0; $waitIdx -lt 10; $waitIdx++) {
    $stillRunning = Get-CimInstance Win32_Process -Filter "Name = 'node.exe' OR Name = 'ffmpeg.exe'" -ErrorAction SilentlyContinue |
        Where-Object {
            ($_.CommandLine -like "*agent.js*") -or
            ($_.ExecutablePath -and $_.ExecutablePath -like "$InstallDir*")
        }
    if (-not $stillRunning) { break }
    Start-Sleep -Milliseconds 400
}

# 2. Prepare hidden ProgramData directory and copy core files
if (-not (Test-Path $InstallDir)) {
    New-Item -Path $InstallDir -ItemType Directory -Force | Out-Null
}

Copy-Item -Path (Join-Path $SourceDir "agent.js") -Destination (Join-Path $InstallDir "agent.js") -Force

# Copy bundled portable node.exe so the PC does not need Node.js installed
$TargetNode = Join-Path $InstallDir "node.exe"
$SourceNodeCandidates = @(
    (Join-Path $SourceDir "node.exe"),
    (Join-Path $SourceDir "..\desktop\resources\bin\node.exe")
)
$CopiedNode = $false
foreach ($cand in $SourceNodeCandidates) {
    if (Test-Path $cand) {
        $sameSize = $false
        if (Test-Path $TargetNode) {
            try {
                $sameSize = ((Get-Item $cand).Length -eq (Get-Item $TargetNode).Length)
            } catch {}
        }
        if ($sameSize) {
            $CopiedNode = $true
            break
        }
        for ($try = 1; $try -le 5; $try++) {
            try {
                Copy-Item -Path $cand -Destination $TargetNode -Force
                $CopiedNode = $true
                break
            } catch {
                if ($try -eq 5) { throw }
                Start-Sleep -Milliseconds 600
            }
        }
        if ($CopiedNode) { break }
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
    Write-Host "[ERROR] node.exe was not found next to install-autostart.ps1." -ForegroundColor Red
    exit 1
}

# Copy bundled portable ffmpeg.exe for instant MPEG-2 / AVI / WMV browser streaming
$TargetFfmpeg = Join-Path $InstallDir "ffmpeg.exe"
$SourceFfmpeg = Join-Path $SourceDir "ffmpeg.exe"
$HasFfmpeg = $false
if (Test-Path $SourceFfmpeg) {
    $sameFfmpegSize = $false
    if (Test-Path $TargetFfmpeg) {
        try {
            $sameFfmpegSize = ((Get-Item $SourceFfmpeg).Length -eq (Get-Item $TargetFfmpeg).Length)
        } catch {}
    }
    if ($sameFfmpegSize) {
        $HasFfmpeg = $true
    } else {
        for ($try = 1; $try -le 5; $try++) {
            try {
                Copy-Item -Path $SourceFfmpeg -Destination $TargetFfmpeg -Force
                $HasFfmpeg = $true
                break
            } catch {
                if ($try -eq 5) {
                    Write-Host "[WARN] Could not copy ffmpeg.exe: $_" -ForegroundColor Yellow
                } else {
                    Start-Sleep -Milliseconds 600
                }
            }
        }
    }
} elseif (Test-Path $TargetFfmpeg) {
    $HasFfmpeg = $true
}

# Preserve previously selected watchFolder when upgrading an existing install
$ConfigPath = Join-Path $InstallDir "config.json"
if ((Test-Path $ConfigPath) -and ($WatchFolder -eq "D:\EndoscopyVideos")) {
    try {
        $prevCfg = Get-Content -Path $ConfigPath -Raw | ConvertFrom-Json
        if ($prevCfg.watchFolder) {
            $WatchFolder = $prevCfg.watchFolder
        }
    } catch {}
}

$cfgObj = [ordered]@{
    watchFolder      = $WatchFolder
    medoraServerUrl  = $MedoraServerUrl
    medoraServerPort = 4000
    autoDiscovery    = $true
    agentPort        = $AgentPort
    secretKey        = "medora-endoscopy-local-2026"
}
$cfgJson = $cfgObj | ConvertTo-Json -Depth 3
# Write UTF-8 WITHOUT BOM so Node.js JSON.parse reads it cleanly on every version
[System.IO.File]::WriteAllText($ConfigPath, $cfgJson + "`r`n", (New-Object System.Text.UTF8Encoding($false)))

# Hide directory and protect from accidental edits by standard Windows users
try {
    $dirItem = Get-Item -Path $InstallDir -Force
    $dirItem.Attributes = $dirItem.Attributes -bor [System.IO.FileAttributes]::Hidden -bor [System.IO.FileAttributes]::System
    icacls $InstallDir /inheritance:r /grant:r "SYSTEM:(OI)(CI)F" "Administrators:(OI)(CI)F" "Users:(OI)(CI)RX" | Out-Null
} catch {
    Write-Host "[WARN] Could not apply full ACL hardening: $_" -ForegroundColor Yellow
}
if ($HasFfmpeg) {
    Write-Host "[1/4] Copied node.exe, ffmpeg.exe, and agent files to hidden folder: $InstallDir" -ForegroundColor Green
} else {
    Write-Host "[1/4] Copied node.exe and agent files to hidden folder: $InstallDir (ffmpeg.exe not bundled)" -ForegroundColor Yellow
}

# 3. Open Windows Firewall inbound TCP port 8000
try {
    Remove-NetFirewallRule -DisplayName "Medora Endoscopy Stream" -ErrorAction SilentlyContinue | Out-Null
    New-NetFirewallRule `
        -DisplayName "Medora Endoscopy Stream" `
        -Direction Inbound `
        -LocalPort $AgentPort `
        -Protocol TCP `
        -Action Allow `
        -Profile Any | Out-Null
    Write-Host "[2/4] Opened Windows Firewall TCP port $AgentPort." -ForegroundColor Green
} catch {
    Write-Host "[WARN] Could not add firewall rule automatically: $_" -ForegroundColor Yellow
}

# 4. Register hidden NT AUTHORITY\SYSTEM Scheduled Task (Session 0, starts on boot)
$AgentJs = Join-Path $InstallDir "agent.js"
$Action = New-ScheduledTaskAction -Execute $TargetNode -Argument "`"$AgentJs`"" -WorkingDirectory $InstallDir
$Trigger = New-ScheduledTaskTrigger -AtStartup
$Principal = New-ScheduledTaskPrincipal -UserId "NT AUTHORITY\SYSTEM" -LogonType ServiceAccount -RunLevel Highest
$Settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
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
Write-Host "[3/4] Registered and started hidden SYSTEM service: $TaskName" -ForegroundColor Green

# 5. Wait briefly for startup & LAN discovery, then verify health endpoint
Start-Sleep -Seconds 3
try {
    $health = Invoke-RestMethod -Uri "http://127.0.0.1:$AgentPort/health" -TimeoutSec 5
    if ($health.ok) {
        Write-Host "[4/4] Service is ONLINE and running hidden in the background!" -ForegroundColor Green
        Write-Host "      - Endoscopy Agent URL : $($health.agentUrl)" -ForegroundColor Cyan
        Write-Host "      - Doctor Medora URL   : $($health.medoraServerUrl) (Connected: $($health.medoraConnected))" -ForegroundColor Cyan
        Write-Host "      - Watched Folder      : $($health.watchFolder)" -ForegroundColor Cyan
        Write-Host "      - MPEG-2/AVI Playback : $($health.ffmpegAvailable)" -ForegroundColor Cyan
    }
} catch {
    Write-Host "[INFO] Service registered and starting in the background (check http://127.0.0.1:$AgentPort/health)." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "[DONE] Installation complete! You can safely unplug the USB drive now." -ForegroundColor Green
Write-Host "       Open Medora on Doctor's laptop -> click 'Folder Path' to choose the videos folder." -ForegroundColor Green
