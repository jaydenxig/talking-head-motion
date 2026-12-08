@echo off
rem talking-head-motion one-click setup for Windows. Double-click to run.
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0skills\talking-head-motion\template\tools\install-windows.ps1"
echo.
pause
