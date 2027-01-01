@echo off
setlocal
for %%F in ("%~dp0*.vbs") do (
  start "" "%SystemRoot%\System32\wscript.exe" "%%~fF"
  exit /b 0
)
start "" "%~dp0index.html"
