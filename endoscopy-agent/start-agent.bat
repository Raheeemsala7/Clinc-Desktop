@echo off
chcp 65001 >nul
title Medora Endoscopy Agent

set "AGENT_DIR=%~dp0"
set "BUNDLED_NODE=%AGENT_DIR%..\desktop\resources\bin\node.exe"

if exist "%BUNDLED_NODE%" (
    "%BUNDLED_NODE%" "%AGENT_DIR%agent.js" %*
) else (
    node "%AGENT_DIR%agent.js" %*
)

pause
