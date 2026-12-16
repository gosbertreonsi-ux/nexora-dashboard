@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Node.js 22 or newer must be installed.
  pause
  exit /b 1
)
node.exe scripts\desktop-launcher.cjs
if errorlevel 1 (
  echo Nexora could not start. Review the messages above.
  pause
  exit /b 1
)
