@echo off
setlocal
title Medora Endoscopy Agent (Test Mode - Port 8000)

set "AGENT_DIR=%~dp0"
set "LOCAL_NODE=%AGENT_DIR%node.exe"
set "BUNDLED_NODE=%AGENT_DIR%..\desktop\resources\bin\node.exe"

if exist "%LOCAL_NODE%" (
    "%LOCAL_NODE%" "%AGENT_DIR%agent.js" %*
    goto :done
)
if exist "%BUNDLED_NODE%" (
    "%BUNDLED_NODE%" "%AGENT_DIR%agent.js" %*
    goto :done
)
node "%AGENT_DIR%agent.js" %*

:done
pause
endlocal
