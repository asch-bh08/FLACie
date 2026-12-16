# How heavy the app is: CPU, GPU, memory (prep for 1q4 "lighter", owner 16 Dec: "no i men acpu gpu ram etc usage")

## Web, real site, 16 Dec ~11:16 UTC
Browser page (owner's account, sound muted; no test plays reached the listen log):
| State | main-thread long tasks | JS heap | page elements |
|---|---|---|---|
| Home, paused | 0% | 9 MB | **3,843** (heavy: Songs page is 866) |
| Songs, playing | 0% | 8 MB | 866 |
| Now Playing lyrics / visualiser, playing | 0% | 13-14 MB | ~1,250 |
Light in the browser. GPU/compositor not measurable from the page; frames stay at 17 ms (smooth), so GPU is fine on a PC.
Server container flacie-web (docker stats every 3 s for 75 s): CPU ~1% idle, spikes 19-49% when a song starts, 14% / 31% on page work;
**memory 3.37 GB constant** (heavy for one music server: look at the library cache, fingerprints, lyric caches held in memory).

## Phone, emulator (flacie_phone) + mock library 10k songs, APK 15 Dec 20:36
| State | app CPU (top, 1 s samples) | frames janky | 90th / 99th frame | memory (PSS) |
|---|---|---|---|---|
| Now Playing open, paused/buffering | 0-4% | 100% of 3 | 300 ms | 152 MB |
| **Now Playing open, playing** | **100%, 7%, 44%, 4%, 11%** | **97%** (60 of 62) | 133 ms / 600 ms; GPU 99th 4.9 s | 165 MB |
| **list on screen, playing, no touch** | **53%, 38%, 25%, 93%** | **90%** | 65 / 400 ms | |
| scrolling the list | | **85%** | 117 / 300 ms | |
Emulator numbers are worse than a real phone, but the shape is clear: the phone app burns CPU and redraws constantly even when nobody
touches it (playing + list idle = 25-93% CPU). Likely: something animating/recomposing every frame (progress ticker, visualiser, dial,
blur/backdrop, cover glow) even off screen. FIX FIRST: find what recomposes every frame while idle (Compose recomposition counts /
Layout Inspector), stop animations that are off screen, tick the progress at most a few times a second, cheaper blur.
Battery / thermal / real GPU: need the owner's phone (Fold7 in adb) for true numbers.
