@echo off
setlocal
title GE Collector 0.5.27 installer
set "GE_MEDIA_ROOT=C:\yt-dip"
if not exist "%GE_MEDIA_ROOT%\.venv\Scripts\python.exe" (
  echo Existing GE installation not found in C:\yt-dip.
  pause
  exit /b 1
)
echo Close any currently running GE service window before continuing.
pause
powershell -NoProfile -Command "$ErrorActionPreference='Stop'; $root=$env:GE_MEDIA_ROOT; $base='https://raw.githubusercontent.com/grandelement/website/4d74940d62612100bf1442e655ab3d064581fde8/video-studio/'; $names=@('ge_transcription_service.py','ge_batch_media.py','ge_sample_prepare.py','ge-messenger-collector.user.js','Start-GE.cmd'); $stage=Join-Path $root ('.ge-update-'+[guid]::NewGuid()); New-Item -ItemType Directory $stage | Out-Null; try { foreach($f in $names){Invoke-WebRequest -UseBasicParsing -Uri ($base+$f+'') -OutFile (Join-Path $stage $f)}; if (!(Select-String -Quiet -SimpleMatch '@version      0.5.27' (Join-Path $stage 'ge-messenger-collector.user.js')) -or !(Select-String -Quiet -SimpleMatch 'radio_loops' (Join-Path $stage 'ge_transcription_service.py'))){throw 'Release is not deployed yet. Your files were not changed.'}; & (Join-Path $root '.venv\Scripts\python.exe') -m py_compile (Join-Path $stage 'ge_transcription_service.py') (Join-Path $stage 'ge_batch_media.py') (Join-Path $stage 'ge_sample_prepare.py'); if($LASTEXITCODE -ne 0){throw 'Downloaded Python files failed validation'}; $backup=Join-Path $root ('GE-code-backup-'+(Get-Date -Format yyyyMMdd-HHmmss)); New-Item -ItemType Directory $backup | Out-Null; foreach($f in $names){if(Test-Path (Join-Path $root $f)){Copy-Item (Join-Path $root $f) $backup}}; try {foreach($f in $names){Copy-Item (Join-Path $stage $f) $root -Force}} catch {Copy-Item (Join-Path $backup '*') $root -Force; throw}; Write-Host 'Installed 0.5.27. Existing videos and key retained.' } finally {Remove-Item -Recurse -Force $stage}"
if errorlevel 1 (
  echo Installation failed. Read the message above.
  pause
  exit /b 1
)
call "%GE_MEDIA_ROOT%\Start-GE.cmd"

