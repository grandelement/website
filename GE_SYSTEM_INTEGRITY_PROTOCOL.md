# GE System Integrity Protocol

This standard supplements the existing GE Radio protected standard. One canonical implementation per control; original-source corrections, no duplicate handlers or competing overrides. One coordinated release on MAIN; do not promote a candidate with known defects or incomplete required acceptance checks.

## Control audit
1. Generate the read-only source control inventory (tests/ge-control-inventory.mjs). Record source, line, element, identifier and accessible label. Inventory occurrences are not functional passes. Add runtime-generated controls and shadow DOM to browser scenario coverage.
2. For each control identify owner, permitted modes, blocked modes, input, expected effect, failure behavior, and postcondition. Use the same state guard for buttons, gestures, keyboard and Media Session proxies. No fake success or silent mode switches. Preserve the active playback when an action is invalid.
3. Run existing core integrity checks and all applicable regression/browser tests. Required device classes: phone portrait/landscape (including physical iPhone Safari), tablet and desktop. Include Radio, Player, offline saved music, code access, screensaver, language, interrupted download and reconnect. Verify actual audio progress, no duplicate actions, no unreachable buttons, and no loss of existing downloaded music. Audit the full linked application, not only index markup.
4. Review inventory coverage and resolve failures before promotion. Source-only tests, syntax checks, and CI on MAIN alone do not certify pre-deployment readiness. Verify deployed revision and repeat production smoke checks. Keep release status explicit: candidate, test pass, deployed, production verified.

## Initial state rules
- Live/connecting Radio: NEXT/PREVIOUS must not switch to personal music. Brief status; preserve station. Screensaver PLAY uses Radio start/stop when Radio is selected.
- Offline: only activated local library navigation; no online fallback. Gate restrictions on new downloads remain intact.
- Language dismissal: trusted user event may activate pending Radio synchronously; never restart stopped Radio, switch personal music, bypass Gate, or manufacture autoplay permission.
- Background: default ON; indicator follows saved actual background enabled preference independently of options panel expansion.

Full control-by-control browser acceptance and physical device sign-off are outstanding. Existing automated tests and this initial inventory do not certify complete functional coverage.
