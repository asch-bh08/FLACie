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

## Web, 25 Dec: the speed work of 24 Dec (4i2)
16 Dec against the shared branch of 25 Dec, both built ahead as the released image is, in turns on one GitHub machine, middle value (lowest to highest in the run itself: 51790123408).

| What | 16 Dec | 25 Dec |
|---|---|---|
| Open Now Playing | 407 ms | **105 ms** |
| Now Playing open: browser busy | 71.5 % | **11.1 %** |
| Now Playing open: server | 6.3 % of a core | **2.4 %** |
| Song playing, list on screen: server | 1.8 % of a core | **0.6 %** |
| Home: the server answers / drawn | 126 / 796 ms | **15 / 500 ms** |
| Home with nothing cached | 789 KB, 201 requests | **453 KB, 116 requests** |
| Search: the server answers / drawn | 263 / 852 ms | **6 / 688 ms** |
| Radio: the server answers / drawn | 42 / 812 ms | **5 / 432 ms** |
| Settings drawn | 708 ms | **388 ms** |
| Library drawn | 876 ms | **720 ms** |
| Whole library in after signing in | 2,412 ms | **1,583 ms** |
| Server work for that first sync | 5.2 s | **2.1 s** |
| Server memory, at the end | 518 MB | **369 MB** |
| A song tapped to sound, no line in between | 128 ms | 117 ms: the same |
| Skip to sound, no line in between | 136 ms | 134 ms: the same |
| Songs drawn / Albums drawn / Artists drawn | 60 / 116 / 96 ms | 80 / 140 / 156 ms: **slower**, though the server answers sooner |
| Signing in to the first page | 277 ms | 452 ms: **slower** |

- **Signing in and the lists, taken apart (run 51827049884, `first-moments.mjs`, 4 rounds in turns, 13,000 songs, code of 25 Dec 18:09):** the two rows above are not slower for the person who waits.

| What | 16 Dec | 25 Dec |
|---|---|---|
| The first sign-in after a server start, from the press to Home | 264 ms (249 to 298) | 258 ms (254 to 260): the same |
| A second person's sign-in | 282 ms (230 to 395) | **112 ms** (107 to 118) |
| Files Home asks for at that moment | 33 | **9** |
| Songs / Albums / Artists: first letters seen | 568 / 676 / 536 ms | **58 / 108 / 146 ms** |

  The rows above timed one thing on each page. Why the sign-in read 452 ms there is not known; the whole measurement runs again on this code.
- **The server at rest is not slower.** An earlier run said 18 to 20 % of a core. Followed second by second: 15 s after a start the server packs its joined scripts and styles
  smaller, once, at the lowest priority, and that ran in the middle of the measurement. From 35 s after the start it is 1.8 % (16 Dec: 2.0 %).

## Web, 25 Dec: a tap from a phone away from home (4l1)
`tools/perf/tap-speed.mjs`: 390 px, 80 ms there and back, 10 Mbit down, 2.5 up. The line sits between the browser and the server, so the live connection, which carries every tap, is as
slow as the rest (the browser's own throttle leaves it out). From the finger to the first new thing on the screen; HS-1, busy with other work, so only large gaps mean anything.

| Tap | Before | Now | What was done |
|---|---|---|---|
| Back to Library / to Albums | 160 / 183 ms | **76 / 58 ms** | the page left is kept in the browser as it stood, and shows in the next frame; the live one takes its place unseen |
| Home, gone to again | 1,643 ms | **135 ms** | the same |
| A letter in Search | 673 ms (busy HS-1) | **388 ms** (383 to 488; NUC, nothing else running, so not the same PC) | the box waited 300 ms before it asked: 110 now; only the online half still waits for a pause |
| Next, to sound | 0.15 to 5 s | **0.15 to 0.4 s** | see below |

- **Next.** The next song's start is read ahead so Next is quick. The server also sent it to the browser, which never played it (the song itself has another address): 1 to 8 MB of someone's
  data for every song, and the start counted as ready only once the browser had taken it all, so on a slow line Next waited, 4 s at most. The server now keeps it and sends nothing.
- **Tried and left out:** asking for a tapped song at once with a second, silent player, so the real one finds it in the browser. It was asked for twice and shared the line with itself: no gain.
- The first version of the line let one song's download hold up everything behind it for seconds. A real line gives every connection a turn, and so does this one now.

### Asking for a page before the click has reached the server (4l1, 27 Dec)
`tap-speed.mjs --pages --unasked --items 3000`, NUC, one build with and without it, 4 rounds in turns, same line. The page is fetched whole over its ordinary address.

| At the press of a finger (90 ms) | Without | With |
|---|---|---|
| Albums from Library: first new thing | **242 ms** (224 to 274) | 317 ms (297 to 360) |
| Songs from Library | 264 ms (220 to 303) | 292 ms (271 to 359) |
| Home, gone to again: first new thing | 406 ms (372 to 438) | 513 ms (456 to 563) |

- **Left out at a press:** the page fetched and the live answer share the line and the server, so both came later. A finger gives no earlier sign, so on a phone in the browser a page
  not seen before still takes the 0.2 to 0.3 s of one trip.
- **Where a mouse rests 0.3 s first: kept** (`--mouse --rounds 12`, the same day). First new thing: Albums from Library 269 ms (213 to 372) to **105 ms** (84 to 352), Songs from Library
  245 ms (204 to 295) to **126 ms** (73 to 254). No difference for the others: an album 240 to 242, the Library tab 635 to 607, Home 444 to 457. Everything in and still: Songs later, 460 ms
  (382 to 545) to 556 ms (393 to 651); Albums 539 to 506, Library 1159 to 1123, Home 1894 to 1886.
- **Opening Home again** (`open-speed.mjs --pages /`, 3 rounds): something seen after 152 ms (140 to 172), the first screen complete after 754 ms (256 to 1437), its buttons answer after 757 ms.

### What pages in the browser would win and cost (4l1, 25 Dec)
A trial of two pages (all songs, all albums, a search box; 13,000 songs) that run in the browser, with all of FLACie's own pages in the download, as they would have to be. Branch
`try/a3-browser-pages`, never deployed. The same slow line (80 ms, 10 Mbit); in brackets with the processor slowed four times, as a phone.

| | On the server, as now | In the browser |
|---|---|---|
| First opening ever: something seen | **0.4 s** | 6.6 to 8.8 s (7.1 to 10.7 s) |
| Opening again: something seen | **0.1 s** | 2.2 to 3.1 s (3.0 to 4.0 s) |
| Fetched the first time | **0.45 MB** | 4.4 MB, 0.4 MB of it the library |
| A tab gone to before | 0.06 to 0.14 s, with the pages kept as they were left | **0.01 s** (0.02 s) |
| A page not seen before | 0.2 to 0.3 s | **0.01 s** (0.02 s) |
| A letter in Search, a plain search | about 0.3 s, not measured again yet | **0.08 s** (0.13 to 0.21 s) |
| Memory in the browser, besides the page's own | none | 67 MB |
| No line for a moment | the page stands still | goes on |

- **Opening** is where the browser loses, every time, not only the first: starting .NET takes 2 to 4 s. Only a mix solves that: the server draws and runs the page as now, the browser fetches its
  copy behind it, and takes over at the next opening of a page.
- **The work.** The pages are ready to be compiled for the browser (they are, in the trial), but what they stand on is not: the signed-in person, the library, the play lists, the queue, the
  search and the DJ live in the server's memory, and 40 of the 103 page parts read them directly. Each needs an address to ask and a copy to keep in step. The first page to profit (Songs, Albums,
  Artists, an album) is a matter of days; the whole app is a rebuild.
- **The risk.** Two copies of the library and the queue that can differ; the player has to stay one while pages change sides; the library on the device has to be cleared at sign-out.
- **So:** the present build goes first and has most of the win already for pages seen before. What is left for the browser to win is a page not seen before (0.2 to 0.3 s) and a moment without a line.

### The first request after a quiet time (4l1, 25 Dec)
Asked of the server itself after 130 s of quiet: 13 to 30 ms for Home, Songs and Albums, the same as in a row (6 to 38 ms). The server does not fall asleep. What took 0.3 s is then on the way to it: a new
connection is three trips there and back (name, connection, encryption) before the question is even sent, and a kept one none. Not yet seen on the live address.

Something of the same length was found in the server too: giving memory back stops everything for 0.2 to 0.5 s with 30,000 songs, and only music held it off, not somebody opening pages. It now waits until
nobody has opened or pressed anything for half a minute (15 minutes at most, and not when three times as much is held). Whether that one slow request was this is not proven; it can no longer happen that way.

### The style of the whole page at every page change (4l1, 27 Dec)

Chrome worked out the style of all 2,101 elements of Home anew each time a page change began: 114 to 122 ms on the NUC, 1 ms without one rule, the colour of selected text on
`:root` (found by taking half the 2,700 rules out at a time). On `body` the colour is the same and it costs 1 ms. Measured by swapping the rule in an open page, not as two releases.

## Web, 26 and 27 Dec: how smooth the site moves on a PC (4n4)

`node ipodsync/tools/perf/smooth.mjs --before <publish> --after <publish>`: the browser's own trace, full Chromium, builds by turns.
PC with 4 cores (i5-7500T) and its built-in graphics (Intel HD 630, Direct3D 11), screen rate 60 Hz. **The PC was at 100 % the whole time** (other work on it), so frames are noisy; the milliseconds are processor time of the page's own thread and hold better.
Test library of 13,000 songs, **not the real one: these numbers guard, they are not the result asked for in 4p8**. Middle (lowest..highest). Rounds that broke off (a page not up in 15 s) are left out. The builds measured here still had the Home change that was taken out afterwards.

| | window | rounds | before | now | target |
|---|---|---|---|---|---|
| Now Playing closes: frames late | 1440x900 | 3 | 28 (23..30) | 9 (7..11) | 0 |
| the same | 2560x1440 | 4 and 3 | 30 (25..31) | 18 (15..20) | 0 |
| Now Playing closes: longest wait for a frame, ms | 1440x900 | 3 | 316 (250..650) | 83 (69..83) | 17 |
| the same | 2560x1440 | 4 and 3 | 153 (150..167) | 100 (84..100) | 17 |
| Now Playing opens: working out styles, ms | 1440x900 | 3 | 698 (106..795) | 172 (87..177) | |
| the same | 2560x1440 | 4 and 3 | 753 (683..902) | 224 (166..249) | |
| Now Playing opens: frames late | 1440x900 | 3 | 4 (4..13) | 5 (2..14) | 0 |
| the same | 2560x1440 | 4 and 3 | 1.5 (0..2) | 3 (1..9) | 0 |
| Albums to an album: frames late | 1440x900 | 3 | 11 (11..15) | 15 (12..23) | 0 |
| the same, a second run | 1440x900 | 3 | 22 (19..24) | 13 (12..19) | 0 |
| the same | 2560x1440 | 4 | 28 (24..32) | 21 (17..24) | 0 |

What it was, and what was done (nothing looks different at rest):
- Closing: the corners were rounded in the same animation as the move, which keeps the whole move on the page's own thread. Now two animations; the move runs on the graphics card (the trace says so).
- Opening: the player's two ground colours blend for 1.2 s and were handed down, so 300 and more elements were styled again for every frame. Now they stay on the player.
- Opening: the cover's and title's flight moved its own middle in the keyframes, which also kept it on the page's thread. Now the same path from the middle it has.
- An album: the soft edge of the cover was fetched back from the graphics card (49 ms once). Now drawn off it.

What did not get better:
- Now Playing opening drops no fewer frames, only its work is less. Apart, 6 rounds each at 1440x900: the colours alone 2 (1..5) to 5 (1..6) late, styles 831 to 180 ms; the flights on top of that 5 (2..5) to 2.5 (1..4) late. What is left: the player's page is put in in one piece (about 100 ms), and the growing cut-out can only be drawn by the page's thread.
- The album page: better in two runs of three, so not proven.
- Home: keeping what its fitting writes from being handed down was tried and **taken out**: arriving at Home was not smoother (late 8 to 9 at 1440x900, 34 to 29 at 2560x1440, spreads over each other) and it moved the columns at 2560x1440 (4i0's test saw it).
- Not changed, still late: arriving at Home (8 to 34 frames), Home to Library (11 to 24), Library to Albums (14 to 22), scrolling Home and Songs (9 to 30 late in some 500 to 1400; mostly the browser's Layerize, 3 ms a frame). A song's menu (0 to 2) and the open player (0) are at or near the target.

### Beside the last release, 28 Dec: tablet and phone size (4t4)

The same tool and PC; the release of 27 Dec (449a0dd79) beside today's shared code, 2 rounds each by turns, both builds in turn on a PC that did little else. Middle (lowest..highest).

| 820x1180 (tablet) | frames late, before | now | longest wait ms, before | now |
|---|---|---|---|---|
| Home to Library | 22 (12..31) | 12 (10..13) | 225 (183..266) | 125 (83..167) |
| Library to Albums | 15 (7..23) | 9.5 (8..11) | 300 (300..300) | 134 (117..150) |
| Albums to an album | 6.5 (6..7) | 7 (6..8) | 92 (83..100) | 92 (67..117) |
| Back to Albums | 4.5 (4..5) | 4 (3..5) | 75 (67..84) | 67 (50..84) |
| Library to Home | 13 (8..17) | 15 (13..17) | 175 (133..217) | 167 (133..200) |
| Scrolling Home (some 240 shown) | 15 (15..15) | 15 (11..18) | 84 (51..117) | 58 (50..66) |
| Scrolling Songs (some 345 shown) | 63 (56..69) | 66 (61..70) | 50 (50..50) | 50 (50..50) |
| A song's menu opens | 0 | 0 | 0 | 0 |
| A song's menu closes | 0 | 1 | 0 | 0 |
| Now Playing opens | 1.5 (1..2) | 3.5 (3..4) | 33 (17..50) | 59 (51..67) |
| Now Playing, playing | 0 | 0 | 0 | 0 |
| Now Playing closes | 4 (4..4) | 4 (4..4) | 50 (50..50) | 67 (67..67) |

Nothing is clearly slower; going to Library and Albums waits about half as long. **Not at the target of 0**: arriving at a page, scrolling Songs, Now Playing opening and closing.
Phone size (390x844), measured again on 1 January: the release of 27 Dec beside today's shared code, 2 rounds each by turns. Late frames, middle (lowest..highest), before and now:
Home to Library 18 (17..18) and 12 (9..14), longest wait 233 and 150 ms; Library to Albums 8 and 7.5; Albums to an album 11 and 9; Back 3.5 and 2; Library to Home 12 (7..16) and 9 (7..11);
scrolling Home 17 (14..20) and 22 (18..25); scrolling Songs 60 (53..66) and 65 (56..73); menus and Home's dial 0 and 0, a song's menu opens 0 and 1, closes 1 and 1.5; Now Playing opens 2 and 2, playing 0 and 0, closes 4 and 3.5.
Going to a page is better; the two scrolls lie inside each other's spread. **Not at the target of 0**, as on the tablet.

PC size (1440x900), the same way. Middles; late frames before and now: Home to Library 16 and 15, Library to Albums 11 and 7, Albums to an album 6 and 7, Back 4 and 5, Library to Home 20 and 13,
scrolling Home 21 and 23, Songs 37 and 38, a menu opens 1 and 0, closes 0 and 0.5, Now Playing opens 0.5 and 1, playing 0 and 0, closes 2.5 and 3. Four more rounds for Now Playing alone: opens 3 and 3 late
(longest wait 83 and 67 ms), closes 3 and 2.5 (longest 25 and 142 ms; single spikes of 500 ms in both builds). No clear loss.

## Web, 26 Dec: every page (3y8)
16 Dec against the shared branch of 26 Dec, both built ahead, in turns on one GitHub machine, `every-page.mjs`, middle value (run 51899759323). "Drawn" = the page's biggest part is
there. "Busy" = how much of the time the browser works while the page is scrolled, on a computer four times slower.

| Drawn, ms | Phone size, 16 Dec | 26 Dec | PC size, 16 Dec | 26 Dec |
|---|---|---|---|---|
| Artist | 600 | **68** | 602 | **70** |
| Album | 634 | **90** | 626 | **122** |
| Genre | 1026 | **166** | 430 | **170** |
| Genres | 920 | **604** | 982 | **686** |
| Playlists | 708 | **476** | 716 | **470** |
| Liked songs | 592 | **64** | 598 | **70** |
| Recent | 620 | **74** | 602 | **60** |
| Albums | 936 | **594** | 108 | 134 |
| Songs | 112 | 90 | 58 | 114 (see below) |
| Artists | 90 | 120 | 134 | 138 |
| Search, empty | 894 | **548** | 850 | **524** |
| Search, results | 1342 | **698** | 898 | **700** |
| Charts | 864 | **678** | 862 | **636** |
| Radio | 234 | **80** | 792 | **276** |
| Stations | 656 | **72** | 654 | **84** |
| A radio mix, opened for the first time | 106 | 382 (see below) | 94 | 62 |
| Devices, Jam, Listen together, Account, Audio test, Downloads | 592 to 838 | **48 to 68** | 360 to 844 | **62 to 74** |
| Library | 880 | **666** | 882 | **726** |
| Settings | 100 | 92 | 736 | **400** |
| Dashboard / Server admin | 854 / 886 | **624 / 632** | 962 / 1008 | **692 / 706** |
| Car mode, Import | 658, 660 | **414, 426** | 640, 656 | **394, 414** |
| Retro | 84 | 108 | 100 | 102 |
| Home | 948 | 972 | 934 | 966: the same |

| Scrolling: busy / late frames | Phone size, 16 Dec | 26 Dec | PC size, 16 Dec | 26 Dec |
|---|---|---|---|---|
| Genre | 202 % / 90 % | **46 % / 2 %** | 116 % / 67 % | **39 % / 2 %** |
| Home | 24 % / 1 % | 61 % / 0 % | 10 % / 94 % | 53 % / **6 %** |
| Songs | 16 % / 0 % | 49 % / 5 % | 56 % / 0 % | 54 % / 5 % |
| Albums | 26 % / 0 % | 18 % / 0 % | 31 % / 0 % | 27 % / 0 % |
| Artists | 23 % / 0 % | 17 % / 0 % | 33 % / 0 % | 29 % / 0 % |
| Search, empty / results | 8 / 8 % | 13 / 11 %, none late | 6 / 6 % | 19 / 12 %, none late |
| Every other page | 2 to 42 % | 2 to 9 %, none late | 2 to 30 % | 3 to 29 %, none late |

- **Home and Songs while scrolling, looked into:** Home has more on it than on 16 Dec and still has far fewer late frames on a PC (94 to 6 %). Its slow glow is not what costs: held still, a
  scroll takes the same work (694 to 706 against 661 to 686 ms a second, NUC, phone size). Rules with `:is()` written out one by one: the same too.
- **Songs, repaired the same day.** Three causes, all from after 16 Dec: (1) the long list measures its rows while they are still tipping in, so with 14,000 songs it thought it was
  300 rows further on in the middle of a scroll, swapped every row and swapped them back; (2) it drew its first 22 rows only in the first step of a scroll; (3) one row put in
  restyled all 42 rows with all they hold (35 ms), mostly for three rules of the form `input:checked + span`, one with `:is(... :nth-child())`, one `:has()` in the search box. All
  written differently with the same look: 6 ms. NUC, 14,000 songs, CPU 4x slower, last release against now: slowest frame 383 to 433 ms, now 100 to 150 (phone size), 433 to 517 now 233
  (PC size); work 835 to 871 ms a second, now 740 to 758. 16 Dec was 428 with a slowest frame of 67: what is left of the difference is the rows' tip-up, which it did not have.
- **To find such rules:** put one empty element among the rows by hand and time it, with each suspect rule alone (`scroll-walk.mjs --js`); `--slowest` names what is in the longest tasks.
- **`scroll-walk.mjs --size phone` measured a page at rest until today:** the browser ignores its "touch" swipe. It scrolls now and says FAIL when a page hardly moved. The PC-size numbers
  further down were of real scrolling.
- **A radio mix** shows its page before the mix is made since 24 Dec: making one asks the internet and took up to 40 s with nothing on the screen. Every later visit is quicker than before.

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

### Phone, 25 Dec
b149.82 (15 Dec) against b149.113, on two GitHub machines, each measuring both, in opposite order; 10,000 songs.

| What | Before | After |
|---|---|---|
| Processor, a song's info open, paused | 82 % and 81 % of a core | **18 % and 23 %** |
| Processor, a song's info open, playing | 99 % and 105 % | **89 % and 89 %** |
| Processor, in the background, paused | 4.3 % and 7.8 % | **2.6 % and 3.9 %** |
| Processor, list on screen with a song on | 79 % and 80 % | 68 % and 100 %: the machines disagree, no answer |
| Now Playing open, playing | 74 % and 79 % | 81 % and 80 %, with more frames drawn: no better |
| Cold start | 1.44 s and 1.88 s | 1.53 s and 1.93 s: **no better** |
| Scrolling Songs, the middle frame | 150 ms and 150 ms | 150 ms and 200 ms: **no better** |
| The first songs after signing in for the first time | 12.2 s and 12.2 s | 17.0 s and 29.7 s: **slower as the test sees it**. The server had sent the last page after 9.5 s (before: 16.3 s) in one and 22.3 s (13.2 s) in the other: not explained yet |

### Phone, 28 Dec: the start and the other pages, last measurement (4l1, 3y8)
One emulator without a graphics card, by turns: there every frame counts as late (about 200 ms each, nearly all of it drawing), so read the columns beside each other. **No real phone was measured.**
The start (GitHub run 52298344906, `cold-start-android.mjs`), and scrolling (run 52301950032, `--page scroll-more`: the middle frame, and 90 of 100 within). Both columns are today's build, without and with its start profile: not a comparison with a beta (that is the table of 26 Dec below).

| What | Without the profile | With it |
|---|---|---|
| Cold start; Home's rows | 1,472 to 1,506 ms; 847 to 858 ms | **1,414 ms; 825 ms**; the second walk 1,100; 440 without and 979; 544 with: starts differ that much by themselves |
| Memory after opening; after use | 120 MB; 176 MB | 121 MB; 177 MB: the same |
| Open Library; Songs; an album | 698; 217; 218 ms | 684; 229; 200 ms |
| Open a playlist of 1,500; Radio; Search; Now Playing | 257; 1,102; 822; 848 ms | 249; 1,084; 828; 826 ms: the same |
| Tap to sound | 367 ms | 410 ms: one walk, not explained |
| Scroll Albums | 213; 285 ms | 204; 288 ms |
| Scroll Artists | 207; 265 ms | 203; 267 ms |
| Scroll a playlist of 1,500 | 230; 292 ms | 218; 277 ms |
| Scroll Radio | 234; 317 ms | 229; 307 ms |
| Scroll Settings | 210; 284 ms | 200; 274 ms |

The app's own thread needs 1 ms a frame on these pages (7 ms at most in 90 of 100). No late frames on a real phone is **not shown** by this.

### Phone, 26 Dec: opening pages (4l1)
b149.114 against the speed work of 25 and 26 Dec, by turns on one emulator without a graphics card (GitHub run 51895878015, `cold-start-android.mjs --old`); 6,000 songs, animations on. The middle
of 3 or 4, lowest to highest behind it. Drawing is by far the slowest part there: compare the columns, not the numbers with a phone.

| What | b149.114 | After |
|---|---|---|
| Cold start | 1,248 ms (1,034 to 1,331) | **1,079 ms** (942 to 1,227) |
| Tap to sound | 395 ms (339 to 759) | **306 ms** (295 to 337) |
| Scrolling Songs, the middle frame; the slowest of 100 | 450 ms; 1,000 ms | **300 ms; 650 ms** |
| Scrolling Home, the middle frame; the slowest of 100 | 400 ms; 900 ms | 500 ms; 1,050 ms: **slower**, one round of about 30 frames each |
| Memory after opening | 502 MB | **370 MB**, one reading each |
| Memory after use | 183 MB | 181 MB: the same |
| Open Songs; an album | 285 ms; 284 ms | 250 ms; 254 ms: the same within the spread |
| Open a playlist of 1,500 songs | 400 ms (383 to 757) | 517 ms (251 to 950): the readings lie too far apart, no answer |
| Open Search; Now Playing | 630 ms; 738 ms | 620 ms; 724 ms: **no better** |
| Open Library | 840 ms (801 to 1,222) | 1,000 ms (883 to 1,003): **no better** |

The same comparison again on the later build (GitHub run 51912505349, 685f07428, 10,000 songs, middle of 3 or 4): every number within its limit.

| What | b149.114 | After |
|---|---|---|
| Open Songs | 533 ms | **234 ms** |
| Open a playlist of 1,500 songs | 383 ms | **238 ms** |
| Scrolling Songs, the middle frame; the slowest of 100 | 450 ms; 850 ms | **250 ms; 600 ms** |
| Library, its longest frame | 805 ms | 642 ms: the readings overlap |
| Open Radio; Now Playing; an album | 2,248; 770; 243 ms | 2,078; 717; 235 ms: the same within the spread |
| Cold start; tap to sound | 989 ms; 528 ms | 1,050 ms; 502 ms: **no better** in this run |
| Memory after opening; after use | 154 MB; 190 MB | 144 MB; 185 MB: the same |
| Scrolling Home, the middle frame; the slowest of 100 | 400 ms; 900 ms | 350 ms; 1,100 ms: about 30 frames each, no answer |
| Open Search | 593 ms (564 to 934) | 776 ms (760 to 975): **slower**; its longest frame 317 and 301 ms, the same |

- **Search.** Most likely, not proven: a tapped tab is now lit in the next frame and its page built in the one after, so the page itself comes one frame later. A frame takes 200 to 300 ms on this
  emulator, which draws without a graphics card. On a phone it is 8 to 16 ms.

- **Search, measured once more** (GitHub run 51958449329, 10,000 songs, two rounds): 638 ms (555 to 1,050) before, 776 ms (758 to 981) after, its longest frame 284 and 305 ms. It was true: the two frames.
  Search opens at once again (run 51958519560): 595 ms (546 to 918) before, 636 ms (615 to 902) after: the same within the spread; its longest frame 370 and **234 ms**. The other tabs keep
  the two frames, their pages are the heavy ones.

### Phone, 26 Dec: where a frame of a scroll goes (4l1)
The build of 26 Dec alone (no beta beside it), GitHub run 51962557821, `cold-start-android.mjs --only after --page scroll`, emulator without a graphics card, animations off. Nothing is repaired yet: this only says where to look.

| Scrolling | Whole frame, middle | The app's own thread, middle; 90 of 100 within | Drawing, middle |
|---|---|---|---|
| Home (one round of 16 frames; the other two rounds caught no frame, not explained) | 938 ms | 8 ms; 320 ms | **455 ms** |
| Songs (three rounds, 36 to 44 frames each) | 449 ms | 1 ms; 7 ms | **208 ms** |

The middle frame is nearly all drawing. Home's slowest tenth is also the app's own work. Library was not measured: the walk stopped before it.

### Phone, 26 Dec: the Radio page (4k7, 4i4, 4l0)
b149.114 against the build with Radio's new page, by turns on one emulator without a graphics card (GitHub run 51910193826, `cold-start-android.mjs --page Radio`, two rounds). Middle value, all readings behind it.

| What | b149.114 | After |
|---|---|---|
| Open Radio | 2,203 ms (1,933 to 2,617) | 2,358 ms (1,141 to 2,668): the readings overlap, **no better** |
| Its longest frame | 1,049 ms (794 to 1,134) | 1,034 ms (934 to 1,268): the same |

### Phone, 27 Dec: beside beta 149.115 (4l1, 4i2, 3g1)

One GitHub emulator without a graphics card, both builds one after the other: compare the two columns, not the times with a real phone. Middle of three readings (starts: four).
Runs 52085990563 (`cold-start-android.mjs`, `list-scroll-android.mjs`); this build = 53287dc9.

| What | 149.115 | 27 Dec |
|---|---|---|
| Open Library | 1333 ms | **533 ms** |
| Open Songs | 467 ms | **167 ms** |
| Open an album | 250 ms | **152 ms** |
| Open a playlist of 1,500 | 267 ms | **167 ms** |
| Open Radio | 2345 ms | 1947 ms |
| Open Search | 634 ms | 580 ms |
| Open Now Playing | 883 ms | 910 ms: **no faster** |
| Cold start, first frame | 1080 ms (819 to 1176) | 1066 ms (903 to 1198): the same |
| Cold start to Home's rows | 475 ms (373 to 596) | 600 ms (364 to 659): **not faster, within the spread** |
| Tap to sound | 884 ms (239 to 1201) | 275 ms (250 to 378) |
| Memory after opening, after use | 151, 183 MB | **120**, 178 MB |
| A frame while Home scrolls, middle | 550 ms | **250 ms** |
| A frame while Songs scrolls, middle | 550 ms | **150 ms** |
| The app's work a row: Songs down, back | 144.8, 114.6 ms | **89.6, 60.4 ms** |
| The app's work a row: Albums down, back | 91.4, 69.2 ms | **69.4, 58.9 ms** |
| The app's work a row: playlist down, back | 126.6, 346.3 ms | **89.9, 73.8 ms** |

Nearly every frame is late on that machine in both builds, so it says nothing of whether a real phone scrolls without late frames.

### A real phone, 1 Jan: the moves beside the release (4t4)

`node ipodsync/tools/loadtest/real-frames.mjs`: Android's own frame clock on a Galaxy S10 (1440x3040, 60 Hz), a real library, paused, both builds compiled the same way. Release b149.125 and the code of d97d896d7, middles of 3 to 5.
The page changes and the flung list had another song in the player in each build.

| move | pictures late, release | new | longest one ms, release | new |
|---|---|---|---|---|
| Home to Library | 4 % | 3 % | 48 | 60 |
| Library to Home | 8 % | 3 % | 83 | 59 |
| Now Playing opens | 3 % | 5 % | 46 | 62 |
| Now Playing closes | 7 % | 9 % | 72 | 81 |
| a song's menu opens, closes | 1 %, 0 % | 0 %, 0 % | 38, 29 | 24, 26 |
| the account menu opens, closes | 2 %, 2 % | 2 %, 2 % | 50, 21 | 32, 21 |
| a playlist flung | 2 % | 0 % | 36 | 24 |
| Lyrics opens, closes | 11 %, 5 % | 5 %, 0 % | 43, - | 60, 34 |
| Visualisers opens, closes | 6 %, 11 % | 4 %, 5 % | - | 32, 44 |
| Song info opens, closes | 5 %, 11 % | 0 %, 5 % | - | 31, 41 |
| More opens, closes | 0 %, 0 % | 2 %, 2 % | - | 41, 43 |
| the DJ opens, closes | 2 %, 0 % | 2 %, 0 % | - | 49, 33 |

A move of 20 pictures with one late is 5 %. Nothing is clearly slower; Now Playing opening and closing still misses 2 to 4 of some 40. The dial, the volume and the equaliser: below. Not measured: an Android tablet (there is none here).

**While a song plays** (`--playing`, the same phone, b149.126 beside the code of 1 January 07:52, the same song in both, 3 times each; pictures late, worst one ms): Home to Library 4 % (53) and 4 % (51), Library to Home 5 % (69) and 3 % (67),
Now Playing opens 4 % (46) and 4 % (46), closes 7 % (56) and 6 % (56), a song's menu opens 1 % (28) and 1 % (25), closes 0 % (31) and 0 % (23). The same as with the song at rest. With another song in each build the menu looked ten times worse in one:
fewer pictures were drawn (19 instead of 69, no moving bars in sight), so the same one or two late ones weigh more. Play the same song in both.

**The volume, the equaliser and Home's dial** (the same phone, released b149.126 beside the code of 1 January 07:52, 4 times each, middles; `--first`, `--only dial`):

| move | pictures late, release | new | longest one ms, release | new |
|---|---|---|---|---|
| the volume opens, closes | 4 %, 0 % | 2 %, 2 % | 40, 42 | 40, 45 |
| the equaliser opens, closes | 0 %, 2 % | 0 %, 4 % | 40, 46 | 42, 41 |
| an equaliser slider under the finger, there and back | 5 %, 4 % | 1 %, 0 % | 41, 39 | 41, 31 |
| Home's dial turned left, right | 0 %, 3 % | 1 %, 1 % | 28, 44 | 44, 40 |

About 58 pictures in each second, the screen's own rate. One of the four slider moves in the new build drew 18 pictures instead of 70, 44 % of them late; it was not seen again.

### The website at phone size, 1 Jan: a rule that styled the whole page at every change (4t4)

`smooth.mjs` at 390x844, 2 rounds by turns on a quiet PC: today's shared code (fdfc76287) without and with the repair in fold.css (46459ca1b). One rule of the folding list header, there since 29 Dec, made the browser
look at some 3,000 elements again at every change, now some 300. Middle (lowest..highest).

| 390x844 | styling ms, without | with | frames late, without | with |
|---|---|---|---|---|
| A song's menu opens | 123 (103..144) | 42 (40..44) | 8.5 (4..13) | 4.5 (3..6) |
| A song's menu closes | 117 (87..146) | 23 (20..26) | 4.5 (2..7) | 1 (1..1) |
| Scrolling Songs | 777 (720..833) | 384 (377..391) | 61 (49..72) | 73 (63..83) |
| Now Playing opens | 289 (283..294) | 163 (161..164) | 5 (4..6) | 4 (3..5) |
| Now Playing closes | 96 (92..101) | 78 (75..81) | 4.5 (2..7) | 2.5 (2..3) |
| Now Playing, playing | 67 (32..102) | 38 (34..42) | 0 | 0 |

The work is a third to a half, which is certain; fewer late frames are likely for the menu, and not shown for scrolling Songs. CostlyCssTests now refuses a rule of this kind.
The phone app's moves beside b149.125 on GitHub's emulator, same day: both motion walks 16 passed. The player's walk run again: 15 of 16, Up next flung 13.8 ms a frame in the
middle against 8.9 (at most 13.1); between the two runs only the Library's playlist card changed, so it swings, and the next round has to say.
Scrolling Home at 390x844, 5 rounds, PC at about 74 % with other work: styling 421 (375..529) ms without, 416 (284..550) with; late frames 29 (23..40) and 39 (23..42). No difference shown: the rule did not cost anything there.
Page to page (Home, Library, Albums, an album; 3 rounds) shows no certain gain either, and at 1440x900 the rule does not apply.

### Tablet and PC size and the Windows app's engine beside b149.126, 1 Jan (4t4)

`smooth.mjs`, 3 rounds each by turns: the release b149.126 beside the code of 8240ded29. The PC was busy with other work the whole time (its processor at 100 % in most scenes), so late frames and waits are higher than on
a quiet PC and only good for laying the two builds side by side; the page's own processor time (styling) bears that better. Middle (lowest..highest).

| 820x1180 (tablet) | frames late, release | new | longest wait ms, release | new | styling ms, release | new |
|---|---|---|---|---|---|---|
| Home to Library | 14 (13..27) | 25 (18..27) | 183 (117..233) | 183 (150..267) | 124 (56..231) | 111 (71..189) |
| Library to Albums | 7 (5..11) | 9 (5..15) | 416 (167..617) | 300 (250..567) | 55 (50..64) | 60 (53..64) |
| Albums to an album | 13 (11..21) | 13 (10..21) | 167 (166..300) | 184 (100..283) | 102 (97..116) | 99 (69..109) |
| Back to Albums | 6 (2..8) | 5 (3..7) | 67 (34..117) | 100 (33..100) | 83 (82..87) | 83 (78..88) |
| Library to Home | 13 (4..18) | 13 (12..13) | 166 (50..200) | 150 (134..167) | 327 (224..547) | 217 (206..291) |
| Scrolling Home | 19 (17..21) | 23 (20..23) | 66 (50..67) | 83 (50..100) | 212 (198..269) | 232 (217..326) |
| Scrolling Songs | 53 (51..63) | 52 (47..53) | 50 (50..50) | 50 (50..50) | 231 (225..231) | 229 (223..236) |
| A song's menu opens, closes | 1, 0 | 1, 1 | 0, 0 | 0, 0 | 28, 16 | 28, 16 |
| Now Playing opens | 3 (2..8) | 3 (3..4) | 51 (50..83) | 50 (50..50) | 113 (102..121) | 110 (107..111) |
| Now Playing, playing | 0 | 0 | 0 | 0 | 13 | 15 |
| Now Playing closes | 4 (4..5) | 4 (4..11) | 67 (67..67) | 67 (67..117) | 68 (67..68) | 66 (64..161) |

| 1440x900 (PC) | frames late, release | new | longest wait ms, release | new | styling ms, release | new |
|---|---|---|---|---|---|---|
| Home to Library | 13 (12..16) | 18 (11..29) | 167 (117..200) | 167 (117..167) | 73 (49..126) | 129 (51..165) |
| Library to Albums | 9 (7..12) | 7 (7..11) | 267 (150..500) | 250 (100..534) | 68 (64..72) | 64 (62..69) |
| Albums to an album | 14 (12..14) | 11 (10..16) | 150 (117..217) | 83 (83..167) | 92 (71..112) | 99 (97..103) |
| Back to Albums | 5 (0..6) | 2 (2..2) | 84 (0..100) | 33 (33..33) | 78 (77..85) | 86 (85..89) |
| Library to Home | 7 (6..15) | 9 (7..10) | 83 (50..133) | 83 (50..100) | 282 (113..424) | 258 (217..309) |
| Scrolling Home | 20 (13..31) | 24 (16..35) | 100 (34..300) | 133 (50..300) | 399 (399..405) | 321 (282..454) |
| Home stands | 0 (0..1) | 0 (0..0) | 0 (0..34) | 0 (0..0) | 0 (0..0) | 0 (0..0) |
| Home's dial turns | 0 (0..0) | 0 (0..1) | 0 (0..0) | 0 (0..17) | 749 (155..859) | 708 (212..888) |
| A menu on Home opens | 0 (0..2) | 1 (0..1) | 0 (0..50) | 33 (0..34) | 47 (41..50) | 48 (45..52) |
| A menu on Home closes | 0 (0..0) | 0 (0..0) | 0 (0..0) | 0 (0..0) | 29 (28..33) | 29 (28..31) |
| Scrolling Songs | 27 (24..32) | 26 (22..27) | 34 (34..50) | 34 (34..50) | 382 (378..441) | 416 (390..419) |
| A song's menu opens | 0 (0..0) | 1 (1..1) | 0 (0..0) | 0 (0..267) | 22 (22..23) | 22 (21..23) |
| A song's menu closes | 0 (0..1) | 1 (0..1) | 0 (0..0) | 0 (0..167) | 15 (15..16) | 16 (16..16) |
| Now Playing opens | 1 (1..3) | 1 (0..1) | 50 (50..50) | 50 (0..50) | 153 (149..157) | 156 (153..159) |
| Now Playing, playing | 0 (0..1) | 0 (0..0) | 0 (0..33) | 0 (0..0) | 22 (22..31) | 21 (19..27) |
| Sound opens | 1 (1..1) | 1 (1..2) | 50 (50..50) | 50 (50..66) | 30 (29..45) | 33 (29..33) |
| Sound open, a song on | 0 (0..0) | 1 (0..1) | 0 (0..0) | 33 (0..33) | 20 (8.5..20) | 21 (20..21) |
| Sound closes | 0 (0..0) | 0 (0..0) | 0 (0..0) | 0 (0..0) | 35 (34..37) | 37 (33..55) |
| Now Playing closes | 2 (2..11) | 2 (2..2) | 50 (33..200) | 50 (50..51) | 68 (67..70) | 72 (71..75) |

The same in Edge, the engine the Windows app shows its pages with (not the app itself):

| 1440x900 in Edge | frames late, release | new | longest wait ms, release | new | styling ms, release | new |
|---|---|---|---|---|---|---|
| Home to Library | 20 (11..22) | 15 (13..20) | 166 (117..267) | 150 (133..150) | 72 (58..80) | 163 (125..179) |
| Library to Albums | 10 (9..12) | 5 (5..6) | 150 (134..166) | 67 (67..83) | 66 (62..66) | 70 (65..70) |
| Albums to an album | 9 (9..10) | 13 (13..16) | 133 (100..133) | 167 (166..200) | 124 (119..125) | 107 (99..115) |
| Back to Albums | 0 (0..2) | 0 (0..0) | 0 (0..33) | 0 (0..0) | 88 (88..89) | 86 (82..91) |
| Library to Home | 10 (7..30) | 8 (7..17) | 150 (100..300) | 84 (50..184) | 229 (124..374) | 188 (185..265) |
| Scrolling Home | 18 (12..21) | 19 (19..30) | 83 (67..100) | 200 (50..216) | 435 (260..477) | 389 (375..398) |
| Home stands | 0 (0..0) | 0 (0..0) | 0 (0..0) | 0 (0..0) | 0 (0..0.4) | 0 (0..0) |
| Scrolling Songs | 23 (22..31) | 29 (21..35) | 34 (34..50) | 34 (34..34) | 398 (387..444) | 381 (378..409) |
| A song's menu opens | 1 (0..2) | 0 (0..2) | 0 (0..0) | 0 (0..0) | 24 (23..26) | 24 (12..24) |
| A song's menu closes | 0 (0..1) | 0 (0..1) | 0 (0..0) | 0 (0..0) | 15 (15..16) | 17 (16..19) |
| Now Playing opens | 2 (0..8) | 1 (0..1) | 50 (0..133) | 50 (0..50) | 164 (158..165) | 155 (154..163) |
| Now Playing, playing | 0 (0..0) | 0 (0..0) | 0 (0..0) | 0 (0..0) | 23 (19..24) | 22 (19..22) |
| Sound opens | 1 (0..1) | 1 (1..1) | 34 (0..50) | 50 (50..50) | 30 (29..32) | 30 (29..31) |
| Sound open, a song on | 0 (0..0) | 0 (0..0) | 0 (0..0) | 0 (0..0) | 19 (19..21) | 18 (18..18) |
| Sound closes | 0 (0..0) | 0 (0..0) | 0 (0..0) | 0 (0..0) | 36 (35..36) | 37 (36..37) |
| Now Playing closes | 2 (2..3) | 2 (2..2) | 33 (33..50) | 33 (33..34) | 76 (72..76) | 74 (70..74) |
| Home's dial turns | 0 (0..0) | 0 (0..0) | 0 (0..0) | 0 (0..0) | 640 (557..723) | 580 (148..674) |
| A menu on Home opens | 0 (0..0) | 0 (0..0) | 0 (0..0) | 0 (0..0) | 48 (47..50) | 49 (44..50) |
| A menu on Home closes | 0 (0..0) | 0 (0..0) | 0 (0..0) | 0 (0..0) | 28 (27..29) | 29 (28..33) |

The Windows app itself (`--app`: its own window on HS-1, 1384x808 of page, WebView2 159, the processor less busy than above); new = the code of 8240ded29 with the song menu's repair of 1 Jan:

| the Windows app | frames late, release | new | longest wait ms, release | new | styling ms, release | new |
|---|---|---|---|---|---|---|
| Home to Library | 17 (13..21) | 17 (12..17) | 166 (134..200) | 200 (133..217) | 86 (51..163) | 127 (64..147) |
| Library to Albums | 8 (6..9) | 7 (6..9) | 150 (117..150) | 117 (115..133) | 58 (56..68) | 61 (54..71) |
| Albums to an album | 5 (5..9) | 4 (4..9) | 67 (50..100) | 50 (50..83) | 156 (152..168) | 162 (155..173) |
| Back to Albums | 4 (3..4) | 4 (3..5) | 67 (66..67) | 83 (0..100) | 58 (57..64) | 62 (61..65) |
| Library to Home | 8 (6..18) | 12 (6..20) | 83 (67..150) | 83 (50..200) | 200 (166..292) | 364 (361..380) |
| Scrolling Home | 33 (16..48) | 45 (16..55) | 283 (50..483) | 437 (50..533) | 271 (208..385) | 393 (268..518) |
| Home stands | 0 (0..0) | 0 (0..1) | 0 (0..0) | 0 (0..40) | 0 (0..0) | 0 (0..0) |
| Scrolling Songs | 24 (23..26) | 29 (24..32) | 833 (50..1467) | 50 (50..67) | 270 (267..274) | 260 (250..261) |
| A song's menu opens | 1 (1..2) | 1 (1..1) | 0 (0..16) | 0 (0..0) | 25 (24..26) | 25 (25..25) |
| A song's menu closes | 1 (0..1) | 0 (0..0) | 0 (0..17) | 0 (0..0) | 16 (15..16) | 15 (14..15) |
| Now Playing opens | 3 (2..8) | 9 (1..10) | 66 (50..67) | 117 (50..134) | 139 (97..142) | 141 (141..142) |
| Now Playing, playing | 0 (0..0) | 0 (0..0) | 0 (0..0) | 0 (0..0) | 22 (18..23) | 18 (17..18) |
| Sound opens | 2 (2..2) | 2 (2..2) | 67 (66..67) | 67 (66..67) | 30 (29..32) | 32 (30..33) |
| Sound open, a song on | 0 (0..1) | 0 (0..0) | 0 (0..33) | 0 (0..0) | 19 (18..20) | 19 (19..20) |
| Sound closes | 0 (0..0) | 0 (0..0) | 0 (0..0) | 0 (0..0) | 40 (39..43) | 37 (37..38) |
| Now Playing closes | 2 (2..4) | 2 (2..3) | 50 (50..50) | 50 (50..50) | 77 (74..78) | 82 (71..82) |
| Home's dial turns | 0.5 (0..1) | 0 (0..0) | 17 (0..33) | 0 (0..0) | 1164 (738..1591) | 796 (710..855) |
| A menu on Home opens | 0 (0..0) | 0 (0..0) | 0 (0..0) | 0 (0..0) | 47 (42..52) | 45 (42..49) |
| A menu on Home closes | 0 (0..0) | 0 (0..0) | 0 (0..0) | 0 (0..0) | 35 (32..37) | 32 (31..36) |

The dial's styling swings widely by itself (PC size 155 to 888 ms in either build), so it was measured apart at 820x1180, 4 rounds each, with the browser also writing down every style rule (which makes all times higher):
styling 3211 (3043..5060) ms in the release, 3337 (2967..8187) new; late frames 1 (0..2) and 0 (0..6). No difference that can be told from the swing.

### The site opening with the last Home kept in the browser: dropped (4l1, 1 Jan)
`tap-speed.mjs --only opened`, mock library of 13,000 songs, HS-1 otherwise idle, both builds of today's code by turns, 80 ms and 10 Mbit, 20 openings each. Middle (lowest to highest), ms.

| The site opened again | Before | With the last Home | Before, slow music server (400 ms) | With the last Home |
|---|---|---|---|---|
| Home seen | 420 (278 to 1152) | 232 (177 to 774) | 341 (251 to 1008) | 243 (179 to 473) |
| The server's Home is in the page | 400 (203 to 1152) | 326 (226 to 841) | 262 (187 to 1008) | 397 (221 to 674) |
| Its buttons answer | 1332 (1044 to 2585) | 1544 (1043 to 2619) | 1428 (1057 to 2949) | 1549 (1142 to 2308) |
| The server's Home on the screen, its covers in | 420 (278 to 1152) | 772 (364 to 2540) | 341 (251 to 1008) | 765 (396 to 2102) |

- Seen 0.1 to 0.2 s sooner, and the middle of its buttons 0.1 to 0.2 s later and of the real Home 0.4 s later: no clear gain for a service worker that stands between everybody and the page. Not landed; the code stays on work/a3-lasthome2.
- What is worth more here: the buttons answer 1.3 s after opening, a second after Home is seen.

## The limits, web and phone (1q4)
Web: `1q4-light.spec.ts` fails over a limit, in every run of the web tests. Phone: `smoke-android.mjs` fails over the app's size; `cold-start-android.mjs` measures the release and the new build by
turns on one emulator and fails when the new one's middle is a third above the release's and all of its readings lie above all of the release's (a number read once: half more).

| Web, a computer's size | 25 to 26 Dec | Limit |
|---|---|---|
| First visit (sign-in page and Home, without covers) | 351 to 408 KB, 63 to 80 questions | 450 KB, 88 |
| Home opened again | 89 to 94 KB, 66 to 72 questions | 102 KB, 80 |
| Any other page opened by its address | 28 to 65 KB | 75 KB |
| 20 s of listening, besides the music | 28 questions | 32 |
| Processor: nothing playing; a list with a song on; Now Playing | 0.1 %; 5 %; 10 % of one | 10 %; 12 %; 25 % |
| Memory of the page after a walk through the big pages | 4.7 MB, 21,000 to 22,900 parts | 12 MB, 25,000 |

| Phone | b149.114, run 51895878015 | Limit |
|---|---|---|
| Size of the app | 41.9 MB (b149.113; 54.0 in b149.82) | 46 MB |
| Cold start | 1,248 ms | 1,660 ms |
| Tap to sound | 395 ms | 525 ms |
| Open Library; Songs; an album | 840; 285; 284 ms | 1,117; 379; 378 ms |
| Open Search; Now Playing; a playlist of 1,500 | 630; 738; 400 ms | 838; 982; 532 ms |
| Memory after opening; after use | 502; 183 MB, read once | 753; 275 MB |

The phone's limits in milliseconds follow the release measured beside it, so they go down with every release that is faster. Battery is not measured.

## The real music server under many listeners (1 January, 4m8)
`ipodsync/tools/perf/real-stress.mjs` against the real library, 25 s a step, reading and playing only, from one PC on the home network. Milliseconds, the middle one and the slowest tenth; nothing was refused at any step.

| Listeners | A page of albums | A cover | Search | A song starts | Mbit/s |
|---|---|---|---|---|---|
| 1 | 278 / 461 | 42 / 54 | 171 | 27 | 2 |
| 5 | 149 / 455 | 50 / 67 | 149 / 180 | 73 / 161 | 6 |
| 10 | 409 / 509 | 38 / 55 | 156 / 363 | 72 / 136 | 17 |
| 20 | 430 / 667 | 38 / 118 | 177 / 441 | 178 / 405 | 26 |
| 40 | 482 / 860 | 39 / 203 | 178 / 704 | 540 / 932 | 59 |
| 80 | 1,506 / 2,405 | 487 / 1,693 | 913 / 2,223 | 1,658 / 2,523 | 80 |
| 8 on mobile (songs made smaller) | 416 / 535 | 19 / 43 | 161 / 465 | 564 / 770 | 2 |

Good up to 40 listeners at once; at 80 everything takes 1 to 2.5 s (the test stops itself there), and still no song falls behind: the slowest arrived at least as fast as it plays. 1, 2 and 4 on mobile: 353, 549 and 432 ms to start. This is the music server by itself; FLACie's own pages on the real library are not in it.

## FLACie's own server under many users: the stand-in library only (1 January, 4m8)
`ipodsync/tools/perf/server-users.mjs`: the server built from this code on HS-1 (4 cores), the **mock** music server with 13,000 songs, not the real library and not the live website (no tool here has the website's address or a sign-in for it). One user opens a page or asks what the app asks, and six covers, then waits 1 to 3 s; all users are sign-ins of one test account. Milliseconds, the middle one and the slowest tenth; nothing was refused.

| Users | A page | An answer | A cover | Asked a second | PC processor | FLACie's own, cores | FLACie's memory, MB |
|---|---|---|---|---|---|---|---|
| 1 | 41 / 145 | 54 / 230 | 47 / 216 | 3 | 99 % | 0.29 | 253 |
| 5 | 77 / 513 | 36 / 920 | 69 / 252 | 10 | 100 % | 0.20 | 294 |
| 10 | 52 / 194 | 26 / 174 | 27 / 114 | 22 | 100 % | 0.18 | 271 |
| 20 | 109 / 589 | 53 / 452 | 67 / 300 | 42 | 100 % | 0.23 | 319 |
| 40 | 199 / 1,271 | 92 / 721 | 110 / 392 | 78 | 100 % | 0.36 | 425 |
| 10, no waiting | 128 / 273 | 54 / 157 | 73 / 187 | 252 | 99 % | 0.83 | 664 |
| 40, no waiting | 657 / 1,209 | 460 / 940 | 427 / 855 | 187 | 100 % | 0.62 | 839 |

HS-1's processor was full at every step, with one user too: other builds ran beside it, so these times are worse than an idle PC's and the step at 5 is noise from them. Still, 40 users stayed under 1.3 s for the slowest tenth. What gives way first is the processor (FLACie itself got less than one core); its memory grows with users, 0.25 to 0.84 GB. Not measured: the real library and website, songs streamed through FLACie, pressing inside an open page (the live connection), several accounts, an idle PC.
