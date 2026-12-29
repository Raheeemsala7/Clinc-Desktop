@echo off
chcp 65001 >nul
title تثبيت خدمة ربط المنظار - ميدورا (Medora)

:: طلب صلاحية المسؤول (Run as Administrator) تلقائياً
net session >nul 2>&1
if %errorLevel% neq 0 (
    echo جاري طلب صلاحية المسؤول لتثبيت الخدمة المخفية...
    powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b
)

cls
echo ========================================================================
echo    تثبيت خدمة ربط جهاز المنظار بمنظومة ميدورا (Medora Endoscopy)
echo ========================================================================
echo.
echo  - لا تحتاج لتثبيت Node.js (مرفق مدمجاً داخل المجلد).
echo  - تعمل الخدمة مخفية 100%% بصلاحية SYSTEM مع إقلاع الويندوز على بورت 8000.
echo  - تكتشف عنوان لابتوب الدكتور تلقائياً على الشبكة حتى لو تغيّر الـ IP!
echo.

set "DOC_IP="
set /p DOC_IP="ادخل IP لابتوب الدكتور (أو اضغط Enter للبحث التلقائي في الشبكة - مستحسن): "

if "%DOC_IP%"=="" (
    set "SERVER_URL=auto"
) else (
    echo %DOC_IP% | findstr /i "^http" >nul
    if %errorLevel% equ 0 (
        set "SERVER_URL=%DOC_IP%"
    ) else (
        echo %DOC_IP% | findstr ":" >nul
        if %errorLevel% equ 0 (
            set "SERVER_URL=http://%DOC_IP%"
        ) else (
            set "SERVER_URL=http://%DOC_IP%:4000"
        )
    )
)

echo.
echo جاري التثبيت والتشغيل...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-autostart.ps1" -MedoraServerUrl "%SERVER_URL%" -AgentPort 8000

echo.
echo ========================================================================
echo اضغط أي زر لإغلاق هذه النافذة...
pause >nul
