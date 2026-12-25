@echo off
cd /d "%~dp0"
py -3 ge_video_picker.py
if errorlevel 1 pause
