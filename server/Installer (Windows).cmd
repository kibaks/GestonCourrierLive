@echo off
rem Installe l agent de numerisation ARMP sur ce poste Windows.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-agent-windows.ps1"
echo.
pause
