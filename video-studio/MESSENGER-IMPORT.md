# Grand Element Facebook Messenger import

**Source of the GE clip library: conversations in Grand Element's Facebook Page Messenger inbox**, not the Grand Element website's public HTML. The generic site extractor is an optional secondary source only.

## Obtain an authorized export
1. In Facebook, switch to the Grand Element Page (if supported).
2. Open Settings > Accounts Center (or Page download settings) > Your information and permissions > Export your information. Choose the correct Page/profile, **Messages** if offered, **All time**, **JSON**, and export to device.
3. If a Page export does not offer or contain inbox messages, do **not** assume the export includes them. Check the actual archive and use supported Meta Business Suite/Page messaging access or other authorized export mechanisms. Business Page message access and personal Messenger exports can differ. Meta Business Suite > Inbox is the place to review Page conversations.
4. Keep the original ZIP securely. This repository is public; do not upload the ZIP, private correspondence, personal contact information, or the script's extracted CSV/JSON outputs into GitHub.

## Run locally
Python 3.9 or newer:
```sh
python3 ge_messenger_import.py /path/to/facebook-export.zip --output ge-messenger-links.json --csv ge-messenger-links.csv
```
It reads the available `messages/**/message_*.json` records and extracts URLs found in message content or shared attachments, retaining conversation/sender/date in **local-only** metadata. It does not fetch videos, scrape accounts, identify copyright ownership, or decide that a permission was granted.

## Rights handling
The user states he obtained permissions with a tag/credit via Messenger. For bulk extraction, links from a conversation are **candidates** until the appropriate grant is tied to the individual clip. Once the user confirms an individual link, record `user-confirmed Messenger permission`, the proper @handle and agreed limits. Do not assume every URL in a thread is approved, or that tagging provides legal authority by itself.

## For video production
Store each source file by immutable clip ID; video project timelines reference IDs rather than hard-coded media paths. A replacement only changes the chosen clip asset for that timeline slot. Smooth slow motion requires motion-interpolated frames; export bitrate controls compression, not temporal fluidity. Use test segments to catch motion artifacts. Maintain both source frames and rendered versions, plus complete project manifests for future swap and re-render.

## Studio workflow (local review and radio samples)

- Open **/studio/** with the Back Room owner passcode. **DJ** controls Radio 1
  through the existing authenticated BLITZ relay; the original DJ Booth remains
  available as a reference. Radio 2 remains the existing public fallback.
- **Samples** accepts collector/export JSON or a pasted source link, and local
  media files you own or are authorized to use. Links with no media remain
  references, never silently downloaded. Export All Time when available to
  cover all conversations. The userscript can load older rows in the currently
  open conversation (0 = no step limit, stop after a stable oldest edge);
  Messenger may still withhold history, so this is not a guarantee of completeness.
- Import a metadata JSON before media. Files with an exact unique matching
  filename attach to that source record; otherwise use EDIT → ATTACH MEDIA.
  Source sender, original creator, credit, dates and permission scope are separate.
  Unknown fields stay blank. Color tags and mirrored-pattern candidates come
  from sampled local frames, not an object-recognition or transcription model.
- For a local folder of authorized videos, extract WAVs and trim quiet edges:
  ```sh
  python ge_sample_prepare.py "/path/to/my/media" --output-dir "/path/to/prepared"
  ```
  Import `GE-prepared-samples.json` before the prepared WAV files. The script
  requires locally installed FFmpeg and FFprobe. It does not identify speech,
  remove music, or grant permission. Optional `--vocals --model /path/to/local/demucs-model-repo`
  needs an already installed Demucs and local htdemucs model, and produces a
  vocal stem that may include singing and residual music. Review it before radio use.
- **Samples → LOAD**, then PLAY, previous/next, level and compression use the
  same Studio audio graph as microphone and backing. CUE is headphone monitoring.
  **DROP → ON TOP** uses the original BLITZ live bus, leaves radio music under
  the Studio master, and blocks unreviewed samples. Record actual permission
  and attribution first; the permission-request draft does not send automatically.
- **Video** in Studio uses the existing 30/60 FPS fixed-frame creator; artwork
  may be a local silent background video. Video-approved samples can be opened
  as the background from EDIT. A link without a file cannot be a video background.
  Use CREATE VIDEO (offline frame timestamps, no live preview/audio) for the
  smoothest export, or save desktop render instructions for the existing CPU
  renderer (currently supports still images and the standard EQ timeline, not
  every end screen or automated EQ option).
- **Back Room → MUSIC → VIDEO** only maintains the public website's video
  catalog with approved YouTube and optional Drive IDs. It does not upload to YouTube.
- Files and private metadata are stored in IndexedDB in that browser profile.
  Preserve your original media and regularly use BACKUP METADATA; a metadata
  export alone is not a media backup. Browser site-data clearing removes local
  samples. No private data goes to the public repository. This is not encrypted
  at rest or cloud synchronization.

### Private folder and audio preparation

- Samples → Import folder imports a local folder and, when present, its single
  GE-private-sample-metadata.json manifest. Repeated Messenger archive imports
  use their stable source IDs. Ambiguous filenames are left for manual attachment.
- Samples → Backup to folder (desktop Chrome/Edge) writes a new private subfolder
  containing each local media file and a catalog JSON written last. Select that
  folder to restore. Firefox and other unsupported browsers can export the JSON
  and keep the original clips on disk; no cross-device or online sync is performed.
  KEEP STORAGE requests persistent browser storage, which does not replace a backup.
- EDIT → PREPARE AUDIO extracts audio locally using the browser decoder and trims
  edges below a -48 dB RMS quiet threshold, retaining 120 ms of padding. It saves
  a separate WAV record and keeps the original video. This is not speech detection
  or background-music removal. Use the existing local FFmpeg/Demucs workflow for
  incompatible or long clips and actual vocal isolation. Review permission for the
  edited recording separately before it may go on air.

### Recover local media from the complete Meta archive

Use Meta's Messages JSON export with the full requested date range and media.
The local importer copies attachments already present in that export into a
private folder and produces a matching catalog, with no external video fetch:

```sh
python ge_messenger_import.py "Messenger.zip" --media-dir "GE-Private-Clips" --output "GE-Private-Clips/ge-messenger-links.json" --csv "GE-Private-Clips/ge-messenger-links.csv"
```

Choose the output folder in Samples → Import folder. Shared timestamps and
Messenger senders are recorded separately from the original creator. Missing
external Reel/media references remain in the catalog for review. Neither the
archive nor its JSON/CSV should be committed to the website repository.


### Large catalog and speech preparation

- The browser imports metadata in bounded transactions of 64 records, deduplicates
  source identities and shows a paginated catalog. Cancel stops after the current
  media file or metadata batch; already committed records are preserved.
- Select individual rows or SELECT PAGE and choose PREPARE SELECTED AUDIO to create
  separate WAV samples from local media. The queue reports failures without
  discarding successfully prepared files. Filter spoken/vocal candidates, video,
  audio, missing media or detected kaleidoscope candidates. Manual order is
  available under Sort; use the arrow controls to move entries. Sample level,
  voice EQ and compressor ratio survive a browser refresh.
- For optional local speech timecodes, install faster-whisper and obtain an
  appropriate local model through an authorized installation separately. Then:
  ```sh
  python ge_sample_prepare.py "authorized-clips" --output-dir "private-prepared" --speech-model "/path/to/local/whisper-model"
  ```
  Combine with `--vocals --model /path/to/local/demucs-repo` to prepare a vocal
  stem first. Neither option fetches models or media automatically. Automatic
  speech recognition may misidentify singing, words or speakers. It records
  estimated timecoded segments and trims only the edges around the first and last
  segment, with padding; interior pauses remain. Review the original and prepared
  sample, and record permission separately. The original creator remains a
  metadata field, not an identity guessed by speech recognition. In Studio,
  speech text becomes searchable and the timecodes appear in the sample editor.
