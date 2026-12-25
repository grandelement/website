# GE Video Studio — direct browser creation

Open Back Room → Music → Video. Select the song, choose its original local
audio file, select the EQ, artwork, intro, outro and resolution, then click
**CREATE VIDEO**. Use MP4 in desktop Chrome or Edge when supported; the
browser uses H.264/AAC when available, otherwise its supported MP4 codec.
WebM is explicitly selectable. Rendering runs locally in approximately real
time. Keep the tab visible. No audio is uploaded, no BLITZ stream starts and
the original Radio EQ draws the effects in an isolated browser frame.

For more than one song, select the matching original files and choose an
output folder in desktop Chrome or Edge. For a single song, the resulting
video downloads directly by default; you can optionally save to a folder
such as your locally synced Google Drive Video / Song Visualizers folder.
Choose 720p if the machine cannot sustain 1080p. The desktop renderer below
remains available for offline, deterministic H.264/AAC encoding via
**Advanced desktop batch renderer → SAVE RENDER SETTINGS (JSON)**.
The JSON is not a playable video.

---

# GE Video Studio — song visualizer mode

The original Radio EQ is the only visual renderer. The local capture entry point supplies measured frequency bins from your own local recording, the published EQ profile from the owner job, and an explicit frame clock. It never contacts BLITZ, downloads music, or grants access to any site recordings. Audio is included directly from the chosen local file, not reconstructed. This is the new song-by-song mode; the existing clip montage renderer remains available for its separate purpose.

## Owner workflow
1. In Back Room > Music > Video, choose one song, a whole album, or select all recordings. Choose the effect, intro, automatic or manual outro, animated title, resolution, background fit.
2. Export the **GE-video-job.json** instruction file. It does not contain audio, login credentials, or frames.
3. On a computer with the complete GE website checkout and your own local song and artwork files, install Python 3.10+, FFmpeg/FFprobe, and the dependencies below. Install Chromium once. No recurring hosting fees.
   ```sh
   python3 -m pip install numpy playwright
   python3 -m playwright install chromium
   ```
   On Mac/Windows use an operating system/Python version supported by Playwright. Older Macs may require a newer computer. The GUI also needs Tkinter.
4. Double-click GE-Video-Studio.command on a supported Mac or GE-Video-Studio.bat on Windows (or run `python3 video-studio/ge_video_picker.py` on Linux). Choose the exported job, the local GE root, and the desired output folder. Optionally choose your own background or logo; otherwise the renderer uses album art and GE Blue Sun.
5. Render and review. Output is a standard H.264/AAC MP4. Default is 1080p 30fps. Portrait and 720p options are available. Long track renders are streamed frame by frame and can take significant time; no cloud compute is required.
6. Upload the approved MP4 to your YouTube channel. Back Room > Music > Video: choose the recording and enter the YouTube URL. Use the top PUBLISH VIDEO button to explicitly publish. Public /video shows only published records.
7. If you also want a downloadable copy, save it in your authorized Drive folder (for GE, the existing Video / Song Visualizers archive, if synced by Drive for desktop). Only after deliberately sharing a particular file publicly, add its Drive ID and check Allow public download. Drive remains optional archive storage, not the primary video host. Do not share the entire private Drive.

Command-line alternative:
```sh
python3 video-studio/ge_render_screensaver.py --job GE-video-job.json --music-root "/path/to/GE/site" --output-dir "/path/to/GE Videos"
```

Add `--background "/path/to/image.jpg"` or `--logo "/path/to/logo.png"` when desired. `--square-logo` retains original custom logo shape. `--validate` checks the full job and local file availability without rendering. Existing MP4 files are not overwritten without `--replace`. All file paths must resolve locally; missing files stop the job. No source media is downloaded.

Auto outro checks the actual shared effect history, conservatively waiting until the remaining measured rings clear the visible field. A 600-second safety limit fails clearly if the effect never clears; use a manual outro or a different speed. The same published profiles, frequency mapping and rendering code are shared, but offline FFT sampling and the device's live analyzer can have small differences. Video capture requires a supported local Chromium install. Test a short track and compare to Radio before batch rendering the entire library. Archive size and rendering speed depend on track length and machine.
