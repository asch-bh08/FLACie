# Re-check part 3 (queue items starting on lines 394-549 of HANDOVER-RULES-AND-QUEUE.md)

Checked against: web = commit d5258e3a (every web commit named below was confirmed an ancestor with `git merge-base --is-ancestor`); phone = tag v1.0.0-b149.87 (`git show`/`git grep` on the tag). Read-only; no ssh, builds or tests.
Legend: file:line = I read that line at the live commit / tag. "commit only" = I confirmed the commit is live (web) or in a named beta (phone) but did NOT re-read the code line by line (counted as DONE*, a weaker DONE; the Opus pass should open these first if it wants certainty). Non-code items (answers, decisions, standing rules, chores) are judged on whether the thing visibly happened.

## Counts (82 items)
- DONE (line evidence): 24
- DONE* (live/released by commit only, code not re-read): 33
- PART: 4 (1h7, 1h5, 1f5, 1d0)
- STALE NOTE: 3 (1h2, 1d6, 1h4's phone line is also stale, see 1h4)
- CAN'T TELL (needs a real run): 12
- NEEDS OWNER: 1 (1j)
- NOT DONE: 0
(1h4 is counted once, under CAN'T TELL.)

## Gaps (every one)
1. **1h7 PART (phone)**: the 404 root cause is only worked round on the phone (OfflineManager.kt:51 offline-moved.tsv). The server re-points only FLACie's own playlists (UserSession.cs:741, Upgrades.cs:471); the note itself says the dead ids "likely come from Jellyfin's own playlists or favourites", and no server-side fix for those exists. "Always downloading N of M" and the 17 failures are untested on a real phone. Test: on the owner's phone (or emulator with a moved song) Offline music must reach "N of N" and stay there for a day.
2. **1h5 PART (phone)**: (a) "Android Auto buggy with no signal" was never reproduced or fixed as asked; it was handed to 1m4. (b)(c) are in code (PlaybackService.kt:167-173, PlayerController.kt:241).
3. **1f5 PART (web + phone)**: "every list shown inside a page" steps (Show more / even more / all) only on Home (OrbitCaption.razor:43), Search songs (ResultSections.razor:331), Radio (Radio.razor:32,133) and phone HomeTopUi.kt:238 / RadioUi.kt:296 / PlayerUi.kt:3418. Playlist/album/artist/Library/Downloads song lists are not stepped; Up next is deliberately whole. The note calls it done; decide whether the page's own list counts (NEEDS OWNER on scope).
4. **1d0 PART**: the owner said test Android Auto on the Desktop Head Unit; it was only checked on the Automotive emulator (no Android Auto app there). CarActions.kt:32 (Next station) and LiveRadioUi.kt:172 (LIVE) exist.
5. **1h2 STALE NOTE**: note says "PHONE: not yet". The phone has it: playback/AdBreak.kt:12 used at PlayerController.kt:1882, test AdBreakTest.kt, first in b149.84. Also "a setting to turn it off" (plan step 4) was not found in code by me: check.
6. **1d6 STALE NOTE**: note says the X is back on the bar (web + phone). Owner then said "remove it" (1f1, 14 Dec); web PlayerBar.razor has no X (only "Tuck the bar away", line 86, and Stop in the menu, line 74); the phone only has "Stop playing" in the More sheet (LivingSleeve.kt:1622). So today's behaviour is the later ask; the 1d6 tick says otherwise.
7. **1h4 / 1i0 STALE + CAN'T TELL**: 1h4 says "Phone (ExoPlayer) not changed" and 1i0 cites a phone 5 s cushion (2efe1b76, in b149.74/75) but that was reverted (6fe15bdd "Revert Phone live radio: starts with 5 s..."); no `Cushion` text exists in the b149.87 phone code. Web cushion is live (LiveEdge.cs:11). The real cause of the drop-outs is not found. Test: a signed-in 30-minute listen on frank's relay (web and phone), counting gaps.
8. **1h3, 1g6 CAN'T TELL**: live cover and lyric timing on real KISS radio ("not yet seen on real radio"). Code: NowPlaying.razor:607-633 (LiveShift), flacie.js:148, PlayerState.cs:678; phone LiveRadio.kt:66. Test: play KISS DANCE for one song change, screenshot the cover and the highlighted lyric line against the audio.
9. **1b3 CAN'T TELL**: "one cover per song everywhere" needs the same song looked at on web NP, the Devices card and the phone (note: no-cover moved to 1m2). Test: parity shot of one song on all three.
10. **1b5 CAN'T TELL**: web hum (Recognise.razor:45) and phone hum (Recognise.kt:197, /api/hum) are built, helper on frank; "not yet tried with a real hum"; the second half (recognise what another app plays) is in b149.87 per the note but I did not read it. Test: hum a real song into web and phone; play a song in another app and press Recognise.
11. **1f1 CAN'T TELL**: chip drags back with the finger the whole way. Web motion.js:281-314 and phone MiniDock.kt:146/NowPlayingUi.kt:168-173 exist; the owner reopened it once (1k5). Test: 1x3 web spec + an emulator swipe recording.
12. **1c1/1c2 CAN'T TELL**: "fade for album, playlist, artist AND favourites, each obviously different" (web PC fade too): mockup then built under 1j7 (outside my range). Test: parity screenshots of the four page kinds on PC and phone.
13. **1j NEEDS OWNER**: four picks left (web Home shortcut row, More on the bar, row swipes on the web, sharing playlists per person) plus "19 boxes left".
14. Wide items to re-check at Opus level (DONE* but wide): 0t, 0x, 0w, 0y, 1a9, 1c9, 1d9.
15. Wording: 1b7 says "the web keeps its header card (a guess)" and Account is "the web unchanged": those are guesses the owner never confirmed.

## Table

| ID | Owner's asks, split | Web | Phone | Released / live? | Item verdict |
|---|---|---|---|---|---|
| 1i0 | (1) "builds up 5 seconds? so we're delayed 5s" (is the delay needed); (2) drops happen without moving, so find the real cause; (3) "What's waiting on me" | Cushion only for bursts: LiveEdge.cs:11, LiveFeed.cs:7. Real cause not found | Cushion reverted (6fe15bdd); none in b149.87 | web live | CAN'T TELL: real cause between frank and player is unfound; needs a signed-in 30-min listen. (3) answered in chat |
| 1h4 | (1) live radio still drops in and out | Stall guard + cushion LiveEdge.cs:11 | No cushion now (note wrongly says "not changed" earlier, then "5 s", both stale) | web live | CAN'T TELL (as 1i0) |
| 1h3 | (1) cover on KISS song; (2) lyrics slightly out of time | Cover: RadioService.cs:323, LiveRadio.cs:92; lyrics shift NowPlaying.razor:607-633, PlayerState.cs:678 | LiveRadio.kt:66 (songAt) | web live | CAN'T TELL (not seen on real radio) |
| 1h9 | (1) release b149.73 then do what's left | n/a | tag v1.0.0-b149.73 exists | released | DONE |
| 1h7 | (1) downloads never settle; (2) auto-download favourites never all offline; (3) 17 fail; (4) fix the 404s | n/a | (2) OfflineModel.kt:287; (1/3) OfflineManager.kt:51, :270; in b149.74 (a82711d4) | b149.74 | PART: 404 root cause (server ids in Jellyfin playlists/favourites) not fixed server side; settles only on a real phone. CAN'T TELL on the phone run |
| 1h8 | (1) recognised song plays straight away, no Find it/Search; (2) smart match for remixes/variations and artist lists | n/a | HeardMatch.kt:8, used RecogniseUi.kt:390 ("Find it" button RecogniseOverlay.kt:124 is the over-other-apps overlay, only when a search handler is passed) | b149.73 | DONE |
| 1h6 | (1) radio stations in normal search | Search.razor:137-142 | PlayerUi.kt:3345 | web live, b149.73 | DONE |
| 1h5 | (1) AA with no signal buggy; (2) AA Radio button does nothing; (3) a song tapped in AA must not play minutes later and cut the phone's song | n/a | (2) PlaybackService.kt:167-173; (3) PlayerController.kt:241 ("That took too long to load") | b149.73 | PART: (1) not fixed as asked (handed to 1m4) |
| 1h2 | (1) on ad break cut stream and play own song from this session; (2) DJ announces and comes back | PlayerBar.razor:339 AdBreak, :394 BreakSongAt; IcyStream.cs:68 | AdBreak.kt:12, PlayerController.kt:1882, AdBreakTest.kt | web live; phone b149.84 | STALE NOTE: phone is done (note says not yet); off-switch unverified |
| 1h1 | (1) artist/title round the right way on KISS | LiveRadio.cs:92, RadioService.cs:323, LiveRadioTests.cs:221 (Prospa and Cloonee case) | not asked (web shot) | web live | DONE |
| 1h0 | (1) radio suggestions/search only from own country unless filtered | Radio.razor:79,93; Search.razor:142 | FlacieWebClient.kt:413 region | web live, b149.73 | DONE |
| 1g9 | (1) heart favourites the song on air; (2) heart menu song/station; (3) stations in Search; (4) frequently played radios; (5) favourite stations; (6) feed Home | LiveHeart.razor:4,11; Search.razor:142; Radio.razor:66; Home.razor:173 | LiveRadioUi.kt:129-131; PlayerUi.kt:3345; RadioUi.kt:188-276; PlayerUi.kt:1157 | web live, b149.73 | DONE |
| 1g8 | (1) say what is not done; (2) improve radio | see 1h*/1g* items | same | live | DONE* (umbrella; children judged here) |
| 1g7 | (1) picked song on Home gets the full song menu | commit bbbe0ba3 | same commit | web live; b149.73 | DONE* |
| 1g6 | (1) sync lyrics on live radio | NowPlaying.razor:607-633 | not asked | web live | CAN'T TELL (real radio) |
| 1g5 | (1) deploy web now | deploys happened; d5258e3a live | n/a | live | DONE |
| 1g4 | (1) radio stops cutting out; (2) mini player matches NP | PlayerBar.razor:188 (mini player shows song on air); a3fe48c6 | n/a | web live | DONE (drop-outs: see 1h4) |
| 1g3 | (1) build phone Home as mockup without FLACIE chip | n/a | no FLACie chip in code (grep none); c3734408, bbbe0ba3 | b149.73 | DONE* |
| 1g2 | (1) cover for song on live radio; station logo fallback; (2) lyrics flicker | d2459da4 neighbours; a3fe48c6 | own copy's cover first | web live; b149.75 | DONE* |
| 1g1 | (1) no boxes for everything on Home | Home mockup | phone Home HomeTopUi.kt | b149.73 | DONE* |
| 1g0 | (1) phone Home full width, no boxes | n/a | HomeTopUi.kt | b149.73 | DONE* |
| 1f9 / 1f8 / 1f7 / 1f6 / 1f4 / 1f3 | mockup asks (rework, shorter, picked tile buttons, pick is the circle's art, redo from real web Home, mockup to match web) | n/a | built as 1g3/1k5 | b149.73-74 | DONE* (mockups; result judged in 1g3) |
| 1f5 | (1) every in-page list: Show more / even more / all, more steps for longer lists, short ones whole | OrbitCaption.razor:43; ResultSections.razor:331; Radio.razor:32,133 | ListSteps.kt:9-19; HomeTopUi.kt:238; RadioUi.kt:296; PlayerUi.kt:3418 | live; b149.75 | PART: playlist/album/artist/Library lists not stepped; scope unclear |
| 1f2 | (1) did you look at the Home screen | n/a | fixed in b149.74 | b149.74 | DONE* |
| 1f1 | (1) take X off the bar; (2) swipe away into chip kept; (3) chip pulls back following the finger, snaps on release | PlayerBar.razor has no X; motion.js:281-314 | MiniDock.kt:146; NowPlayingUi.kt:168-173 | web live; b149.74 | CAN'T TELL (3, drag-with-finger; was reopened) |
| 1e8 | (1) fix Home rows: Hi-Res badge over artist, titles cut | n/a | note: checked at 390 dp | b149.74 | DONE* |
| 1e9 | (1) why is the X back | answer: your ask 1d6 | | answered | DONE (but see 1d6) |
| 1f0 | (1) Search, tap a radio station crashes app | n/a | d2459da4 (duplicate station key) | b149.74; owner 16 Dec "its gone" | DONE |
| 1e7 / 1e6 / 1e5 | questions: android auto looked at? / animations left? / sit rep | | | answered in chat | DONE (answers; AA only on Automotive emulator) |
| 1e1 | (1) covers and song details load at once on phone | n/a | commit note b149.67 | b149.67 | DONE* |
| 1d9 | (1) the night's order (radio rework, NP bar, AA, search...) | | | betas b149.66-70 | DONE* (umbrella; children judged) |
| 1e0 | (1) add the repo to this chat | | | folder added | DONE |
| 1a4 | (1) radio search as big cards; (2) Near me works; (3) readable drop-downs | Radio.razor:79-80 | n/a | web live | DONE |
| 1a5 | (1) tidy live Up next rows; (2) station logo as cover; (3) station name as title, "on air" small; (4) find why no song/lyrics | NowPlaying.razor:284; ac8833cb | n/a | web live | DONE* |
| 1a6 | (1) Add to playlist is a + ; (2) explain G2 | song menus | PlayerUi.kt:818 | live | DONE* |
| 1a7 | (1) 0z option C: big cover, sticky bar, one button set, on playlist/album/artist (phone and web phone width) | PageCBar.razor:1; Album.razor:18; Artist.razor:16 | FullPageUi.kt:251-258 | web live; phone b149.70 | DONE |
| 1a8 | (1) KISS song names worked earlier, bring back; (2) search results come first | Radio.razor:28; LiveRadio.cs:92 | n/a | web live | DONE* |
| 1a9 | (1) reliable song-name fallback; (2) saved station queue becomes a station playlist; (3) web only this week | 1a9a/1a9b in 8e057005 | n/a | web live | DONE* |
| 1b0 | (1) Make a version in NP menu, web and phone | NowPlaying.razor:704 | LivingSleeve.kt:1604; PlayerUi.kt:818 | web live; b149.71 | DONE |
| 1b1 | (1) web playlist/album/artist get option C (big cover, sticky bar, no card, one button set) | Album.razor:18, Artist.razor:16, Favorites.razor:11, PageCBar.razor:1 | n/a | web live | DONE |
| 1b2 | (1) ☰ on every page top-left; (2) Back beside the title; (3) pages use freed width | TopBar.razor:12-18 (burger always, Back after it) | n/a | web live | DONE |
| 1b3 | (1) one cover per song on web NP, devices card and phone; (2) why phone plays the D.J. Hits copy | Listening-on strip uses library cover | 2eec6c05 | web live; b149.69 | CAN'T TELL (parity shot of one song on all three) |
| 1b4 | (1) phone follows cover colours on buttons/accents everywhere | n/a | AppRoot.kt:158-164 | b149.70 | DONE |
| 1b5 | (1) hum-to-search; (2) recognise songs playing on the phone; one pass | Recognise.razor:13,20,45 | Recognise.kt:197,215 | web live; phone b149.75, b149.87 | CAN'T TELL (real hum; other-app capture not read) |
| 1b6 | (1) codec only in the label for library songs; tick only offline; web drops the tick | 5f76700f | 738a5f07 | web live; b149.69 | DONE* |
| 1b7 | (1) Account mix; (2) Downloads style where downloads are viewed; (3) Devices = web; (4) Favourites = playlist page; (5) Edit playlist; (6) Songs A-Z; (7) Library = web; (8) bottom row; (9) sidebar access | 4b155972; 9fcafacd; Favorites.razor:11 | 6c917b9d; 95650f40; 90c81c5f; Widgets.kt:123 | live; b149.70-72 | DONE* (note lists guesses on 3 parts) |
| 1b8 | (1) redo picker with the rest of the list | | | picker made | DONE |
| 1b9 | (1) phone label; (2) web drops old label; (3) one + style | commit | 738a5f07 | live; b149.69 | DONE* |
| 1c0 | (1) rounded-square buttons; round only where it fits | with 1b1 | FullPageUi.kt:69,158 | b149.69 | DONE |
| 1c1 | (1) side-by-side finished-pages mockup | | | ended in 1j7 | CAN'T TELL (judged under 1j7) |
| 1c2 | (1) fade on album, playlist, artist, favourites, each obviously different | | | built in 1j7 (cb85cefe) | CAN'T TELL (parity shots of four kinds, PC + phone) |
| 1c3 | (1) full export to the Pi share | | | made 13 Dec | DONE* |
| 1d8 | (1) drag the bar back out of the chip | motion.js:281-314 | NowPlayingUi.kt:168-173; MiniDock.kt:146 | web live; b149.67 | DONE* |
| 1d7 | (1) the new account must not stop for permissions | | | prompt written | DONE |
| 1d6 | (1) X back on bar; (2) keep swipe | no X now (PlayerBar.razor:86 tuck key) | LivingSleeve.kt:1622 | later reversed by 1f1 | STALE NOTE (X removed again on owner's ask) |
| 1d5 / 1d4 | decisions: use all usage tonight / keep cover colours as they are | | AppRoot.kt:158 | | DONE |
| 1d1 | (1) Top result for "love is all around dj bobo" is the original not a remix; (2) show original album | Search.razor:46; SearchLayout.cs:72 | SearchLayout.kt:150; test OriginalAlbumTest.kt:13; SearchLayoutTest.kt:177 | web live; b149.68 | DONE |
| 1d2 | (1) link search shows the song card with cover; (2) service's own page; (3) no text search of the URL | Search.razor:174-206; LinkSongs.cs:196; LinkSongsTests.cs:10 | SongLinks.kt:8; PlayerUi.kt:1424 | web live; b149.67 | DONE* |
| 1d3 | (1) every song row same options; (2) better play button | 86212d92 | 7a38de64 | web live; b149.68 | DONE* |
| 1d0 | (1) AA gets radio rework + NP bar; (2) mini player matches; (3) AA looks much better; (4) test on DHU | n/a | CarActions.kt:32; LiveRadioUi.kt:172; PlaybackService.kt | b149.67/71 | PART: not tested on DHU |
| 1c9 | (1) rework radio; (2) rework NP bar; (3) beta by morning | Radio.razor | LiveRadioUi.kt | b149.66+ | DONE* |
| 1c8 / 1c7 / 1c6 / 1c5 / 1c4 | rules/answers: guess rule; tonight-only rule; per-account pass; squad; frank disk questions | docs/waves/TEAM.md | | done | DONE |
| 1a2 | (1) picker with 17+ screens web+phone, text box, newest web; (2) every button, menu, pop-up | | | pickers 2, 3 | DONE |
| 1a1 | (1) fast FLAC run tonight, no bans/crashes | Upgrades.cs:204-210 | | run done | DONE |
| 1a0 | (1) user-requested download takes 10 s: cut it | 063a3efd | | web live | DONE* |
| 0z | (1) phone pages full-screen, consistent buttons; (2) every new page passes the vibe test; (3) fix Soulseek | FullPageUi pages | FullPageUi.kt | live | DONE |
| NOW (12 Dec 22:12) | slskd cannot resolve names | | | closed 14 Dec | DONE |
| 0y | (1) recommendations from one place per account; (2) Spotify-like; (3) triage errors; (4) improve algorithm; (5) dad's account works, data never wiped; (6) browsing skips do not count | Recommender.cs:23,53 | UserData.kt:37 | live; phone b149.64+ | DONE* (wide) |
| 0x | (1) plain format chip; (2) 50/50 search; (3) Top result is the known song; (4) typed suggestions | DeskFormat.cs:44; MediaInfo.cs:21; Search.razor:46; SearchBox.razor:23,92 | PlayerUi.kt:3312 | live; b149.55 | DONE* |
| 0w | (1) one NP menu on web and phone, same options and layout; (2) remove web sliders button | ef9e1a37 | LivingSleeve.kt:1604 | live; b149.55 | DONE* (wide) |
| 0v | (1) no Downloads page for non-admins; (2) opening a playlist/album/etc fetches it itself | TopBar.razor:73 | Modern.kt:267; PlayerUi.kt:369,1191 | live | DONE |
| 0u | (1) NP buttons per C layout; (2) seek bar fits | 1z-np-fits-all | | live | DONE* |
| 0t | (1) radio on Home + each row its own page; (2) smaller dials; (3) quick picks same as phone; (4) hierarchy; (5) middle = NP + queue; (6) phone; (7) three columns | Home.razor:145,172 | HomeTopUi.kt; PlayerUi.kt:1157 | web 13 Dec 14:34; b149.64 | DONE* (wide) |
| 0s | (1) Radio page; (2) real stations from radio-browser; (3) near you, filters | Radio.razor:6,79 | RadioUi.kt | b149.60-62 | DONE |
| 0r | (1) + rounded box; (2) non-library songs look the same; (3) "in library" subtle, never changes ranking; (4) colour set | commits per note | | live | DONE* |
| 0q | (1) repeat counter on web | NowPlaying.razor:187,431,765 | | web live | DONE |
| 0p | (1) bar and NP same buttons and theme | 1x spec | | live | DONE* |
| 0o | (1) top line album; (2) phone NP tab row; (3) drop sliders button | f1b9b9aa; feda7e25 | feda7e25 | live; b149.55 | DONE* |
| 0n / 0m | standing rules: artifact mockups with motion; pictures that open | | | followed | DONE |
| 0l | (1) FLAC upgrade lanes unstuck + per-song cap | Upgrades.cs (3f4f0716: 20 min cap) | | web live | DONE |
| 0k | (1) phone NP clarity, tab row, lyrics fade | | feda7e25, e817b1a9 | b149.55 | DONE* |
| 0j | (1) fix Jellyfin down | host Tailscale re-signed | | done 14:25 | DONE* (infra, cannot see) |
| 1e (old) | (1) NP buttons spacing/gaps | 063b4494 | | b149.41 | DONE* |
| 1f/1g (old) | found-by-me smoke; phone search Top result card | de7b326d | | b149.42 | DONE* |
| 1h (old) | identical versions listed once | 7cb20313 | | web live | DONE* |
| 1i (old) | tap-to-play 10 s | c2020a6d; TapTimingLog.cs | | web live | DONE* |
| 1j (old) | (1) list everything different on phone vs web; (2) work it | docs/parity-gaps-2026-12-11.md | | b149.43-48 | NEEDS OWNER (four picks, 19 boxes left) |
| 1k (old) | (1) FLAC upgrades quick at night | Upgrades.cs:204-210 | | web live | DONE |
| 1l (old) | diagnosis of a spec | | | spec updated | DONE* |
