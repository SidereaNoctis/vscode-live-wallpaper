@echo off
setlocal
set "bundle=%~dp0"
if exist "%~dp0release\daily-adapter\daily-workbench.mjs" set "bundle=%~dp0release\"
set "runtime=%bundle%Vesper Drift-win32-x64\Vesper Drift.exe"
if not exist "%runtime%" set "runtime=node"
set "ELECTRON_RUN_AS_NODE=1"
"%runtime%" "%bundle%daily-adapter\daily-workbench.mjs" restore %*
if errorlevel 1 (pause & exit /b 1)
echo Reload your VS Code window to finish.
pause
