@echo off
setlocal
title GE local service supervisor
set "GE_MEDIA_ROOT=C:\yt-dip"
cd /d "%GE_MEDIA_ROOT%" || exit /b 1
set "PATH=%GE_MEDIA_ROOT%;%PATH%"
if not exist ".venv\Scripts\python.exe" goto missing
if not exist "ge_transcription_service.py" goto missing
if /i "%~1"=="--install" (
  schtasks /Create /TN "GE Local Service" /SC ONLOGON /TR "C:\yt-dip\Start-GE.cmd" /RL LIMITED /F
  if errorlevel 1 exit /b 1
)
:monitor
powershell -NoProfile -Command "try { $r=Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 http://127.0.0.1:8765/health; exit 0 } catch { if ($_.Exception.Response) { exit 0 }; exit 1 }"
if not errorlevel 1 goto wait
echo [%date% %time%] Starting local service>>ge-service-supervisor.log
".venv\Scripts\python.exe" -u "ge_transcription_service.py" >>ge-service-supervisor.log 2>&1
echo [%date% %time%] Service exited with code %errorlevel%>>ge-service-supervisor.log
:wait
timeout /t 15 /nobreak >nul
goto monitor
:missing
echo Missing GE Python environment or service file.
pause
exit /b 1
