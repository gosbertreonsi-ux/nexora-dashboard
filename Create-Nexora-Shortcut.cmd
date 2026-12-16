@echo off
setlocal
set "NEXORA_SHORTCUT_ROOT=%~dp0"
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $root=$env:NEXORA_SHORTCUT_ROOT; $target=Join-Path $root 'Launch-Nexora.cmd'; if (!(Test-Path -LiteralPath $target)) { throw 'Launcher missing' }; $desktop=[Environment]::GetFolderPath('Desktop'); if (!$desktop) { throw 'Desktop unavailable' }; $link=Join-Path $desktop 'Nexora.lnk'; if (Test-Path -LiteralPath $link) { throw 'Nexora shortcut already exists; remove it manually if you want to replace it.' }; $shell=New-Object -ComObject WScript.Shell; $item=$shell.CreateShortcut($link); $item.TargetPath=$target; $item.WorkingDirectory=$root; $item.Description='Launch the local Nexora workspace'; $item.Save(); Write-Host 'Nexora desktop shortcut created.'"
if errorlevel 1 pause
