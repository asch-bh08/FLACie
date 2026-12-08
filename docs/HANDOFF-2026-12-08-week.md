# Handoff for the week: 8 Dec 2026 evening (start here)

Branch `ui/living-sleeve`, everything pushed (last: cff342d2). This account hit 97% weekly (resets Fri 11 Dec 03:00), so another session carries on.

## State
- Released: beta **1.0 b149.27** (APK + MSI) and web deployed to frank to match.
- Live on frank: Shazam fallback for "What's this song?" (helper `/shazam` + filemove forward), fingerprint v3 index.
- **Web deployed 8 Dec evening** with the download-speed fixes (rollback image: flacie-web:rollback-pre-speed).
- **Committed, NOT deployed** (needs the owner to say "deploy"):
  - Helper half of the speed work; already live on web: 1690bea6 (race picks a winner sooner, no grace wait), ad3751a8 (Soulseek answers polled every 250 ms with earlier cut-offs), helper DL_GATE (3 downloads at once, separate from searches).
  - cff342d2 helper `/resolve` + `tools/ytdl/fastlink.py` (step 1 of tap-to-ear, below).
  - Deploy commands: memory `deploy-recipe.md`; helper = copy server.py + fastlink.py + Dockerfile to frank, rebuild flacie-ytdl.

## Main job: TAP-TO-EAR (owner approved; full spec + measurements at the bottom of docs/HANDOFF-2026-12-08.md)
Goal: quickest possible tap to ear for songs not in the library (no hard cap; about 0.9 s cold, 0.4 s if resolved ahead).
1. DONE: helper `/resolve`. YouTube direct link 0.15-0.36 s, SoundCloud 0.16 s, previews (policy SNIP) and encrypted uploads fall back to YouTube.
2. Faster search: ytmusicapi (0.36 s; add to Dockerfile pip) instead of two yt-dlp searches (1.9 s) in `find_video`; server link cache (title|artist to videoId / SoundCloud url, kept forever, re-checked on 403/404); artist scope; Shazam VIDEO link; ISRC.
3. filemove: forward `/resolve` (as `/shazam` was: ROUTES + forward list, keep a .bak).
4. FLACie Web: `GET /api/stream` proxy with Range (YouTube links are bound to frank's IP); SoundCloud HLS via rewritten m3u8; timing log.
5. Phone: stream first; for songs asked for by hand (search taps, not autoplay downloads) resolve AND prepare a player ahead; search results resolve the top 3 links only.
6. Mid-song lossless swap: line up by cross-correlation, match loudness, ~50 ms crossfade on a transient; no swap if the versions differ. Riskiest part; can ship after the rest.
7. Live badges naming the real file: "Streaming · YouTube · AAC 130k", then "Lossless · FLAC 16/44.1". Hi-Res ONLY for >16-bit or >44.1 kHz (owner: "hi res upgrade is just a flac").
8. Web player gets the same. Then emulator walks (playlists, search, dj, smoke, recognise), beta, and web deploy if the owner OKs.
Estimate: 25-35% of a week (about 20% without step 6).

## Smaller leftovers
- Web: auto-download Shazam-named songs (the phone already does).
- dial-android.mjs "selected" parsing; maybe show YouTube results when Deezer has nothing.
- Owner's free reset vanished early; bug reported to support. Nothing to do.

## Rules (owner)
- Web deploys and final releases need the owner's word; betas are fine (release-permission). Never offer b150.
- Never cut text with "…". Web features must reach the phone too.
- No Haiku agents. Kill idle Gradle daemons before emulator runs (16 GB PC); keep C: tidy.
- Run playlists/search/dj/smoke emulator tests after playback changes.
