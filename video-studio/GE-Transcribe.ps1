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
if (!(Test-Path 'GE-Video-Catalog.json')) { throw 'Place GE-Video-Catalog.json in C:\yt-dip' }
if (!(Test-Path 'GE-Video-Catalog.original.json')) { Copy-Item 'GE-Video-Catalog.json' 'GE-Video-Catalog.original.json' }
if (!(Test-Path 'Videos')) { New-Item -ItemType Directory Videos | Out-Null }
& $python ge_sample_prepare.py --catalog GE-Video-Catalog.json --media-dir Videos --speech-model models/tiny
if ($LASTEXITCODE) { throw 'Transcription failed' }
Read-Host 'Press Enter to close'
