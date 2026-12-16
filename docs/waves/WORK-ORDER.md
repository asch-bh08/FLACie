# WORK ORDER (updated 16 Dec after the review; do these in order)
Read ONLY this file, the matching "Item by item" part of review-WORK-ORDER.md (its old number is in brackets) and the measure file named there.
The first version, with more file pointers per item: `git show 8c14c8b7:docs/waves/WORK-ORDER.md`. Log asks with log-ask.py; ship with ship-web.sh / ship-beta.ps1.
Model: O = Opus, S = Sonnet. Size = % of a week, a guess (reviewed on a Pro account; other plans differ). Write real use beside it when done.

| # | Item (old number, queue ids) | Watch for | Model | Size |
|---|---|---|---|---|
| 1 | Radio timing + "what's on" + drops, web (1, 2, 5; 1s7, 1u8, 1h4) | Keep a list of (seconds, name, kind) per connection, not just the latest name; adverts with an empty name are lost today; one 30 min listen covers all three, then fix the drops. Matching lyrics by sound (joining mid-song) is its own step. **16 Dec 15:10: timing + what's on DONE, LIVE (ab034c04); left: the 30 min listen + drops, lyrics by sound** | O | 9.5% (used about 1% so far) |
| 2 | Ad break: short name, DJ first (3; 1t0) | **DONE with item 1, LIVE 15:10; not yet heard on a real ad break** | S | 1.5% (inside item 1's) |
| 3 | Radio Info + half lyric line (4; 1s7b, 1u4) | **DONE 15:10, committed; ships as label radio-info** | S | 1% (used under 0.5%) |
| 4 | Beta b149.83 with the phone CPU fix already committed (8) | First real ship-beta run: read its log; smoke 29/29 **RELEASED 16 Dec 15:35 (b149.83)** | S | 1.5% |
| 5 | Small bugs: KISS DANCE unreachable + "no results" while fetching (1q8, 1q3); the 4 failed DJ asks (13a); offline favourites dropping (1q9a) | Tests first. **16 Dec 15:35: web stations under the top result + the 4 DJ asks DONE + 1q3 web DONE, LIVE 15:32; 1q9a + phone stations CODED 15:50 (unit tests 1661 pass, not seen on a phone screen yet; go in b149.84); 1q3 (b) web DONE 19:05: Listen goes straight into Now Playing with a gold mark; left: 1q3 on the phone (used about 2%)** | O | 4% |
| 6 | Web speed: Radio directory + first Search, covers, slow skips (9; 1q4) | Covers are ALREADY small webp and cached: find the real cause first. **16 Dec 16:10: Radio list (no wait after the first time) + first Search (warmed ahead) DONE, ships as speed-1; left: covers, slow skips, Home rebuild (need the real site signed in)** | O | 3.5% (used under 1%) |
| 7 | Web motion + Now Playing open speed (11, 9d; 1u1, 1u3, 1u7) | 1w-menu-place fails on the new browser: look first. Picks in docs/mockups-1216/index.html **16 Dec 16:30: menus unfold (B) + Now Playing folds back into the bar (C) DONE on web, ships as morph; LIVE 16:22. Pulling Now Playing down shrinks it into the bar (1u3, motion.js pull*) DONE 16:45, ships as pull; the chip pulled down bounces into the bar (1u7) and Now Playing closes into the chip, 18:45; left: mockup for the chip top right (1u3 second half), open speed (used about 2%)** | O | 5.5% |
| 8 | Web search, the picked look (12b; 1r0, 1u1) | Top result + shapes per kind **16 Dec 18:30: DONE on web, ships as shapes (artists round, albums crisp squares, playlists four covers on a stack); phone is item 13 (used about 1%)** | O | 3% |
| 9 | Server memory: recognition index (10) | Measure again after a day's use first **16 Dec 18:42 LIVE 1324ca7f: index read from disk where needed, not held; the app was 2.36 GB after 2 h, 376 MB just after the restart: read it again after a day** | O | 2% |
| 10 | Phone speed: mend the speed test, then covers, tap to play, sign-in, library load (NEW; 1q4) | **16 Dec 20:10: speed test mended, library loads 38 % faster, no disk checks while scrolling, CODED for b149.84; left: judge scrolling + covers on the owner's phone** measure-speed-phone.md | O | 5% (used about 1%) |
| 11 | Phone radio: playlist = song on air, heard position, what's on, ad break (6; 1t9, 1u0) | The phone has no ad break yet: a new feature | O | 3.5% |
| 12 | Phone CPU round 2 (7) | Stop graphs when paused; don't cap them at 30 fps | S | 2% |
| 13 | Phone motion + search look (11d, 12b) | Same as web | O | 6% |
| 14 | Second phone beta | Smoke 29/29 | S | 0.75% |
| 15 | DJ chained asks (13b; 1r2) | **16 Dec 19:25: DONE on web, ships as chain (DjChain.cs, 20 sentences as the finish line; favourite, unfavourite and repeat are new steps); the phone has the same steps, in b149.84 (used under 2%)** | O | 7% |
| 16 | Frequently played, then recommendations, then imports (14; 1r1) | **16 Dec 19:50: Frequently played + listening history work with the DJ, recommendations measured (measure-recommendations.md) and the queue engine fixed, DONE on web, ships as recs; left: the car sends no context (phone), taste imports (owner picks services), measure again after a week (used about 2%)** | O | 9% |
| 17 | The rest, one at a time (15): phone Info (1p3), offline quality (1q9b), Dust + graphs (1r4, 1r5: mockup first), Make a version (1r6), phone/web gaps, 1p8 phone | Not the Jam on phone: its own project | S/O | 16% |
| 18 | Hub (1r7) + setup guide (1q2) | **16 Dec 19:30: hub DONE, /hub.html on FLACie Web (server admins), ships as hub; left: setup guide (used under 1%)** | S | 3% |
| 19 | History wipe (1q8) | Force-push: full backup, no other account working, check releases and C:\wt worktrees | O | 1% |
| 20 | FLACie's own live stations (1v1): LAST, owner 16 Dec | All rules are in queue 1v1. Mockup first; two stations on web to prove the sync; then DJ, ~50 stations, phone | O | 10% |

Total about 96% of a week. One fresh session per item (not one long chat) is the biggest saving: see "Reply from the author". Not sized: animations everywhere (1p7), phone testing to the web's level (1q8), smaller app/page size (1q4).
Quick look when passing: FLAC upgrade still swapping (1l7). Never b150.
Standing rule until 18 Dec: web first, phone last (item 4 is a release of work already done).
