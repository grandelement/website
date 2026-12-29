# GE Studio: Facebook links on iPhone and desktop

Studio r8 uses the existing authenticated GE Back Room Publisher to retrieve an authorized Facebook MP4, then the shared FFmpeg browser engine to extract a 96 kbps stereo MP3 on your device. No local helper, app installation or computer is required. Keep Studio in the foreground through extraction. The first browser encoder download may take some time.

## Meta access (one-time server configuration or session token)

Meta must authorize access to the video through its official Graph API. A share link by itself does not grant video download permission. Use only your own or authorized non-music material. See the [Meta Video API](https://developers.facebook.com/docs/graph-api/reference/video/) for authorized video permissions. For user-owned videos, the appropriate user access token may require the user_videos permission; use a valid Page token where applicable.

The site administrator may set the Worker secret GE_META_ACCESS_TOKEN (never a GitHub file). Alternatively, use the Samples Advanced password field to temporarily enter a token you obtained from Meta; it is sent only to the authenticated GE Publisher, not stored in the browser catalog or GitHub. The password field is cleared when you reload. Do not send the token in chat. An invalid/expired token, video outside its permissions, or an opaque share link which does not redirect to a numeric video ID will produce a specific error. No scraping or login bypass.

## Use

1. Sign into Studio on your iPhone, open Samples and paste the authorized Facebook /reel/, /videos/ or /watch?v= link (or a share link that redirects to a supported video).
2. Confirm the authorization checkbox and press ADD LINK. If Meta access is not configured, Advanced opens. Enter an authorized token there, or configure the server secret.
3. Wait for retrieval, extraction, decoding and local storage. The clip is loaded into the existing sample mixer; press PLAY to audition privately. Permission for public Radio use still must be reviewed separately.
4. Mobile limit: 24 MB MP4, three minutes maximum, foreground Safari/Chrome with WebAssembly worker support. For larger authorized material, use a local file upload or standalone desktop preparation tool.

The sample database remains device-local. Original media is not uploaded to GitHub and no link is falsely saved as an audio record. Use existing folder/metadata backup controls to retain your catalog. The standalone r7 Python tool remains usable independently for preparing local media on a computer; it is not part of ADD LINK in r8.
