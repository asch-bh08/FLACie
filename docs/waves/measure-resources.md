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

## WHY (causes found in the code, 16 Dec ~11:30; owner: "why its low, server side or in phone app (heavy cpu)")
### Phone: what keeps redrawing with nobody touching it
Rule: a `withFrameNanos`/`withFrameMillis` loop or an infinite transition asks for a NEW FRAME every 16 ms while it runs, so the whole
screen layer redraws 60x a second even if its value changes 20x a second. Found:
1. **SleeveAura** (LivingSleeve.kt ~1366): while a song plays, a `withFrameNanos` loop runs every frame (it only moves `time` 20x/s, but asks
   for 60 frames/s). Shown on Now Playing's living sleeve. Fix: `delay(50)` between steps instead of a frame loop, or drive it from the
   shared AliveClock's slow tick; stop when off screen.
2. **AliveMotion / AliveClock.drive** (AliveMotion.kt ~90): the app-wide "alive" clock wakes ~30x a second whenever any alive animation is
   on screen and not resting; every frame while a "ring" shows. Fix: tick at 10x/s or less for slow drift, only when the item is visible.
3. **InfoPanel graphs** (InfoPanel.kt ~701): `analysis.update()` every 14 ms on a background thread PLUS a frame loop every frame while a
   graph is shown. Fix: 30 fps cap, stop when its tab isn't showing (check it stops when Info is closed).
4. **PlayingBars** in the mini player (MiniDock.kt ~316): an infinite transition while playing: on screen on EVERY page, so the whole app
   redraws 60x/s during playback (the "list idle, playing = 25-93% CPU" result). Fix: draw the bars at ~12 fps (a step animation),
   or let the bars move only on the screen's own layer with graphicsLayer so the list doesn't recompose.
5. CHECKED (16 Dec ~11:40):
   - **Carousel sway (Carousel.kt ~83): BAD.** Infinite 4 s sway runs whenever the carousel is composed: no motion-off check, no pause when
     Now Playing covers Home or nobody looks, so Home keeps asking for 60 frames/s forever. Fix: only while visible + Tweaks.motion, ~15 fps.
   - **DJ mic pulse (DjMicUi.kt ~225): BAD.** The infinite transition is created on every mic button all the time and only READ while
     listening, so it ticks every frame even when idle. Fix: create it inside `if (on)`.
   - Widgets eq bars (Widgets.kt ~737): only while playing (like the mini-player bars, item 4): same fix (~12 fps steps).
   - TinySpin (PlayerUi.kt ~571): only while something is loading: OK.
Also check: the progress/position state: if it updates every frame and is read high in the tree, the whole screen recomposes; read it
only in the seek bar (lambda / derivedStateOf), update 4-10x a second. Tool to confirm: Layout Inspector recomposition counts, or
`adb shell dumpsys gfxinfo app.flacie framestats` before/after each fix (target: idle playing list < 5% CPU, < 5% janky frames).
### Server: 4.2 GB in memory (RSS), 33 threads
1. **Song-recognition index** data/fingerprints/index3.fp = **857 MB**, held in memory (RecogniseService) + 1.6 GB per-song files on disk.
   Fix: memory-map the index (MemoryMappedFile) instead of loading it, or load it only while recognising and drop it after a quiet hour.
2. **.NET server GC** with no memory limit (container memory.max = "max"): server GC keeps big heaps per core. Fix: in the csproj
   `<ServerGarbageCollector>false</ServerGarbageCollector>` + `<ConcurrentGarbageCollection>true</ConcurrentGarbageCollection>`, or
   `DOTNET_GCHeapHardLimit`/`DOTNET_GCConserveMemory=5` in the container env (persistent change on frank: owner's OK).
3. Then re-measure with `docker stats` + `/proc/1/status` VmRSS.
### Server: slow requests (from measure-speed-web.md)
- Search first time ~1 s, Radio page 0.7 s (live directory 0.5 s: cache it), Now Playing open 0.8 s, covers median 0.37 s / worst 1.3 s
  (serve pre-sized webp with long cache headers; the phone already asks for 240px webp), DJ asks 1-2 s (and wrong 4 of 6).
- Next deeper step: server-side timing logs per request (ASP.NET request duration + Jellyfin call time) for one day, to split
  "FLACie slow" from "Jellyfin slow" from "network slow".

## AFTER the first phone fix (commit "Phone: stop asking for 60 frames a second", 16 Dec ~11:50; same emulator + mock, same steps)
| State | before: app CPU | after: app CPU | before: frames late (90th / 99th) | after |
|---|---|---|---|---|
| Now Playing, playing | 100, 7, 44, 4, 11% | **7, 4, 4, 10, 4%** | 97% (133 / 600 ms) | 94% of far fewer frames (200 / 500 ms) |
| list, playing, nobody touching | 53, 38, 25, 93% | **118 (just after going back), 4, 7, 30, 4%** | 90% (65 / 400 ms) | 93% of fewer frames |
| scrolling the list | | | **85% late** (117 / 300 ms) | **26% late (53 / 101 ms)** |
So: idle CPU mostly down from 25-100% to ~4-10%, scrolling 3x smoother. Still to do: the remaining late frames at rest (AliveClock 30x/s,
InfoPanel graphs, the 30% spike), scroll still above 16 ms, then confirm on the owner's real phone. Not released: needs smoke 29/29 + a beta.

## AFTER the server memory fix (commit "Web server: lean memory mode", LIVE 11:55 d0424c50)
flacie-web 2 minutes after start: 1.39 GB (was 3.37 GB in docker stats / 4.2 GB RSS). Re-check after a day of use; next step is the
857 MB recognition index (memory-map it or load on demand).

## 16 Dec, 20:30: phone measured again (emulator, 10,000 songs, animations on; % of one core over 12 s, nobody touching it)
The four causes above were already fixed by b149.83 except the Info graphs. New test: `run-android ... -Motion -Scenarios first-sync,idle`.

| State | b149.83 | for b149.84 |
|---|---|---|
| songs list, playing | 31 % | 29 % |
| Now Playing, playing | 27 % | 27-30 % |
| moving graph open, playing | 66 % | 75 % (same within noise; kept smooth on purpose) |
| **moving graph open, paused** | **54 %, 46 frames a second** | **4 %, at rest** (it settles for 5 s, then stops) |
| app behind others, paused | 7 % | 3-4 % |
