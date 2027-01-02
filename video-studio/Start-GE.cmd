@echo off
setlocal
cd /d C:\yt-dip || exit /b 1
set "GE_MEDIA_ROOT=C:\yt-dip"
set "PATH=C:\yt-dip;%PATH%"
if /i "%~1"=="--install" (
  schtasks /Delete /TN "GE Local Service" /F >nul 2>&1
  reg add "HKCU\Software\Classes\gecollector" /ve /d "URL:GE Collector" /f
  reg add "HKCU\Software\Classes\gecollector" /v "URL Protocol" /d "" /f
  reg add "HKCU\Software\Classes\gecollector\shell\open\command" /ve /d "cmd.exe /c C:\yt-dip\Start-GE.cmd" /f
  exit /b
)
".venv\Scripts\python.exe" -u ge_transcription_service.py >>ge-service-supervisor.log 2>&1
