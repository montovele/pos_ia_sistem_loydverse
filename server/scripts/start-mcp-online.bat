@echo off
setlocal
set "SCRIPT=%~dp0start-mcp-online.ps1"
if not exist "%SCRIPT%" (
  echo No se encontro el script de inicio: "%SCRIPT%"
  pause
  exit /b 1
)
powershell.exe -NoProfile -ExecutionPolicy Bypass -NoExit -File "%SCRIPT%"
