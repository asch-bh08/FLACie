# Re-check part 2: queue items starting on lines 237-393 of docs/HANDOVER-RULES-AND-QUEUE.md

Live web = d5258e3a (HEAD has no web source changes since). Phone released = tag v1.0.0-b149.87 (HEAD has later, unreleased phone changes). Read-only, no ssh, no builds, nothing run: where a look or a feel is asked, code presence is not proof, so those say CAN'T TELL with the test.

## Counts (107 items)

- DONE: 72
- PART: 21
- CAN'T TELL: 9
- NEEDS OWNER: 3
- STALE NOTE: 2

## Gaps

- **1k3** PART: (b) left-cut and (c) not provable from code; CAN'T TELL: emulator shot of Home at 360 px and at 800 px width (look-android.mjs)
- **1k4** PART: (a) see 1l6; (b) and (c) CAN'T TELL: emulator shot of NP with a visualiser, compare bars to web
- **1l2** PART: order "Lyrics left, Up next far right" on the phone foot not verified; word tabs remain in LivingSleeve.kt:1225 panel. CAN'T TELL: which layouts use SleevePanel
- **1l3** PART: same open point as 1l2 (phone wide panel still draws word tabs)
- **1l6** PART: confirm Up next row shows on Lyrics/Visuals/Info pages on both (CAN'T TELL without a walk); phone SleevePanel word tabs LivingSleeve.kt:1225 remain
- **1n3** CAN'T TELL: needs ssh: `crontab -l; tail /var/log/flacie-daily-clean.log` on frank (queue says done 15 Dec)
- **1q3** PART: (c) cut-off album text unverified: CAN'T TELL: phone search "Luxury" at 360 px, read top-result album line
- **1q4** PART: measured; whole list (cold start, jams, radio, favourites sync...) not shown as all improved; need before/after numbers per action
- **1q1** NEEDS OWNER: idea parked, not to build yet
- **1p6** CAN'T TELL: positions near the button and fills at once needs a browser run (Favourites page, open Lovegame menu, screenshot at +0 ms and +200 ms)
- **1p7** STALE NOTE: says "waits for picks"; owner picked in 1x9 (17 Dec 13:54). PART: web built for picks 1A 2B 3A 4A 6B 7C, 5A/10A/11B subtler; moments 8, 9 need new ideas; phone not released
- **1p2** PART: built both; owner's 1r4 said the first was terrible, redone as Glowing cloud; real-music look CAN'T TELL
- **1o5** PART: bar removal DONE (phone); bottom bar colour CAN'T TELL: emulator shot of Album page vs tab bar
- **1o6** CAN'T TELL: compare playlist vs album page tint on the same cover on both platforms (shots)
- **1o0** PART: song rows plain; DownloadCoordinator "Finding" label stays on download tags: CAN'T TELL where shown
- **1o1** CAN'T TELL: shot of Pass Out menu (green strength) and playlists AA/2026 Play button on web+phone
- **1o2** PART: phone DONE; web tile height CAN'T TELL (screenshot of song menu)
- **1n9** CAN'T TELL: the greeting is DM Mono (DesignI.kt:107) but the owner asked for the serif of "Pick up where you left off"; check emulator Home
- **1n5** CAN'T TELL: 128 dp when loaded looks like a strip, not full-height fade; emulator shot of Home
- **1n6** PART: lag fix coded with a test; "20 kHz" likely real; CAN'T TELL: run on a known MP3 128 and watch the cutoff
- **1n7** CAN'T TELL: emulator shot of Lyrics page
- **1n8** PART: code draws ground under bars; CAN'T TELL on device: shot of NP with graph
- **1m4** CAN'T TELL: owner said test in the car; settle with a car-mode run (heavy emulator `dj-android.mjs` plus play latency timing)
- **1s1** NEEDS OWNER: queue says "nothing deleted", copies deleted per tidy note but unverifiable; CAN'T TELL: `du -sh /media/Movies/.libfix-backup` on frank
- **1r5** CAN'T TELL: owner's pick B+C; emulator shots of each graph needed to confirm fit
- **1r6** NEEDS OWNER: 2d2 says switch if not already; CAN'T TELL which image runs: `ssh frank docker inspect flacie-remix --format {{.Config.Image}}`
- **1r1** PART: Frequently played + DJ + plays-based autoplay done; taste import from other services NOT built (queue says 1y7 not built); car play-source not sent
- **1r2** PART: single-sentence chains and controls done on web; the owner's 2c4 multi-turn examples (liked + most-played playlist, "take this out and reshuffle", private live station) NOT done; phone unreleased
- **1q9** PART: (b) built; (a)/(c) fix not individually walked, CAN'T TELL: swap a song for FLAC and see if "favourites ready" still counts it
- **1q8** PART: Dependabot, llms, phone-all.sh done; history wipe not done (owner with them); "kiss dance" station reachability not found in code: CAN'T TELL: search "kiss dance" on phone, scroll to the station
- **1t0** PART: web (a) done; (b) pre-made line and (c) timing CAN'T TELL without a real ad break; phone spoken name not located (grep)
- **1s7** PART: built, tested only on made-up sound; CAN'T TELL: join a real station mid-song with lyrics open and compare to what is sung; Info song rows on radio unverified
- **1s6** STALE NOTE: tidy note says "rest of the list is not built"; all seven exist. DONE for existence, not run
- **1i8** PART: build done; "search bar at top on mobile like web" not located in code: CAN'T TELL: phone Search tab top
- **1i1** PART: cushion reverted DONE; radio drop-outs carried on by 1h4 (open elsewhere)

Note: many DONE rows are Q&A, decisions or mockup steps (no code); they are DONE on the strength of the queue's own record, which this pass could not check against chat.

## Table

| ID | Owner's asks, split | Web | Phone | Released/live? | Item verdict |
|---|---|---|---|---|---|
| 1k3 | (a) dial song name must not overlap bottom cover; (b) small line under each Random pick not cut at left; (c) looks bad overall; (d) new 3-part Home on the unfolded Fold | n/a (phone item) | (a) HomeTopUi.kt:118-121 (text pulled up only 10 dp, clears the cover); (b) sub text is HomeTop.kt:60 "Endless station"; no padding fix found; (c) subjective; (d) HomeTopUi.kt:98-117 (>=600 dp side-by-side) | b149.87 has all code | PART: (b) left-cut and (c) not provable from code; CAN'T TELL: emulator shot of Home at 360 px and at 800 px width (look-android.mjs) |
| 1k4 | (a) rework the NP top tab strip; (b) phone visualiser like the web's drifting glows; (c) colour drawn edge to edge behind status and gesture bars | NowPlaying.razor:201 (F icon switch, replaces words) | (a) became F (1l6); LivingSleeve.kt:1225 still has word tabs inside SleevePanel; (b) LivingSleeve.kt:168 palette glows, look unproven; (c) LivingSleeve.kt:224-226 solid ground under both bars | b149.87 | PART: (a) see 1l6; (b) and (c) CAN'T TELL: emulator shot of NP with a visualiser, compare bars to web |
| 1k8 | Likes web tabs (words+underline) but worries look is used nowhere else; phone lyrics need the web's gap under the tabs | n/a | n/a (ended in F, 1l6) | - | DONE: superseded by 1l6 (decision, no code of its own) |
| 1k9 | Question: gap in mockup C now at the bottom? | mockup only | mockup only | - | DONE: mockup fix, not app code |
| 1l0 | Fill the blank space in the mockup; add tab ideas from NP's own looks | mockup only | mockup only | - | DONE: mockup step, ended in F |
| 1l1 | Why both top tabs and bottom buttons? | n/a | n/a | - | DONE: answered, led to F |
| 1l2 | Top tabs go; foot buttons stay with no words, match web, Lyrics left, Up next far right; bring the Up next bar back on every NP page | NowPlaying.razor:201-204 (icon switch, order lyrics, viz, info, queue; hidden on phone) | LivingSleeve.kt:1123-1124 foot slots; UP NEXT row LivingSleeve.kt:1935-1950 | b149.87 | PART: order "Lyrics left, Up next far right" on the phone foot not verified; word tabs remain in LivingSleeve.kt:1225 panel. CAN'T TELL: which layouts use SleevePanel |
| 1l3 | Foot buttons unchanged; top tabs go; Up next line at top on every page | NowPlaying.razor:204 comment, CSS living-sleeve.css:1501 | LivingSleeve.kt:1935-1950 | b149.87 | PART: same open point as 1l2 (phone wide panel still draws word tabs) |
| 1l4 | Info keeps its own look | n/a | n/a | - | DONE: answer |
| 1l5 | Real clickable mockup of F | mockup | mockup | - | DONE: mockup (artifact link in queue) |
| 1l6 | Build F web+phone: no top tabs; UP NEXT row stays on the cover above foot buttons on every page; tapping opens Up next; web gets phone's foot buttons | NowPlaying.razor:201-204,414-434 (ls-dock foot); live since deploy np-f 15 Dec | LivingSleeve.kt:1123-1124, 1935-1950; b149.74 | web in d5258e3a; phone b149.87 | PART: confirm Up next row shows on Lyrics/Visuals/Info pages on both (CAN'T TELL without a walk); phone SleevePanel word tabs LivingSleeve.kt:1225 remain |
| 1n3 | Daily clean on frank: 1 old slskd partials, 2 docker leftovers (yes yes) | server chore | n/a | - | CAN'T TELL: needs ssh: `crontab -l; tail /var/log/flacie-daily-clean.log` on frank (queue says done 15 Dec) |
| 1o4 | Scan only added songs in Jellyfin instead of every download | FLACie.Server LibraryScansTests.cs exists; live per deploy scan-folders 15 Dec | n/a | web in d5258e3a | DONE: owner said "It's smooth" and closed it |
| 1o3 | Playback lagging while 21 songs download: find cause and fix | server scans fixed via 1o4 | phone download cap while playing not seen; owner: smooth | - | DONE: owner confirmed smooth (19:50) |
| 1o7 | Did I send a tiktok about ui? | n/a | n/a | - | DONE: answered |
| 1o9 | "Make a version" (remix) on phone shows for songs just downloaded | n/a | RemixUi.kt:23-26 itemOf falls back to library.findSong; available() requires web client | b149.82+ | DONE: code path walked (Pass Out resolves by title/artist); not run on a device |
| 1q5 | Keep repo public; fix SSRF + private files tracked | HelperHosts fix live 16 Dec deploy "security" | n/a | web live | DONE: queue-confirmed; history rewrite still open (1q8) |
| 1q3 | (a) tapped suggestion while it downloads goes straight in, never "no results"; (b) Listen: sure match opens NP carrying on, highlight+label on seek bar, unsure shows picks, none cancels; (c) top-result album name not cut off | (a) Search.razor WithComing (b2f12151, ancestor of live); (b) Recognise.razor:133, NowPlaying.razor:641-642; (c) not checked | (a) PlayerUi.kt:3087 onTheirWay; (b) LivingSleeve.kt:845 "Carried on from Listen", PlayerController.kt:1875; (c) not checked | web live; phone b149.87 | PART: (c) cut-off album text unverified: CAN'T TELL: phone search "Luxury" at 360 px, read top-result album line |
| 1q4 | Speed push on every listed action; lighter app, keep all features | docs/waves/measure-speed-web.md, measure-resources.md; no fix list per action found | measure-speed-phone.md | partly live | PART: measured; whole list (cold start, jams, radio, favourites sync...) not shown as all improved; need before/after numbers per action |
| 1q2 | llms file: setup guide an AI can follow | llms.txt at repo root; docker-compose.example.yml:19 requires JELLYFIN_URL; try-setup.sh | n/a | n/a | DONE: file exists and a clean follow was run (queue) |
| 1q1 | Idea: editions FLACie/Fin/Pod/Lite | n/a | n/a | - | NEEDS OWNER: idea parked, not to build yet |
| 1q0 | Explain phone/web, yt-dlp scripts, admins vs users, could the public set it up | n/a | n/a | - | DONE: answered; gaps became 1p5/1q2 |
| 1p9 | Watch a tiktok, take into consideration | n/a | n/a | - | DONE: answered; owner said keep our design |
| 1p8 | NP remembers the tab (Lyrics, Up next, Info, graph) except on phone-size screens (tablet/unfolded remember it) | NowPlaying.razor:822 + flacie.js:2311 (remembers only if width >= 600) | LivingSleeve.kt:204-214 prefs.npPage; NowPlayingPages.reopen(...smallest) | web live; phone b149.85+ | DONE: both, rule matches (small keeps old behaviour); not seen on a fold |
| 1p6 | Web song menu opens beside the button that opened it, smoothly, contents present from the start | design-k-motion.css:164-169 m-unfold; deploy menu-tab 16 Dec | n/a (web) | web in d5258e3a | CAN'T TELL: positions near the button and fills at once needs a browser run (Favourites page, open Lovegame menu, screenshot at +0 ms and +200 ms) |
| 1p7 | Really nice animations everywhere, not only menus and lists | motion.js, design-k-motion.css (picks 1x9 live 17 Dec cefdc772) | MotionPicks.kt; 1x9 phone waits for b149.88 | web live; phone not released | STALE NOTE: says "waits for picks"; owner picked in 1x9 (17 Dec 13:54). PART: web built for picks 1A 2B 3A 4A 6B 7C, 5A/10A/11B subtler; moments 8, 9 need new ideas; phone not released |
| 1p5 | Security review of FLACie; fix the findings | compose example refuses without JELLYFIN_URL; fixes live | n/a | - | DONE: review done and fixes shipped (queue); Dependabot at .github/dependabot.yml |
| 1p4 | Does FLACie do what the checklist video shows? | n/a | n/a | - | DONE: answered |
| 1p2 | New visualiser: particle waveform beside the others | flacie.js:804 drawDust, views list :878 | InfoPanel.kt:210 "dust" mode (Dust.kt later, not in tag) | web live; phone in b149.86 | PART: built both; owner's 1r4 said the first was terrible, redone as Glowing cloud; real-music look CAN'T TELL |
| 1p3 | Phone Info shows every row the web Info has, same order, no new web call, works offline | TrackInfoPanel.razor (reference) | InfoPanel.kt:312-337 rows Title...Lyrics + file rows Source/Came from/Codec/Size/Location; SongTags.kt, InfoLines | b149.87 | DONE: row list matches the web's rows; offline caching via SongTagsStore (not run offline) |
| 1p1 | Explain "Got all"; web Download button goes, phone keeps offline download inside the submenu | design-i-detail.css:92 (button gone from page row) | FullPageUi.kt:241, LivingSleeve.kt:1583 Save offline in More | web live; phone b149.87 | DONE: both |
| 1p0 | Web DJ too dumb: "play my favourites" failed | DjAsk.cs:55 favourites rule widened; DjAskTests | n/a | web live (dj-favs) | DONE: rule and test exist; real-DJ run on "my favourite" CAN'T TELL without the server |
| 1o8 | Downloads item in the profile menu shows small badge of running downloads, web + phone | TopBar.razor:74 dlNow badge | PlayerUi.kt:4205-4225 badge = downloadsNow | web live; phone b149.81 | DONE |
| 1o5 | Remove "Downloading N songs / See" bar; bottom tab bar takes the page colour scheme | n/a | PlayerUi.kt:460 comment, bar removed; tab tint not located | b149.81 | PART: bar removal DONE (phone); bottom bar colour CAN'T TELL: emulator shot of Album page vs tab bar |
| 1o6 | Playlist and album/artist pages colour themselves the same way | CSS colour rule (1o1 note) | SleeveModel.kt:26,71 one rule | web live; phone b149.87 | CAN'T TELL: compare playlist vs album page tint on the same cover on both platforms (shots) |
| 1o0 | Songs not in library look like any song: no "Finding" label | no "Finding" text in song rows (grep) | PlayerUi.kt:1728 comment; DownloadCoordinator.kt:19 still maps SEARCHING to "Finding" (used on Downloads page) | b149.82 | PART: song rows plain; DownloadCoordinator "Finding" label stays on download tags: CAN'T TELL where shown |
| 1o1 | Play button and menu colours consistent and strong (Pass Out green too faint) | one-rule colouring (queue note) | SleeveModel.kt:26,71 second colour only if >= half the main | web live; phone b149.87 | CAN'T TELL: shot of Pass Out menu (green strength) and playlists AA/2026 Play button on web+phone |
| 1o2 | Four song-menu tiles equal height | menu css (not located) | LivingSleeve.kt:1670 IntrinsicSize.Max row | phone b149.81; web live 20:13 | PART: phone DONE; web tile height CAN'T TELL (screenshot of song menu) |
| 1n9 | Phone Home greeting in the serif font/size of "Pick up where you left off" | n/a | DesignI.kt:221-223 greeting; look not verified | b149.79 | CAN'T TELL: the greeting is DM Mono (DesignI.kt:107) but the owner asked for the serif of "Pick up where you left off"; check emulator Home |
| 1n4 | Phone greeting back to original font | - | - | - | DONE: superseded by 1n9 |
| 1n5 | Phone Home art runs down the page and fades like web | n/a | PlayerUi.kt:1306-1319 HomeHero (128 dp when loaded; hero.height otherwise) | b149.79 | CAN'T TELL: 128 dp when loaded looks like a strip, not full-height fade; emulator shot of Home |
| 1n6 | Phone Spectrum not stuck at 20 kHz and not 1 fps | n/a | LiveAudio.kt:22,38 SmoothHead MAX_LEAD 8192; test oneBigBurst | b149.79 | PART: lag fix coded with a test; "20 kHz" likely real; CAN'T TELL: run on a known MP3 128 and watch the cutoff |
| 1n7 | Phone lyrics use all space and fade top and bottom | n/a | LivingSleeve.kt (fade gradient, not individually located) | b149.79 | CAN'T TELL: emulator shot of Lyrics page |
| 1n8 | No hard colour band behind status/gesture bars with visualiser | n/a | LivingSleeve.kt:224-226 solid ground under both bars | b149.79 | PART: code draws ground under bars; CAN'T TELL on device: shot of NP with graph |
| 1n2 | Phone toast text "Offline downloads aren't set up on this device yet" | n/a | PlayerUi.kt:4305 | b149.79 | DONE |
| 1n1 | What does the daily clean remove? | n/a | n/a | - | DONE: answered |
| 1n0 | Dad's plays reach the server again | server data | - | - | DONE: queue-confirmed 33 plays 15 Dec; owner "idk" accepted |
| 1m9 | Fact: only 2 users + tester | - | - | - | DONE: fact logged |
| 1m8 | Explain three account records | - | - | - | DONE: answered |
| 1m6 | Any listen on Sunday 13 Dec from dad? | - | - | - | DONE: answered (none) |
| 1m7 | Is "add song on air" on phone live radio and does it work on every station? | n/a | phone has it (answer); station must name the song | - | DONE: answered; "every station" depends on station metadata |
| 1m5 | Recount dad's listens | - | - | - | DONE: answered 249 |
| 1m4 | Car: any play press slow, cuts off, not instant; DJ mishears and plays wrong songs | n/a | WeakSignal.kt, OfflineAsk.kt:85-117 weak-mode fix b149.76; DJ online recogniser b149.77 | b149.77+ | CAN'T TELL: owner said test in the car; settle with a car-mode run (heavy emulator `dj-android.mjs` plus play latency timing) |
| 1m2 | (a) many songs show no cover on phone; (b) "Weak signal" on good WiFi | n/a | Library.kt:1258-1259 "ex" keys now asked of web; weak signal fix b149.76 | b149.77 | DONE: both causes fixed in code; covers on a real library CAN'T TELL (count songs with blank cover after sync) |
| 1s1 | Delete duplicate song copies (WMA ~135 GB / .libfix-backup) | server files | - | - | NEEDS OWNER: queue says "nothing deleted", copies deleted per tidy note but unverifiable; CAN'T TELL: `du -sh /media/Movies/.libfix-backup` on frank |
| 1s0 | Info: three accounts' resets | TEAM.md | - | - | DONE |
| 1r9 | How full is Movies? | - | - | - | DONE: answered |
| 1r4 | Redo Dust visualiser like owner's TikTok one | flacie.js drawDust (Glowing cloud, f8625248) | InfoPanel.kt:210 dust; Dust.kt | web live; phone b149.86 | DONE: owner picked A; web+phone built; look on real music not seen |
| 1r5 | Phone graphs fit better, look better, match web | n/a | InfoPanel.kt graph modes (picker B+C) | b149.86 | CAN'T TELL: owner's pick B+C; emulator shots of each graph needed to confirm fit |
| 1r6 | Make a version (remix) much faster | ipodsync/tools/remix/remix.py:406 preview_part etc. | server only | NOT swapped on frank | NEEDS OWNER: 2d2 says switch if not already; CAN'T TELL which image runs: `ssh frank docker inspect flacie-remix --format {{.Config.Image}}` |
| 1r7 | One hub page for all Claude accounts: workers, tasks, queue, owner's check list with examples | ipodsync/src/FLACie.Server/wwwroot/hub.html | n/a | web live (hub deployed) | DONE: file exists; content not walked |
| 1r8 | Usage estimate | - | - | - | DONE: answered |
| 1r0 | Richer search results, not just songs list | SearchLayout.cs, Search.razor:45-46 Top result and sections | SearchLayout.kt:7-27 | web live; phone b149.84 | DONE: both have Top result then Artists/Albums/Playlists/Songs; stations/lyrics sections see 1q8 |
| 1r1 | Recommendations overhaul; import taste from other services (soft, fading); Frequently played from it + history; Frequently played works with DJ | Home.cs:168 Frequently played, Radio.razor:66 | Recommend.kt:174-177, PlayCounts.kt | web live; phone b149.87 | PART: Frequently played + DJ + plays-based autoplay done; taste import from other services NOT built (queue says 1y7 not built); car play-source not sent |
| 1r2 | DJ understands complicated multi-step requests chaining every feature, with lasting context across turns (the 2c4 examples) | DjChain/DjAsk (c2bd8563, 195d81f9 live); DjContext.cs; no test for 2c4 examples | phone coded for b149.88 | web live; phone not released | PART: single-sentence chains and controls done on web; the owner's 2c4 multi-turn examples (liked + most-played playlist, "take this out and reshuffle", private live station) NOT done; phone unreleased |
| 1r3 | Is GTA 6 station the real one? | - | - | - | DONE: answered |
| 1q9 | (a) why favourites ready offline dropped; (b) download quality from ultra space saver to original; (c) saved copy keeps its quality | n/a | OfflineQuality.kt:4-9 (ULTRA 32 kbps up); a/c lead in OfflineManager favouritesReady | b149.85+ | PART: (b) built; (a)/(c) fix not individually walked, CAN'T TELL: swap a song for FLAC and see if "favourites ready" still counts it |
| 1q8 | Owner answers: phone test checklist; keep test plays out of recs; kiss-dance station unreachable below endless songs; llms; wipe history; Dependabot on | phone-all.sh exists; .github/dependabot.yml | - | - | PART: Dependabot, llms, phone-all.sh done; history wipe not done (owner with them); "kiss dance" station reachability not found in code: CAN'T TELL: search "kiss dance" on phone, scroll to the station |
| 1q7 | List what only the owner can do | hub.html | - | - | DONE: answered |
| 1s9 | Quicker/cheaper way? | - | - | - | DONE: answered with picks |
| 1s8 | ETU for whole list | - | - | - | DONE: answered |
| 1t1 | Stop at 98% and log as you go | - | - | - | DONE: over |
| 1t0 | Radio ad break: short spoken station name; line ready before break so it plays first; cover song starts at the break's start | LiveRadio.SpokenName used NowPlaying.razor:65,74, Home.razor:494; live ab034c04 | AdBreak.kt (phone); spoken name not located | web live; phone b149.84 | PART: web (a) done; (b) pre-made line and (c) timing CAN'T TELL without a real ad break; phone spoken name not located (grep) |
| 1s7 | Radio lyrics in time on every station; Info shows the song's info plus station | LyricsSync.cs, NowPlaying.razor:929 (server aligns by sound) | phone b149.87 (in-code lead not located) | web live | PART: built, tested only on made-up sound; CAN'T TELL: join a real station mid-song with lyrics open and compare to what is sung; Info song rows on radio unverified |
| 1s6 | Scripts: pickup, log-ask, check, shots, server-health, watch-downloads-copies; hub reads them | C:/FLACie-handoff/pickup.sh log-ask.py check.sh shots.sh server-health.sh watch-downloads-copies.sh; hub.html | - | - | STALE NOTE: tidy note says "rest of the list is not built"; all seven exist. DONE for existence, not run |
| 1s5 | One command deploy and release scripts | ship-web.sh, ship-beta.ps1 and logs b83-b87 | - | - | DONE: both in use |
| 1s4 | ETU | - | - | - | DONE: answered |
| 1s3 | How to optimise usage | - | - | - | DONE: answered |
| 1s2 | Is dad's playing working? | - | - | - | DONE: answered |
| 1q6 | Check dad's plays | - | - | - | DONE: answered |
| 1m3 | Dad's plays | - | - | - | DONE: as 1n0 |
| 1m0 | Can't you test live radio yourself? | - | - | - | DONE: carried on by 1h4 (not this range) |
| 1m1 | Search playing takes 3 mins and cuts off | - | - | - | DONE: carried on by 1m4 |
| 1l9 | Go through the whole parity list; FLAC upgrade progress | docs/parity-gaps list | - | - | DONE: same list as 1j (not in my range) |
| 1l8 | What is done? Don't guess | - | - | - | DONE: answered |
| 1l7 | Do everything on queue; report FLAC upgrade | - | - | - | DONE: answered; the "everything" is the queue itself |
| 1k5 | Bar comes out of the chip under the finger, not snapping down one side | motion.js:281-312 chip drag back to bar; cb85cefe ancestor of live | 7b627c05 (MiniDock.kt, PlayerUi.kt) in b149.74 | web live; phone b149.74 | DONE: code present both; feel CAN'T TELL without screen recording |
| 1k6 | Phone: playing song in the dial's middle, drop the Playing-now card and big title | n/a | HomeTopUi.kt:81-83 centre = HomeTop.Middle.Now; :89 picked cleared on song change | b149.74 | DONE: code present |
| 1k7 | List what is left and check for silent changes; keep Show more on Home Up next | - | - | - | DONE: answered; revert noted |
| 1k0 | Player bar buttons look smaller | - | - | - | DONE: no change found, browser zoom |
| 1j7 | Build tidy page buttons like the mockup: one row Play/Shuffle/Radio/Offline/More with words, cover colour | album/playlist pages (cb85cefe live) | FullPageUi.kt:241 row; b149.74 | web live; phone b149.74 | DONE: queue-confirmed; page look CAN'T TELL without shots |
| 1j6 | Mockup shows new pages | mockup | - | - | DONE: ended in 1j7 |
| 1j5 | Keep making mockups, use More menu from an earlier mockup | mockup | - | - | DONE: ended in 1j7 |
| 1j4 | Keep app's More menu look, real icons | mockup | - | - | DONE: ended in 1j7 |
| 1j3 | Full proper mockup | mockup | - | - | DONE: ended in 1j7 |
| 1j2 | Redone mockup: one row of buttons | mockup | - | - | DONE: ended in 1j7 |
| 1j1 | Concepts looked bad | mockup | - | - | DONE: ended in 1j7 |
| 1j0 | New ways to start a page (gestures, dial) | mockup | - | - | DONE: ended in 1j7 |
| 1i9 | More button-row options | mockup | - | - | DONE: ended in 1j7 |
| 1i8 | Build the finished-pages mockup; first better button rows; search bar at top on mobile | built cb85cefe | b149.74 | - | PART: build done; "search bar at top on mobile like web" not located in code: CAN'T TELL: phone Search tab top |
| 1i7 | Sort button icon and label | mockup | - | - | DONE |
| 1i6 | Real shots of all four pages in mockup | mockup | - | - | DONE |
| 1i5 | Real screenshots in the mockup | mockup | - | - | DONE |
| 1i4 | Use app's real icons in mockup | mockup | - | - | DONE |
| 1i3 | Rebuild mockup of current pages plus proposals | mockup | - | - | DONE: ended in 1j7 |
| 1i2 | Republish mockup under this account | artifact link | - | - | DONE |
| 1i1 | Revert phone 5 s cushion; find why radio drops; send links; explain slskd | cushion reverted 6fe15bdd | - | - | PART: cushion reverted DONE; radio drop-outs carried on by 1h4 (open elsewhere) |
