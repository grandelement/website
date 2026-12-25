#!/bin/bash
# Launch the local GE Video Studio picker. No network or uploader.
set -e
cd "$(dirname "$0")"
python3 ge_video_picker.py
