@echo off
setlocal
title GE Collector 0.5.8 - Keep open
set "GE_MEDIA_ROOT=C:\yt-dip"
if not exist "%GE_MEDIA_ROOT%\.venv\Scripts\python.exe" goto missing
cd /d "%GE_MEDIA_ROOT%" || goto missing
set "PATH=%GE_MEDIA_ROOT%;%PATH%"
echo Starting GE Collector 0.5.8 using your existing archive and key.
".venv\Scripts\python.exe" "%GE_MEDIA_ROOT%\ge_transcription_service.py" --open
pause
exit /b
:missing
echo Cannot find the existing GE Python installation in C:\yt-dip.
pause
