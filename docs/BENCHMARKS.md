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

## Home and Radio on the web, 25 Dec (4i4)
`every-page.mjs` on one GitHub machine, the two in turns, 13,000 songs, middle of 3 rounds (run 51774646409). Before = just before the radio dial (7035c8175); after =
25 Dec, dial repaired (37fc656b0's web). In between, the dial's first version was heavier: scrolling Home 91 % busy against 72, Radio drawn after 468 ms against 180.

| What | Before | After |
|---|---|---|
| Radio drawn, phone size | 148 ms | **54 ms** |
| Radio drawn, PC | 434 ms | **286 ms** |
| Home drawn, phone size | 590 ms | **544 ms** |
| Home drawn, PC | 882 ms | 830 ms: within the spread |
| Scrolling Home, phone size: time busy | 52 % | **45 %** |
| Scrolling Home, PC: time busy | 66 % | 65 %: the same |
| Scrolling Radio: time busy | 3 % | 3 %: the same |

- Home: moving the DJ button out of the way of each Play while the page scrolled. The button is gone (4k8).
- Radio: the dial waited for the live connection, the time zone and the station list, and then for the page's entrance. It is in the page's first answer now.

## The live server, 22 Dec 10:10
Memory 3.4 GB, as on 16 Dec (3.37 GB). Processor about 1 % of a core with nothing playing. The same app holds 0.3 to 0.5 GB in the test, so the rest comes
from what only the live server has: not found yet (3u5).

**Found, 22 Dec 13:00 (3u5):** rebuilding the song recognition index packed all of it in memory. In a copy with 14,400 songs: 0.19 to 4.0 GB, and it stayed. Now
it grows on disk: 0.55 GB at most, 0.35 GB after. To be seen on the live server a day after the next web deploy.

## The server itself, 23 Dec (3y8)
`server-bench.mjs --quick` on the NUC, a library of 30,000 songs, no browser. One run each, so small gaps mean nothing.

| What | 16 Dec | 23 Dec |
|---|---|---|
| First sync, whole library in | 14.9 s | **4.8 s** |
| Its processor time | 41 s | **12 s** |
| Memory, first sync | 697 MB | **365 MB** |
| Memory after every page was opened | 837 MB | **494 MB** |
| Home | 226 ms | **84 ms** |
| Songs / Albums / Artists | 26 / 24 / 25 ms | **17 / 6 / 5 ms** |
| Library / Radio | 16 / 236 ms | **7 / 4 ms** |
| Search, results | 435 ms | **319 ms** |
| Settings / Playlists | 3 / 3 ms | 7 / 3 ms |
| What the phone's Home is made of | 334 ms | 280 ms |
| The phone's next songs | 105 ms | 172 ms: slower |
| What every song's file is (phone, each start) | 84 ms, 1.8 MB | 151 ms, 1.8 MB: slower |
| The library's fixes (phone, each start) | 36 ms | 76 ms: slower |

- Why the last three are slower (both versions up together, asked in turns: 95 to 120 ms, 82 to 145, 36 to 72): since 16 Dec the server cleans up its memory in small
  steps instead of holding on to it. A first bucket of 32 MB gives the old speed back (fixes 33 ms) for 80 MB more memory, 64 MB for 120 more: not taken, nobody waits for these.
- The last two were sent whole at every start of the phone app. Now they carry a mark of what is in them: the phone is told "still the same" and is sent, reads and
  draws nothing; a new one is sent packed.

## Opening the web over a slow line, 24 Dec (4i2)
`open-speed.mjs` on the NUC: 80 ms and 10 Mbit, a phone's size, both builds in turns, 3 rounds, middle value. Before = the shared branch of 24 Dec 12:50. Live = its buttons answer.

| What | Before | Now |
|---|---|---|
| Settings, first visit: live | 1036 ms | **766 ms** |
| Settings, opened again: live | 742 ms | **546 ms** |
| Settings, first visit: first screen complete | 601 ms | **432 ms** |
| Library, first visit: live | 1093 ms | **823 ms** |
| Library, opened again: live | 648 ms | **462 ms** |
| Library, first visit: downloaded | 519 KB | **424 KB** |

- What it was: 6 scripts with their comments, Blazor's script and the fonts asked for again at each opening, and two questions before the live connection.
- Library's first drawing on a first visit reads 424 to 568 ms in one run and 480 to 428 in another: no answer.

## What the server made people wait for, 24 Dec (4i2)
`server-bench.mjs --quick` on the NUC, 30,000 songs, middle of 12, one run of each build. Before = the shared branch of 24 Dec 12:50.

| What | Before | Now |
|---|---|---|
| Search opened again or redrawn, the same words | 293 ms | **9 ms** |
| Search, other words each time | 321 ms | **131 ms** |
| Search, nothing found, other words each time | 471 ms | **85 ms** |
| The phone's Home, its shelves asked again | 282 ms | **4 ms** |
| The phone's Home, its shelves worked out anew (one asking) | 333 ms | **160 ms** |
| Home opened again | 151 ms | **9 ms** |
| What plays next | 178 ms | **103 ms** |
| What the phone asks about names and copies | 73 ms | **33 ms** |

- Search as drawn by the server waited for a pause meant for typing (220 ms) and a look-up online, and threw both away. Charts, an album, a radio station, a playlist from outside and a playlist's
  suggestions waited for theirs in the same way when opened by their address: now the page comes at once and the live one asks.
- Home read and shuffled every song at each opening for its random picks and mood covers, and each page that opened worked the same shelves out for itself: now once.
- Each song picked went through nearly the whole library again. The picks are the same: 400 random libraries are checked against the plain way in EnginePickTests.
- The phone's Home shelves are kept until a play, a heart, a playlist, new songs or the next hour changes them; the first time in an hour takes as long as before.

## A server that has just started, 23 Dec (3y8)
The server compiled ahead for the machine it runs on (Docker image and the Windows app). NUC, 2,000 songs already known, both builds in turns, 5 starts each, middle (lowest to highest).

| What | Before | Now |
|---|---|---|
| Started, ready to answer | 1.50 s (1.47 to 1.67) | **1.41 s** (1.37 to 1.45) |
| The first Home | 732 ms (631 to 813) | **535 ms** (470 to 555) |
| Start, sign-in and four pages | 2.58 s (2.49 to 2.69) | **2.26 s** (2.17 to 2.30) |
| Processor time for that | 3.3 s | **2.8 s** |

- What it costs: 12 MB on disk; with 30,000 songs (2 runs each) 13 to 22 MB more memory after the first sync, 26 to 46 MB more after every page was opened, and the first sync 5.1 to 5.4 s
  instead of 4.6 to 4.8. Pages asked for again are as fast as before.

## "Still playing", 23 Dec (3y8)
Counted from what is sent, a queue of 200 songs and 17 songs an hour; not measured on a real phone's battery.

| While music plays, an hour | Before | Now |
|---|---|---|
| Messages to Jellyfin, phone in the pocket | about 380 | **about 90** |
| Sent to Jellyfin, phone in the pocket | 4.8 MB | **0.2 MB** |
| Songs Jellyfin looks up again each second for the queue it was told | 200, all the time | **0** (200 only in a song's first 10 seconds) |

- Jellyfin keeps the queue it was told and counts the seconds on by itself, but repeats the last message to itself every second, queue and all. So the queue goes along
  once a song, and again when it changed or did not arrive. The web says the same, still every 10 seconds.
- A pause, another song and a jump in the song are told at once, as before; the phone did not tell a jump until the next message, up to 10 seconds later.
- No server in reach, in the pocket: tried again after 5 seconds, then less and less, at most every 2 minutes (it was every 5 seconds, all the time).

## Web, what you do on a phone, 23 Dec (3y8)
`every-page.mjs --sizes phone --part actions` on the NUC (no graphics card), 13,000 songs, from the press to what it is for. The middle of 3 to 5 presses in one round.

| Action | 16 Dec | 23 Dec |
|---|---|---|
| Open Now Playing | 843 ms | **141 ms** |
| Go to Library, its own top on the screen | 555 ms | **231 ms** |
| Type a search, last letter to results | 202 ms | **108 ms** |
| Tap a song to sound | 210 ms | **148 ms** |
| Open an album | 138 ms | 129 ms |
| Open a song's menu | 36 ms | 35 ms |
| Next to sound | 115 ms | 144 ms: slower, one round |
| Go to Settings, its own top on the screen | 111 ms | 233 ms: slower |

- An artist or album is looked up in one index per library now, not by going through all of them. Search at 30,000 songs, "more around the hits", worked out at every draw: 2.4 ms before, **0.2 ms** now (`SearchDrawSpeedTests`, best of 5 on the NUC).
- "Go to" used to be timed to the new address, which comes while the old page is still on the screen. It now waits for the new page's own top; Library and Settings above are timed that way.
- Settings, taken apart over 5 goes: the page is in after 40 to 144 ms, on the screen after 99 to 245. Most of the rest is the browser's picture of the old page for the slide (72 to 109 ms without a graphics card).

## Web, later on 22 Dec: what was slower (3g1, 3u5)
The same test on the NUC (3 rounds, middle value), 16 Dec against squad/a3. Compare the columns, not the numbers above: another machine.

| What | 16 Dec | Now | What it was |
|---|---|---|---|
| Open Now Playing | 1,082 ms | **377 ms** | 300 rows of Up next were built first: now 40, more as the list is scrolled |
| Now Playing open: browser busy | 79 % | **9 %** | three little bars changed height on every frame, and the page was laid out again each time |
| Home drawn | 942 ms | **688 to 762 ms** | |
| Search: the server answers | 508 ms | **294 ms** | one search was worked out three times a page |
| Search: results seen, 800 songs | 892 ms | **806 ms** | they came, went and came again as the page went live |
| Radio: the server answers | 107 ms | **5 ms** (it was 296 on 22 Dec) | the first drawing waited for mixes to be made |
| Tap a song to sound, timed inside the page | first 185 ms, later 133 ms | first 185 ms, later **105 ms** | not slower: the test's own press from outside takes 3 to 10 ms longer |

"Search drawn" still reads higher (848 to 1,264 ms): it is the time of the last text a little bigger than the one before, not of the results.

### Scrolling, 22 Dec, this version only
`scroll-walk.mjs`, NUC without a graphics card, processor slowed four times; frames over 25 ms. Two runs of the same build differ by up to 15 points, so only large gaps mean anything.

| Page | Now | Without the frosted glass | Without any animation |
|---|---|---|---|
| Home | 100 % | 100 % | 97 % |
| Songs | 61 to 84 % | **21 %** | 62 % |

- What holds Songs back here is painting the glass behind the bars, which a graphics card normally does. It is part of the chosen look, so it stays.
- Animations are more than half of the style time on Songs (209 to 82 ms a second), but taking them out does not save frames. What moves off the screen is already held still.
- Home, Albums and Artists cost the same or less than before the theme colour. `--anims` lists what moves on a page.

### Going to another page, 22 Dec (3y8)
How long the old page is held once the browser has its picture of it, before the new one moves in. NUC, no graphics card, 13,000 songs, the old and the new
`motion.js` in turns on one server, 6 times each, middle value.

| To | Before | Now |
|---|---|---|
| Home | 160 ms | **50 ms** |
| Library | 168 ms | **104 ms** |
| Settings | 119 ms | **96 ms** |
| Search | 324 ms | 305 ms: within the spread, no answer (measured before its row of albums was shortened) |

- What it was: the new page was already in when the wait for it began, so the wait ran to its end for nothing.
- The server is not what makes Search slow to open: 11 ms (16 Dec: 123 ms). Memory settings (three tried) make no difference either.
- `/charts` reads 130 to 245 ms in the test only: the test has no internet, and each visit tries again.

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
