@echo off
setlocal
title Uninstall Medora Endoscopy Agent

net session >nul 2>&1
if errorlevel 1 (
    echo Requesting Administrator privileges...
    set "SCRIPT_PATH=%~f0"
    powershell -NoProfile -Command "Start-Process -FilePath $env:SCRIPT_PATH -Verb RunAs"
    exit /b
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0uninstall-autostart.ps1"
echo.
echo Press any key to close this window...
pause >nul
endlocal
