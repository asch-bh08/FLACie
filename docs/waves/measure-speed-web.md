# Web speed, first measure (prep for 1q4, 16 Dec)
Test server (test music, this PC), PC window 1600x1000, warm after sign-in. Spec: ipodsync/tests/web-smoke/1w-measure-speed.spec.ts
(writes test-results/speed.json). Relative numbers only: the real server adds the network and the real library size (13k songs).

| Action | ms | Note |
|---|---|---|
| sign in -> Home shown | 1804 | slowest; includes the sign-in round trip |
| open Settings | 1529 | page waits for "network idle" (+~500 ms of that is the wait itself) |
| open Favourites | 1277 | same |
| open Radio | 1091 | same |
| open Library | 824 | same |
| open Songs (list drawn) | 622 | |
| open Now Playing | 525 | includes its 0.38 s slide-up |
| search "lab" -> results | 451 | |
| open a song menu | 380 | includes the open animation (~0.2 s) |
| open an artist | 240 | |
| open an album | 215 | |
| play a song / skip | not measured | the test songs never reported playing in time; measure on the real server via the browser pane next |

First read: nothing here is badly slow on the test server; Settings, Favourites and Radio are the slowest pages and worth a look first.
The owner's slowness is likely real-server work (Jellyfin calls, covers, the 13k library, Tailscale): NEXT measure the same actions in the
browser pane on the real site (owner's account, read-only actions only), and time play/skip/seek/cover/preview there; plus the phone on the
emulator (cold start, open song, skip). Then fix only what is over ~300 ms (pages) / ~150 ms (taps).

## Real site, 16 Dec ~11:30 (owner's signed-in browser pane, server page render only, warm)
| Page | ms |
|---|---|
| /search?q=love | 1125 (slow: search work on the 13k library at render) |
| /radio | 1084 (slow: station list / directory call at render) |
| /, /settings, /library | 120-170 |
| songs, favourites, playlists, artist, album | 13-60 |
| first full load of a tab | ~1240 |
So on the web only Search and Radio are slow on the server side: fix those two first (cache the search index / station list, render then fill).
The owner says the PHONE is the slowest: measure it next on the emulator (cold start, open song list, play, skip, search, Now Playing),
with `adb shell am start -W` for cold start and logcat timings; that is prep step 2b for the next account.
