@echo off
setlocal
set "bundle=%~dp0"
if exist "%~dp0release\daily-adapter\daily-workbench.mjs" set "bundle=%~dp0release\"
if not exist "%bundle%Vesper Drift-win32-x64\Vesper Drift.exe" (
  echo Build Vesper Drift with npm run release first.
  pause
  exit /b 1
)
set "ELECTRON_RUN_AS_NODE=1"
"%bundle%Vesper Drift-win32-x64\Vesper Drift.exe" "%bundle%daily-adapter\daily-workbench.mjs" connect %*
if errorlevel 1 (pause & exit /b 1)
pause
