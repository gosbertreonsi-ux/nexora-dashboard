@echo off
setlocal
cd /d "%~dp0"
if not exist "Native-Wake-Word.ps1" (
  echo Native-Wake-Word.ps1 is missing. Copy the reviewed script beside this launcher.
  pause
  exit /b 1
)
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0Native-Wake-Word.ps1" -EnableAI -SessionMinutes 120
if errorlevel 1 pause
