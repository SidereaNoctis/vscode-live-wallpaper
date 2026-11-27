@echo off
setlocal
set "cwProject=%~dp0"
if not exist "%cwProject%.local-test\editor-sandbox\Code.exe" (
  echo Build the isolated editor with scripts/build-editor-lab.mjs first.
  pause
  exit /b 1
)
start "" "%cwProject%.local-test\editor-sandbox\Code.exe" --new-window "--user-data-dir=%cwProject%.local-test\interactive-editor" "--extensions-dir=%cwProject%.local-test\interactive-extensions" "--extensionDevelopmentPath=%cwProject%extension" --disable-updates --skip-welcome "%cwProject%examples\landscape.ts"
