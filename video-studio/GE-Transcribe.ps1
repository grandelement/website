$ErrorActionPreference = 'Stop'
Set-Location 'C:\yt-dip'
$env:PATH = "$PWD;$env:PATH"
if (!(Test-Path '.venv\Scripts\python.exe')) { py -3 -m venv .venv; if ($LASTEXITCODE) { throw 'Python 3 installation required' } }
$python = '.\.venv\Scripts\python.exe'
& $python -m pip install faster-whisper
if ($LASTEXITCODE) { throw 'Dependency installation failed' }
Invoke-WebRequest -UseBasicParsing 'https://raw.githubusercontent.com/grandelement/website/main/video-studio/ge_sample_prepare.py' -OutFile 'ge_sample_prepare.py'
& $python -c "from huggingface_hub import snapshot_download; snapshot_download('Systran/faster-whisper-tiny',local_dir='models/tiny')"
if ($LASTEXITCODE) { throw 'Model installation failed' }
Invoke-WebRequest -UseBasicParsing 'https://raw.githubusercontent.com/grandelement/website/main/video-studio/ge_batch_media.py' -OutFile 'ge_batch_media.py'
Invoke-WebRequest -UseBasicParsing 'https://raw.githubusercontent.com/grandelement/website/main/video-studio/ge_transcription_service.py' -OutFile 'ge_transcription_service.py'
& $python ge_transcription_service.py
Read-Host 'Press Enter to close'
