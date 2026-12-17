# Whole-list check, 17 Dec 2026, 20:15
All 344 items on the list, web and phone. Web = what runs on frank (288a847e, live 18:47). Read by three Sonnet checkers; PART and the code-checkable CAN'T TELL ones re-checked by Opus.
DONE = code seen on every platform it is for, phone part released in b149.87. DONE-NEXT = phone code written (HEAD) but not released. N/A = a question, a chat, a passed instruction, or replaced by a later ask. "Looks" were not judged from code: those are CAN'T TELL until seen on a screen or a real station.

Counts: DONE 95, DONE-NEXT 10, PART 35, NOT DONE 3, STALE NOTE 8, NEEDS ME 6, CAN'T TELL 48, N/A 139.

## PART
- **2b7** Favourites -> Liked songs everywhere incl. DJ, Alexa; DJ still understands favs: [re-checked] Web and phone (HEAD) say Liked songs. Left: DJ lines "Your favourite X" (DjAsk.cs:1195, DjFavourites.cs:55), Alexa, phone "120 of 140 favourites ready offline" (OfflineModel.kt).
- **2b1** Every radio fix works on every station: Written for all stations but only exercised on KISS; Ogg stations (known) not handled; 25 s wait makes songs start late on stations that do not mark adverts; phone HEAD only.
- **2b0** Page freezes, sound plays, buttons dead; find cause and recover: Recovery added, real cause (why the circuit dies) not found. CAN'T TELL if fixed; watch for another freeze.
- **2a6** Animation rules on Now Playing, buttons, every sub page/menu/popup: Phone missing (known). Web: sub pages covered by global 11B/1A rules; Now Playing specific moves not separately read.
- **2a2** Cover not showing for station on Home/Up next: [re-checked] Web DONE. Phone: HomeTopUi.kt has nothing for a live station, so its card can still be blank.
- **2a1** Animations on Home, every button and page: Phone missing (known).
- **2a0** Presenter talking is the station, only real adverts covered: Phone waits 8 s, web 25 s (known).
- **1z4** Two different Now Playing bars for radio vs our station: make one: Phone one-bar not verified.
- **1z0** OK to download NDK/.NET to rebuild engine smaller: [re-checked] The 20 MB engine is built but not committed; HEAD still has the 32 MB one. Goes in only after an iPod sync check (1y8).
- **1y6** Make phone app smaller: Engine trim built not committed/released; rest not started.
- **1y4** Anims F dial flings, F front grows; row swipes; phone bar rec: Phone missing (known); web row swipes (Q3) not built; 1y4 drop shortcuts = nothing to do.
- **1x9** Animation picks 1A 2B 3A 4A 6B 7C, toned 5A 10A 11B, new ideas 8 9: Phone missing (known). New ideas 8/9 mockups: docs/mockups/moves2 exists.
- **1x7** Ad-break song: no repeat, no early return, never cut a real song, fit break length: Phone cut not on the beat (known); phone engine HEAD only.
- **1x4** Heart popup on radio: no black box/page, unfold from heart: [re-checked] Phone: LiveHeart opens a plain ActionSheet; no unfolding from the heart as on the web.
- **1x3** NP opens from bar/chip; chip draggable back to bar: Phone: chip cannot be dragged back (known); phone NP already grows out of its origin rect.
- **1x1** Radio Info like a normal song Info: Phone missing album-level cards, BPM/key, plays, about artist and catalog lookup (known).
- **1x0** 12 visualisers, Dust fill height: Phone Dust not widened/normalised (known). Count of 13 both done.
- **1w7** Radio 15 s behind DAB: cut it: [re-checked] Web DONE. Phone: the shorter wait after a drop-out is HEAD only, the server's trimming is shared; real lag needs a real station.
- **1w6** Scrolling and hovering animations on overhaul; hub address: Phone missing (known).
- **1t7** Chip follows finger; balloon open; closing; all pages: (d) same motion on all other pages/menus/popups = 1p7, not done on phone.
- **1a3** Overnight go: picker, radio, live radio, real stations, themed stations, many sub-asks: Standing overnight rule is N/A. Sub-asks spot-checked on both (region, popular, saved/frequent). Sub-asks not re-read: every song list uses full song row; stations pulled from Spotify; Up next Radio stations panel on phone; the many radio asks are tracked by later items (1u8, 1w9, 1x*).
- **1k1** Home card shows Up next/autoplay after playing from Search: Phone shows queue only, no Autoplay songs for a lone song ('phone to match later').
- **1q4** Whole-app speed push, lighter app: Ongoing: only some actions faster; lighter APK (1y6) not done.
- **1p7** Really nice animations everywhere: [re-checked] Picks were given (1x9). Web built; phone missing.
- **1r1** Rewrite recommendations; import taste; frequently played with DJ + history: NOT built: taste import from other services (web and phone), car reporting play source (phone), new-songs rate, measuring.
- **1k5** Pulling bar out of chip should follow finger: [re-checked] Web DONE. Phone chip is tap and hold only; nothing to pull (same gap as 1x3).
- **1i8** Build everything in finished-pages mockup; better buttons; phone search bar at top: [re-checked] Pages and buttons DONE on both. Of the four extra ideas, "More by this artist" and "N of M saved" are in neither; the phone has search in its tab bar, not at the top.
- **1g4** Radio keeps cutting out; mini player must match Now Playing: Mini player part done. Drop-outs unresolved (1h4).
- **1f5** Every in-page list steps: Show more / even more / all: [re-checked] Steps only on Home, Radio and Search, on both. Other in-page lists (artist pages, downloads, playlist suggestions) have none.
- **1a9** Reliable song-name fallback; saved queue of stations; phone last: [re-checked] Phone: Save on a queue of stations still makes an empty playlist (UpNextDrawer.kt:58 adds every path); the web saves them to Your stations.
- **1j** List everything different on phone and web, work it: The note itself: 19 boxes left.
- **2** Search page hierarchy: Note itself: phone cover pinning and "radio" kind left.
- **8** Discover: lean to what the owner plays: Spread live; "lean shelves to plays" not done (note).
- **10** Remix studio: Best bits needs a listen; preview loudness off.
- **15** Leftovers: phone recognise, hum, tokens, walk scripts, Jam card on emulator, speed test: Recognise and hum built. Others not shown done.

## NOT DONE
- **1y8** Smaller app keeps every feature, offline: Rule for 1y6; nothing to check until it ships; iPod sync check pending.
- **1y7** Taste import (Spotify, YT Music, Last.fm, Apple) in Settings: Not started.
- **1y5** Playlists per person, private/public, synced with Jellyfin: Per-playlist private/public and Share/Make public not built.

## DONE-NEXT (waits for b149.88)
- **2b8** Three names: radio station / live radio station / DAB radio; DJ knows the difference: Web live 18:47. Phone code at HEAD only, not in .87. Not seen on a real station.
- **2b6** DJ makes a live station from liked songs; smarter algorithm: Web live 18:47. Phone HEAD only. 'Algorithm better' half is not code-proven (reopened as 1r2/1r1).
- **2a8** After leaving during break song, Carry on = the station: Web live. Phone HEAD only. Not seen on a real station.
- **2a4** One shared ad-break song per station, same place for all: Web live. Phone HEAD only.
- **2a3** After Back to radio on ads: say ad break + button back to song: Web live. Phone HEAD only.
- **1z7** No auto DJ song during ad break: Web live. Phone fallback HEAD only (not in .87).
- **1y2** Ad break box under cover -> inside cover picture: Web live. Phone HEAD only.
- **1y0** Make ad-break state obvious in NP, bar, Up next: Web live. Phone HEAD only. Stations in Up next blank covers: phone UpNextDrawer HEAD only.
- **1x5** NP on radio opens with song cover/title, not station: Web live. Phone shows onAir song at HEAD; opening state not seen.
- **1r2** DJ chains every FLACie feature in one request: Web live; phone coded after .87. I did not re-run the 48-case test list.

## NEEDS ME (the owner)
- **1z1** Hold the bar: Shuffle/Repeat/Mini player; mockup first: Decision logged; no mockup made, nothing built.
- **1x8** Answers to needs list 1-9: Parts 1,3,6,7,9 are explanations (chat). 4/5 mockups first (not made). 8: wipe private files from git history: waits on the owner. 2 delete 54 TV downloads: server.
- **1s1** Delete duplicate copies; stop Black Clover seeding: Deletes done per note (frank, not checked by me). Owner still has to remove the Black Clover torrent in qBittorrent (about 93 GB frees).
- **1q8** Phone checklist; radio test; search radio reachable; llms; history wipe; Dependabot: History wipe (force-push, approved) waits for the owner to be there. Rest done.
- **1h4** Live radio still drops in and out: Station steady upstream; needs owner signed in for a 30 min real listen to say if it still drops.
- **1f0** Searching + tapping a radio station crashes: Never reproduced; owner said "its gone" (16 Dec). Nothing more to check in code.

## CAN'T TELL (needs a real test)
- **2a9** Song on air named by ear when station names none; show name, cover, lyrics: Code exists both sides; needs a real station test (note says NOT yet seen working).
- **2a7** Radio lyrics follow the song in time: Code both sides; timing needs a real station (note says not seen working).
- **1z9** Back to KISS takes 30 s; make quick: Needs a real timing test on a real station.
- **1z8** Radio keeps cutting out: Needs a long real listen; note says not seen working.
- **1y9** Delete 134 duplicate TV files: Server file task on frank; not checkable here.
- **1w9** Radio lyrics, info, add to playlist, ad break delay: built and live?: Question; none proven on a real station.
- **1u8** Radio cover/title switch too early; show Ad break/Talk/Jingle: Code both; timing against the sound needs a real station (note: pretend station only).
- **1n6** Phone Spectrum stuck at 20 kHz and about 1 fps: Needs the phone/emulator on a known MP3 128 to see 16 kHz cut and smooth rate.
- **1m4** Car: any play slow and cuts off; DJ mishears and plays wrong songs: Needs the owner to drive/test in the car; code for each fix exists.
- **1q9** Why fewer favs offline; download quality steps; saved copy keeps quality: Code present. Real Jellyfin conversion at low bitrates not tried (per note); needs a real download test.
- **1t0** Ad break: short station name, line ready first, song at break start: Tested only on a pretend station; needs a real ad break on a real station. Phone waits 8 s (2a0, known).
- **1s7** Radio lyrics in time on every station; radio Info shows song info too: Tested on made-up sound only; needs a real station for each case.
- **1j7** Build tidy page buttons, More as small card popup: Phone More uses a sheet (SheetSpec); whether it looks like the small card needs a screenshot. Offline ring dropped later by 1p1.
- **1h3** Radio: song cover missing, lyrics slightly out: Needs a real radio station to see cover and timing.
- **1h7** Phone downloads never settle; favs never all offline; 17 could not download: Fixes in code; needs the owner's phone to see it settle.
- **1h5** Android Auto: no signal, Radio button, late pick: (b)(c) coded; (a) poor-signal behaviour needs the car (carried on by 1m4).
- **1h2** Ad break: cut stream, play own song, DJ announces, come back: Tested on a test station only; real KISS break not heard.
- **1g6** Sync lyrics on live radio: Not seen on real radio; see 1s7.
- **1g0** Phone Home full screen, no boxes: Code present; "no card round it" is a look: needs an emulator shot.
- **1f6** Pick is the art in the circle, list under: Both builds exist; layout needs a look on both.
- **1f1** Remove X on bar; chip drag-back follows finger: X is gone on both (seen). "Follows the finger the whole way" needs a real drag test; reopened by 1k5.
- **1e8** Home rows broken (badge over artist, cut titles): A visual bug: needs an emulator shot at 390 dp.
- **1e1** Phone covers/meta load 1-10 s: Cache path exists; real load time needs a real phone.
- **1a4** Live radio search as big cards; Near me works; drop-down readable: Code present both; big cards and readable drop-down are looks.
- **1a5** Live Up next rows tidy; station logo as cover; name as title: Logo-as-cover seen on both; "name as big title, on air small" not read; look needs a shot.
- **1a8** KISS song names back; search results first under own heading: Needs a live station test; results-first heading is a look.
- **1b7** Picker 2: 9 parts (account, downloads, devices, favs, edit playlist, songs, library, bottom row, more): Nine sub-asks; only "no letter rows in Songs" read. Several parts are noted as guesses. Needs a page by page look.
- **1b9** Phone label, web drop tick, + same style: [re-checked] Label and tick DONE on both. The + : two styles still in PlayerUi.kt:701/705; look at a row on the emulator.
- **1c0** Icon buttons are rounded squares, circle only where it fits: Phone constant seen; web button shape not read; look.
- **1d8** Drag Now Playing back out of the chip: Code both; drag feel needs a real test.
- **1d2** Link search: linked song card, no URL text search: Both skip text search for links; "what the service shows for the link" (album, related) not read; needs a real link.
- **1d3** Catalog rows get same options, better play button: Not read row by row.
- **1d0** Android Auto better + mini player: Code seen. Looks were never run on the Desktop Head Unit (note says so).
- **1a0** Downloads take 10 s: Fix is server timing; needs a live timing test.
- **0y** Recommendations per account; dad's data safe; skips in rush don't count: Code both. "Dad's plays arrive" and wipe-proof data live on frank: check there.
- **0w** One Now Playing menu on web and phone, sliders button gone: Menus exist on both; same options/layout needs side by side.
- **0u** Now Playing C layout with A buttons: A layout: needs shots.
- **0t** Home: three columns web, radio on Home, same recs, phone dial centre: Both built; six sub-asks, layout needs a look.
- **0p** Bar and Now Playing one set of buttons, cover colours: Needs a side by side look.
- **0o** Top line = album; phone tab row; drop sliders button: Looks; not read line by line.
- **0k** Phone Now Playing: clear tabs, easy way back: Redesign; needs a look. Settled by 0o.
- **1e** Fill the space on Now Playing buttons: Fold and phone fill: a look.
- **1f** Phone search tap plays at once: Needs a timed test.
- **1i** Hello took 10 s: Server timing; needs a live test.
- **3** Link search shows only target: Needs real links from each service.
- **4** Song menu on every row; rows alive: Menu exists on both; "cascading rows, playing row animated" needs a look.
- **5** Big motion redo: Looks; four sub-asks.
- **6** NP graphs and tabs: Looks.

## STALE NOTES
- **1w4** Start on the 10 jobs: [re-checked] An umbrella: each job has its own line. Finished: 5, 6, 7, 8. Their own lines hold the rest.
- **1u4** Radio not playing; half lyric line at top: [re-checked] DONE. Radio live 13:17; half line fixed on the web in fd6c2f5d (living-sleeve.css ls-line-out); the phone already faded its lines (8545b306).
- **1u0** After break song station always comes back: [re-checked] DONE for what was asked: phone goes back to the station in .87; the stronger version (recorded station) is HEAD only.
- **1t9** Add to playlist on radio takes song on air: [re-checked] DONE on both, phone in .87.
- **1r6** Make remix version much quicker end to end: [re-checked] DONE: live on frank since 17 Dec 15:05; no real song made with it yet.
- **1s6** More automation scripts (pickup, log-ask, check, shots, health, copies, hub): [re-checked] DONE: the scripts exist in C:/FLACie-handoff.
- **1b5** Hum to search then recognise songs: [re-checked] DONE in code on both, including songs playing in other phone apps (RecogniseInBackground.kt, in .87). Needs a real hum to prove.
- **1d6** X back on the bar: [re-checked] The X was put back, then removed again when the owner asked (1f1).

## Every item
| Line | id | What was asked | Web | Phone | Verdict | Missing, or the true state |
|---|---|---|---|---|---|---|
| L81 | 2c1 | Check whole list, not just DJ; build missing DJ first | - | - | N/A | Meta instruction (this check, 1y1). |
| L82 | 2c0 | Check queue for every DJ/algorithm ask against code | - | - | N/A | Meta; answered by 1r2 reopening. |
| L83 | 2b9 | Was the DJ and algorithm stuff done? | - | - | N/A | Question, answered in chat. |
| L84 | 2b8 | Three names: radio station / live radio station / DAB radio; DJ knows the difference | WEB: DJ Dj/DjStations.cs:20-24 picks live/dab/mix; label "DAB radio" in LiveRadio.cs, Radio.razor, NowPlaying | PHONE: LiveRadio.kt:19 ALBUM="DAB radio", PlayerController.kt:673 and DjAsk.kt STATION step; HEAD only (195d81f9) | DONE-NEXT | Web live 18:47. Phone code at HEAD only, not in .87. Not seen on a real station. |
| L85 | 2b7 | Favourites -> Liked songs everywhere incl. DJ, Alexa; DJ still understands favs | WEB: LibraryHome.razor:12, Search.razor:367/425, Account.razor:27, DjAsk.cs:57 still takes favs | PHONE: Modern.kt:263, PlayerUi.kt:783, BrowseTree.kt:217, AppShortcuts.kt:57; HEAD only for car/explore/Recommend strings | PART | [re-checked] Web and phone (HEAD) say Liked songs. Left: DJ lines "Your favourite X" (DjAsk.cs:1195, DjFavourites.cs:55), Alexa, phone "120 of 140 favourites ready offline" (OfflineModel.kt). |
| L86 | 2b6 | DJ makes a live station from liked songs; smarter algorithm | WEB: DjStations.cs MakeAsync (Make=true) | PHONE: DjAsk.kt STATION+CONTROL steps, PlayerController.kt:666 joins a live station; HEAD only | DONE-NEXT | Web live 18:47. Phone HEAD only. 'Algorithm better' half is not code-proven (reopened as 1r2/1r1). |
| L87 | 2b5 | OK to trim the server SSD | - | - | N/A | Server action on frank, not checkable here; note says done 30.8 GiB. |
| L88 | 2b4 | Carry on; disk trim on hold | - | - | N/A | Chat; replaced by 2b5. |
| L89 | 2b3 | What's left on the mega list | - | - | N/A | Question, answered. |
| L90 | 2b2 | Mini player speaker steps 0/15/30/50/65/80, double click max, wheel finer | WEB: flacie-pip.js:21 STEPS, :59 dblclick, wheel handler at ~:46 | PHONE: - (phone has no pop-out mini window) | DONE | Seen in code. Whether the % shows on the button not read. |
| L91 | 2b1 | Every radio fix works on every station | WEB: station-agnostic code in PlayerBar.AdBreak, RadioService | PHONE: AdBreak.kt/PlayerController HEAD only | PART | Written for all stations but only exercised on KISS; Ogg stations (known) not handled; 25 s wait makes songs start late on stations that do not mark adverts; phone HEAD only. |
| L92 | 2b0 | Page freezes, sound plays, buttons dead; find cause and recover | WEB: flacie.js:1905 blazor-error-ui watcher reloads page (max 3 in 2 min) | PHONE: - | PART | Recovery added, real cause (why the circuit dies) not found. CAN'T TELL if fixed; watch for another freeze. |
| L93 | 2a9 | Song on air named by ear when station names none; show name, cover, lyrics | WEB: RadioService.cs:204-222 LiveEar by-ear; PlayerBar SetAir | PHONE: reads server /now (FlacieWebClient.radioNow, onAir) so shares the server's ear; HEAD adds UI | CAN'T TELL | Code exists both sides; needs a real station test (note says NOT yet seen working). |
| L94 | 2a8 | After leaving during break song, Carry on = the station | WEB: PlayerBar.AdBreak back/coverReturn | PHONE: PlayerController.kt:1257 comment+code; HEAD only | DONE-NEXT | Web live. Phone HEAD only. Not seen on a real station. |
| L95 | 2a7 | Radio lyrics follow the song in time | WEB: radioNow words=1, LiveTimeline, LyricsTiming | PHONE: LivingSleeve.kt:1307/1392 onAir.songAt; radioNow words=1 in .87 | CAN'T TELL | Code both sides; timing needs a real station (note says not seen working). |
| L96 | 2a6 | Animation rules on Now Playing, buttons, every sub page/menu/popup | WEB: moves.js/moves.css 11B buttons, motion.js | PHONE: missing (MotionPicks.kt only has 13 Dec picks) | PART | Phone missing (known). Web: sub pages covered by global 11B/1A rules; Now Playing specific moves not separately read. |
| L97 | 2a5 | Web Visualisers tab as grid of live tiles, click opens one | WEB: TrackInfoPanel.razor:94-116 viz-wall/viz-tile | PHONE: has VizPage grid (the model) | DONE | Web code seen. Phone grid is the original. |
| L98 | 2a4 | One shared ad-break song per station, same place for all | WEB: PlayerBar.Cover BreakSongAt/BreakSongFor; RadioService | PHONE: FlacieWebClient.radioCover/radioCoverBegan; AdBreak.moreIs; HEAD only | DONE-NEXT | Web live. Phone HEAD only. |
| L99 | 2a3 | After Back to radio on ads: say ad break + button back to song | WEB: NowPlaying.razor:65-79, PlayerBar stillOn/AskCover | PHONE: PlayerController.askCover:2000, LiveRadioUi.kt:159 CoverBreak; HEAD only | DONE-NEXT | Web live. Phone HEAD only. |
| L100 | 2a2 | Cover not showing for station on Home/Up next | WEB: Home.razor, LiveStationCard.razor changed in cefdc772 | PHONE: not checked for Home card (UpNextDrawer.kt:148 uses onAir) | PART | [re-checked] Web DONE. Phone: HomeTopUi.kt has nothing for a live station, so its card can still be blank. |
| L101 | 2a1 | Animations on Home, every button and page | WEB: moves.js/css 1A,3A,4A,5A,8F,10A,11B | PHONE: missing | PART | Phone missing (known). |
| L102 | 2a0 | Presenter talking is the station, only real adverts covered | WEB: PlayerBar.cs AdBreak waits 25 s unless h.On=="ad"; talk/jingle skipped | PHONE: AdBreak.kt QUIET_SECS=8.0 ; talk/jingle skipped; HEAD only | PART | Phone waits 8 s, web 25 s (known). |
| L103 | 1z9 | Back to KISS takes 30 s; make quick | WEB: LiveEdge.cs KeepSecs=5, RadioService.cs:576; LiveTape back path | PHONE: plays via server relay so shares the cut; own buffer in StreamSupport.loadControl not read | CAN'T TELL | Needs a real timing test on a real station. |
| L104 | 1z8 | Radio keeps cutting out | WEB: fixes in cefdc772 (LiveFeed.cs etc) | PHONE: same server relay | CAN'T TELL | Needs a long real listen; note says not seen working. |
| L105 | 1z7 | No auto DJ song during ad break | WEB: PlayerBar.PickCover/BreakSong.Pick | PHONE: AdBreak.song fallback chain (1z7 comment) HEAD only | DONE-NEXT | Web live. Phone fallback HEAD only (not in .87). |
| L106 | 1z6 | What's left for me to pick | - | - | N/A | Question. |
| L107 | 1z5 | Live stations: lag, skip then join, private, resync | WEB: StationPlayer.cs (PrivateCopy, Override, signal rules) | PHONE: StationPlayer.kt, Stations.kt (alone/lost/overrideIn) in .87 | DONE | Both exist. Answer given in chat; lag handling not timed. |
| L108 | 1z4 | Two different Now Playing bars for radio vs our station: make one | WEB: PlayerBar.razor:43 one bar with bar-live-seek | PHONE: not checked | PART | Phone one-bar not verified. |
| L109 | 1z3 | Visualisers 1 of 12 with Dust: what is missing | WEB: TrackInfoPanel.Picks always yields rate (13) | PHONE: InfoPanel.kt infoGraphs has 13, in .87 | DONE | Cause: Bit rate hidden when no file info (radio). Both now always 13. |
| L110 | 1z2 | Info says No details available for library song | WEB: TrackInfoPanel.razor:42 fix | PHONE: no such message; Info path not read | DONE | Web fixed in code. Phone not affected as far as seen. |
| L111 | 1z1 | Hold the bar: Shuffle/Repeat/Mini player; mockup first | - | MiniDock.kt:156 long press only toggles play | NEEDS ME | Decision logged; no mockup made, nothing built. |
| L112 | 1z0 | OK to download NDK/.NET to rebuild engine smaller | - | libipodsync.so 20 MB only in working tree (uncommitted); HEAD blob still 32 MB | PART | [re-checked] The 20 MB engine is built but not committed; HEAD still has the 32 MB one. Goes in only after an iPod sync check (1y8). |
| L113 | 1y9 | Delete 134 duplicate TV files | - | - | CAN'T TELL | Server file task on frank; not checkable here. |
| L114 | 1y8 | Smaller app keeps every feature, offline | - | - | NOT DONE | Rule for 1y6; nothing to check until it ships; iPod sync check pending. |
| L115 | 1y7 | Taste import (Spotify, YT Music, Last.fm, Apple) in Settings | WEB: none (only PlaylistImport/LinkImport) | PHONE: none | NOT DONE | Not started. |
| L116 | 1y6 | Make phone app smaller | - | build.gradle.kts R8+shrink already on; engine .so 20 MB only uncommitted | PART | Engine trim built not committed/released; rest not started. |
| L117 | 1y5 | Playlists per person, private/public, synced with Jellyfin | WEB: no make public/private (Sharing.cs is a link share) | PHONE: only global IsPublic from Share my playlists (AccountSync.kt:528) | NOT DONE | Per-playlist private/public and Share/Make public not built. |
| L118 | 1y4 | Anims F dial flings, F front grows; row swipes; phone bar rec | WEB: moves.js:147 fling, moves.css:49 mv-front | PHONE: missing | PART | Phone missing (known); web row swipes (Q3) not built; 1y4 drop shortcuts = nothing to do. |
| L119 | 1y3 | List picks waiting on me | - | - | N/A | Answered. |
| L120 | 1y2 | Ad break box under cover -> inside cover picture | WEB: NowPlaying.razor:65-74 cover strip | PHONE: LivingSleeve.kt:834 CoverBreak; HEAD only | DONE-NEXT | Web live. Phone HEAD only. |
| L121 | 1y1 | Recheck every queue item | - | - | N/A | This check. Note 'Recheck under way' is stale once the files are written. |
| L122 | 1y0 | Make ad-break state obvious in NP, bar, Up next | WEB: NowPlaying.razor:65/271, PlayerBar SetAdverts | PHONE: LivingSleeve:834, NowPlayingUi:484, UpNextDrawer:129-137; HEAD only | DONE-NEXT | Web live. Phone HEAD only. Stations in Up next blank covers: phone UpNextDrawer HEAD only. |
| L123 | 1x9 | Animation picks 1A 2B 3A 4A 6B 7C, toned 5A 10A 11B, new ideas 8 9 | WEB: moves.js comments 1A,3A,4A,5A,10A,11B; moves.css 2B,6B,7C,9F | PHONE: missing | PART | Phone missing (known). New ideas 8/9 mockups: docs/mockups/moves2 exists. |
| L124 | 1x8 | Answers to needs list 1-9 | - | - | NEEDS ME | Parts 1,3,6,7,9 are explanations (chat). 4/5 mockups first (not made). 8: wipe private files from git history: waits on the owner. 2 delete 54 TV downloads: server. |
| L125 | 1x7 | Ad-break song: no repeat, no early return, never cut a real song, fit break length | WEB: PlayerBar.CoverTick, BreakSong.Shorten (BPM), LiveTape | PHONE: AdBreak.kt Tick.Cut to = length-PLAYS_OUT+4, not on beat; HEAD only | PART | Phone cut not on the beat (known); phone engine HEAD only. |
| L126 | 1x6 | No handoff; list things I need to do | - | - | N/A | Chat instruction. |
| L127 | 1x5 | NP on radio opens with song cover/title, not station | WEB: NowPlaying SetAir/OnAirSong, 0e44f056 | PHONE: PlayerUi.kt:265 shown=onAir when live; HEAD only (not checked in .87) | DONE-NEXT | Web live. Phone shows onAir song at HEAD; opening state not seen. |
| L128 | 1x4 | Heart popup on radio: no black box/page, unfold from heart | WEB: LiveHeart.razor + css (0e44f056) | PHONE: LiveRadioUi.kt:116 LiveHeart exists but its look is not the web's fix | PART | [re-checked] Phone: LiveHeart opens a plain ActionSheet; no unfolding from the heart as on the web. |
| L129 | 1x3 | NP opens from bar/chip; chip draggable back to bar | WEB: motion.js:151 npHome, :281-312 chip drag to bar | PHONE: MiniDock.kt chip is tap-only (1w1) | PART | Phone: chip cannot be dragged back (known); phone NP already grows out of its origin rect. |
| L130 | 1x2 | Which visualiser was removed when Dust came | WEB: Picks 13 | PHONE: infoGraphs 13 in .87 | DONE | Nothing removed: Bit rate was hidden without file info; now always shown. |
| L131 | 1x1 | Radio Info like a normal song Info | WEB: LiveSongInfo.razor + TrackInfoPanel OnRadio | PHONE: InfoPanel.kt:625 LiveInfo shows 7 rows only | PART | Phone missing album-level cards, BPM/key, plays, about artist and catalog lookup (known). |
| L132 | 1x0 | 12 visualisers, Dust fill height | WEB: flacie.js dustSpread, normalise to loudest | PHONE: InfoPanel.kt:1009 dust() has no spread/normalise | PART | Phone Dust not widened/normalised (known). Count of 13 both done. |
| L133 | 1w9 | Radio lyrics, info, add to playlist, ad break delay: built and live? | WEB: all four built | PHONE: add-to-playlist .87; lyrics/info/break HEAD | CAN'T TELL | Question; none proven on a real station. |
| L134 | 1w8 | Where is our Live radio row | WEB: Radio.razor:49 Live stations section first | PHONE: - | DONE | Seen in code. |
| L135 | 1w7 | Radio 15 s behind DAB: cut it | WEB: LiveEdge.cs KeepSecs=5, RadioService.cs:576 | PHONE: via server relay (LiveRadio.kt:178); own buffer not read | PART | [re-checked] Web DONE. Phone: the shorter wait after a drop-out is HEAD only, the server's trimming is shared; real lag needs a real station. |
| L136 | 1w6 | Scrolling and hovering animations on overhaul; hub address | WEB: moves.css 10A/11B hover, 9F scroll | PHONE: missing | PART | Phone missing (known). |
| L137 | 1w5 | What do I pick; can you see hub picks | - | - | N/A | Answered. |
| L138 | 1w4 | Start on the 10 jobs | - | - | STALE NOTE | [re-checked] An umbrella: each job has its own line. Finished: 5, 6, 7, 8. Their own lines hold the rest. |
| L139 | 1w3 | Open count too high; show true number | - | - | N/A | Done earlier (hub-check). |
| L140 | 1w2 | Stations: picks A/B/C, NP page, join private | WEB: StationPlayer.cs PrivateCopy; Dust glow; wall | PHONE: StationPlayer.kt/Stations.kt in .87 | DONE | Seen on both. Phone phone-visualiser B+C wall: HEAD only per cefdc772? not re-read. |
| L141 | 1w1 | Only tap chip opens NP; pull NP down to bar | WEB: motion.js | PHONE: MiniDock.kt:237 tap only, pulled-down NP brings bar; in .87 | DONE | Partly overridden by 1x3 (chip drag back on web). |
| L142 | 1w0 | Does it go back to a bar? | - | - | N/A | Question, settled by 1w1. |
| L143 | 1v9 | B straight to NP | - | - | N/A | Replaced by 1w1. |
| L144 | 1v8 | OK to delete old builds/temp | - | - | N/A | PC clean-up, one-off, done per note. |
| L145 | 1v7 | AFK indefinitely | - | - | N/A | Standing instruction. |
| L146 | 1v6 | Has hub been built | WEB: HubApi.cs exists | - | N/A | Question. |
| L147 | 1v5 | 5-hour limit reset | - | - | N/A | Usage matter. |
| L148 | 1v4 | May use 100% weekly until reset | - | - | N/A | Passed. |
| L149 | 1v3 | Watchdog | - | - | N/A | Answered. |
| L150 | 1v2 | Prompt for account A at 18:01 | - | - | N/A | Passed. |
| L151 | 1v1 | Own live stations (radio-style, vote, DJ words, no seeking, no signal) | WEB: StationsApi.cs, StationPlayer.cs, StationTalk.cs, MadeStations | PHONE: StationPlayer.kt/Stations.kt in .87 (presenter clip line 127) | DONE | Both exist. About-50-stations count and DJ-voice limit not counted. |
| L152 | 1v0 | Read-only review of work order | review-WORK-ORDER.md exists | - | DONE | File exists. |
| L153 | 1u9 | Prepare queue/work order | WORK-ORDER.md exists | - | DONE | File exists. |
| L154 | 1u8 | Radio cover/title switch too early; show Ad break/Talk/Jingle | WEB: LiveRadio says, PlayerBar SetAir | PHONE: LiveRadio.kt:70 says; in .87 | CAN'T TELL | Code both; timing against the sound needs a real station (note: pretend station only). |
| L155 | 1u7 | Pick A spring for chip snap | - | - | N/A | Decision; replaced by 1w1. |
| L156 | 1u6 | Redo picker 2b | - | - | N/A | Mockup task, settled by 1w1. |
| L157 | 1u5 | Redo picker 2b | - | - | N/A | Mockup task, settled by 1w1. |
| L158 | 1u4 | Radio not playing; half lyric line at top | WEB: radio restart fixed live 13:17 | PHONE: - | STALE NOTE | [re-checked] DONE. Radio live 13:17; half line fixed on the web in fd6c2f5d (living-sleeve.css ls-line-out); the phone already faded its lines (8545b306). |
| L159 | 1u3 | Drag NP down gradually; chip mockup | WEB: motion.js chip drag | PHONE: in .84 pull-down | DONE | Mockup done (docs/mockups-1216/chip.html); settled by 1w1/1x3. |
| L160 | 1u2 | Picker fix: bar at bottom, chip at top | - | - | N/A | Mockup task. |
| L161 | 1u1 | C morph, B unfold, A top result with pictures | WEB: motion.js, Search.razor:45 Top result | PHONE: SearchLayout.kt Top result, Motion.kt; in .87 | DONE | Seen both. Pictures per kind not each re-read. |
| L162 | 1u0 | After break song station always comes back | WEB: PlayerBar.AdBreak/BreakOver | PHONE: AdBreak.kt GO_BACK in .87, tape/cut at HEAD | STALE NOTE | [re-checked] DONE for what was asked: phone goes back to the station in .87; the stronger version (recorded station) is HEAD only. |
| L163 | 1t9 | Add to playlist on radio takes song on air | WEB: NowPlaying.razor:664 LiveRadio.SongOf | PHONE: PlayerUi.kt:859-866 uses onAir; in .87 | STALE NOTE | [re-checked] DONE on both, phone in .87. |
| L164 | 1t8 | Deeper speed measuring | docs/waves/measure-speed-*.md exist | same | DONE | Docs exist. |
| L165 | 1t7 | Chip follows finger; balloon open; closing; all pages | WEB: motion.js chip + 1z-np-grow | PHONE: MiniDock.kt/MotionPicks.kt in .87 | PART | (d) same motion on all other pages/menus/popups = 1p7, not done on phone. |
| L166 | 1t6 | Measure CPU/GPU/RAM | measure-resources.md exists | - | DONE | Doc exists. |
| L167 | 1t5 | Measure heavy features | measure-*.md | - | DONE | Docs exist. |
| L168 | 1t4 | What's left I can do | - | - | N/A | Chat. |
| L169 | 1t3 | Measure small actions | measure-speed-*.md | - | DONE | Docs exist. |
| L170 | 1t2 | Measure web + phone speed | measure-speed-web.md / -phone.md | - | DONE | Docs exist. |
| L171 | 1a3 | Overnight go: picker, radio, live radio, real stations, themed stations, many sub-asks | WEB: Radio.razor regions (:72), popular cards (:91), Live/Your/Frequent sections | PHONE: RadioUi.kt regions :159, popular :199 in .87 | PART | Standing overnight rule is N/A. Sub-asks spot-checked on both (region, popular, saved/frequent). Sub-asks not re-read: every song list uses full song row; stations pulled from Spotify; Up next Radio stations panel on phone; the many radio asks are tracked by later items (1u8, 1w9, 1x*). |
| L202 | 1e2 | Is phone Home done, can I see | - | - | N/A | Answered with shots. |
| L203 | 1e3 | Shoot whole phone Home | - | - | N/A | Done (parity tool). |
| L204 | 1e4 | Show screenshots and carry on | - | - | N/A | Standing rule. |
| L205 | 1e5 | Home dial title cut off | - | NoCut rolling title | N/A | Closed: not a bug. |
| L206 | 1j8 | Web looks weird / lacks aliveness | - | - | N/A | Zoom 80 %; no change. Second line (flat feeling) was not followed by a specific fix: CAN'T TELL. |
| L210 | 1j9 | Home rows say Show more; fill and scroll instead | WEB: Home.razor Up next fills and scrolls (822eae46) | PHONE: - | DONE | Web only, live 15 Dec. |
| L216 | 1k1 | Home card shows Up next/autoplay after playing from Search | WEB: Home.razor (822eae46) lists Autoplay's next songs | PHONE: HomeTopUi.kt:195 uses app.player.upNext(40) only | PART | Phone shows queue only, no Autoplay songs for a lone song ('phone to match later'). |
| L218 | 1k2 | Old wires still in use | - | - | N/A | Dropped by owner. |
| L220 | 1k3 | Phone Home clipping, three-part Home on unfolded | - | HomeTopUi/Modern in .87 (7b627c05 side by side when unfolded) | DONE | In .74 and later; checked on the emulator per note; not re-read pixel by pixel. |
| L225 | 1k4 | Phone NP top tabs rework, web-like visualiser, colour behind bars | WEB: - | PHONE: LivingSleeve.kt:1421 drifting glows; MainActivity.kt:47 decorFits false; tabs became F | DONE | Tabs ended in F (1l6). |
| L230 | 1k8 | Phone gap under tabs | - | - | N/A | Replaced by 1l6. |
| L232 | 1k9 | Mockup gap | - | - | N/A | Mockup only. |
| L234 | 1l0 | Mockup blank space, more tab ideas | - | - | N/A | Mockup only; ended in F. |
| L236 | 1l1 | Why both tabs top and foot | - | - | N/A | Question; replaced by 1l6. |
| L238 | 1l2 | Drop top tabs, Up next bar back | - | - | N/A | Replaced by 1l6. |
| L240 | 1l3 | F redrawn | - | - | N/A | Replaced by 1l6. |
| L242 | 1l4 | Info keeps own look | - | - | N/A | Answer. |
| L244 | 1l5 | Clickable F mockup | - | - | N/A | Mockup only. |
| L246 | 1l6 | Build F: no top tabs, Up next row on every page, web gets foot buttons | WEB: NowPlaying.razor:201 ls-seg-f foot buttons | PHONE: LivingSleeve.kt:1035 F in .87 | DONE | Seen on both. Up next row on every page not re-read. |
| L248 | 1n3 | Daily clean job on frank | - | - | DONE | [re-checked] Seen on frank: flacie-daily-clean.sh runs at 04:30 every day. |
| L249 | 1o4 | Scan only added songs | WEB: LibraryScans.cs:100 /Library/Media/Updated | - | DONE | Seen. Owner said it's smooth. |
| L250 | 1o3 | Playback lagging (phone) | WEB: LibraryScans fix | PHONE: no download throttle while playing found | DONE | Owner closed it ("It's smooth"). Phone-side cause (downloads starving stream) not changed in code that I found. |
| L251 | 1o7 | Did I send a TikTok about UI | - | - | N/A | Answered. |
| L252 | 1o9 | Make a version on phone for songs with no Jellyfin id | WEB: - | PHONE: RemixUi.kt:23-29 itemOf falls back to library.findSong; in .87 | DONE | Code seen. Owner to check on device. |
| L253 | 1q5 | Keep repo public, fix SSRF and private files | WEB: HelperHosts.cs; DjAsk.cs dj-ask limit; docs/private etc untracked and in .gitignore | - | DONE | Old git history still holds private files: rewrite waits on the owner (1x8 item 8). |
| L254 | 1q3 | Search suggestion shows no-results; Listen opens NP; cut-off album | WEB: Search/NowPlaying 'Carried on' :136 | PHONE: LivingSleeve.kt:840 'Carried on from Listen'; a374a21f in .87 | DONE | Seen on both for (b); (a)(c) from commit messages b2f12151, a374a21f. |
| L255 | 1q4 | Whole-app speed push, lighter app | speed measured/improved (measure-*.md) | R8 on; engine trim not released | PART | Ongoing: only some actions faster; lighter APK (1y6) not done. |
| L256 | 1q2 | llms.txt setup guide | llms.txt, SELF-HOSTING.md exist | - | DONE | Files exist; try-setup.sh. |
| L257 | 1q1 | Editions idea | - | - | N/A | Idea kept, not to build yet. |
| L258 | 1q0 | How does the app work for the public | - | - | N/A | Answered; setup guide is 1q2. |
| L259 | 1p9 | TikTok link | - | - | N/A | Answered: keep design. |
| L260 | 1p8 | NP remembers tab except on a phone-size screen | WEB: NowPlaying.razor:822-825 npTabBack | PHONE: LivingSleeve.kt:202, Prefs.kt:432 in .87 | DONE | Code seen both. Fold/tablet behaviour not tried on a device. |
| L261 | 1p6 | Web song menu opens by its button, contents ready | WEB: flacie.js menu place (68abe9a4), 1w-menu-place spec | PHONE: - | DONE | Web only; seen. |
| L262 | 1p7 | Really nice animations everywhere | WEB: moves.js/css, motion.js | PHONE: only 13 Dec picks | PART | [re-checked] Picks were given (1x9). Web built; phone missing. |
| L263 | 1p5 | Security review: fix findings, require fixed Jellyfin address | WEB: docker-compose.example.yml:19 JELLYFIN_URL required; HelperHosts; dependabot.yml | PHONE: - | DONE | Seen. Seek-bar shape write (low) left by choice. |
| L264 | 1p4 | Watch TikTok security checklist, say if FLACie does it | - | - | N/A | Question, answered in chat (audit offered). Dependabot now exists (.github/dependabot.yml). |
| L265 | 1p2 | Particle-waveform visualiser as one more option beside the others | flacie.js:804 drawDust, in views list :878 | InfoPanel.kt:1009 dust(), in .87 | DONE | Both platforms have a Dust option. Look is the owner's taste; redone by 1r4. |
| L266 | 1p3 | Phone Info page has every row the web Info has | TrackInfoPanel.razor:197-213 | InfoPanel.kt:312-330 same rows same order, in .87; no web call (own tags + Jellyfin) | DONE | All web rows present incl Filed under, Written by, Loudness, Added, Played, Lyrics. Radio Info has In your library row too (:634). |
| L267 | 1p1 | Remove web Got all Download button; keep offline on phone in submenu | PageButtons.razor:11 no Download button; Got all string gone from src | FullPageUi.kt:241 and LivingSleeve.kt:1583 Save offline in More, in .87 | DONE | - |
| L268 | 1p0 | Web DJ dumb: play my favourite(s) fell to search | DjAsk.cs rule; DjAskTests.cs:85-91 cases | - | DONE | Web server rule widened plus tests. Live per note; not re-run by me. |
| L269 | 1o8 | Downloads item in profile menu shows running-downloads badge | TopBar.razor:74 dlNow count | PlayerUi.kt:4224 badge=downloadsNow, Kit.kt:317, in .87 | DONE | - |
| L270 | 1o5 | Remove Downloading N songs bar; bottom tab bar takes page colour | - | PlayerUi.kt:460 bar gone; Modern.kt:173-181 BottomNav takes cover ground, in .87 | DONE | Phone only ask. |
| L271 | 1o6 | Playlist and album/artist pages colour the same way | SongMenu.razor:103, flacie.js:1710 one rule | SleeveModel.kt:71 one rule, in .87 | DONE | Same fix as 1o1. |
| L272 | 1o0 | Songs not in library must not say Finding; silent download or on tap | no Finding word in web song rows (grep) | PlayerUi.kt:1728 missingRow plain, in .87 | DONE | - |
| L273 | 1o1 | Page/Play button/menu colours consistent and as strong as they should be | flacie.js:1710, SongMenu.razor:103 | SleeveModel.kt:71 back colour only when at least half the main, PlayerUi.kt:198, in .87 | DONE | Second colour under half the first no longer tints. |
| L274 | 1o2 | Song menu top four tiles same size | living-sleeve.css:998 4-col grid (equal heights) | LivingSleeve.kt:1675 IntrinsicSize.Max row, in .87 | DONE | - |
| L275 | 1n9 | Phone Home greeting in the serif font and size of Pick up where you left off | - | PlayerUi.kt:1350-1354 SerifTitle same size as headline, in .87 | DONE | - |
| L276 | 1n4 | Phone Home greeting back to original font and size (plus art strip, spectrum, lyrics, bands) | - | - | N/A | Superseded by 1n9 (greeting) and 1n5/1n6/1n7/1n8 (the other four parts). |
| L277 | 1n5 | Phone Home hero art runs down the page and fades like web | - | PlayerUi.kt:1325-1337 artBox at full hero height with fade gradient, in .87 | DONE | Code read; not seen on screen by me. |
| L278 | 1n6 | Phone Spectrum stuck at 20 kHz and about 1 fps | - | SmoothHeadTest.kt:32 oneBigBurst test; lead capped (in .87) | CAN'T TELL | Needs the phone/emulator on a known MP3 128 to see 16 kHz cut and smooth rate. |
| L279 | 1n7 | Phone Lyrics use whole space, fade top and bottom like web | - | LivingSleeve.kt:1333 gradient 0/.08/.84/1, in .87 | DONE | - |
| L280 | 1n8 | Phone Now Playing visualiser: no hard colour band at status/gesture bar | - | LivingSleeve.kt:1498-1506 ground drawn under bars, in .87 | DONE | Code read; owner said to check on phone. |
| L281 | 1n2 | Toast says Offline downloads aren't set up on this device yet | - | PlayerUi.kt:4305 exact words, in .87 | DONE | - |
| L282 | 1n1 | What does frank's daily auto-clean clean | - | - | N/A | Question, answered. |
| L283 | 1n0 | Investigate why dad's listens stop on 4 Dec | - | ListenQueue.kt:23 fin() NaN guard, ListenPoisonTest.kt, in .87 | DONE | Cause fixed in phone code. Server-side proof (33 plays 15 Dec) is from the note; I did not check frank. |
| L284 | 1m9 | Fact: only 2 users plus tester | - | - | N/A | Fact/decision. |
| L285 | 1m8 | Explain third account | - | - | N/A | Answered. |
| L286 | 1m6 | Any listen on Sunday 13 Dec | - | - | N/A | Answered. |
| L287 | 1m7 | Is add song on air on phone live radio, works on every station | LiveHeart.razor menu | LiveRadioUi.kt:129 Favourite this song, in .87 | N/A | Question, answered (phone has it; works when station names the song). |
| L288 | 1m5 | Recount dad's listens | - | - | N/A | Answered. |
| L289 | 1m4 | Car: any play slow and cuts off; DJ mishears and plays wrong songs | - | PlayerController.kt:241 car pick dropped when stale; Signal.kt:44-52 wifi not weak; DjMicUi.kt:314 online recogniser fallback, all in .87 | CAN'T TELL | Needs the owner to drive/test in the car; code for each fix exists. |
| L290 | 1m2 | Missing covers on phone; Weak signal shown on good WiFi | - | Library.kt:1258 ex keys asked of web; Signal.kt:44-52, in .87 | DONE | Code in .87; owner to confirm covers appear. |
| L291 | 1s1 | Delete duplicate copies; stop Black Clover seeding | - | - | NEEDS ME | Deletes done per note (frank, not checked by me). Owner still has to remove the Black Clover torrent in qBittorrent (about 93 GB frees). |
| L292 | 1s0 | Info: three accounts and reset times | - | - | N/A | Info. |
| L293 | 1r9 | How full is movies drive | - | - | N/A | Answered. |
| L294 | 1r4 | Redo Dust like the TikTok visualiser | flacie.js:804 glowing cloud, live | InfoPanel.kt:1006-1009 Glowing cloud dust(), in .87 | DONE | Phone lacks the 1x0 fill-the-space tweak (see 1x0, known). |
| L295 | 1r5 | Phone graphs fit/look/match web better | wall in web (cefdc772) | InfoPanel.kt:401 wall (C), LivingSleeve.kt:263 graph behind everything (B), in .87 | DONE | - |
| L296 | 1r6 | Make remix version much quicker end to end | - | - | STALE NOTE | [re-checked] DONE: live on frank since 17 Dec 15:05; no real song made with it yet. |
| L297 | 1r7 | Hub page all Claude accounts link to, with to-check list | wwwroot/hub.html, HubApi.cs:26 reads WORK-ORDER, queue, CHECK, NOW | - | DONE | Page and API exist; not opened by me. Admin only. |
| L298 | 1r8 | Usage estimate | - | - | N/A | Answered. |
| L299 | 1r0 | Richer search results not just song list | Search.razor top result, stations, artists, albums, playlists | PlayerUi.kt:3345-3489 same sections, SearchLayout.kt, in .87 | DONE | [re-checked] Top result and shapes per kind on both. "Lyrics matches" was an example in the note, not the owner's words. |
| L300 | 1r1 | Rewrite recommendations; import taste; frequently played with DJ + history | Home Frequently played, DjAsk.cs:59/804 uses it | frequently-played shelf only | PART | NOT built: taste import from other services (web and phone), car reporting play source (phone), new-songs rate, measuring. |
| L301 | 1r2 | DJ chains every FLACie feature in one request | Core/Dj/DjControls.cs: sleep, speed, eq, volume, seek, previous, whatsnext, clearqueue, autoplay, rate, jam, device, captions, offline, savestation, open (share, make a version) | HEAD only: PlayerController.kt:684 djControl, DjEq.kt, DjAsk.kt:19 | DONE-NEXT | Web live; phone coded after .87. I did not re-run the 48-case test list. |
| L302 | 1r3 | Is GTA 6 station the real Spotify one | - | - | N/A | Answered: no. |
| L303 | 1q9 | Why fewer favs offline; download quality steps; saved copy keeps quality | - | OfflineModel.kt:65 matches by song; OfflineQuality.kt 7 steps; OfflineUi.kt:85, in .87 | CAN'T TELL | Code present. Real Jellyfin conversion at low bitrates not tried (per note); needs a real download test. |
| L304 | 1q8 | Phone checklist; radio test; search radio reachable; llms; history wipe; Dependabot | Search.razor:137 stations under top result; llms.txt; .github/dependabot.yml | PlayerUi.kt:3345 stations first, in .87; phone-all.sh exists | NEEDS ME | History wipe (force-push, approved) waits for the owner to be there. Rest done. |
| L312 | 1q7 | List what only the owner can do | - | - | N/A | Answered; hub lists it. |
| L313 | 1s9 | Quicker cheaper ways to finish queue | - | - | N/A | Answered; rules in TEAM.md. |
| L314 | 1s8 | ETU for whole list | - | - | N/A | Answered. |
| L315 | 1t1 | Stop at 98% on prep and log | - | - | N/A | One-off instruction, passed (prep-2026-12-16.md exists). |
| L316 | 1t0 | Ad break: short station name, line ready first, song at break start | LiveRadio.cs:211 SpokenName | AdBreak.kt READY/COVER; PlayerController.kt coverBreak asks server radioBreak; in .87 | CAN'T TELL | Tested only on a pretend station; needs a real ad break on a real station. Phone waits 8 s (2a0, known). |
| L317 | 1s7 | Radio lyrics in time on every station; radio Info shows song info too | RadioService.cs:354 ByNetwork; lyrics matching by sound | InfoPanel.kt:634 Song on air rows; in .87 | CAN'T TELL | Tested on made-up sound only; needs a real station for each case. |
| L318 | 1s6 | More automation scripts (pickup, log-ask, check, shots, health, copies, hub) | hub.html | - | STALE NOTE | [re-checked] DONE: the scripts exist in C:/FLACie-handoff. |
| L319 | 1s5 | One-command ship scripts web and beta | - | - | DONE | C:/FLACie-handoff/ship-web.sh and ship-beta.ps1 exist (outside repo); used for releases since b149.83. |
| L320 | 1s4 | Est time and usage | - | - | N/A | Answered. |
| L321 | 1s3 | Optimise usage; write rules | - | - | DONE | TEAM.md:138 Saving usage section exists. |
| L322 | 1s2 | Is dad playing again | - | - | N/A | Answered. |
| L323 | 1q6 | Dad played today: did it reach server | - | - | N/A | Answered (server check). |
| L324 | 1m3 | Dad's listens not reaching server | - | ListenQueue.kt:23, ListenPoisonTest.kt, in .87 | DONE | Phone fix in .87. Server arrival per note only. |
| L325 | 1m0 | I should test live radio myself | - | - | N/A | Carried on by 1h4. |
| L326 | 1m1 | Car: song from Search won't play / takes 3 min | - | - | N/A | Carried on by 1m4. |
| L327 | 1l9 | Work every parity-gaps item, report FLAC upgrade | - | - | N/A | Standing instruction; list is the same as 1j. |
| L328 | 1l8 | Checked list of what is done | - | - | N/A | Answered. |
| L329 | 1l7 | Do everything; report FLAC upgrade | - | - | N/A | Standing instruction; answered. |
| L331 | 1k5 | Pulling bar out of chip should follow finger | motion.js:281-330 chip drag follows pointer | MiniDock.kt:237 chip tap/hold only, no drag | PART | [re-checked] Web DONE. Phone chip is tap and hold only; nothing to pull (same gap as 1x3). |
| L334 | 1k6 | Phone Home: playing song in dial middle; drop Playing now card | - | PlayerUi.kt:1349 card removed; Infinity.kt dial middle, in .87 | DONE | - |
| L338 | 1k7 | List what is open; check silent changes; phone Up next keeps Show more | - | HomeTopUi.kt:196 Show more / Show even more / Show all, in .87 | DONE | Decision kept. |
| L342 | 1k0 | Player bar buttons look smaller | - | - | N/A | No change; browser zoom 80%. |
| L347 | 1j7 | Build tidy page buttons, More as small card popup | PageButtons.razor one row Play/Shuffle/Radio/More, pb-menu card | FullPageUi.kt:238-247 row + More opens nav.sheet | CAN'T TELL | Phone More uses a sheet (SheetSpec); whether it looks like the small card needs a screenshot. Offline ring dropped later by 1p1. |
| L349 | 1j6 | Mockup with new album/playlist pages | - | - | N/A | Mockup step, ended in 1j7. |
| L351 | 1j5 | Keep making mockups, use older More menu | - | - | N/A | Mockup step, ended in 1j7. |
| L353 | 1j4 | Keep existing More menu look, real icons | - | - | N/A | Mockup step, ended in 1j7. |
| L355 | 1j3 | Proper mockup with More open | - | - | N/A | Mockup step, ended in 1j7. |
| L357 | 1j2 | Compact buttons, Play biggest | - | - | N/A | Mockup step, ended in 1j7. |
| L359 | 1j1 | Four concepts look bad | - | - | N/A | Mockup step, ended in 1j7. |
| L360 | 1j0 | Next-level new ways to start a page | - | - | N/A | Mockup step, ended in 1j7. |
| L361 | 1i9 | Better ways than A/B/C | - | - | N/A | Mockup step, ended in 1j7. |
| L362 | 1i8 | Build everything in finished-pages mockup; better buttons; phone search bar at top | Radio from album/playlist done; no More by this artist or N of M saved found | Radio, KeepStatus exist; phone search bar only on Home/Search; no More by this artist | PART | [re-checked] Pages and buttons DONE on both. Of the four extra ideas, "More by this artist" and "N of M saved" are in neither; the phone has search in its tab bar, not at the top. |
| L364 | 1i7 | Sort icon on mockup | - | - | N/A | Mockup fix. |
| L366 | 1i6 | Mockup lacks real shots | - | - | N/A | Mockup fix. |
| L368 | 1i5 | Real screenshots in mockup | - | - | N/A | Mockup fix. |
| L370 | 1i4 | Mockup used wrong icons | - | - | N/A | Mockup fix. |
| L372 | 1i3 | Rebuild mockup with current versions | - | - | N/A | Mockup step, ended in 1j7 (new ideas tracked under 1i8). |
| L374 | 1i2 | Republish lost mockup | - | - | N/A | Done. |
| L375 | 1i1 | Revert phone 5 s cushion; find drop-out cause; send links | flacie.js:164 web cushion kept (web only was not asked to revert) | no LiveCushion in code at .87 or HEAD | DONE | Cushion reverted on phone. Drop-outs continue under 1h4. |
| L377 | 1i0 | Question cushion; find real cause; what waits on me | - | - | N/A | Answered; real cause hunt is 1h4. |
| L379 | 1h4 | Live radio still drops in and out | flacie.js:159 cushion | - | NEEDS ME | Station steady upstream; needs owner signed in for a 30 min real listen to say if it still drops. |
| L380 | 1h3 | Radio: song cover missing, lyrics slightly out | live per note | in .87 per note | CAN'T TELL | Needs a real radio station to see cover and timing. |
| L381 | 1h9 | Release b149.73 then do the rest | - | - | N/A | One-off, released. |
| L382 | 1h7 | Phone downloads never settle; favs never all offline; 17 could not download | - | OfflineManager.kt:51 offline-moved; OfflineModel.kt:146 passing; tests :153 :235, in .87 | CAN'T TELL | Fixes in code; needs the owner's phone to see it settle. |
| L384 | 1h8 | Listen: play recognised song straight away, smart match | - | HeardMatch.kt + test; no Find it in RecogniseUi, in .87 | DONE | - |
| L386 | 1h6 | Stations in normal Search | Search.razor:137 StationsRow | PlayerUi.kt:3345 Radio stations section, in .87 | DONE | - |
| L388 | 1h5 | Android Auto: no signal, Radio button, late pick | - | PlaybackService.kt:167 CMD_RADIO; PlayerController.kt:241 stale pick dropped, in .87 | CAN'T TELL | (b)(c) coded; (a) poor-signal behaviour needs the car (carried on by 1m4). |
| L390 | 1h2 | Ad break: cut stream, play own song, DJ announces, come back | PlayerBar AdBreak, LiveRadio.cs:219 | AdBreak.kt, PlayerController.kt coverBreak, in .87 | CAN'T TELL | Tested on a test station only; real KISS break not heard. |
| L391 | 1h1 | Radio artist/title swapped | RadioService.cs:354 ByNetwork, LiveRadio.cs:97 | same server answer via radioNow | DONE | Fix is server side so phone gets it when online. |
| L392 | 1h0 | Only own-country stations in recs/search | Search.razor:137 near you | PlayerUi.kt:3341-3347 own then country; LiveRadio.kt searchPath(country), in .87 | DONE | - |
| L393 | 1g9 | Radio heart menu song/station; stations in search; frequently played; feed Home | LiveHeart.razor, Radio.razor:66, Home.razor:173 | LiveRadioUi.kt:129-131, RadioUi.kt:276, PlayerUi.kt:1165-1172, in .87 | DONE | - |
| L397 | 1g8 | Say what is not done; improve radio | - | - | N/A | Replaced by the 1g/1h radio items. |
| L398 | 1g7 | Picked song on Home gets options | OrbitCaption.razor:37 SongMenu | - | DONE | Web only ask. |
| L399 | 1g6 | Sync lyrics on live radio | flacie.js nudge, live | Lyrics.kt:19 shift | CAN'T TELL | Not seen on real radio; see 1s7. |
| L400 | 1g5 | Push to web now | - | - | N/A | One-off, done. |
| L401 | 1g4 | Radio keeps cutting out; mini player must match Now Playing | flacie-pip.js:126,137-140 live row and broken image guard | - | PART | Mini player part done. Drop-outs unresolved (1h4). |
| L402 | 1g3 | Build phone Home as mockup without FLACIE chip | - | PlayerUi.kt:1321-1356 hero with search, greeting, dial; no chip, in .87 | DONE | Code read, not compared with the mockup by eye. |
| L403 | 1g2 | Radio song cover: own copy fallback | NowPlaying.razor:598 own copy cover | LiveRadio.kt:143 own copy first, in .87 | DONE | - |
| L404 | 1g1 | Full width no boxes for everything on Home | - | HomeTopUi/PlayerUi Home rows | N/A | Mockup instruction, built under 1g3. |
| L405 | 1g0 | Phone Home full screen, no boxes | - | HomeTopUi.kt in .87 | CAN'T TELL | Code present; "no card round it" is a look: needs an emulator shot. |
| L406 | 1f9 | Rework the shorter Home mockup | - | - | N/A | Mockup only; built later as 1g3. |
| L407 | 1f8 | Home mockup too long | - | - | N/A | Mockup only. |
| L408 | 1f7 | Mockup shows picked tile's own buttons | - | - | N/A | Superseded by the built Home (1g3/1k3). |
| L409 | 1f6 | Pick is the art in the circle, list under | OrbitPair.razor, Home.razor | HomeTopUi.kt in .87 | CAN'T TELL | Both builds exist; layout needs a look on both. |
| L410 | 1f5 | Every in-page list steps: Show more / even more / all | ListSteps.cs; used in Radio.razor, OrbitCaption.razor, ResultSections.razor | ListSteps.kt used in HomeTopUi.kt, RadioUi.kt, PlayerUi.kt, in .87 | PART | [re-checked] Steps only on Home, Radio and Search, on both. Other in-page lists (artist pages, downloads, playlist suggestions) have none. |
| L411 | 1f4 | Redo mockup from real web Home | - | - | N/A | Mockup only. |
| L412 | 1f3 | Mockup of phone Home matching web | - | - | N/A | Mockup only; built as 1g3. |
| L413 | 1f2 | Did you look at the Home screen | - | - | N/A | Question; folded into 1e8/1k3. |
| L414 | 1f1 | Remove X on bar; chip drag-back follows finger | PlayerBar.razor:83-86 no X; motion.js pullStart; flacie.js barSwipe | MiniDock.kt, NowPlayingUi.kt npPull/tuckMini in .87; no X | CAN'T TELL | X is gone on both (seen). "Follows the finger the whole way" needs a real drag test; reopened by 1k5. |
| L415 | 1e8 | Home rows broken (badge over artist, cut titles) | - | PlayerUi/HomeTopUi in .87 | CAN'T TELL | A visual bug: needs an emulator shot at 390 dp. |
| L416 | 1e9 | Why is X back on Now Playing | PlayerBar.razor no X | no X | N/A | Question, answered; X since removed again by 1f1. |
| L417 | 1f0 | Searching + tapping a radio station crashes | - | LiveRadio.kt, RadioUi.kt (keyed once) in .87 | NEEDS ME | Never reproduced; owner said "its gone" (16 Dec). Nothing more to check in code. |
| L418 | 1e7 | Did you look at Android Auto | - | - | N/A | Question, answered. |
| L419 | 1e6 | Animation overhaul left? | - | - | N/A | Question, answered. |
| L420 | 1e5 | Sit rep | - | - | N/A | Chat. |
| L421 | 1e1 | Phone covers/meta load 1-10 s | - | ArtCache.kt:347 memory-first row cover, in .87 | CAN'T TELL | Cache path exists; real load time needs a real phone. |
| L422 | 1d9 | Overnight go order | - | - | N/A | One-off night instruction, passed. |
| L423 | 1e0 | Add the repo to this chat | - | - | N/A | One-off, done. |
| L424 | 1a4 | Live radio search as big cards; Near me works; drop-down readable | Radio.razor Near me / Pick an area; radio.css | RadioUi.kt Near me in .87 | CAN'T TELL | Code present both; big cards and readable drop-down are looks. |
| L425 | 1a5 | Live Up next rows tidy; station logo as cover; name as title | StationArt/StationFace/LiveSongInfo.razor | LiveRadio.kt:180 favicon as art; LiveRadioUi.kt in .87 | CAN'T TELL | Logo-as-cover seen on both; "name as big title, on air small" not read; look needs a shot. |
| L426 | 1a6 | Add to playlist uses + icon; explain G2 | SongMenu.razor | LivingSleeve/PlayerUi | N/A | Explain-request answered; + icon not rechecked. |
| L427 | 1a7 | 0z option C: big cover, sticky bar | PageCBar.razor used in Album, Artist, Favorites, Playlist, Recent | FullPageUi.kt (fade lines 215/225) in .87 | DONE | Seen on both. Pages beyond playlist/album/artist/favourites not checked. |
| L428 | 1a8 | KISS song names back; search results first under own heading | RadioService.cs / PlanetRadio.cs | LiveRadio.kt reads server /now | CAN'T TELL | Needs a live station test; results-first heading is a look. |
| L429 | 1a9 | Reliable song-name fallback; saved queue of stations; phone last | PlanetRadio.cs; NowPlaying.razor:251 Save hidden while a station plays | UpNextDrawer.kt:167 Save only if next songs exist | PART | [re-checked] Phone: Save on a queue of stations still makes an empty playlist (UpNextDrawer.kt:58 adds every path); the web saves them to Your stations. |
| L430 | 1b0 | Remix in Now Playing menu | NowPlaying.razor:704-705 RemixMenu | LivingSleeve.kt:1604 "Make a version" in .87 | DONE | Seen on both. |
| L431 | 1b1 | Web playlist/album/artist pages get option C | PageCBar.razor on 5 pages | FullPageUi.kt | DONE | Seen on web; phone had it. |
| L432 | 1b2 | Burger stays top-left; Back beside title; use width | TopBar.razor:11-15 burger then Back; MainLayout.razor | - | DONE | Web only ask. Seen: burger on every page, Back after it. Width gain from the note not checked. |
| L433 | 1b3 | One cover per song everywhere | JellyfinClient.cs; ArtKey in Album/Artist/Car | NasCover.kt/ArtKey in .87 | N/A | Moved to 1m2 (owner 15 Dec "Nah"). Not rechecked here. |
| L434 | 1b4 | Phone accents follow cover everywhere | - | AppRoot.kt:162-170 coverAccent, DesignI/Modern in .87 | DONE | Seen. |
| L435 | 1b5 | Hum to search then recognise songs | Recognise.razor, HumService.cs | RecogniseUi.kt hum; RecogniseListen.kt, RecogniseInBackground.kt, SettingsUi.kt:166 "Songs in other apps" in .87 | STALE NOTE | [re-checked] DONE in code on both, including songs playing in other phone apps (RecogniseInBackground.kt, in .87). Needs a real hum to prove. |
| L436 | 1b6 | Row label = codec; tick only offline | FormatTag.razor; no tick in TrackList | RowLabel.kt (tick only if offline), used PlayerUi.kt, in .87 | DONE | Seen on both. Note admits phone label unit-tested only. |
| L437 | 1b7 | Picker 2: 9 parts (account, downloads, devices, favs, edit playlist, songs, library, bottom row, more) | various | PlayerUi.kt:1607 no letter rows; others not read | CAN'T TELL | Nine sub-asks; only "no letter rows in Songs" read. Several parts are noted as guesses. Needs a page by page look. |
| L439 | 1b8 | Redo picker 3 with fresh shots | - | - | N/A | Picker only. |
| L440 | 1b9 | Phone label, web drop tick, + same style | FormatTag.razor | RowLabel.kt in .87 | CAN'T TELL | [re-checked] Label and tick DONE on both. The + : two styles still in PlayerUi.kt:701/705; look at a row on the emulator. |
| L441 | 1c0 | Icon buttons are rounded squares, circle only where it fits | PageCBar/page-c.css (not read) | FullPageUi.kt, OfflineUi.kt ROUND_CORNER in .87 | CAN'T TELL | Phone constant seen; web button shape not read; look. |
| L442 | 1c1 | Finished-pages mockup | - | - | N/A | Ended in 1j7. |
| L443 | 1c2 | Fade for album/playlist/artist/favourites, each different | PageCBar on 5 pages | FullPageUi.kt | N/A | Ended in 1j7 (built). |
| L444 | 1c3 | Export for new account | - | - | N/A | One-off, done. |
| L445 | 1d8 | Drag Now Playing back out of the chip | motion.js:150,216 pullStart/untuck | NowPlayingUi.kt:168-173, MiniDock.kt barShows(pulling) in .87 | CAN'T TELL | Code both; drag feel needs a real test. |
| L446 | 1d7 | New account must not stop for perms | - | - | N/A | One-off instruction. |
| L447 | 1d6 | X back on the bar | PlayerBar.razor:83 says no X | no X | STALE NOTE | [re-checked] The X was put back, then removed again when the owner asked (1f1). |
| L448 | 1d5 | Use all 5-hour limits tonight | - | - | N/A | One-off night decision. |
| L449 | 1d4 | Keep several cover colours | - | - | N/A | Decision, kept. |
| L450 | 1d1 | Top result = original not remix; album it first came out on | ResultSections.razor:248 OriginalAlbum, SearchLayout.cs | SearchLayout.kt:150 originalAlbum, SongTags.kt:96, WebCatalog.kt variant order, in .87 | DONE | (b) seen on both; (a) remix-last sort seen on phone, web SearchLayout.cs folds remixes. |
| L451 | 1d2 | Link search: linked song card, no URL text search | Search.razor isLink | PlayerUi.kt:1426-1427 isLink, LinkAnswers.kt in .87 | CAN'T TELL | Both skip text search for links; "what the service shows for the link" (album, related) not read; needs a real link. |
| L452 | 1d3 | Catalog rows get same options, better play button | ResultSections.razor | PlayerUi.kt | CAN'T TELL | Not read row by row. |
| L453 | 1d0 | Android Auto better + mini player | - | BrowseTree.kt, CarActions.kt, CarRadio.kt, PlaybackService.kt content-style in .87 | CAN'T TELL | Code seen. Looks were never run on the Desktop Head Unit (note says so). |
| L462 | 1c9 | Overnight go: rework Radio + Now Playing bar | Radio.razor, PlayerBar.razor | RadioUi.kt, MiniDock.kt | N/A | One-off night order; parts tracked in 1d6/1a4 etc. |
| L467 | 1c8 | Rule: do what the owner would do | - | - | N/A | Rule, passed. |
| L468 | 1c7 | Tonight-only: build page unasked | - | - | N/A | Expired. |
| L469 | 1c6 | Check everything per-account | - | - | N/A | One-off, done. |
| L470 | 1c5 | All accounts one squad | - | - | N/A | Docs task, done. |
| L471 | 1c4 | frank disk question | - | - | N/A | Question; auto-clean tracked in 1n3. |
| L472 | 1a2 | Make picker with 17+ options | - | - | N/A | Pickers made. |
| L474 | 1a1 | Overnight fast FLAC run | Upgrades.cs | - | N/A | One-off night run; count recorded. |
| L475 | 1a0 | Downloads take 10 s | server only | - | CAN'T TELL | Fix is server timing; needs a live timing test. |
| L476 | 0z | Phone pages feel full screen, consistent buttons | PageCBar | FullPageUi.kt | DONE | Done for playlist/album/artist (seen); "every page and menu" is the open standing rule. |
| L478 | NOW | slskd DNS fault | - | - | N/A | Closed 14 Dec (server). |
| L479 | - | Uncommitted work 12 Dec note | - | - | N/A | Status note, not an ask. |
| L480 | 0y | Recommendations per account; dad's data safe; skips in rush don't count | Recommender.cs RushMs | PlayerController.kt, SkipBurst.kt, HistorySync/ListenQueue in .87 | CAN'T TELL | Code both. "Dad's plays arrive" and wipe-proof data live on frank: check there. |
| L487 | 0x | Plain format label; 50/50 results; best top result; typed suggestions | MediaInfo.cs, DeskFormat.cs; Search.razor:82 suggestions; ResultSections sr-hero | QualityRule.kt, InfoPanel.kt; PlayerUi.kt:3314 completions in .87 | DONE | [re-checked] Label and typed suggestions seen on both. The 50/50 was replaced by the one-list order (SearchLayout on both); Top result ranking is SearchRank on both. |
| L492 | 0w | One Now Playing menu on web and phone, sliders button gone | NowPlaying.razor menu | LivingSleeve.kt More sheet | CAN'T TELL | Menus exist on both; same options/layout needs side by side. |
| L493 | 0v | No Downloads page for non-admins | TopBar.razor:73 admin-only | DownloadsUi.kt:77,237 admin gate in .87 | DONE | Seen on both. |
| L494 | 0u | Now Playing C layout with A buttons | NowPlaying.razor | NowPlayingFit.kt | CAN'T TELL | A layout: needs shots. |
| L495 | 0t | Home: three columns web, radio on Home, same recs, phone dial centre | Home.razor, OrbitPair.razor, Home.cs; Carry on card gone (Home.razor:58) | HomeTopUi.kt, HomeSnapshot.kt in .87 | CAN'T TELL | Both built; six sub-asks, layout needs a look. |
| L506 | 0s | Radio page + live radio via radio-browser | Radio.razor, Host.cs | RadioUi.kt, LiveRadio.kt:14-39 in .87 | DONE | Seen on both. |
| L508 | 0r | Song menu; library mark never changes ranking; same rows for non-library songs | SongMenu.razor | SongMenuGroups.kt, RowLabel.kt | DONE | Via later items; the phone dot-on-cover (option 6) replaced by the label in 1b6. |
| L513 | 0q | Web repeat-one line like phone | NowPlaying.razor OnRepeat (5 hits) | LivingSleeve.kt | DONE | Seen on both. |
| L514 | 0p | Bar and Now Playing one set of buttons, cover colours | PlayerBar.razor, NowPlaying.razor | MiniDock/LivingSleeve | CAN'T TELL | Needs a side by side look. |
| L515 | 0o | Top line = album; phone tab row; drop sliders button | NowPlaying.razor | NowPlayingUi.kt tabs | CAN'T TELL | Looks; not read line by line. |
| L516 | 0n | Standing: mockups as artifacts with motion + pick buttons | - | - | N/A | Standing rule. |
| L517 | 0m | Send mockups as pictures | - | - | N/A | Standing rule. |
| L518 | 0l | FLAC upgrade lanes unstuck + per-song cap | Upgrades.cs:277,317 SongCap | - | DONE | Server only; cap seen. |
| L519 | 0k | Phone Now Playing: clear tabs, easy way back | - | NowPlayingUi.kt, UpNextDrawer.kt | CAN'T TELL | Redesign; needs a look. Settled by 0o. |
| L520 | 0j | Jellyfin down | - | - | N/A | Fixed 12 Dec. |
| L522 | 1e | Fill the space on Now Playing buttons | NowPlaying.razor | NowPlayingFit.kt | CAN'T TELL | Fold and phone fill: a look. |
| L525 | 1f | Phone search tap plays at once | - | PlayerUi.kt | CAN'T TELL | Needs a timed test. |
| L526 | 1g | Phone search: Top result card + playlists | - | SearchLayout.kt Section TOP/ALBUMS/PLAYLISTS in .87 | DONE | Seen. |
| L527 | 1h | Identical versions one song | SearchLayout.cs folds versions; CatalogPreview.razor | SearchLayout.kt Section VERSIONS | DONE | Seen on both. |
| L528 | 1i | Hello took 10 s | server tap-timing log | - | CAN'T TELL | Server timing; needs a live test. |
| L529 | 1j | List everything different on phone and web, work it | docs/parity-gaps | - | PART | The note itself: 19 boxes left. |
| L530 | - | Overnight go-ahead 11 Dec | - | - | N/A | One-off, passed. |
| L531 | 1k | FLAC upgrades quick at night | Upgrades.cs | - | DONE | [re-checked] Seen on frank: the upgrade worker is running now. |
| L532 | 1l | Spec fix | - | - | N/A | Done, test note. |
| L535 | 1-1d | Phone beta b149.40; colours match; wide lyrics; FLAC faster | NowPlaying.razor | - | N/A | b149.40 released; items superseded by later ones. |
| L539 | 2 | Search page hierarchy | SearchLayout.cs, ResultSections.razor | SearchLayout.kt | PART | Note itself: phone cover pinning and "radio" kind left. |
| L545 | 3 | Link search shows only target | Search.razor | PlayerUi.kt:1427 | CAN'T TELL | Needs real links from each service. |
| L549 | 4 | Song menu on every row; rows alive | SongMenu.razor | SongMenuGroups.kt | CAN'T TELL | Menu exists on both; "cascading rows, playing row animated" needs a look. |
| L550 | 5 | Big motion redo | motion.js | Motion.kt, SharedCover.kt | CAN'T TELL | Looks; four sub-asks. |
| L556 | 6 | NP graphs and tabs | NowPlaying.razor | NowPlayingUi.kt | CAN'T TELL | Looks. |
| L562 | 7 | Own album cover not compilation | JellyfinClient.cs blurhash | JellyfinDirectClient.kt in .87 | DONE | [re-checked] Own-album rule on both: CoverVetting.cs/CoverFallback.cs, CoverLookup.kt/CoverVetting.kt. |
| L563 | 8 | Discover: lean to what the owner plays | Recommender | Recommend.kt | PART | Spread live; "lean shelves to plays" not done (note). |
| L566 | 9 | Rerun Whisper lyric timing | LyricsRetimeService.cs, ApiEndpoints:426 | - | DONE | Server only; seen. |
| L567 | 10 | Remix studio | RemixMenu.razor | LivingSleeve.kt:1604 | PART | Best bits needs a listen; preview loudness off. |
| L571 | 11 | Radio stations UI | Radio.razor | RadioUi.kt | DONE | Via 0s. |
| L572 | 12 | Albums and Playlists rows | ResultSections | SearchLayout.kt | DONE | Seen. |
| L573 | 13 | Downloads api hides source from non-admins | DownloadsApi LogRow (1 file) | - | DONE | Server only; LogRow exists. |
| L574 | 14 | Shuffle follows DJ rules | Core/Dj/ShuffleRules.cs | PlayerController.kt, FlacieWebClient.kt in .87 | DONE | Seen. |
| L575 | 15 | Leftovers: phone recognise, hum, tokens, walk scripts, Jam card on emulator, speed test | Recognise.razor | RecogniseUi.kt | PART | Recognise and hum built. Others not shown done. |
| L583 | 16 | Recheck speed specs | - | - | N/A | Done 12 Dec. |
| L584 | 17 | Logo | - | - | N/A | Dropped by owner. |
| L587 | - | web motion pass 1 | motion.js | - | N/A | History line, not re-checked. |
| L588 | - | remix menu (web) | RemixMenu.razor | - | DONE | Seen. |
| L589 | - | lossless album searches | - | - | N/A | Server history, not re-checked. |
| L590 | - | cold-tap race | - | - | N/A | History, not re-checked. |
| L591 | - | sync throttle | - | - | N/A | History, not re-checked. |
| L592 | - | DJ shuffle rules | ShuffleRules.cs | PlayerController.kt | DONE | Seen. |
| L593 | - | search as one catalog | SearchLayout.cs | SearchLayout.kt | DONE | Seen. |
| L594 | - | music links in search | Search.razor | PlayerUi.kt:1427 | DONE | Seen. |
| L595 | - | graphs page and text tabs | NowPlaying.razor | NowPlayingUi.kt | N/A | History, not re-checked. |
| L596 | - | lyrics fade | - | - | N/A | History, not re-checked. |
| L597 | - | cache keeps lyric timing | - | - | N/A | Server history, not re-checked. |
| L598 | - | Shazam downloads at once | Recognise.razor | RecogniseUi.kt | N/A | History, not re-checked. |
| L599 | - | no "Various Artists" artist | 6 web files mention it | 4 phone files | N/A | History, not re-checked. |
| L600 | - | mini player cover holds still | - | MiniDock.kt | N/A | History, not re-checked. |
| L601 | - | Home shelves spread out | Home.cs | Recommend.kt | N/A | History, not re-checked. |
| L602 | - | artist, profile, short links | SharedLink.razor | - | N/A | History, not re-checked. |
