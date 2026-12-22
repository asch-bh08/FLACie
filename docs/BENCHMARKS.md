# Before and after: loading times and resources (3y7)

Before = the web app of 16 Dec, 10:34 (66941a51), just before the speed work. After = 22 Dec (ui/living-sleeve). Both on one GitHub machine (4 cores, no
graphics card), taking turns, against the stand-in Jellyfin with 13,000 songs. Middle value of 4 or 5 rounds (lowest to highest). Again: push any
`bench/...` branch (`.github/workflows/before-after.yml`, `ipodsync/tools/perf/before-after.mjs`).

## Web

| What | Before | After |
|---|---|---|
| Radio drawn | 796 ms (792 to 808) | **186 ms** (176 to 188) |
| Home: the server answers | 81 ms (76 to 95) | **40 ms** (38 to 59) |
| Home, first visit: downloaded | 822 KB, 208 requests | **616 KB, 150 requests** |
| Settings drawn | 714 ms | **664 ms** |
| Server memory after the first sync | 364 to 378 MB | **297 to 308 MB** |
| Server processor, song playing, list on screen | 2.6 % of a core | **1.5 %** |
| Scrolling Albums on a 4x slower PC: time busy | 82 % (80 to 83) | 76 % (67 to 79) |
| Library, Songs, Albums, Artists drawn; skip to sound; whole library after sign-in (3.4 to 3.5 s) | | the same within the spread |
| Now Playing open: browser busy, no graphics card | 68 to 73 % | 68 to 74 %: **no better** |
| Home drawn | 700 ms (644 to 748) | **796 ms (732 to 824): slower**; 2,149 to 2,461 page elements |
| Search drawn | 834 ms (828 to 848) | **908 ms (888 to 932): slower** |
| Open Now Playing | 397 and 586 ms | **431 and 695 ms: slower** |
| Tap a song to sound | 143 ms (125 to 184) | **193 ms (171 to 196): slower** |

Server memory at the end differs from run to run (483 to 488 MB in one, 477 to 321 in the other): not to be judged on. The first Home after a
restart was read once only.

## The live server, 22 Dec 10:10
Memory 3.4 GB, as on 16 Dec (3.37 GB). Processor about 1 % of a core with nothing playing. The same app holds 0.3 to 0.5 GB in the test, so the rest comes
from what only the live server has: not found yet (3u5).

## Phone
Before = b149.82 (15 Dec), after = b149.110 (22 Dec). An emulator without a graphics card on two GitHub machines, each measuring both, in opposite order;
10,000 songs. Slower than a real phone: compare the columns, not the numbers with a phone.

| What | Before | After |
|---|---|---|
| Processor, list on screen with a song on | 70 % and 81 % of a core | **39 % and 54 %** |
| Processor, in the background, paused | 1.2 % and 2.5 % | **0.3 % and 0.8 %** |
| Cold start | 1.17 s and 1.48 s | 1.13 s and 1.72 s: **no better** |
| Scrolling Songs, the middle frame | 109 ms and 150 ms | 121 ms and 150 ms: **no better** |
| Memory after sign-in | 77 and 70 MB | 76 and 77 MB: the same |
| Whole library in from the server | 16.5 s and 8.0 s | 8.1 s and 13.9 s: the machines disagree, no answer |

The songs are 3 seconds long there, so the app was often waiting for the next one. Now Playing never opened in the new app's run (the tap missed the bar), so there is no number for it. Account 2
measured that on a quiet PC, only against the version before: b149.109 7.5 % and 7.6 %, b149.110 8.8 % and 7.4 %.
Not measured: battery, a real phone, the live server's own loading times.
