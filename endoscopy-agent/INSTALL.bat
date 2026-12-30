@echo off
setlocal
title Medora Endoscopy Agent Installer (Port 8000)

:: Auto-elevate to Administrator (safe even when path has spaces or non-ASCII chars)
net session >nul 2>&1
if errorlevel 1 (
    echo Requesting Administrator privileges...
    set "SCRIPT_PATH=%~f0"
    powershell -NoProfile -Command "Start-Process -FilePath $env:SCRIPT_PATH -Verb RunAs"
    exit /b
)

cls
echo ========================================================================
echo    Medora Endoscopy Agent Installer (Hidden SYSTEM Service - Port 8000)
echo ========================================================================
echo.
echo  - Node.js is bundled inside this folder (no internet required).
echo  - Runs 100%% hidden as NT AUTHORITY\SYSTEM on Windows startup.
echo  - Auto-discovers Doctor laptop IP on the clinic LAN even if IP changes.
echo.

set "DOC_IP="
set /p "DOC_IP=Enter Doctor Laptop IP (or press Enter for Auto-Discovery [Recommended]): "

if "%DOC_IP%"=="" set "DOC_IP=auto"

echo.
echo Installing and starting hidden background service...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-autostart.ps1" -MedoraServerUrl "%DOC_IP%" -AgentPort 8000

echo.
echo ========================================================================
echo Press any key to close this window...
pause >nul
endlocal
