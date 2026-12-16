# Phone speed (prep for 1q4, 16 Dec; owner: "mobile is the slowest")
Emulator (flacie_phone) + the 10,000-song mock Jellyfin, APK from 15 Dec 20:36. Raw: C:\FLACie-handoff\speed-phone-1216*.json (not in git).

Run 1 (10:52):
| Measure | Result |
|---|---|
| sign in (Quick Connect) | 7.6 s |
| first list page from the server | 3.3 s; whole 10k library 28.6 s |
| scrolling the song list: frame times | half under 73 ms, 1 in 10 over **550 ms**, 1 in 100 over **1.6 s** (very janky: smooth is 16 ms) |
| covers while scrolling | average **569 ms**, worst 1.7 s each |
| memory | 169 MB after sync, 74 MB warm |
HARNESS BROKEN (fix before trusting the rest): "songs shown" reads 0 (the Songs count label it looks for changed), and skip-burst / kill-restore
say "playback never started" though the media session shows the song (state 2 = paused): the driver's tap-to-play no longer starts playback.
