@echo off
cd /d "%~dp0"
if exist "release\Korda-win32-x64\Korda.exe" (
  start "" "release\Korda-win32-x64\Korda.exe"
) else (
  npm run dist:win
  start "" "release\Korda-win32-x64\Korda.exe"
)
