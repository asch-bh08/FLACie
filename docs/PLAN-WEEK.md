# The week: 25 December 2026 to 1 January 2027

Every open ask is in a batch below (checked by script on 25 Dec: 112 lines, none left out). The full text of an ask is its line in QUEUE-OPEN.md; that line decides what done means, not the few words here. One release a day from 16:00: website, then beta. 1 January is the last release of the plan; 2 January is spare.

## Order changed on 26 Dec: the two big ones first
Right after the waiting release, before batches 1 and 2:
- **a3: speed (4l1, 4i2, 3y8, 1q4, 3g0, 3g1, 3o4), the phone first.** Library slower and memory up in the last measurement: repair that first. Then, one landing each: a tap answers in the next frame; the last Home at once from the device; the next page and song ready before they are asked for; lists draw only what is seen. Measured before and after on the same machine; each finished piece goes out in that day's release.
- **a2: every size fits (3g6, 3g7, 3r5).** ipodsync/tools/fit/baseline.txt down to nothing, then the gate allows none; PhoneFitTest and fit-android over every page and shape (320 wide, S22, tall, Fold shut and open, tablet, on its side, big text). Small pieces: a2 has little of its week left; a1 takes over from it on 27 Dec.
- **After every release, by whoever released: the Hub's Sit rep page gets new facts and numbers** (`squad/shots/sitrep.mjs`), ten minutes at most. The first time also the six phone pictures it lacks: playlist, Now Playing, song menu, Library, Settings, Devices.
- **The managing chat (account 1), from 27 Dec 06:00, nobody else:** 4m0 and 4m4 radio cuts out, adverts are heard; 4m2 only one playlist on Home; 4m1, 4m3 and 4m6 Home: radio in the half circle, its buttons, the spacing; 4l9 and 4m5 one DAB dial for the Radio page and Now Playing, as five mockups first; 4m9 and 4n6 one song menu everywhere, without its head and without outlines, 4n7 one at a time, always on top, solid, with a check that sees two menus or something drawn over one; 4n1 the faults of the video (not the DJ button: a right click opens its settings, that is meant); 4n4 smooth on the owner's own PC, measured there; 4n3 Up next back in the player's bottom row on a PC (today that line is for phones only, class ls-phone); 4n2 the Jellyfin logo without the word; 4n0 the playlist page and 4n5 the Library's large playlist card, five mockups first, drawn together. Each repair comes with the test that would have caught it, seen red on the old code, and that test joins the daily full test (4m7).
- **The managing chat, 4m8:** speed measured on the real library, and a stress test of Jellyfin with many listeners at once, in the night of 27 to 28 December, by itself: stepping up, stopping when it gets slow. The rule since 26 Dec, for every account: tests may use the real Jellyfin, only reading and playing, under a test account, nothing in it changed or deleted, its address and key never in the repo or in output. The report says how many it carries and what gives way first.
- a1 from 27 Dec: speed on the web, side by side with a3 on the phone.
- **4u5 (27 Dec): the tools first.** Before the rest of the list, what makes building and testing better, so that all that follows is built with it. In this order: 4u2 (the round before a release that uses the app as a person does), 4t2 (sizes on every screen), 4r1 with 4q9 (less waiting and usage per change), 4t8 (the screenshot tool), 4o6 (said once, logged once). A task that is under way is finished first. The speed work comes straight after and is measured with 4u2. The rest of the Hub and the servers stays where it was.
- **4u0 + 4u1 (27 Dec): every button at once, on web, phone and Windows app.** With 4t6 this comes first in the speed work. A press acts on the device in the next frame; the server is told after and never waited for. Order: play, pause, skip, volume; then every other button, page by page, each with its time before and after. Seen in the code: on the web, play, pause and skip on the page wait for the server and back; the headset and keyboard ways mostly do not. A Jam and a station may still take a press over. Older releases are measured against today's on one machine and one slow line, and what made it slower is repaired. Tests with a busy server, Jellyfin and PC. Background work seen in the way on 27 Dec: every song that starts sets off a look through all 14,000 recognition files (RecogniseService.Prime, from MediaEndpoints), 11 times in one minute, even with nothing new: only when the library really changed. The songs that come in and Jellyfin's folder re-checks: gathered, and not while someone listens. The managing chat starts play, pause and skip on the web (work/instant): others leave those alone.
- **4t4 (27 Dec): smooth on every platform.** 4n4 is not a job for one PC. Every animation is measured and repaired on the web (computer, phone, tablet), the Android app (phones, tablets) and the Windows app; a repair on one is looked for on the others in the same batch. A row per platform, before and after; 4n4 closes only when all of them are in. With the speed work, before the DJ.
- **4r8, decided 27 Dec 20:50:** on the phone, delete, leave and Sign out are red, as on the web, no mockup first. The red is the app's own shared one (the design token the web uses), so it matches; no new shade. Small, goes with the next phone batch.
- **Queue from 27 Dec 21:10, in this order (a1, one at a time, after what it has in hand; 4t1 is done, leave it):** 4m1 with 4m3: Home, web and phone: Radio is the third choice beside Playlists and Quick picks and turns the same half circle; no radio strip at the top; then the buttons under it. No mockup needed. Then 4m4, 4m6, 4t2, 4r7 (service songs), 4s8, 4t0. Each has a branch with a start: see "Update 27 Dec, 20:35" in the newest HANDOFF. Web tests: `node squad/test/far-web.mjs <specs>`, `--unit <names>`, `--fit <words>`.
- **a1, from 27 Dec 20:00 (going on after its pause):** finish 4d4 on today's code (pull first). Settled by 4s2 to 4s6, not to be changed back: Up next stands between the play controls and the row of four buttons, web and phone; no dial on the cover's page; no arrows on the graphs for a finger; the FLAC label in the cover's own tone. The managing chat is in Now Playing's label row and radio line now (4s9: LivingSleeve.kt SleeveTitle, NowPlaying.razor ls-names): leave those alone. Then speed on the web: library songs, tap to sound, measured first (4r7). Phone tests and APKs are built with `node squad/test/far.mjs` (40 to 80 s for a few tests, about 5 minutes for all).
- **a3, once, before speed: 4l6, the Hub's Sit rep page, live the moment it is right on 26 Dec, aim for 30 minutes after the start.** No helpers, no new pipeline. First landing: the page with the facts, numbers and the pictures that exist, live at once; missing pictures are added after that.
  - A page "Sit rep" in the Hub's menu, read on a phone, plain words, no item ids or commit ids in sight. From the top: the big asks (speed, every size fits, the release) as in your hands, built and waiting, or not done, with one line why; benchmarks before and after; new features; what looks different; repaired; what is left.
  - Everything since beta 149.100, from the release notes on GitHub (b149.101 on), QUEUE-DONE and what waits on the release branch. Each thing says: website, phone, or waiting for the release. Small ones of a kind together in one line.
  - Pictures: "now" is taken from the newest build, website and phone, never an older picture of the app. "Before" only beside it and only of the part that changed, cropped to it: a new font is shown on today's Home, never on an old Home. No true before picture: only the now picture. Use the Hub's Review pictures where they are still how it looks today, else take new ones.
  - Benchmarks: only numbers really measured, with what they were measured on; worse ones too (the phone's Library and memory).
  - The page reads a file of facts, so tomorrow's sit rep is a new file, not new code. Pictures and facts stay on the Hub, not in the public repo. Hub tests, then live; looked at 390 and 1440 wide. Push to ui/living-sleeve, then on the NUC `bash ~/squad/deploy-hub.sh` puts what is pushed live. A first version that is right beats a full one that is late: 07:30 is the last moment, not the plan.
Batches 1, 2, 3 and 4 follow in their order; a page opened for speed or fit has its own small asks done at the same time.

## So that nothing is lost and nothing gets worse
- A batch is finished when each part of each of its lines has been seen working on web and phone (or the line says why one side has none). What is not, stays open and is named under the batch.
- At the end of a batch: one careful look at its pages as a listener would use them, at phone and PC size, beside the last release. Anything worse is repaired before it lands.
- Lines that ask the same are closed together only when each of them is true by itself.
- New asks go to the list and into the batch of their page; they do not start a job of their own.

## 0. The release that waits
26 Dec · a2 leads, a3 the phone half

Asks: 4l2, 4l1, 4i2, 4l0, 4k6, 4j6, 4i7, 3t3

Both branches together, the red tests by the rule for red tests, website out, then the beta. 4i2 and 4l1 stay open for batch 5 after it. Nothing else until both are out.

Written at the end: (26 Dec) out: beta 149.115 at 15:28 UTC, the website twice, the second time at 19:25 with Now Playing and the evening's repairs (d69da2aaa). The phone's side of that second part comes with the next beta. 4i2 and 4l1 stay open for batch 5.

## 1. Home
26 to 27 Dec · a2

Asks: 4j5, 4j1, 4k8, 4i5, 4i0, 4a7, 4a1, 3z8, 3z7

Dial, rows, greeting, cover fade, the DJ button gone.

Written at the end: 

## 2. What plays, playlists, sync
26 to 27 Dec · a3

Asks: 4j7, 4j9, 1r1, 1y5, 2d1, 1o0, 1o6, 3g4, 3j7, 1h7, 1d2, 4k3, 3k1, 3h2, 3s4

Mostly built: prove, finish, close.

Also, found 25 Dec and seen in the code: phone Autoplay.kt, `added` is a HashSet, so past 400 marked songs `takeLast(200)` keeps any 200 instead of the newest; songs Autoplay chose then count as the listener's own. Built 26 Dec with AutoplayMarksTest, on squad/a3, lands after the beta.

Written at the end: (25 Dec, not finished) every part done: 4j7, 1r1, 3j7, 1h7, 4k3, 2d1, 1y5, 3h2; they close once the release is on the shared branch. 3k1 closed 25 Dec. Open on the phone: 1d2 parts 3 and 5 (link walk), 3s4 part 9, 3g4 part 4 (size test again), 1o0 part 4, 1o6 part 3 (pictures). Queue lines read again against their proofs, 26 Dec: nothing missing beside these. For the main PC: 4j9 parts 8 and 9, which need a copy of the server's data. Added 26 Dec: 1h7 had a gap. An empty answer from the server was kept as a saved song; repaired on squad/a3 (db33ebd34), its phone tests and the offline walk have not answered yet.

## 3. Now Playing and Lyrics
27 to 28 Dec · a1

Asks: 4k9, 4j8, 4j4, 4j3, 4d4, 3z5, 3l3, 3t1, 1n7, 1n8, 4d2, 3h3a

The lyrics press that stops the sound first.

Written at the end: 

## 4. Radio
28 Dec · a3

Asks: 4k7, 4i4, 1d0, 1g2, 1g9, 1h4, 3s5

Written at the end: (26 Dec, not finished) closed: 4k7, 4i4, 3s5. Every part done: 1d0, 1g2, 1h4. Open on the phone only: 1g9 part 3, a picture somebody has to look at. The station walk of 26 Dec had one red: five seconds after another song was put on, the station still counted the phone as listening. Cause not known; the walk now says how long leaving takes and runs again.

## 5. Speed, the phone first
28 to 30 Dec · a1 and a3

Asks: 4i2, 4l1, 1q4, 3y8, 3g0, 3g1, 3o4, 3f5

Start, scrolling, first songs after sign-in, memory, Library; each measured before and after on the same machine. Nothing slower than the last release.

For whoever has the main PC: time the Windows app's start once beside the last release with ipodsync/tools/loadtest/win-start.ps1 (1q4; the NUC and GitHub cannot run it).

Written at the end: (26 Dec, not finished) every part done: 1q4, 3o4, 3f5. Numbers in docs/BENCHMARKS.md. Open, waiting for the scroll walk beside the released beta: 3g0, 3g1, 3y8, 4i2 and 4l1 on the phone; 4l1 on the web parts 3, 4, 6, 9, 10. In the last measured phone run Search opened slower than in the beta (593 to 776 ms), cause not proven.

## 6. Every page once
29 to 31 Dec · all, by page

Asks: 3z0, 3v2, 3u9, 3u8, 3u2, 3t6, 3t0, 3s1, 3r7, 3r6, 3r5, 3r3, 3r1, 3h9, 3h0, 4d0, 4e2, 4d1, 3f3, 3f7, 3g6, 3g7, 3j4

These ask the same thing from different sides: every page and menu clean, one colour rule, one motion, nothing cut off, every button and action works and is quick, web and phone the same. So one pass, page by page, with all of these lines open beside it: Home, Search, Library and lists, album/artist/playlist, Now Playing and queue, Lyrics, DJ, Radio, Devices, Downloads, Import, History and graphs, Settings, sharing and Jam, pop-ups and menus. A page counts when every one of these lines is true for it. New looks through a pick.

Two old mockups without an answer on record: cube motion everywhere (19 Dec) and what waiting and sideways scrolling look like (17 Dec). When their pages come up: ask again as a pick, or leave them out and say so here.

Written at the end: 

## 7. Car, sign-in page, audio test
30 to 31 Dec · a2

Asks: 3r9, 3r2, 3u0, 4e6

3r2 and a new look of 3u0 need a pick: mockups by 27 Dec.

Written at the end: 

## 8. Hub, workflow and old decisions
in between, two hours in all · the managing chat

Asks: 4k4, 4k1, 4k0, 4i9, 4g9, 4f9, 3z3, 3y5, 3y4, 3x6, 3w2, 3v5, 3u1, 3s2, 3q6, 3q5, 3q4, 3q2, 3p8, 3p7, 3p5, 3p0, 3h5

Not app work. Most are done or are decisions: check the real thing, close with proof or name what is missing.

Written at the end: 

## Later: iPhone and CarPlay
after 1 January · nobody yet

Asks: 3s0, 3q9, 3q8

An app of its own, not in this week.

Written at the end: 

## Speed: the targets (4p8, 26 Dec, goes before everything else in 4l1 and 4n4)
As fast as it can be. "Quicker than before" does not close anything.
- Measured on the real library, by a local build, on a real graphics card and a real phone. Emulator and mock numbers only guard against getting slower; they are never reported as results.
- Targets (4q0): the next frame. A page, a letter in Search and a menu are drawn whole in the frame after the press; tap to sound 50 ms and Next 20 ms on the phone's own speaker (Bluetooth adds its own time, reported apart); no dropped frame at the screen's own rate, 120 included.
- How: nothing is fetched or worked out after a press. Trials first, each with numbers on a real device, kept only when it wins:
  1. Phone: the whole library's index in memory, small covers of all of it in one file, Search answered on the phone.
  2. Phone, tap to sound (4q1; no store of every song's start, that hides the cause): take the time apart on a real phone: press, app, connection, server's first byte, player, speaker. Repair the largest part at its cause: one connection kept open, the server answers its first bytes from memory, the player set up once and kept, a small quick start that goes over into lossless. Read ahead only the next songs and those on screen when scrolling stops, 32 KB each, 20 MB at most, thrown away by themselves.
  3. Phone and web: work starts at the touch down, not at the release; Home, Library, Search and Now Playing stay alive.
  4. Web: the server draws the first page as now, lists and Search are then handed to the browser in the background (docs/BENCHMARKS.md, trial of 25 Dec: 0.01 s a page against 0.2 to 0.3 s, but 2 to 9 s to start by itself; so never as the start).
- Mobile data is a main case (4q2): every action is measured on Wi-Fi, 5G, ordinary 4G, a weak signal, and while the phone changes from Wi-Fi to mobile. Counted each time: time, MB used, battery. Fewest trips to the server first (one answer instead of several, the connection kept), then smallest answers (only what changed, covers at the size shown), then quality that follows the signal without a gap: sound first, better quality once the line carries it. A song that plays is never stopped by a page or a cover that loads.
- For each action: measure, find the largest cost, take it away, measure again. It is finished at its target, or when the report names what limits it (the line, the disk, the decoder) with a number.
- The list goes from what is used most to least. Each line: before, now, target, on which device.

## Night of 26 to 27 December (4q6): this wins over the release rule until the owner asks for one
- No website release and no beta in the morning. No release walk, notes, build or smoke run for one. Finished work lands on the shared branch once its own tests are green, and stays there.
- No waiting and no hanging: while a run goes, the next item. A command that says nothing for 5 minutes is stopped and looked at. The same red test twice: find the cause, or put it down with one line and take the next item.
- Spare the limit: read parts of files, not whole ones; only the tests the change touches; helpers only for work that is really apart; no reports in between.
- Each ask is closed with its test (4m7). Tools and tests still to build: radio (stalls, drops, adverts), a jump inside a song, smoothness on a graphics card, playlists count, menus one at a time, even spacing and the middle line of Home, matching badges, lyrics checked before they are shown, Retro's lyrics in step, the VU scale, before pictures in Review, speed on the real phone with a simulated mobile line, the stress test, the idle gaming PC.
- The owner's test phone: `phone-quiet.sh` first, always (hard rule).

## The DJ overhaul (4q8), after the speed work; 4i7 was repairs to the old design and does not close it
- A capable model decides, with the app's features as its tools: find in the library and online, play, queue, move, remove, make and change playlists, radio and stations, jump and lyrics, like, devices, Jam, sleep timer, settings, facts about the song. A new feature of the app becomes a tool, not a new phrase. Fixed phrases stay only as the quick way for plain commands (pause, next, volume).
- Context with every request: what plays and played, the queue, the page that is open, the talk so far, taste and likes, time of day, what the listener turned down before. It remembers between days, and the listener can see and clear that.
- It asks one short question when a request can mean two things, does several things from one sentence, says what it did, and can undo it. It never claims something it did not do.
- Speed: plain commands at once; otherwise its first words within 1 second, music never waits for talk.
- Bar: 150 spoken requests as people say them (vague, long, follow-ups, corrections, slips, noise), kept from the builder until the end, right 95 of 100 times, on web and phone, by what the app really did.
- First step: three models tried on 40 of those, with right answers, time and cost per 1,000 requests side by side. Free ones first. Nothing that costs money is switched on without the owner's OK.
- Where it stands, 1 Jan 10:40, landed as 8240ded29, not released, a2 goes on with it: the three remarks that were no request are repaired, all DJ tests are green, and the web player is seen working at 320, 390 and 1366 px, with its one short question and undo.
- The phone: a request put right in the same breath now plays the song meant. Its DJ was silent only in the test: the stand-in voice answered the server's "are you there" after 4.5 s, the server waits 3 and took it for gone. The real voice answers at once. Repaired in all eight walks that have it. A spoken "add this to a playlist", "undo that" and the answer to the DJ's question were taken for songs to play: repaired 1 Jan, unit tests green; its phone walk 53122576897 never got past signing in, so it says nothing about the repair; the same walk again is run 53127795207 (code before 211cd15d3): add to a playlist and undo still red, both sent with "play" in front, which 211cd15d3 repairs; also red, not looked into: after Next onto a song nobody asked for the DJ had no line ready. One more walk on the newest code decides all three.
- Left: 95 of 100 is not proven. Without a model, 60 requests it had never seen gave 31 right at first sight. The trial of three models is one command (docs/DJ-TRIAL.md) and needs the two Cloudflare variables, which are not on this PC.

## Less compiling, saving, testing and merging (4q9)
Measured 26 Dec: 43 of 65 phone walks red, 31 minutes each; account tests 13 of 28 red, 36 minutes each; 43 of 100 commits are merges, notes or claims; a third of all commands is git; 85 % of the text read back comes from reading files and pictures.
- From now on: one batch, one merge, one test run. Several small asks on the same page are one batch. Words, colours and spacing: build once, look at the page once at three sizes, done. No run on GitHub for one small change.
- A phone walk goes only when the phone's code of that page changed, and first its one step on hs-1's emulator (minutes), then the whole walk once per batch. A walk that is red by its own fault is repaired once for good or taken out with a line that says what no longer guards that page.
- Kept as they are: music that stops, wrong song, lost data, sign-in, update over the old version, and every ask's own test (4m7).
- To build, managing chat, 27 Dec: (1) one command that lands a batch: fetch, merge, the tests that belong to it, push, close its asks, in one go; (2) claims and logged asks live on the Hub and reach the repo in one commit an hour; (3) the reason each of the 43 walks was red, by kind, and the largest kind repaired first.
- Goal: under 25 % of commands and time, measured the same way on 28 Dec, and no more faults found by the owner than before.
- Tools may be installed on hs-1 and the NUC. The real Jellyfin may be used from both, read and play only, under the test account.

## Left out of the 30 jobs of 27 Dec, found on a second look (22:25)
- Nothing found under their number in the code history, so to be built or decided: 3u1 (demo and a list of every feature), 3q4 (what FLACie 1.5 holds), 3p0 (the walk through every page with the owner, goal 28 Dec), 3s2 + 3v5 (Jarvis by voice), 4q3 (the phone's slowest list built the classic way, side by side).
- Work done, proof still missing: 4j9 (mixes), 3z5 (lyric timing; its small-phone test is red), 4m2 (Home's playlists; its test is red at 360 and 1280 in run 52168054465), 4m8 (stress test, night), 4i9 (server alerts).
- 14 half-done items sit as [~] in QUEUE-OPEN and are not counted by the board: 1w7 (radio behind DAB, never measured), 1w9 + 1y0 + 2a9 + 2c9 (radio, phone proof), 1y4 + 3b0 + 3b5 + 3e8 (motion, phone proof), 3e4 + 3f9 (Home scroll), 3f0 + 3f1 (fit), 3a6 (test tool on the old main branch, owner's OK).
- Now Playing tests red before the release of tonight as well: 1x-new-look 47 and 132, 1w-np-1g2 64, 3z5 small-phone, 1w-np-quality-row 9. Find the cause (4t1 is the first suspect, not proven), never bend the test.
- 4u4, decided 27 Dec 22:50 (owner): take out of the smaller list only the copied likes that account never played nor hearted (33 by the app's own name rules), keep the rest. Both lists saved on the server 22:34. Done by the clean-up button in Server admin once work/bar-top is live (it keeps played songs since then), then 4u8 (hearts and likes as one).

## Night of 27 to 28 Dec (owner, 27 Dec 23:15): tie up loose ends, start nothing big
1. The release (work/bar-top), the copied likes, beta b149.120. 2. Quick ones: 4u0's skip delay with its test, 4o3's new version by itself, and 4f9, 3q2, 3p8 checked and closed. 3. One round through every phone page with pictures looked at: 3g0 3g1 3j4 3r1 3r3 3r6 3r7 3s1 3t0 3t3 3t6 3u2 3u9 3v2 1u4. 4. 4s1, 4s2 looked at. 5. The rest of the ends: 4p7, 3q6, 4k4, 4k1, 4g9. Account 1 lands 4m1 4m3 4m4 4m6 4t0 first.
- **4v0, 27 Dec 23:40, goes before landing 4m1/4m3/4m6:** the new Home with Radio in the half circle does NOT land or go live as it is: too much empty room on a wide window (owner). First five mockups that use the room, Radio tab open, web and phone, the owner picks, then it is built on squad/a1's work. Pictures for Review show the Radio tab, not Quick picks, beside the look of today, and never one taken while a cover is still moving. Radio cover for adverts (4m4) and the Hub's Brain times (4t0) may land on their own.

## Night of 27 to 28 Dec, the order (4v3, 27 Dec 23:50; replaces the shorter list above)
The 5-hour limits may be used whole; from 07:10 stop at 80 %, 20 % is free for the owner about 09:00. Whatever a machine can do without Claude runs there, and before Claude needs it: tests, phone walks with pictures, size checks, speed measuring and long radio listens on GitHub, HS-1 and the NUC; Claude reads only a short result (owner, 28 Dec). No questions, the test phone silent, nothing on the gaming PC; only HS-1, and the NUC when needed (owner, 27 Dec): not the streaming PC either.
1. DONE but for one press: website live 28 Dec 00:39 (3f8618378), beta b149.120 out 01:05 (smoke 31 of 31), the phone test repaired (TestApp). The copied likes (4u4) wait for the owner's press in Server admin. To do: the proof lines of 4t1 4t3 4t9 3z5 and closing them; the Hub's sit rep page.
2. Five-minute jobs: 4u0's skip delay with its test, 4o3's new version by itself, 4v1's cut-off strip; 4f9, 3q2, 3p8 checked and closed; 4s1, 4s2 looked at; account 1's 4m4 and 4t0 landed.
3. Left over from the work meant for 06:00 on 27 Dec: 4m0 with 4t6 (cuts out), 4t5 (a song tuned into halfway is known, with its cover and lyrics at the right line; the owner asked after it 27 Dec 23:55) and what 4t7 leaves over, 4l9 + 4m5 (one dial, five mockups), 4m1 + 4m3 + 4m6 as 4v0 (five mockups).
4. Mockups for the morning: 4v0, 4l9, 4v1, 4v2, then 4u6, 4u7, 4u9.
5. One round through the phone pages that stay as they are (see the whole list weighed, below), pictures looked at.
6. The list: every entry has one next step, who does it and whether it waits for the owner; none unsure.
7. By 08:45: sit rep, the picks, what is left.

## The whole list weighed (27 to 28 Dec): every open entry once
Nothing is tested or polished that is about to be replaced. Entries of one job are done and closed together, each with its own proof; none is dropped.
- **Finish with the release, tonight (5):** 4t1 4t3 4t9 3z5 4u4. proof on the live site and the beta, then closed.
- **Small or a fault, tonight (14):** 4u0 4t0 4m4 4o3 4f9 3q2 3p8 4m2 4s1 4t6 4t5 4v5 4t7 1u4. 4u0 tonight is the skip delay only, the rest of it goes with the speed job. 4m2 failed in the release run: look first.
- **Mockups tonight, then the owner picks, then built (18):** 4v0 4m1 4m3 4m6 4p0 4l9 4m5 4s2 4v1 4v2 4u6 4u7 4u9 4n0 4n5 4v4 4v6 4v7. Nine sets: Home (4v0 with 4m1 4m3 4m6 4p0), the radio dial with Up next on a station and what each station plays (4l9 4m5 4s2 4v4 4v6), the stations' cover art (4v7), 4v1, 4v2, 4u6, 4u7, 4u9, the playlist page and card (4n0 4n5). Nothing of today's look of these is tested, measured or polished first: only what is kept (what a button does) moves over.
- **One round through the pages (15):** 3j4 3r1 3r3 3r6 3r7 3s1 3t0 3t3 3t6 3u2 3u9 3v2 4s0 4r8 3p0. One job, not fifteen. Tonight only pages that stay: Search, Library's lists, Settings, Devices, Import music, Jam, Car mode, Audio test, the menus. NOT Home, Radio, Now Playing, the playlist page or song rows; album and artist pages follow the playlist page. Those are looked at once, when the picked look is built. The old proofs of b149.102 in 3j4 are done on the newest beta or not at all.
- **One speed job (15):** 4u1 4u2 4t4 4r7 4n4 4l1 4i2 3y8 3g0 3g1 4q2 4q3 4q4 4r2 4m8. One job in this order: buttons at once, tap to sound, smooth pages and lists, mobile data, the server. Measured on the newest version; 3g0's numbers of b149.102 are out of date. Home's scrolling after the new Home.
- **To build, each its own job (10):** 4u8 4u3 1w7 4q8 4j9 3u1 4i9 4s8 4t8 4t2. 4u8 after the copied likes are out; 4u3's cause is not known; 3u1 last, when the looks are settled.
- **Hub: test on a copy, then close or repair (8):** 4o2 4o4 4o7 3y5 3y4 3x6 3p7 3p5. one sitting.
- **Hub: to build (4):** 4o5 4o6 4o8 3s2. one job: said once counts everywhere, pictures with a before, the assistant.
- **How the work is done (8):** 4r1 4q9 4k4 4k1 3z3 4k0 4g9 4v3. One job: 4r1 with 4q9 and 4k4. 4k1 and 3z3 only between HS-1 and the NUC. 4k0 is a rule, not a job; 4g9's date is past, what is left of it is the size check (4t2); 4v3 is tonight.
- **Waits for the owner or for later (9):** 4o0 4o1 4l5 4n9 4p7 3q6 3q4 3s0 3q9. 4o0 4o1 4l5 need the gaming PC, which is not to be used; 4n9 is big, another night; 4p7 the owner's OK to take out BitSearch and RuTracker.RU (NZBgeek works, checked 28 Dec); 3q6 where private notes go; 3q4 what 1.5 is; 3s0 3q9 iPhone and CarPlay, later.
- **4t6, where to begin (27 Dec 23:50):** the ten-minute listen of the full run (1z-radio-drops.spec.ts:129, FLACIE_LONG=600, run 52181580715) is red with a silence of 6.6 s at 500 s: a break ends while the station holds its sound back for 5 s. In and around breaks the player asks for the station again about every 3 s (ended, asked for, waiting, playing: 119 to 135 s, again from 246 s), each time with only about 3 s of sound. Find why each answer is that short; the owner's log of 27 Dec 21:11 shows lines that end every half minute, not proven to be the same fault.
- **4t6 again:** heard on HS-1 too (28 Dec 00:35, work/radio-cuts): silences of 1.8 s at 247 s and 1.0 s at 502 s, the same two moments as on GitHub, both where a break ends. **Also to look at:** a song's menu opened a third time within seconds was gone before its next row could be pressed (1z-thumbs-down.spec.ts:75, once on GitHub, run 52190632205; passed everywhere else).
- **Radio, 28 Dec 02:50, branch work/radio-cuts:** (1) a quiet station is asked up to five times, a second apart, the first that gives sound is taken (LiveFeed.AskAsync; it was one at a time, up to 6 s each: the owner's log has 11 and 15 s away with 10 s in hand). Two tests red on the old code. (2) 4v5: the bar and Now Playing ask five times a second until the song is there; nothing of the station before under the new one's name; '_' and 'will continue after this break' are no songs. Measured with ipodsync/tests/web-smoke/zz-real-now.mjs (a FLACie of its own, real stations): before 2.0 to 3.3 s. (3) LEFT: coming back from adverts the station is loaded only when your song has ended, 1 to 2 s of silence, 6.6 s when it stalls just then: load it ahead in the second player. (4) LEFT: the phone asks /now itself, look at how often. (5) Capital FM London of the public list named nothing in 14 s: its other address does.
- **28 Dec 03:20, branch work/b121 (worktree C:/wt/b121), to go out as website + b149.121:** the radio repairs (4t6 first part, 4v5), a press waits 0.25 s not 4 s for an early read (4u0's delay), What's this song fills the window again (4v1's fault), account 1's 17fc211b1 (4m4 adverts, 4t0 Hub; a1: it is in here, do not land it again), the Hub loads its new version by itself (4o3), the phone's radio bar names the artist, a fast save no longer closes the phone app (crash of the night walks), eight outdated phone checks. Touched tests green on d7ef1e9 (1774). All ten mockup sets are out (account 1) and open without a fault. Next: ship, close 4t1 4t3 4t9 3z5 4m4 4t0 4o3 4v5 4m2 4s1 with their proof, tidy the list, sit rep.
- **28 Dec 05:25, for 4t2 (sizes):** phone, 320 dp with big text: Now Playing loses the row with Lyrics, Visualisers, Info and More, so from Lyrics there is no button to another page (np-edges, run 52224942978, edges-320-big-text-lyrics.png). Look at it with the picked look of Now Playing. The np-edges check on the gesture bar is red at 320 because it measures a button's edge, not a band.
- **28 Dec 05:25, ready for b149.122 on work/b121:** the weak-signal label in the phone's bars leaves the tap to the bar; two test repairs.

- **28 Dec 08:20, no helper agents while one account carries the work:** the limit went from 9 to 72 percent in 40 minutes with three of them running. Tests go to GitHub, HS-1 and the NUC instead.
- **4m4, next step:** find what KISSTORY sends in a stretch without a song name (08:15 to 08:16, 88 s heard before the cover began: a presenter, jingles, or adverts it does not mark?). Log h.On and QuietFrom beside the sound. Tool: C:/wt/b121/ipodsync/tests/web-smoke/zz-adverts.mjs, 45 s songs.
- **4t6, next step:** none of the real listens (56 minutes, two stations) had a silence over half a second once the station played, and it came back from adverts within 0.3 s. Left: the lab's 5 s hold as a break ends. No second player before a real listen shows it is needed.

## Written at the end of 31 Dec, a2: website of 31 Dec and beta b149.124
- Closed with that release: 4y6 4y1 4y2 4y3 4y5 4z0 4z1 4z2 4z9 5a0 5a2 5a3 4z5 4v0.
- Open, with the part that is missing in its checklist: 4y7 (phone 1, 4), 4z4 (phone 1, 3), 4z3 (part 3), 4y9 (web 1, 4), 4v1, 4v2, 4v7, 4w2, 4w3.
- Built and going out next, on work/a2-picks: 4y4 4y8 4l9 5a1 4x0 4x2 4x8 4t6 4w9 4z7 and part of 4t4.

## Written on 1 Jan, a2: website of 1 Jan and beta b149.126
- Out with it: likes and hearts one (4u8), albums found by their songs (4w6, 4w7), the quiet label everywhere (5a8, 5b0), Library's large card (5a7), play goes first (4w9, 4x0, 4x1), fuller mixes (4j9), less work per frame (4t4), radio closer to live on a calm line (1w7).
- Left: the looks on the test phone that need the released build (each item's checklist says which); then the clean install (4x4, work/a2-install: green at GitHub, lands after the release) and the DJ's free speech with a real model (4q8).
- To know: a full run fills one test account, so a test must bring its own playlists and not count on what stands on Home; three tests that only pass the second time are being repaired on work/a2-flaky.
