# Review of WORK-ORDER.md (16 Dec, read-only, queue 1v0; Claude Opus 5.5 on another account)
Nothing was built or run. I read the work order, the five measure files and the queue, and checked the causes against the code.
"Checked" = I saw it in the code today. Times and usage are estimates.

## Short answers
- **Is 55% of a week realistic? No. Plan for about 80% (65-100%).** The rows add up to 52%. The shortfall is mostly #11, #12, #13, #14 and #15,
  which are sized as if they were web only or one job each. Cutting the list at #12 comes to about 40%.
- **A percentage only means something for one plan.** This account is on Pro; a bigger plan gets more done per 1%. The work order doesn't say
  which plan its 55% is for. Write the plan beside each figure, and compare real use with the estimate after #1-#4.
- **Time:** about 20 hours of my working time, mostly builds, tests, emulator runs and listening rather than writing.
- **Fine to build as written:** 3, 4, 8. **Small correction first:** 2, 7, 10. **Rework or split:** 1, 5, 6, 9, 11, 12, 13, 14, 15, 16.
- **Order:** mostly right, with five changes (below).
- **Biggest thing missing:** the phone slow list (covers, tap to play, sign-in, library load). The owner says the phone is the slowest.

## Item by item
| # | Their size | Mine | My time | Verdict |
|---|---|---|---|---|
| 1 Radio timing | 4% | 5% | 45 min | Rework: half is already built, and one part is missing |
| 2 What's on | 1.5% | 2% | 15 min | Small correction: adverts with no name never reach the label. Build with 1 |
| 3 Ad break | 1.5% | 1.5% | 20 min | Fine |
| 4 Radio Info + lyric line | 1% | 1% | 20 min | Fine |
| 5 Radio drops | 1.5% | 2.5% | 45 min | Measures only: no room for the fix. Listen in the same session as 1 |
| 6 Phone twins | 1.5% | 3.5% | 60 min | Rework: the phone has no ad break to fix |
| 7 Phone CPU 2 | 2% | 2% | 40 min | Small correction to the causes |
| 8 Beta b149.83 | 1% | 1.5% | 30 min | Fine, and can go earlier. Includes a second beta later |
| 9 Web slow list | 4% | 4% | 60 min | Rework: the covers cause is wrong. Split in four |
| 10 Recognition memory | 1.5% | 2% | 40 min | Measure again first |
| 11 Motion | 5% | 9% | 2.5 h | Split: web, then phone |
| 12 Search | 4% | 6% | 1.5 h | Split: two bugs first, then the new look |
| 13 DJ chained asks | 6% | 9% | 2 h | Split: four sentences, then chaining |
| 14 Recommendations | 6% | 9% | 2.5 h | Not ready to build: no cause, files or test |
| 15 The rest | 8% | 17% | 4 h | Not one item: at least seven |
| 16 Wipe, hub, guide | 3% | 4% | 1 h | Split: the wipe is risky, not "S/L" |
| **Total** | **52%** | **~80%** | **~20 h** | |

### 1. Radio timing: rework
- Checked: turning a name change into seconds of sound is **already done**. `RadioService.Named` keeps it and `SongAt` serves it. For a song that
  starts while you listen, the lyrics already use it. The fixed 3 s lag (`LiveLagMs`) is only used when you tune in mid-song.
- Checked: title and cover are early because they use `NowOn(id)`, which is the station's latest name and knows nothing about the player.
- **Missing step:** `songAt` keeps only the LATEST name. Between the station naming the next song and the player reaching it, the old song is
  already overwritten. Keep a short list of (seconds, name, kind) per connection and show the last entry at or before the player's position.
- **Missing step:** it is stored per account + station, so web and phone on the same station overwrite each other. Store it per connection.
- Check: whether the player's position and the server's seconds both restart after a reconnect. If only one does, everything shifts.
- **Split off 1b:** matching the sound to find the real place in the song (joining mid-song, talk over the intro). measure-radio.md plans it but
  the work order leaves it out. Until then, plain lyrics when the start is unknown.
- Tests to add: two names before the player reaches the first; two devices; a reconnect.

### 2. What's on: small correction
- Checked: `onAirKind` is written and **never read**, so it needs a way out to the page.
- Checked: `OnAir` returns at once when the name is empty, **before** reading the network event. An advert sent with no name is never labelled.
- Checked: kinds come only from stations whose stream carries the network's event link (KISS and similar). Others can only say "No song named
  right now" after a quiet spell. Don't show "Ad break" there as a fact.
- Uses the list from #1 (kind + seconds), so build both together.

### 3 and 4. Fine
- 3: the 20 s wait, the full station name and the 1.5 s delay are all in `PlayerBar.AdBreak` as described. Wait for #2, as it starts on its event.
  Add a limit: if the voice clip isn't ready in about 2 s, start the song without it.
- 4: use the heard song from #1, not `NowOn`, or Info will change early too.

### 5. Radio drops: finish the job
- 30 minutes of numbers isn't a fix. Add: name the cause, fix it, listen again. The fix can't be sized until the numbers are in.

### 6. Phone twins: rework
- Checked: I found no ad break anywhere in the phone's radio code, so "ad break returns" has nothing to mend. It is a **new phone feature**.
- Checked: the server already sends `songAt` and `quietAt` in `/now`, but the phone reads neither. The phone needs #1 and #2 too.
- Split: 6a Add to playlist = song on air (small); 6b heard position, what's on and lyrics; 6c ad break.

### 7. Phone CPU: small correction
- Checked: the app-wide clock (AliveClock) already drops to about 30 a second and rests when Now Playing covers the page. Expect a small gain.
- Checked: the Info graphs run a frame loop for as long as the graph is drawn, **even when paused**, plus an analysis every 14 ms. Stop both
  when paused.
- **Don't cap graphs at 30 fps** as measure-resources.md says: they were raised from 40 to 70 a second because the owner called them "very laggy"
  (25 Nov).
- "94% late frames" counts very few frames. Judge by CPU and scrolling, and confirm on the owner's phone.

### 8. Beta: fine
- First real run of ship-beta.ps1, so read its log. The CPU fix is already committed and needn't wait for 6 and 7.

### 9. Web slow list: rework and split
- **Covers: wrong cause.** Checked: rows already get 240 px webp, saved on the server's disk, and tagged covers are cached for a year
  (`MediaEndpoints.cs` ~340-390). Building "pre-sized webp + cache headers" would change nothing. First split the 374 ms into: not saved yet
  (Jellyfin), saved but slow (Tailscale), or waiting in the queue. Covers may just need warming ahead.
- Skips of 1.7-3 s: no cause yet. Find which songs first.
- Four jobs: 9a Radio directory cache + first Search (clear, Sonnet); 9b covers; 9c skips; 9d Now Playing open. Do 9d with #11, which
  rewrites that animation.

### 10. Recognition memory: measure again first
- The 1.39 GB was read 2 minutes after a start, so the index may not have been loaded yet. Read it again after a day.
- Checked: the index is loaded whole, and the code comment says about 280 MB while the file is 857 MB. Find out why before changing anything.
- Loading on demand is simpler than memory-mapping, but the first "What's this song?" would be slower. Measure that too.

### 11. Motion: split
- It is web AND phone, with four animations each: 11a web open/close, 11b web drags, 11c web menus, 11d the same on the phone.
- Test closing as well as opening, reduced motion, and 320/360 px. Don't slow Now Playing's 0.8 s open further.
- `1w-menu-place` already fails its 400 ms check on the new browser. Sort that out before 11c or you won't know what you broke.

### 12. Search: split
- 12a first, as two bugs: KISS DANCE can't be reached, and "no results" while a song is being fetched (1q3 has its cause and fix plan). Small.
- 12b the picked look, web then phone.

### 13. DJ: split
- 13a the four failing sentences: about 2%, quick win, the first one is an everyday ask. The phone uses the server's answer, so it gains too.
- 13b chained asks: `DjAskStepsTests` shows steps already exist, so extend those. "Every possible combination" has no end: agree 15-20 example
  sentences as the finish line. Check the phone can carry out every new step.

### 14. Recommendations: not ready
- No cause, files or test. Split: 14a Frequently played + DJ use of it (clear, do first); 14b measure recommendations and write a spec;
  14c imports, which need the owner to pick services and sign in.

### 15. The rest: at least seven items
- Offline favourites dropping (1q9a) is a **bug** with a lead already in the queue: move it up, near #6. Then: quality setting, phone Info (1p3),
  Dust + graphs (1r4, 1r5), Make a version (1r6, never timed), the ~15 small parity gaps, the 4 medium ones. The Jam is its own project.
- Dust was already rejected once: show the owner a mockup first.

### 16. Wipe, hub, guide: split
- **History wipe:** approved, but it force-pushes a public repo and changes every commit's id. Release tags, the ids in the queue and the
  worktrees with uncommitted work (C:\wt\*, .claude\worktrees) are all affected. Make a full backup, do it last with no other account working,
  check the releases after, and use Opus. Copies others made, and GitHub's own cached copies, may survive it.
- Hub (1r7): the owner asked for it to be built first (HANDOFF 15 Dec), yet it is last here. Ask, or do a small version early.

## Is the order right? Five changes
1. Build 1 + 2 together, with 5's listening in the same session; then 3, 4.
2. Ship the beta (8) straight away with the committed CPU fix, then a second one after the phone work.
3. Pull the small bugs forward: 12a, 13a and the offline favourites bug (1q9a), right after the radio.
4. Rest of the phone work (6, 7, 11d) after the web work. The standing rule until 18 Dec is web first, phone last; 6-8 sit before web items here.
5. History wipe last, on its own.

Suggested: 1+2+5, 3, 4, 8, 12a, 13a, 9a, 9b, 9c, 11a-c + 9d, 12b, 10, 1q9a, 6, 7, phone slow list, 11d, second beta, 13b, 14, 15, 16.

## Missing from the work order (all in the queue or measure files)
- **Phone slow list** (measure-speed-phone.md): covers ~0.6 s, tap to play 1.26 s, sign-in 7.6 s, whole library 29 s. #7 covers only CPU.
- **The phone speed test is broken** (song count, tap to play, cover times). Fix it first or there is no "after" to compare.
- **1p7, animations everywhere.** #11 covers Now Playing and menus only.
- **1p8 on the phone:** Now Playing remembering its tab on a tablet or unfolded phone.
- **1q8, phone testing to the web's level.** Nobody has it.
- **1q4, lighter apps:** app download size, web page weight, and Home's 3,843 page elements.
- **1q9 leftovers:** the "wnload" text overlap, and the downloads bar still showing on Offline music.
- **1l7, FLAC upgrade:** last note says no swaps since 04:30 on 15 Dec. Needs a quick look.
- **1m1/1m4, Android Auto:** shipped, waiting on the owner's next drive. Put it on the owner's check list.

Housekeeping: many of the 76 "open" items are shipped and only wait for the owner to look. Move them to one "owner to check" list. The claim in
NOW.md dates from 13 Dec, so it is stale. 1u5 is replaced by 1u6/1u7.

## Can another account see the mockup picks, or just "A, B, C"?
Yes, they are explained. The picks are written out in words in the queue (1u1, 1u7) and in #11/#12, and the working demo is in the repo:
`docs/mockups-1216/index.html`. Open that file. The claude.ai link may only work for the account that made it.

## Not checked
No app, test or server was run. I did not look up the phone's search code, the offline favourites lead or Make a version, and I can't see
other accounts' plans or past use per item, so my sizes are judgement, not measured.

## Reply from the author (account C, 16 Dec ~14:30, 96% weekly; checked against the code, nothing built)
**Where the review is right (checked):** the phone has no ad-break code at all (no "quiet"/"ad break" anywhere in android/), so phone #6 is
a new feature; `songAt` is keyed by (account, station) and holds one entry (RadioService.cs ~93-100), so the "list per connection" step is
real and missing from my plan; covers already go out as 240 px webp (MediaEndpoints.cs ~308), so my covers cause was wrong; the 1.39 GB
was read 2 minutes after a start and proves little; the graphs must not be capped at 30 fps (owner, 25 Nov). I agree with the splits.
**Where it is slightly off:** covers are cached a WEEK (`max-age=604800`, ~302), with 10 minutes for the "no picture" answer, not a year:
a cover that was missing 10 minutes ago is asked for again. Worth a look in #6. And the hub: the owner asked for it to be built FIRST
(queue 1r7, 15 Dec); it now sits at #18. Ask the owner before moving it, I haven't changed it.
**Sizes I'd change:** #4 beta 0.75% -> 1.5% (ship-beta.ps1's real steps have never run; the dry run passed, expect one or two fixes).
Everything else: fine as reviewed.
**What my 55% was:** this Pro account, and a guess: per-item judgement, not measured. It treated web + phone as one job each time and
assumed "cause already found" made items cheap. It undercounted every phone half. 80-95% is the better figure.
**Real use to calibrate with (this account today, 08:50-13:40, 90% -> 96% = 6% for all of it):** web real-site timings + heavy parts +
CPU/RAM on web and phone (3 emulator runs) + 5 cause write-ups; 4 web fixes, each with a failing test first and its own deploy (server memory
mode, radio Add to playlist, ad break returns, radio after restart); the phone CPU fix (5 files + lint test + emulator re-measure); the picker
built and republished 4 times; the work order. So a small bug with test + deploy cost about 0.3-0.5%, not 1%. Most of the cost is a long
chat (context near full re-sent each message): **one fresh session per item is the biggest saving.** The 95% may be high for small items
and right for the big unknowns (#1, #15, #16, #20).
**Not written down until now:**
- Deploy NOW: deploy-archive.sh has no skip for the "nobody playing" wait. At 13:17 the owner said "just deploy": I killed MY waiting remote
  `bash -s` by PID on frank and did its last steps by hand (tag rollback-<label>, tag next->local, compose up, healthz). A `NOW=1` option
  in deploy-archive.sh would make that one command.
- `RadioService.known` is shared by every account: Find() adds a played/saved station for all. Harmless (directory data), but don't
  test "someone else can't find it".
- run-android.ps1: pass scenarios with `-Scenarios a,b`; `-Extra '--scenarios ...'` through heavy.ps1 got split into the profile. To hold
  the emulator for hand-run adb: `-HoldOnly -HoldMinutes 15`, end with `touch $TEMP/flacie-android-stop`. The mock must be running
  (`node mock.mjs --port 8297 ...`) or playback errors.
- Test plays on the owner's account: muted (`HTMLMediaElement.prototype.play` patched), then removed from data/listen/E3816B...jsonl by time
  window; backup /root/listen-backup-1216.jsonl on frank. Only the playing song is logged, after a delay: check a minute later.
- /api/dj/ask returns a plan only: safe to time; "I've made <name>" in its reply saves nothing by itself.
- The picks came in chat, not from the picker page (it has no database); the page's ticks never reach Claude.
- 1w-measure-speed.spec.ts (web) is reusable for before/after; its play/skip lines read -1 on the test server (songs never report playing).
