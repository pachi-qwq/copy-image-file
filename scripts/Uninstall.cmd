@echo off
setlocal
set "COPY_IMAGE_FILE_SETUP=%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ". (Join-Path $env:COPY_IMAGE_FILE_SETUP 'messages.ps1'); Invoke-Setup -Operation uninstall"
exit /b %errorlevel%