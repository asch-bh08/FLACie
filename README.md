<p align="center"><img src="logo/flacie.png" width="160" alt="FLACie logo"></p>

# FLACie

A music player for your own lossless library, on the web, Android and Windows. It plays from Jellyfin (or a NAS, or Plex) and looks the
same everywhere. Retro mode plays it all on a classic iPod, a hi-fi or a Discman.

**What it does**
- One look on all three: a full-screen player that takes its colours from the cover, with the song's own waveform round the cover as the seek bar, lyrics, Up next and a file-info tab (format, bit depth, sample rate, live graphs).
- Search your whole library at once, with recent searches and Show only.
- Live stations made from your own library, always on: everyone on one hears the same second of the same song, and a skip is a request the others can answer.
- Playlists and favourites that follow you between devices; choose several songs at once; save the queue as a playlist; Undo for removals.
- Share a song or playlist as a link: whoever opens it signs in to FLACie and plays it from their own library.
- Android: offline downloads (pause, Wi-Fi only, space per album), Android Auto, the lock screen, a Jam with friends, and syncing a real iPod over USB.
- Accessible: checked against WCAG 2.1 AA on the web, screen-reader names on Android, reduced motion respected, keyboard shortcuts (press ? on the web).

Releases (APK for Android, the web image, the Windows app) are on the [releases page](https://github.com/asch-bh08/FLACie/releases); what changed in each is in [CHANGELOG.md](CHANGELOG.md).

| Folder | What | Built with |
|---|---|---|
| [`android/`](android/) | **FLACie for Android**: Modern (default) and iPod-style themes, lyrics, account sync, Sync mode for editing an iPod. The iPod engine is built in (`app/src/main/jniLibs`). | Kotlin, Jetpack Compose, Gradle |
| [`ipodsync/`](ipodsync/) | **The iPod engine** (reading, the verified writer, database signatures), the **FLACie desktop app** (Windows) with its installer, a web host, a CLI, and `IpodSync.Engine` — the engine as a native library for the Android app. | C#/.NET 9, MAUI, NativeAOT |
| [`logo/`](logo/) | The FLACie logo (`flacie.png`; `flacie-master.png` is the full-size original). | |

## FLACie Web (self-hosted)

The same player in a browser, and the same look as the phone app: search on top, your playlists in the sidebar, a full-screen player with
Autoplay, an Up next that shows what actually plays next, synced lyrics, a file-info tab (format, bit rate, sample rate), and a
"Listening on <device>" strip when another player on your Jellyfin account is playing. It is a small ASP.NET server (`ipodsync/src/FLACie.Server`,
built on `ipodsync/src/FLACie.Core`) and a multi-arch image: `ghcr.io/asch-bh08/flacie-web`.

**Sign in** with Jellyfin (a password, or Quick Connect: approve the six-digit code in any signed-in Jellyfin app) or, if allowed, a NAS (an SMB
share). The profile (services, playlists, favourites, preferences) lives in your Jellyfin user settings and on the NAS share
(`.flacie/profile-<user>.json`), the same place the phone app keeps it, so everything follows you between devices.

```yaml
# docker-compose.yml
services:
  flacie:
    image: ghcr.io/asch-bh08/flacie-web:latest
    container_name: flacie
    restart: unless-stopped
    ports:
      - "8080:8080"
    volumes:
      - ./flacie-data:/data        # sign-in keys, cover and lyrics cache
    environment:
      PUID: "1000"                         # optional: run as your own user (find yours with `id`)
      PGID: "1000"
      # required: your Jellyfin, the only one people can sign in with. Write JELLYFIN_URL=https://jellyfin.example.com in a file named .env beside this one
      FLACIE_JELLYFIN_URL: "${JELLYFIN_URL:?write JELLYFIN_URL=http://your-jellyfin:8096 in a file named .env beside this one}"
      # FLACIE_JELLYFIN_INTERNAL_URL: "http://jellyfin:8096" # optional: where the server itself reaches Jellyfin, if that differs from the address above
      # FLACIE_ALLOW_NAS_LOGIN: "true"     # optional: also allow signing in with a NAS (SMB share). Off by default: it makes the server connect to any address typed in.
```

Then `docker compose up -d` and open `http://<host>:8080`.

**Everything you need to host it** (Jellyfin only, NAS only, HTTPS, upgrading, backups, every setting) is in [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md); security notes are in [SECURITY.md](SECURITY.md). Setting it up with an AI assistant? Give it [llms.txt](llms.txt).

**Behind a reverse proxy or Tailscale Funnel.** The app reads `X-Forwarded-For/Proto/Host` from proxies on a private network (or the ones in `FLACIE_TRUSTED_PROXIES`), so it works behind Caddy, Nginx, Traefik or a Funnel on the same machine or network: proxy a hostname (not a sub-path) to port 8080 and make sure WebSockets are passed through (Blazor needs them). Caddy needs only
`flacie.example.com { reverse_proxy flacie:8080 }`. With Tailscale Funnel on a host that already uses port 443, give it its own HTTPS port:
`tailscale funnel --bg --https=8443 http://127.0.0.1:8080`.

**Optional download services.** Downloading is off on a new server. An administrator can switch on Dashboard > Downloads on this server > Allow
downloads (or set `FLACIE_DOWNLOADS=on`) and point FLACie at download services they run themselves; Search then has Download buttons for music
that isn't in the library. The addresses and keys are read from your profile and stay on the server; the browser only sees progress. FLACie includes no
music sources of its own. Only download music you own or have permission to download: copyright law applies to what you do with these
tools, and you are responsible for it.

**Connect and Jams.** Signed in with Jellyfin, the browser appears as a device next to your phone: control it from the phone, take over what the
phone plays, or start/join a Jam (Jellyfin SyncPlay; each user needs SyncPlay access in Dashboard > Users). A token that was borrowed from the
shared profile is replaced by one of the device's own (via an approved Quick Connect request), so every device shows up on its own.

## FLACie on Windows

The Windows desktop app now opens on the music player: the same FLACie Web server, packaged next to the app (`flacie-web` folder) and shown
inside the window, so the look and the features are identical to the web. A switch at the top changes between **FLACie** and the **iPod manager**
(the iPod tools described in `ipodsync/README.md`). The player's data (sign-in keys, caches) lives in `%LOCALAPPDATA%\FLACie\web`; it only listens on
127.0.0.1 and stops with the app. `ipodsync\tools\build-apps.ps1 -Windows` (and the installer) publishes it into the app folder.

## FLACie on an iPhone or iPad

There is no App Store app. FLACie Web works as one:

1. Open your FLACie address in **Safari** and sign in.
2. Tap **Share**, then **Add to Home Screen**, then **Add**.
3. Open FLACie from its new icon: it fills the screen, without Safari's bars.

Songs are controlled from the lock screen. Loudness is set with the iPhone's own buttons: Safari does not let a page change it, so the volume dial, the fade
between songs and the evened-out volume do nothing there. Songs cannot be kept offline in the web version.

## Building

- **Android app:** `cd android && ./gradlew assembleRelease` (JDK 17, Android SDK). See [android/README.md](android/README.md).
- **iPod engine for the Android app** (only when `ipodsync/src/IpodSync.Core` changes): on Linux or WSL,
  `ipodsync/tools/build-engine-android.sh` — rebuilds `libipodsync.so` straight into `android/app/src/main/jniLibs`.
- **Windows desktop app + installer:** `powershell -File ipodsync\tools\build-installer.ps1` → `FLACie-<version>-windows-x64.msi`.
- Safety rules for anything that writes to an iPod: [ipodsync/EDIT-PROTOCOL.md](ipodsync/EDIT-PROTOCOL.md) — back up first, dry-run first,
  verify after, restore on failure, and `tools/fake-root-regression.sh` before changing the write path.

## Licence

MIT, see [LICENSE](LICENSE): FLACie is provided as is, without warranty of any kind. The libraries FLACie uses keep their own licences (three are LGPL):
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). What a FLACie server keeps and sends is in [PRIVACY.md](PRIVACY.md).

FLACie is an independent project. It is not affiliated with or endorsed by Apple, Sony, Google, Amazon, Jellyfin or Plex. iPod is a trademark of
Apple Inc.; the players in Retro mode are FLACie's own drawings, styled after classic devices.

## History

This repository was `ipodplayer` (the Android app); `ipodsync` was merged in with its full history under `ipodsync/`.
Older releases of each live on their original release pages; [CHANGELOG.md](CHANGELOG.md) lists every release (newest first) with its notes in one place.

## Privacy

FLACie has no analytics, ads or tracking. It talks to the servers you set up (Jellyfin, Plex, NAS, Lidarr, slskd, file mover),
plus two public lookups that send only an artist and song or album name: [LRCLIB](https://lrclib.net) for lyrics and the
iTunes Search API for covers that your servers don't have. Signing in to an account stores your service connections
(including passwords and API keys) in your Jellyfin user settings on your own server.

## Background playlist import, charts and Autoplay (FLACie Web)

These need downloads to be allowed on the server (see above). Each is a switch, and the automatic ones (daily charts, Autoplay's fetching ahead, Alexa) start off for a new account.

- **Import:** FLACie Web's *Import* page (or Settings > Background downloads in the Android app) takes an iTunes `Library.xml`, an M3U, a Spotify CSV or a text file (`## Playlist (N tracks)` headings, `Artist - Title` lines). Administrators can always import; Dashboard > "Let everyone use Download all and imports" opens it (and "Download all" on shared links and playlists) to everyone. The server searches and downloads in the background (three songs at a time, paused while the music storage has less free space than Settings > Background says) and fills account playlists as songs arrive. The phone only sends the file (`POST /api/import`, authenticated with its Jellyfin token) and reads progress (`GET /api/import`).
- **Charts:** the Charts page is a list of what's popular right now (overall and by genre), showing which of the songs are already in your library. Daily auto-download is an optional switch (Dashboard > Background downloads > Daily charts, off unless you turn it on): once a day it fetches a few songs from the charts you pick that you don't have, while there is room. Nothing is ever deleted.
- **Autoplay:** when the queue ends it adds different songs: the artist's others and those of similar artists (MusicBrainz + ListenBrainz listening data, songs from Deezer). Fetching the next few you lack ahead of time is an optional switch (Settings > Playback > Fetch ahead).
- **Storage:** Settings > Storage shows the music storage's free space, the server's disk and data folder, and (on request) the Jellyfin library size.
