# GE Studios — Radio release acceptance checklist

Audit basis: owner requests in the December 2026 Radio thread, including the screen recording and subsequent clarification that the album introduction must use the actual top-level /radio/ document. This file is the release acceptance record, not a second configuration system.

**No item is complete until verified on the live site.** All boxes intentionally remain open; evidence below distinguishes source, automated checks and unimplemented behavior. Do not mark an item complete simply because a commit exists.

## 1. Album entrance
- [ ] Blue Sun keeps zooming and moving while visible; no intermediate stationary hold. (Continuous mathematical scale verified at 390×844, 768×1024, 1280×800 and 844×390.)
- [ ] Sun gradually fades as the album planet appears. (Sun reaches zero opacity in the motion function; physical iPhone rendering unverified.)
- [ ] Album planet continuously approaches and stops only at the intentional reading screen. (Strictly increasing approach scale verified at all four viewports.)
- [ ] Actual album artwork, centered responsive title, year, energy and published album biography; no text outside planet. (Source implemented; Aether biography absent from published settings; do not invent it.)
- [ ] PLAY invokes actual Radio Music transport synchronously in a trusted tap, starts music during final continuous inward zoom/fade, and never opens a second player. (Source implemented; real audio/gesture timing unverified.)
- [ ] /aether/ and all album links arrive at top-level /radio/, clean final URL, no page reload after music begins. Ordinary Radio QR remains functional. (Source implemented; browser fixture updated to test actual architecture.)
- [ ] Slow catalog, image or audio loading and reduced-motion behavior remain accessible without misleading playback confirmation or frozen flight.
- [ ] Radio 66 latest album experience: preserve the Blue Sun fly-through and album approach. When the selected album planet appears, start the actual existing music-reactive EQ as soon as the album audio is playing (one trusted PLAY tap when required by browser policy). Transition the planet into the existing 15-second MUSIC HUD auto-hide screensaver, using the same artwork, background, Sun Lab/EQ settings, live analyzer and audio transport. Keep the album planet in space as the centerpiece; never replace it with the Blue Sun or create a separate effects renderer. Preserve the approved album introduction and metadata. No hard cut, duplicate audio, artificial/fake EQ, page reload or intervening ordinary Radio screen. Outside tap restores normal controls; preserve existing gestures. (New owner requirement, not implemented.)

## 2. Screensaver and effects
- [ ] Center single tap alternates between Blue Sun and the currently playing song's album planet with a smooth crossfade in both directions. Keep the same center position, effects, live analyzer, background and uninterrupted audio; no reload, playback restart, abrupt image swap or HUD reveal. Album-link arrivals begin in album-art mode; ordinary Radio retains the Blue Sun default. In album-art mode, follow actual playing track changes with the same crossfade. Preserve separate selectable GE logo, body, ship and Soul comet transparent cutout modes and pure-effects mode without inserting them into the requested two-state tap toggle. Outside tap returns to player controls. (Radio 65 requirement clarified in Radio 66 on December 15; not implemented.)
- [ ] Verify artwork follows the actual playing track, including next/previous, shuffle and album changes, as part of the center-tap crossfade contract above. (Not implemented.)
- [ ] Center object pinch shrinks to zero and expands again while effects remain independent. (Current pinch scales the full Sun with minimum .35; incomplete.)
- [ ] Cutout/pure-effects modes originate effects at zero radius rather than the planet edge. (Not implemented; existing renderer retains radius-based geometry.)
- [ ] One tap outside the center returns to the player. Preserve existing swipes, pinching, dragging, auto-hide, EQ settings and playback. (Existing controls require end-to-end testing.)
- [ ] One-finger double tap reveals controls immediately while Sun completes return motion. (Source implemented; actual iPhone test outstanding.)
- [ ] First reveal previous/play/next, then fade remaining rows with short delay. (Not implemented.)
- [ ] Two-finger double tap pauses the active Radio, Player, MUSIC and offline transport, never resumes/restarts or interferes with gestures. (Source and targeted recognizer tests exist; actual devices unverified.)

## 3. Music, cues and Store
- [ ] Aether shared album is exactly ten approved master recordings in album order, no extra Journey I/II/III files. (Ten configured paths verified.)
- [ ] Journey master title changes at 0, 347250 and 653250 ms; seek/select each section; continuous full recording in PLAYER and OFFLINE. (Manifest and source verified; real playback unverified.)
- [ ] Radio broadcasts only Journey II, 347250–653250 ms of master, without spilling into Part III; BLITZ and public website routes both checked. (Configured cue length 306000 ms; full station verification outstanding.)
- [ ] Individual Journey I, II, III remain Store products only; preserve original audio, no accidental changes to purchase/download rights. (Store paths verified; transaction and entitlement tests outstanding.)
- [ ] Future cue markers can be edited, saved and tested in the existing Back Room; no extra configuration source. (Editing/saving not implemented.)
- [ ] Latest Prana: MAIN and candidate blob both 946457b2cb81f61487a11e03bd2c7dfa8735cc91, 12691329 bytes. Verify live media/cache version and playback. (GitHub verified only.)
- [ ] Maintain approved playlist order, curated Radio rotation, title/metadata, 33:33 Gate, share links and new recordings; do not overwrite latest Back Room playlist changes.

## 4. Access codes
- [ ] SELECT ALL MUSIC covers every current/future song and album using existing unrestricted Music grant, not a fixed track snapshot. (Source and Vault scoped-session tests passed.)
- [ ] Existing restricted codes and all expiry, revocation, use limits, offline/download rights and identities remain unchanged. Uncheck all-music must not silently expand privileges. Verify save/reload/readback in real Back Room. (Vault tests passed; browser verification outstanding.)
- [ ] Album bios publish through existing Back Room settings; no duplicated album description database.
- [ ] Radio 66 owner screenshots show live /aether/ still lists 13 recordings (master plus separate Journey I/II/III). Verify all permanent /album/ links use the owner-approved ordered album selection, not a storage-folder scan; Aether must show exactly ten master recordings, master Journey first, separate parts retained as Store products only. Candidate currently derives shared albums from the PLAYER selection; this does not establish a dedicated owner-editable album playlist.
- [ ] Place public /album/ playlist selection and ordering under the existing Back Room ALBUMS section alongside year, energy and biography. Integrate with the existing catalog, playlist and publishing architecture; no duplicate database or audio copies. Preserve independent PLAYER, Radio/BLITZ and Store selections. Verify save/reload and each permanent album link on production.
- [ ] For now, every permanent public album address must permit full album listening without an access code or 33:33 cutoff, including a fresh visitor and a visitor with an expired preview or unrelated restricted code. Restrict the exception to the published ordered recordings for the requested album; no owner/Vault grants, protected downloads, Store purchases, private playlists, BLITZ/Radio or general MUSIC access changes. Keep public album permission separate from the independent Radio and Music preview clocks; do not globally disable or reset the Gate. Test initial tap, next/previous, resume, cue seeking, switching away to protected music and Radio, and direct-link reload. (Scoped public listening candidate implemented; syntax and queue-scope tests passed; end-to-end playback and production verification outstanding.)
- [ ] Permanent public album URL contract: retain every published slug in GEMusicRouting.albumLinks (including /aether/); album identity must survive Radio, renderer, hosting and playlist architecture changes. Route all existing links through the single canonical album identity resolver to the current player implementation and owner-approved ALBUMS playlist; do not encode session grants, temporary engine URLs or song lists in permanent addresses. Preserve social preview metadata, old links, direct access and reload. Add release regression checks for all published slugs and independent album selections before promotion. (All 12 existing slugs retained; initial independent ALBUMS records migrated from approved PLAYER/catalog intersection. Back Room editor, end-to-end and production verification outstanding.)

## 5. Whole-site verification and release
- [ ] Distinguish stale test expectations from actual regression defects; preserve meaningful tests rather than deleting checks. Previous run: 9 suites passed, 26 failed, all completed.
- [ ] New top-level arrival share and browser fixtures test the actual native animation, explicit PLAY, exact queue, single document, and prior controls. (Updated fixtures; new CI result outstanding.)
- [ ] Review remaining baseline differences, including Back Room selection contract and protected Bangers master. A test failure is not authorization to overwrite owner's playlist.
- [ ] Check BLITZ automation and public stream; previous checks returned HTTP 503. Confirm Radio signal and transitions, never fake connected status.
- [ ] FULL and LITE offline play, cached assets and existing saved audio preserved. Verify no network requirement for saved playback.
- [ ] Real iPhone Safari (including autoplay policy), Android, tablet, desktop and screen rotation. Emulated viewport tests alone do not prove physical device behavior.
- [ ] Existing release branch only; reconcile current MAIN and preserve owner edits, no force push, no duplicate controllers or corrective override layers.
- [ ] Merge only after validation; verify deployed release identity, production /aether/ and /radio/, actual playback, gestures and Back Room access. No completed claims without production evidence.

Previous checked release: cc3f91125028eb78d4a6b1f1ae97ced795c1798d. Latest MAIN at audit: 9d261e82784ecdb65ff02a5b9a84209e8ca04730. No production deployment from this audit.
