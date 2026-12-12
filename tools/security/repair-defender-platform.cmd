@echo off
REM Defender platform update repair (error 577, step-up after sfc/DISM).
REM Right-click > Run as administrator. ASCII only on purpose (codepage rule).
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0repair-defender-platform.ps1"
echo.
pause
