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

Run 2 (10:59):
| Measure | Result |
|---|---|
| cold start to first frame (Android's own count) | 1.16 s, 1.25 s, 1.07 s (ok; aim < 0.8 s) |
| tap a song -> playing | **1.26 s** (web: 0.4 s) |
| Now Playing open, memory | 137 MB |
| covers on a cold start | not read: the app's FLACieProbe cover lines are gone (harness reads "undefined"); 46 cover requests per start |
PHONE SLOW LIST (to fix, biggest first): scroll jank (1 in 10 frames > 0.5 s), covers ~0.6 s each, tap-to-play 1.3 s, sign-in 7.6 s,
whole-library load 29 s. Also fix the harness (songs count, tap-to-play, cover probe) so after-fix numbers can be compared.

## 16 Dec, 20:05: test mended, measured again on a quiet PC, first fixes (for b149.84)
The test read "0 songs" from Library's Favourites tile; it now takes the biggest count. `-Extra --stacks` writes what the main thread does while it scrolls.
This morning's scroll numbers (1 in 10 over 550 ms) came from a busy PC: they don't repeat.

| Measure | b149.83 | now |
|---|---|---|
| whole 10,000-song library on screen after sign-in (first page to last) | 24.8 s | **15.3 s** (next page asked for while this one is shown; showing the list so far takes at most a fifth of the time) |
| disk checks on the drawing thread while scrolling | 32 samples in 1826 | **0** |
| scroll frames: half under / 1 in 10 over / 1 in 100 over | 38 / 53 / 85 ms | 40 / 61 / 101 ms: the same within noise; most of it is the emulator's own drawing, so judge on the owner's phone |
| cold start | 1.33-1.41 s | 1.05-1.93 s: the same within noise |
| covers 1 s after a cold start with nothing saved | 53-61 %, all by 3 s | not changed |
| 40 skips in a burst | right song, ready in 6.6 s | not changed |
Tap to play (1.3 s) is mostly the mock server sending a song over 1.5 s on purpose, plus the test looking twice a second: not a phone fault shown yet.
Sign-in: the app looks for the approval every second now (was two); the rest of the 7 s is the test reading the screen.
