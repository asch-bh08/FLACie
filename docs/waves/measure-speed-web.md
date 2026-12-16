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

## Real site, small actions, 16 Dec ~10:55 UTC (owner's account, sound muted; the 8 test plays removed from their listen log after, backup /root/listen-backup-1216.jsonl on frank)
| Action | ms |
|---|---|
| switch page in the app: Home, Library, Songs, Favourites, Playlists | 80-290 (fine) |
| switch to Settings | 345 |
| switch to Radio | 694 (slow) |
| switch to Search with a query | 964 first time, 32 the second (slow first time) |
| back to Home after Settings | 844 once (slow: Home rebuilds) |
| covers (213 loaded) | median 374, 90% under 932, worst 1329 (slow) |
| tap a song -> sound | 409 |
| skip -> sound | 487, 487, 1700, 3103 (some songs slow: find which; likely big FLAC/Hi-Res start or a transcode) |
SLOW LIST (web, to fix): covers (aim <150 ms: smaller sizes, cache headers, preload next), skips that take 1.7-3 s, first Search, Radio page,
Home rebuild after some pages.
