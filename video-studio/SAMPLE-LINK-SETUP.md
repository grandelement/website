# GE Studio: Facebook sample import

The public website is a static site. Its existing private Cloudflare Workers cannot execute native Python or FFmpeg. The importer runs locally on the computer hosting Studio, independently of BLITZ and the iMac Drive upload helper.

1. Install Python 3.9+ and FFmpeg/FFprobe (including the libmp3lame encoder) on your computer. Download `ge_sample_link.py` and `ge_sample_prepare.py` from this directory into the same folder.
2. Set the environment variable `GE_META_ACCESS_TOKEN` to your own Meta Graph API token authorized to read the video. Never paste it into Studio or commit it to GitHub. The Graph API version defaults to v23.0; set `GE_META_GRAPH_VERSION` if your Meta application uses another supported version.
3. Run `python3 ge_sample_link.py` (Windows: `py -3 ge_sample_link.py`) and keep the terminal open.
4. On the same computer, open Studio → Samples. Confirm the video is yours or authorized non-music content, paste the Facebook video URL, and press ADD LINK. Grant browser local-network access if requested. If Meta returns an authorized downloadable video, the helper retrieves it, extracts a 96 kbps MP3 with the existing FFmpeg engine, and returns it to Studio. Studio verifies decoding and saves it to the existing private browser library.
5. Press PLAY to audition. Broadcast permission and credit still must be reviewed separately.

Canonical numeric /videos/ or /reel/ links and /watch?v= links are supported. Share links work only when Facebook redirects to a supported numeric video URL. Meta must return the source field for that video; a login-only page, opaque share address, third-party protected music, removed video, or inaccessible private video will not be downloaded. There is no authentication bypass. If the helper cannot reach Meta, a clear error appears and the link stays in the input for retry.

The helper listens only on the loopback address and does not upload media, tokens or metadata to GitHub. It supports one import at a time, with a 128 MB source size and ten-minute duration limit. Cancellation stops the browser request; a running local FFmpeg job may finish before the helper accepts another import.

Phone/tablet browsers cannot access a helper running on a different computer through loopback. Use the local desktop importer and export a folder backup, or import your authorized media file on the phone/tablet. No shared remote Python host is configured. Browser storage is device-local; retain separate backups.
