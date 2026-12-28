# Grand Element development standards

These rules apply to all GE Studios website, Radio, MUSIC, FULL and LITE, Back Room, and DJ interfaces.

## Golden typography rule: preserve complete words

- Never split a human-readable word across lines, including button labels, navigation, titles and status text. Do not use emergency arbitrary word breaking or automatic hyphenation for UI labels.
- Wrap at spaces between complete words. Fit constrained controls by adjusting typography, available width, spacing or the responsive layout. A word must not be clipped or truncated to fit. Preserve usable touch targets and readability.
- For inherently long machine identifiers, file paths and access credentials, provide a readable, horizontally scrollable or copyable field rather than breaking the token. Never expose private credentials in public UI.
- Verify rendered labels, not just CSS declarations, on narrow phones, tablets, landscape and desktop. No overlap, cut-off words, or offscreen controls.

## Single source of truth

Modify original implementations, remove obsolete competing CSS and handlers, preserve approved functionality and settings, and use one coordinated main release. Verify actual production and complete responsive and offline testing before reporting completion.

## Current Back Room acceptance criteria

- Standalone MUSIC → RADIO must represent the real BLITZ broadcast, not a local preview or simulated queue. Use the existing DJ One control API; show current and upcoming songs, reorder, change track, playback and crossfade with server readback.
- Catalog destinations: RADIO (approved songs and playlist assignment), PLAYER, STORE, ALBUMS (one tab with FRONT and STORE album visibility, preserving their independent published flags). The live broadcast controls belong only under standalone MUSIC → RADIO.
- Every destination exposes the shared playlist LOAD and SAVE row above the song search row; permanent playlist edits use the one authoritative existing global playlist store. No new or parallel playlist database.
- Support album order, title A-Z and Z-A, duration, BPM, musical key, time signature and energy sorting/search; unavailable analysis must be explicitly unavailable, never invented.
- Preserve existing access-code scope, saved playlists, protected Bangers settings, and approved public playback.
- These criteria are requirements, not a declaration that all functions are implemented or deployed.

## Continuous playback and universal radio crossfade

- Website and Radio are views of one persistent playback session. Internal navigation must not restart audio, change a selected track/album, reset position, or create a second audible player. Highlight the actual playing track in the website view. Start the station where browser autoplay permits; otherwise continue after the first real user interaction.
- Confirm which engine supplies audible public Radio before making a station change. The primary should be the original BLITZ automation, not an independent static program masquerading as live. Preserve working fallback until BLITZ is verified. Do not silently substitute another queue.
- Restore default song-to-song crossfade to 8 seconds of overlapping fade-out and fade-in, and use a separately adjustable 2-second station ID transition. Keep the existing Liquidsoap annotation/rotation pipeline and Vault settings; no independent browser-only broadcast fade. Both DJ Booth and Back Room standalone Radio use the same live control endpoint. Verify persisted values and measure actual encoded audio overlap before declaring success.
- Back Room standalone Radio controls the actual current track and upcoming queue, reorder, replace, skip, and both fade values. Live DJ performance, microphone, samples, mixer and Video Creator belong in owner-only /studio/ using the same existing BLITZ control and audio bus. Preserve the original BLITZ DJ Booth unchanged as a reference and verify real transport/readback before declaring live audio functional. /backroom/ MUSIC → VIDEO administers approved public video records only.
- Crossfade is a mixing choice, not guaranteed anti-copy protection.

## GE LITE and entry selection

- LITE is a functional online Radio and saved music player, not an offline-only mockup. Compact FULL and Blue Sun website navigation in header; two compact rows of basic controls. Use the existing public BLITZ stream controller and saved-library engine, not another station or storage database. Preserve Gate/access restrictions. Do not fetch EQ, ship, animated backgrounds, visualizers, games or full catalog on LITE startup; request now-playing metadata sparingly while actually listening. Protected online music/download controls use the existing authorized MUSIC interface until the shared lightweight access UI is verified.
- First normal visit asks FULL or LITE instead of language; retain manual language settings in ABOUT. Remember entry mode separately from offline package selection. No forced prompt inside QR or embedded views. Low-data assets must be measured and tested; saved package sizing and uninterrupted navigation are not considered resolved by this release.
