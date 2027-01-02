# GE Studio Sample Editor — approved development roadmap
Round 1 — specification, 2027-01-02. Runtime implementation follows in coordinated main-branch commits. This document does not claim deployed functionality.

## Architecture and interface
Extend studio/samples.js and existing Studio markup/styles, database, mixer and Drive integration. No second catalog, duplicate audio engine, overlay repair CSS or independent application. Layout A: maximize waveform area; title button displays permanent sample number and title; FILES and title toggle the same in-place workspace between waveform and scrollable catalog. Selecting a row returns to waveform. Number left, title center, duration/status right. Search/filter, retain scroll position, current selection and draft. Thumb scrolling, desktop mouse and keyboard. Keep labels on one line. Close controls, outside dismissal and Escape for temporary panels; protect unsaved work. Visible actions FILES, TRIM, CLEAN, VOCALS, FX, transport, APPROVE & NEXT. Advanced controls hidden until needed. Responsive desktop/tablet/phone. Preserve existing mixer and radio positions.

## Round 2 — waveform
Decode actual audio; efficient multiresolution waveform peaks; pinch and cursor-centered wheel zoom, horizontal pan, click seek, mouse drag highlight, touch hold selection, draggable boundaries, precise time entry, loop selection, fit/zoom, snap zero crossing, cut/copy/paste/split/delete, undo/redo, keyboard shortcuts. Distinguish pinch/pan from selection; avoid page scroll capture outside waveform. Non-destructive edits; preserve original. Test gestures, selection and transport on touch and desktop.

## Round 3 — restoration
One-touch CLEAN preset with adjustable noise reduction, high-pass, normalization, compressor/limiter, silence detection and fades. VOCALS invokes local separation (Demucs or validated equivalent), preview and compare; never imply perfect isolation. FX exposes EQ, gate, de-esser, de-reverb where supported, pitch, speed, reverse, spectrogram. Apply to selection or whole file. Local GE service for heavy jobs, explicit progress, elapsed time, cancellation, recoverable errors; no UI freezes. Verify output and original integrity.

## Round 4 — production
100+ samples, efficient batch preparation and queue, suggested trims, transcription with word timing and text-based selection, markers, multiple derived clips, autosaved draft and edit history. RAW/DRAFT/READY in same authoritative catalog. Approve & Next saves then advances without redundant dialogs; skip and return; do not silently approve or publish. Permanent stable sample numbers, no renumbering on delete, reconcile cross-device conflicts. Keep subject, title, description, transcript, source and attribution; retain private notes privately. Test 100+ records, interruptions, recovery, duplicate detection and navigation.

## Round 5 — transfer
Collector selected exports and local master archive feed existing Studio import. Preserve original media and metadata, IDs, hashes, source, uploader vs creator, permission evidence and archive references. MP3 128 kbps approved derivative; do not truncate silently. Existing private Drive OAuth/folder and synchronization, no credentials or private media in GitHub, no new paid service. Drafts remain local unless explicitly configured otherwise. Verify actual uploaded bytes, catalog reconciliation, retry, offline caching, laptop/iPhone sync. Repository visibility remains a separate unresolved hosting/security task; never expose private archive. Public playback only with appropriate rights.

## Round 6 — DJ integration
Use existing sample channel and quick player; READY samples eligible for manual audition and authorized on-air use. Number lookup, previous/next, shuffle, one-shot/loop/hold, cue, gain, FX, ducking where appropriate; music continues uninterrupted. Preserve station IDs, BLITZ, playlist governance, crossfade and existing mixer behavior. Audition edited sample over current music without accidental broadcast.

## Round 7 — release gate
Test desktop Firefox, iPhone, iPad, portrait/landscape, 100+ records, large media, interrupted jobs, sync conflicts, permissions, no leaked tokens, responsive labels, dismissible overlays, audio routing and performance. Verify production deployment and actual version/commit. Report failures and unverified items. No paid changes without approval. Every round replaces or extends authoritative source directly, removes obsolete code, includes tests, and reports commit SHA and deployment status. No temporary competing implementations.
