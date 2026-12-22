@echo off
title FLACie setup
if not exist "%~dp0setup-pc.ps1" (
  echo The files are still inside the zip. Right-click the zip, choose Extract All, then open setup.cmd in the new folder.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup-pc.ps1" %*
echo.
pause
