# Grand Element Radio OFFLINE · unified clean rebuild

## System ownership

- One existing Radio player, not a second audio transport.
- One existing MUSIC workspace with four actions: ALL MUSIC, CHECKED SONGS, PLAYLIST, UPDATE MISSING. The front Radio OFFLINE button is merely a shortcut into that same MUSIC screen.
- One replacement offline manager at radio/offline-manager.js. Responsible for explicit authorized downloads, retry, stop, non-destructive selection union, catalog validation, and song/station verification.
- One replacement service worker at radio/sw.js. Responsible for atomic offline shell installation, essential graphics, cached start, local media playback and byte ranges.
- No new Cloudflare storage; no new backend, catalog, access-code system, or paid content infrastructure. All existing songs use their published URLs.
- Existing ge-radio-media-v4 downloads and localStorage playlist/access/selection keys must be preserved. No destructive cache or localStorage clearing.

## Offline completeness

A READY state requires: installed updated service worker; verified saved Radio index; script/style catalog startup files; all essential album covers, logo and default visual background; the selected authorized recording set; the station ID audio set; and the saved activation. A partial download never claims READY. A device may have a working partial set of recordings even while displaying PARTIAL.

All 55 decorative animated backgrounds are intentionally excluded from the auto-download package. Only the default background is required.

## Listener display privacy

The OFFLINE download UI shows only status, percent, estimated time remaining and a progress bar. No total file counts, song counts, failed file counts or filenames in progress/status text. Percent remains at or below 99% until verification succeeds. Internal diagnostic objects may include missing paths but do not print them in MUSIC.

This is only UI privacy; it is not a claim the public GitHub music inventory is confidential.

## Device acceptance test

1. On an iPhone, open the installed GE Radio Home Screen app with Wi-Fi on. Tap Radio OFFLINE. Confirm it opens MUSIC's same OFFLINE panel.
2. Enter a code that authorizes OFFLINE. Choose CHECKED SONGS. Download. Confirm percent, ETA and progress bar, without filename/track counts.
3. Confirm the screen says READY only after verification and that a selected recording plays and NEXT advances.
4. Close the app completely, switch Airplane Mode on, launch the same Home Screen icon. Confirm Radio opens without a network delay and plays the cached recording. Check album art, next, station IDs, seeking and SUN LAB SPECTRUM/WATERFALL.
5. Reconnect Wi-Fi. Choose ALL MUSIC or PLAYLIST, download. Interrupt with STOP, verify PARTIAL and previously saved songs remain. Choose UPDATE MISSING and verify it resumes without re-downloading existing songs.
6. Expire/revoke the code and confirm no new downloads can begin; the already saved recordings must remain usable offline.
7. If any step fails, do not declare production READY; preserve the current live version and diagnostics.

Automated Node/worker tests certify design invariants only. They cannot certify storage quota/eviction or a physical iPhone's Airplane Mode launch.


## Compact data dock acceptance (unpublished 2026-12-21)

- iPhone portrait, smallest supported portrait viewport, iPad and desktop: centered OFFLINE in a single thin data row, all permitted utility icons on one row, no blank slots, labels and footer visible. Open EQ from background options; all existing effects remain available.
- On a fresh browser without a known connection type, confirm the prompt appears before live playback and explains that the connection could use mobile data. Test no downloads and existing authorized downloads; choose SAVED MUSIC and ALLOW DATA separately. Check that OFFLINE opens the original MUSIC download choices.
- On a browser reporting Wi-Fi and cellular, begin real Radio, change network to cellular, verify native stream source is released and no radio retry or new download occurs without consent. With authorized saved songs, play from existing cache only; without saved songs, stay paused. Switch back to Wi-Fi; a manually forced OFFLINE lock must not be changed. Verify permission resets on reported handoffs, including a return to cellular. Test actual iPhone Safari / installed app (network type is frequently unknown), airplane mode, background/resume, denied autoplay, no SW controller, cold launch and manual lock release.
- Check browser network inspector and native audio behavior. Compare observed session meter for ordinary requests and explicit download chunks; do not treat hidden native-stream bytes as a reliable actual bitrate or zero cellular usage. Browser restrictions make OS-level enforcement impossible; no billing guarantee.
- Verify old media cache, Gate and authorized offline downloads remain intact. Run `node tests/ge-radio-data-dock.test.mjs` for policy and worker contract before rendered/browser QA. Do not deploy until the device matrix and prior BLITZ checks pass.

### Ship View — short wide car-stereo regression
- At a 2:1 and 2.4:1 Firefox/Android landscape viewport, confirm the cockpit ratio stays fixed, gutters are black, and all seven right-hand controls (including MUSIC) stay within the right console.
- Check the background on/off, per-song change, rotation, hidden HUD and reappearance. No star image may paint outside the stage; Player View must still use the selected full-viewport background.
- Open MUSIC from the cockpit, close it, and confirm it is the same catalog/queue and that playback and access state are unchanged. Test CODE and SHARE separately.
- Confirm there is no TEST GATE or SUN LAB utility strip in the cockpit for guests, coded users or owners. The remaining owner test in the EQ editor must require the explicit local owner demo grant.

### Lite player song lists
- On a short landscape car stereo and portrait phone, verify compact full-width controls, no RADIO / MUSIC subtitle or redundant device label, and no extra pickers below playback.
- Browse SAVED and tap a song. Only saved files should be listed and no online catalog request should be made. BACK without selection does not stop the current song.
- Browse MUSIC on a connected device. Confirm Bangers, All Songs, available playlists, song buttons and order. Selection plays through the existing protected preview transport, returns to the main Lite controls, and does not bypass expired or restricted Vault access.
- Confirm switching RADIO / SAVED / MUSIC stops the prior source, selection continues in the chosen order, and FULL and explicit DOWNLOAD MUSIC still route to the full player.
