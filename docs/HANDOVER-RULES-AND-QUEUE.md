# FLACie handover: the owner's rules and everything queued (11 Dec 2026, 13:30)

Read this first in every session, on either account. It is the one list. The detailed notes are in docs/HANDOFF-2026-12-11.md and docs/waves/TEAM.md.

## Rule 0: never forget an ask
- Every ask the owner makes goes into the "Queue" below **the moment it is said**, in the owner's own words, with the date and time. That includes asks made while you were busy with something else.
- Nothing leaves the queue unless it is done (with its commit and whether it's live) or the owner drops it.
- When a list is triaged, every item NOT being done is named to the owner with the reason. Never skip one quietly. Never say something "was never on the list" without checking this file and the handoffs first.
- At the end of every turn of work, update this file. Before stopping (usage, handoff), update it, commit and push.

## The owner's rules
**Working**
- Plain, short replies; the owner types fast, so read intent generously. Give ETAs.
- Ship finished pieces as they land; don't batch.
- No questions while the owner is AFK: start the next thing yourself.
- Usage:
  - watch the 5-hour and weekly limits;
  - hand off before running out (the weekly cap is what the owner last said, 95% this week);
  - keep-awake on before unattended waits.
- Agents:
  - at most 2-3 at once;
  - Sonnet for clear jobs, Opus for design;
  - **never Haiku**.
- TDD: a failing test first, then the fix.
- Check visual work by screenshot before calling it done. Screenshots come from the flacie-shots preview server, not queued Playwright runs.
- Kill only processes you started. Don't use `pkill -f` patterns that match your own shell.

**Look and design**
- **No silent redesigns:**
  - never change how an existing control looks or where it sits unless the owner asked for that exact change;
  - a mockup first, then build the pick;
  - when undoing, revert to the real old code;
  - name every visual change in the report.
- **One app:** every feature and look change lands on web AND phone together, the same way.
- **No "…" truncation, ever:** scroll it, shrink it a little, wrap it, or drop the text whole. Check 320 and 360 px widths.
- **Motion: much more:** big, obvious, smooth transitions. Subtle is rejected.
  - Things open from what was tapped.
  - Covers fly between pages.
  - 400-700 ms springs at 60 fps (transform and opacity only).
  - Show a moving mockup first.
- The web DJ panel is the model for menus and settings pages.
- Design tokens live in design/tokens.json and design/icons.json (`node design/gen.mjs`); change a look there, never in one app.
- Performance:
  - no blur or drop-shadow on moving things;
  - no endless CSS animations;
  - pause anything hidden.

**Search and music**
- One catalog: every song is just a song. No "Jellyfin", "SoundCloud" or "Download" labels splitting results, and nothing loading-looking. "Like Spotify" means how Spotify *treats* results (one list), not its layout.
- Results never change after they appear (accent, cover, order).
- Lossless goal: 80%+ FLAC.
  - Hi-Res is a bonus.
  - Search by whole album.
  - Spectral check against fakes.
  - Move old files aside, never delete them.
- "Radio stations" = Spotify-style themed endless playlists (GTA 6, films, genres, artists). PLUS (owner, 12 Dec ~21:30) real live radio from radio-browser.info, near you first, with filters (queue 0s).
- Recommended songs: fetch them on their own (with a setting, a cap and disk-room checks).

**Releases and the server**
- Phone pre-release betas are pre-approved once tests and the emulator smoke pass.
  - Use the full SHA for --target.
  - **Never offer or release b150.** It is the finished full release, and only the owner calls it.
- Web deploys are approved ("as many times as you want"):
  - only from a commit (git archive), with a rollback tag;
  - tell the owner to reload afterwards.
- Persistent server config changes on frank need an OK. Don't download things without permission.
- Free space on C: and frank when needed: the owner said yes on 11 Dec.

**Safety**
- Never enter or print passwords or tokens.
- Tests and tool files never name the owner's servers or reach the real Jellyfin or frank.
- No personal data in external requests.
- Don't commit secrets or `docs/private` screenshots.
- `git add` named files only.
- Never invent owner quotes.

## Queue (owner's order; ✔ = done, with where)
- [ ] **1a3 OVERNIGHT GO (owner, 13 Dec ~00:15, AFK overnight)**: "can you fill it out based on what u think and then acaully do the changes then keep this one filled oput and then a new one and then ill decied and see whats left , one thing the home button on web is better , ill be afk overnight polease dont stop dont ask questions watch lmits watch usage dont burn it , set a watchdog so you dont hit a limit then stop , relase a beta and push to web as many times as needed test it all and dont stop at a point where soemthigns left or its"good stoppiung point" i want it all done tested live working ready, including radios and real radio stations and keep an eye on soulseek and for the radios pull them from spotfy if u can and some make self or pull and yeah , dont stop handoff at 90% weekly and dont stop unless all done evberything and dont forget things either". So, in order:
  - 13 Dec ~14:06, owner, phone Home shot (rows: tick on cover + "Offline" tag + "Jellyfin" chip, titles cut "Can't Hold U", "eather S"): "And the offline hear is messed up think of a better way , and it's hard to press the profile button in the top right" -> one quiet on-phone sign (the cover tick), no "Offline" word or source chip squeezing the title; profile button bigger to press.
  - 13 Dec ~14:05, owner, phone shot of Up next (second row blank and tall, "Offline" + up/down/x/more squeezing it; tabs Cover/Up next/Lyrics/Visuals/Info at the top): "Bugg, And also make the up next lyrics info etc at the top better and fit the style better like webs" -> fix the squeezed row; phone NP tab row restyled like the web's.
  - 13 Dec ~13:20, owner: "Can you realse the beta with the big radio tiles and can you do like radio for west Midlands etc based on location" -> b149.61 released (big tiles); live radio by region: stations of your region (e.g. West Midlands) first / its own section, web + phone.
  - 13 Dec ~12:05, owner, shots (Radio page, live bar with shuffle/repeat gone and "LIVE · on air now" in place of the seek bar): "dont chaneg the nowpalyiong bar jsut chnage the conetnes , and the nalso i menat like big card for popialr statiosn and real popualt ones idk what them are , samd for in nowplying uop next maek it say radiao stations and look like its madee for them not jsut have the stations in up next songs" -> bar keeps every control and the seek row (contents only: LIVE text, full bar); Popular stations as big cards (most listened, by the directory's votes/clicks, near you); NP Up next on live = a "Radio stations" panel made for stations (logos, country, genre, on-air), web + phone.
  - 13 Dec ~11:35, owner, shot of the web player bar on KISS DANCE UK (station name as title, blank cover, 0:00 seek bar, shuffle/repeat): "and redo this for live radio" -> bar: LIVE badge, song on air + cover, station, no seek bar/timer, no shuffle/repeat.
  - 13 Dec ~11:30, owner, shots (live Up next: only Kiss Dance Radio, plus an Autoplay "similar songs" switch; Radio page tiles: Workout with no art, "various Radio"): "and in up next have other radio stations because theres nothing up next , and make the radio stations have recoommend and then a list beasuse thers like 100s but only 10-20 popular ones" -> live Up next = more stations (the list + the popular ones near you, no song autoplay); Radio page: Recommended (10-20 most popular) then the full list. Also seen: no "various" seed.
  - 13 Dec ~11:25, owner, shot of live NP on KISS DANCE UK (title "Silva Bumpa", artist "On 2Nite", a made-up text cover, empty Lyrics, 0:00 / 0:00): "why no real cover or lytrics?" -> stream sends Title - Artist: resolve the order against the catalog, real catalog cover, lyrics of the on-air song, no 0:00 timer for live.
  - 13 Dec ~11:28, owner: "and the radio stermas keeps jsut cutting out , aswell as can we make it like a radio on the live ones so can change station have saved ones and its like always on and wouldnt be diffewretn timings between devies , aswell as make the nowpaliyng very clear that its live radio not a song" -> L1 streams must not cut out; L2 live radio player: change station (next/prev = stations), saved stations, always live (rejoin at live edge, same moment on every device: no seeking/pause-resume behind); L3 Now Playing unmistakably LIVE RADIO (badge, station, song on air), web + phone.
  - 13 Dec ~11:25, owner, shots: the station list says "AAC 127 kbps" but Now Playing Info on live radio says "Quality unknown", "? kHz", artist "Live radio · Mexico", and File "Downloaded by FLACie... streaming from new download": "unknoiwn quality yet?" -> live radio Info shows the station's codec/bitrate, the right country, and a live-radio File section.
  - 13 Dec ~11:20, owner (after the live radio report): "and why rts but make it incoperate with the cover art and songs title and lyurcizx then" -> read as: live radio shows the song on air (from the stream's StreamTitle) with its cover art, title and lyrics, web + phone.
  - 13 Dec ~11:15, owner, shot of live radio (United Kingdom chosen, "kiss dance" typed: a US Kiss Dance Radio and a Mexico-listed KISS DANCE UK; toast "Kiss Dance Radio wouldn't play, so it was skipped"): "unieted kniomdopm and mexico results and it couodnt ev en play them and im looking for kiss dance uk" -> the UK station must be found (name search ignores country/fuzzy), stations must play.
  - 13 Dec ~11:05, owner: "every song lsit should have these options uiless tight on space or specially it wouodnt need them l" -> every song list everywhere uses the full song row (heart, +, format label, ⋯), web + phone (with G2).
  - 13 Dec ~11:00, owner, shot of a station's song list (rows with an "IN YOUR LIBRARY" pill, some covers blank): "and some covers arent laoding probably the disk, aswell as why is there a \"in your liabry\" wevee never seen that beforew make it like seach mahve options haeat and songs label etc etc , and why did it have to \"make the radio statrion\"? they should be instnat same for any others and palylsits created , and are they real spotfiy ones like gtavi ? and why are the covers just solid colours make them real ccovers or like a coimopplation cover or some lgog that inst a soolid collour" -> R1 station rows = the search song rows (heart, +, format label, ⋯), no "In your library" pill; R2 stations + made playlists open instantly (made ahead, kept); R3 answer: Spotify or not; R4 station covers = real art (2x2 of its songs' covers), never a flat colour. Web + phone.
  - 13 Dec ~10:58, owner, shot of search with "Only songs I have" ticked and every row IN YOUR LIBRARY: "why only sogns i  have? liek search and anyother recommendation it should never be ingfulcneced by sogns locally"
  - 13 Dec ~10:55, owner: "no like thg whoel web is laggign" (after a shot of Home -> Settings loading). Found: frank's disk stalled (IO pressure 92%, rq_qos throttling), from 10:45.
  - 13 Dec ~10:55, owner, shot of web Home (two dials, Playing now Fancy) going to Settings, browser still loading: "lagging" -> measure + fix (after web deploy m59-1050).
  - 13 Dec ~10:45, owner: "so whats left and dotn fgortegt thigns and loom up see if we missed anythitng" -> full sweep of queue + plan + team log, list sent.
  - 13 Dec ~10:08, owner, motion picks: "1b 2b 3b 4a" = NP grows from the bar tapped + page behind sinks back and blurs; covers fly into the album page + its rows rise in one after another; menus unfold from their button + items slide in one after another; lists: quick rise (40 ms stagger, 14 px). Picker 2 (empty, fresh shots) published: https://claude.ai/artifact/E78CWew9eevKv5x2UntkXD
  - 13 Dec ~10:05, owner: "Don't do now playing tabs on top ATM I've picked the motion" -> G3 tabs-on-top ON HOLD; motion picks made in the mockup (values not visible to Claude: ask)
  - 13 Dec ~09:45, owner: "Can't you do it more efficiently build build build then test and deploy not build test test delput build test test etc" -> batch: build many, then one test round, one beta + one deploy
  - 13 Dec ~09:25, owner: "Keep going then and and an eta for it all." (after the motion redo and items 4-15 were found missing from the plan; now plan section G)
  - 13 Dec ~09:15, owner, asked whether the phone playlist page should lose its card like the web at phone width: "Yes"
  - 13 Dec 07:55 status: see docs/HANDOFF-2026-12-13.md (b149.57 out; D1 web/D8/D9 in git; left B3, D8 rest, E1, E2, E5, F1, b149.58)
  1. Fill the picker (https://claude.ai/artifact/1DYVWcsHwCRA5LmgCsQATH, slug 01c05525-9f9b-4526-987e-cda6f1a70190, db collections picks/<screen> and buttons/<id>) with MY picks + notes (mark them "Claude's pick"). The web's Home button is better (owner).
  2. Build those changes on web AND phone, tested (vibe test, no "…", TDD).
  3. Keep that picker as filled; make a NEW picker from fresh shots after the changes for the owner to decide what's left.
  4. Radio: themed stations on Home (approved design) + real live radio (radio-browser.info, near you by device country, filters). Stations pulled from Spotify if possible (needs an API key: check what exists), else built ourselves / pulled from public sources.
  5. Keep an eye on Soulseek (pacing deployed 670abc72; watchdog on frank).
  6. Betas + web deploys as often as needed; all tested, live, working. Don't stop at a "good stopping point". Hand off at 90% weekly. Watch the 5-hour limit: wait for its reset, don't stop.
  Plus everything else open in this queue (0r-0z, 1a0-1a2) — don't forget things.
- [ ] **1a2 NOW** (owner, 12 Dec ~23:05, after the 17-page side-by-side): "make me a picker and more than 17 options in full size web and phone size comapsed to mioble and then a picker with text describe as well as option push web realse to new verions aswell so can get up to date ones and a list of whats differnt fro mwhat ui think". So: a picker page with MORE than 17 screens, each shown as web full size (PC) + web phone size + the phone app; per screen a choice (which way to go) and a text box to describe; deploy the newest web first so the shots are current; and my own list of what differs per screen.
  More (owner, 12 Dec ~23:15): "mroe than 23 and each idndiul button (obs not dupes) and eahc menu each popup each options !" So the picker covers EVERY unique button, every menu, every pop-up and every option (settings options too), each web vs phone, not just whole screens.
- [x] **1a1 TONIGHT** (COUNT 13 Dec 16:45: library 13,452 songs, 10,975 FLAC = 82% (goal 80%+ met); waiting list 2,250 (1,246 mp3, 674 m4a, 272 wma, 58 FLAC wanting Hi-Res); 1,091 "no lossless copy on Soulseek yet"; 46 found but failed to swap in (24 tags, 15 move aside, 7 read back)) (owner, 12 Dec ~23:59, after "couldnt it be like 8 houts?" and the risks list): "yes start it tonight make sure no accoutn bans or crashes". Overnight fast FLAC run: album searches, several at once, no caps at night, backs off at the first Soulseek refusal (no account bans), frank must not crash (watch memory/CPU). Morning count: swapped / not findable.
- [x] **1a0 URGENT** (FIXED 13 Dec 04:05, 063a3efd, deployed: taps went out ~48 s late behind the sweep's searches; now taps go first) (owner, 12 Dec ~23:55): "yo bro why it takes like 10s to downladio a file and thats at request user level speed not autmated". A download the owner asks for (not the background upgrades) takes ~10 s. Find where the time goes and cut it.
- [ ] **0z** (MOCKUP UP 13 Dec 16:55 https://claude.ai/artifact/HkvYienztCgjeroDR2u1KL, waits for the A/B/C pick) (owner, 12 Dec ~23:40): "and make the palytist scrteen on mobile like in it betetr and any oage or menu liek that because websmostly feel okay and then i go to mobile and its like shit frnaklyu , make the page feel liek full screen on web it doesnt matter as much becuase we haev the space and size , buit on ,mobiel half the page its broders boxes themes yk abd nmaek the buttons betetr and less misproptetatiate and maek them constisnet and real button dimenerosn not obsucr long ones or soemt". So: PHONE pages and menus (playlist first, then album, artist, mixes, every page/menu like it) feel full-screen: drop the borders/boxes/frames that eat half the page; buttons consistent, real proportions (no odd long pills), one set of sizes. Mockup on the canvas first (no silent redesigns), then build.
  And (owner, 12 Dec ~23:45): "yes fix soulseek and make sure it doesnt break so we dont get horus of no downlaoeds , and for each oage u redo and menu make sure liek the arist page and radio page and every new page or menu or popuo goes through the smae "vibe" test obs not ful lscrteen if its nto a full page and make sure it feels the smae as web but optimzxed for phoen and the vsia versa". RULE from now: every page, menu and pop-up redone or new (artist, radio, all of them) passes the same "vibe" test: full pages full-screen on the phone (pop-ups/menus stay pop-ups), the same feel as the web but made for the phone, and the other way round. Soulseek: fix now and make the watchdog catch this kind of failure fast so downloads never stop for hours.
- [ ] **NOW (12 Dec 22:12 UTC)**: slskd on frank cannot resolve ANY name (getent google.com fails inside it, rc=2) though fresh containers and the host resolve fine; restart did not help; FLAC upgrades failing with HTTP 502 since ~20:10 UTC (392 "Upgrade pass failed" lines = nearly all of frank's 24 h errors; the rest: 2 SoundCloud DRM, 1 DJ pronunciation note). Next: compare a fresh debian container's getent; check slskd's compose (dns, network), docker's embedded DNS; fix without persistent config changes unless the owner OKs.
- Uncommitted work (12 Dec 23:40): MixedResults tie turns (web .cs + phone .kt + both tests; web suite passed bar a timing flake), phone tab underline drawn on the tab + tab semantics (LivingSleeve.kt), web On-repeat line in the PC bar (NowPlaying.razor OnRepeat fragment, living-sleeve.css, 1x spec: PC test now signs in itself, NOT yet rerun).
- [ ] **0y URGENT** (13 Dec 13:30 status: one server brain per account, phone shows the server's Home; rush skips + skipped favourites ignored (Recommender.RushMs); ListenLog daily backups; phone sign-out keeps unsent listens; frank log clean. LEFT: dad's account end to end, G4 leaning) (owner, 12 Dec ~23:25, on learning web and phone build Quick picks apart): "wtf WHY it should sunc to account ?????!!!!!!!!!!!!!!!!!!!!!!!!!!!" and "i mena like jsut the algorthim code like is it working ?". So: recommendations (Quick picks, mixes, Autoplay taste) come from ONE place per account, the same on web and phone; the phone's history must reach the account. Do this before Home. Report whether the algorithm code works (tests + live check).
  More (owner, 12 Dec ~23:30): "thyats stupid beciuase i cant paly music offlien omly downaldoed msuci which i chose to downaldo so id cleay like it but do it how spotify a good alhgorthim would" / "pelae dp" (go through the ~700 error lines in frank's 24 h log) / "and can we make really good imrovoments for the alogthim like good oens < and make sure dads is working and the data are procetd and woueldn never get wiped as part of clean up or singout" / "and also make skipping favs in a palylsit or in ruhs not affect the alrogthim like beuase if im trying to find a song and skippign like 5 a s then it would look bad for those songs i skipped yk". So:
  - server-side recommendations like Spotify's (no separate phone algorithm; offline = the downloaded songs, already liked);
  - triage and fix the error lines on frank;
  - real algorithm improvements (list them, test them);
  - the owner's dad's account works (check it end to end), and every account's listening data is protected: never wiped by clean-up jobs or by signing out (back it up, test sign-out keeps it);
  - skips that are browsing don't count: skipping a favourite, or skipping in a rush (several skips seconds apart, hunting for a song), never marks those songs down.
- [x] **0x** (13 Dec: b 29e60cb4/36f33deb, c 8ad2d49b, d 9a782542 done overnight; a: phone chips now plain names, 13 Dec batch) (owner, 12 Dec ~23:15, shots: the bar chip "PCM_S16LE 16-BIT / 44.1 KHZ"; web search "you got the love" with Top result = Rockin Moroccin's "You Got the Love" (WAV, in your library), then Albums, songs far below; web song rows; Spotify's phone search with typed suggestions (owner, 23:20: "that wqas psotify")): "also wtrf is thast labe and what happend to50 50 rteuslts on web ? and is that really the top resutl? adn why have to scrol lso fgar down jsut to see songs and add  this auto fill sereach thing". So:
  a) the bar chip shows the raw codec "PCM_S16LE": show the plain format ("WAV 16-bit / 44.1 kHz"), web + phone, everywhere a format shows;
  b) bring back the web's 50/50 (Top result beside the songs), so songs are on the first screen without scrolling;
  c) the Top result must be the song people mean (the best-known version, e.g. Florence's or The Source's), never an obscure cover just because it is in the library or named exactly (ties in with 0r: the library never decides);
  d) typed search suggestions (autocomplete) under the box while typing, web + phone.
- [x] **0w** (DONE ef9e1a37, one ⋯ menu, sliders button gone) (owner, 12 Dec ~23:10, a shot of the web Now Playing ⋯ menu: cover + title head, four word tiles Play next / Add to queue / Favourite / Add to playlist, SONG / PLAYBACK / MORE sections; after asking whether the web sliders strip (rating, speed, sleep, sound, EQ) is "not just in ..." and learning sound + EQ are not): "also texrt here byut not on mobile ? makle them the smae pcikign best form each (text on buttons mayeb dodeesnt fit on miboel?_ ... and make thse options in this ... menu the smae on phone and web inckudign the sldiers bar then remvoe it and make the layoutr the same aswell". So: ONE Now Playing ⋯ menu on web and phone, same options (everything from the sliders strip too: rating, speed, sleep, sound, EQ), same layout and sections, the best of each; tile words on the phone if they fit (check narrow phones and big text, no "…"); then remove the web sliders button. Web + phone together.
- [x] **0v** (13 Dec batch: web menu link + phone entries admin-only) (owner, 12 Dec ~23:00, asked "Downloads page for non-admins: show it on both web and phone, or hide it on both?"): "dont show it for non admind only like the albel downaloed x s ago or streaming  unless they go into a palyist not saved and downaldo it all but im sure with the one leiabry search tap to play 0.5s the palyists would auto downlaod when clicked into smae for alubms artiss mixes radios statiosn etc etc". So: NO Downloads page for non-admins on web AND phone (the phone's own-downloads view goes too); they see only each song's label ("Downloaded 5 s ago" / "Streaming"). Opening a playlist not saved, an album, an artist, a mix, a radio station etc. fetches its songs by itself (tap-to-ear, one library), so nobody has to "download it all". Parity item: Downloads, decided.
- [x] **0u** (13 Dec: phone already C-sized at 390x844; web phone width bigger cover + wrapping top line, 1z-np-fits-all passes) (owner, 12 Dec ~22:50, canvas page 2 "Now Playing buttons" A today / B even / C no gaps): "c but buttons form a  abnd make sure the vu seek bar can fit". So Now Playing (phone, normal + web phone width) = C's layout (bigger cover, no empty gaps) with A's buttons (today's sizes: shuffle/repeat small, prev/next middle, play biggest), and the VU seek bar must fit with nothing cut. Closes the A/B/C wait in item 0k/1e.
- [x] **0t** (DONE 13 Dec: web three columns 14:34, phone b149.64) (owner, 12 Dec ~21:35, shots of web Home: two dials, Quick picks 18 vs Playlists 8, the middle pick, the "CARRY ON Fancy" corner card): "they sohuld li8ve on the home page and each row / option on the home apge has a seperate apge thats in the acocutn button or in like a ... or explore tab , and also i think the circle slecotr on web is taking too much sapce and the quick paicks haveing loads more on web than playlsits looks werird atm but when its one or the otherts its fien and also why are the quiick picks didfferent from my phones recoomemdnatiosn? maybe add some betetr hoime scrteen heirecy optyions but still use this midedle bit as whatevre is selcored , like if the other side is a rdaio station or a mdooe , aswell as make that now palying with info about nowplaying and m,ayeb the saved que underneath acually adn remvoe this bit thats jsut in the cotner , on mobile make the cente of the selcort the resuslt and unerneaht the optiosn / que / list of songs". So:
  a) Radio stations live on Home; every Home row also gets its own full page, reached from the account button or a ⋯ / Explore tab.
  b) web dials take too much space; Quick picks (18) vs Playlists (8) uneven looks weird (one dial alone is fine).
  c) WHY do web Quick picks differ from the phone's recommendations? (answer + make them the same).
  d) Home hierarchy options (mockups), the middle = whatever is selected (a pick, a radio station, a mood...).
  e) the middle shows Now Playing with its info and the saved queue under it; remove the corner "Carry on" card.
  f) phone: the dial's centre is the result, under it the options / queue / song list.
  Mockups first on the canvas (no silent redesigns), then build web + phone.
  PICKED (owner, 12 Dec ~21:55, drawing over the canvas: the chips circled, the middle, a 3x3 grid labelled Quick pick / One random / Album / Radio / Artist mix / Mix / Mood + two empty): "like this for web the grid on the right make it full and have random of thses and maybe more but labe them accordingly then the lsit in the middle with the slected one , and a cirle on the left with quick picks and playlsits playlsits defualy can swipe to qswicth or jsut switch tabs and then swictying gives a nice spin anatiomation part oif the redesign qued". So web Home: LEFT one dial with two tabs only, Playlists (default) and Quick picks, switched by swipe or tab with a big spin; MIDDLE the selected thing (cover, title, Play / Shuffle / Spin, its songs); RIGHT a full grid of random picks of every kind, each labelled (Quick pick, One random song, Album, Radio, Artist mix, Mix, Mood, more). Queued as part of the Home redesign.
  Then (owner, 12 Dec ~22:05, on the redrawn web Home): "maek it even with the selected in the middel and oeiethere side even size (ish) abd the nalso use the spoace better becuase ots lomger downwatrs but usnsed space either side of that and mayeb the text on the cubes is bad becuase it will coevr the album art  and redo the phone home based on wehat we know". So: three even columns (dial | selection | grid), fill the height and the sides, the tiles' words UNDER the cover not on it, and the phone Home redone the same way.
  APPROVED (owner, 12 Dec ~22:10, on the even-columns canvas): "its good , and then obvs when you scrol ldown the rows are what they are now atcaully no imprve them asll well becuae wevewed added alot of new stuff sicne the hoem was designed , not gimem and eta and what u need form em for eevbrything". So: build the top as drawn (web + phone); the rows below get redone too, using what was added since Home was designed (radio, live radio, artist mixes, moods, versions, downloads, Jam...): mockup the rows on the canvas first. Owner wants an ETA and a list of what is needed from the owner.
- [x] **0s** (DONE 13 Dec: Radio page + real live radio through radio-browser, regions, b149.60-62) (owner, 12 Dec ~21:30, on the canvas Radio page): "good but where does this live? and also can we a real radio statiosn threough https://www.radio-browser.info/?googsrc=ai-uk ort soemthign simailar? and absed on lcoation it does it like real radio statiosn but can filter that obvs". Radio mockup liked. Answered where it lives (a Radio page, from Home + the menu, web and phone). Add live stations from radio-browser.info (free, no key): near you first by the device's country (no GPS, no IP lookup sent), filters for country, genre/tag, language; one Radio page with themed stations and Live stations. Mockup the live part on the canvas first.
  APPROVED (owner, 12 Dec ~22:30, asked "Radio: is the station design on page 3 OK to build as it is?"): "yes". Build the themed-station page as on canvas page 3 (web + phone); the live-radio part still gets its mockup first.
- [ ] **0r** (owner, 12 Dec ~21:20, on the canvas song menu + a shot of web rows: library rows "FLAC 9:31 ♡ ⋯", others "5:43 ▶ ≡"): "i like this add a+ in flacie rounded box mini style aswlo though but look at thge differnce between web theouit liek web has a heat and time and label , i think also the "in yourkaibary" should be mroe sutbel and never influcnece the resulty of a serach , maybe jsut a green tivcck  or a rweokr of the label "FLAC" m4a etc , aslo can we maek the songs that arent in the laiabry lopok the same in the resutks jsut no tick / label but same options". So: the ⋯ menu is liked (queue 4: build it); every song row = mark, time, heart, a small rounded "+" box, ⋯, the same for songs not in the library (no mark); "in your library" only a subtle mark (green tick or the green format label), and it must NEVER change search ranking. Canvas page 4 updated with A (green label) / B (green tick).
  PICKED (owner, 12 Dec ~22:20, a shot of a green "FLAC" label then a green tick): "jsut like that but alot betetr and flacie style adn the tick amctehs the label cocloru and the label clooru should stay conssitent though every apge eveyr paltofrm every theme phone web etc etc". So the library mark = the format label (FLAC / M4A ...) AND a tick beside it, in FLACie style; the tick the label's colour; ONE colour token in the shared design file (web CSS + phone Kotlin), the same on every page, platform and theme.
  CORRECTED (owner, 12 Dec ~22:35, on the redone song rows): "nbo the lable with flac adn the tick sghold be oen and i meant like becuase m4a was blue make the tick blue not all green and make the label with the tick oone whoel label and uts uits under the row on mobiel its gonna look weried idk rethink mobiel give me laods of optiosn ebcause idk". So: ONE pill "FLAC ✓"; each format keeps its own colour (M4A blue, FLAC green...) and the tick takes that colour; colours the same everywhere. Mobile placement: rethink, canvas with LOTS of options to pick from.
  PICKED (owner, 12 Dec ~22:40, canvas page 4 "Phone rows: 10 places for the mark"): "6". So on the PHONE the mark is option 6, "Dot on the cover": a round tick in the format's colour on the cover's bottom corner (gold Hi-Res, green FLAC, blue M4A/MP3), the row's text the same as for songs not in the library; the format itself shows in ⋯. Web rows keep the one-piece pill "FLAC ✓" in the same colours. Colours one token set (web CSS + phone Kotlin).
  APPROVED (owner, 12 Dec ~22:55, asked "The ⋯ song menu: OK to build?"): "2 yes with 6". Build the ⋯ menu as on canvas page 4 (web + phone), with the rows' mark as option 6 (tick dot on the cover). Queue item 4 (song menu) unblocked.
- [x] **0q** (DONE feda7e25: web repeat-one line) (owner, 12 Dec ~20:55): "adn for reapt on web wehres the counter liek mobile": the web's Now Playing gets the phone's repeat-one line (ON REPEAT, played N times, numbered rounds).
- [ ] **0p** (owner, 12 Dec ~20:52, with shots of the web Now Playing controls (blue prev/next, pink play, heart, sliders, volume) and the web player bar on Home (teal prev/next, orange play, headphones, mic, heart, device, ⋯, volume)): "adn still diffetn in buttons and theme ! ?". The bar and Now Playing differ in colours and in which buttons they carry: make them one set and one look (which way: asked). Owner picked (12 Dec ~21:05, button "Follow the cover"): both take their colours from the album cover.
- [ ] **0o** (owner, 12 Dec ~20:45, on the canvas, with shots of "PLAYING FROM JELLYFIN", the JELLYFIN chip by the album, the web's underlined tab row Up next/Lyrics/Visualisers/Info, the phone's sliders button and the ⋯ button): "maike this back to the album / track or whattevr it was befoire becasue jellyfin is already ehre" + "for the now palying on mobiel cnat we add soemhtign like this and remvoe this werid settigns icon becuiase all it odes it open the ... menu". So: (1) top line = album (· track n), never the source, web and phone; (2) phone NP gets the web's underlined tab row (answers 0k: option A, web look); (3) drop the sliders (Options) button from phone NP.
- [ ] **0n** (owner, 12 Dec ~20:50): "do artaifacts with real motions and betetr desoghsn and easy picinhg". Mockups from now on: published artifacts (open on the phone), real animation, better design, a tap-to-pick button per option. 12 Dec 20:41: canvas https://claude.ai/artifact/XYRwebLVcvYcTyL42YmgDR (pages: NP pages A/B, buttons A/B/C morphing, Radio stations remade, the ⋯ song menu); picks asked in chat with buttons.
- [ ] **0m** (owner, 12 Dec ~20:45, on the .html mockups opening as code on the phone and the Radio canvas link showing "This artifact has been deleted"): "I CNAT VEIW ANY OTHERS". Send mockups as pictures (PNG); remake the Radio stations mockup.
- [x] **0l** (DONE 3f4f0716: upgrade lanes unstuck + cap) (owner, 12 Dec ~20:00: "How much of the flac upgrades are going"): found the upgrade lanes stuck 11:05-20:05 UTC (no Upgrade: lines, slskd got no searches after the watchdog restarted it at 11:00; upgrades.json had 1103 due). docker restart flacie-web at ~20:05 unstuck it (upgrades flowing again). FIX STILL NEEDED: a per-song time cap in UpgradeWorker/Downloads so a lane can't wait forever on a transfer or search lost in a slskd restart; test it. Since 10:35 restart: 20 swapped to lossless, 15 none on Soulseek yet, 50 queued by the library pass.
- [ ] **0k** (owner, 12 Dec 19:05, with 3 phone screenshots: Lyrics, Up next, Visualisers): "The phones now playing needs improving so much like the webs up next the lyrics are weird and hard cut offs at the top and bottom on lyrics and the graphs are hard to navigate and it's also not clear what page it on or how to get to the que( ik that up next row is a button but like it's still unclear ) aswell how to get back to now playing album art from any other roaches is only swipe which is hard and some people might not know and frankly it annoys me" → redesign: MOCKUP FIRST (docs/mockups/np-pages-2026-12-12.html), then build phone (web where it applies) after the pick. 12 Dec 19:40: lyrics edge fade built on the phone (shared by both options; the web already fades, living-sleeve.css .ls-panel); waiting for A/B for the rest.
- [x] **0j** ✔ 12 Dec 14:25 (owner, 12 Dec ~12:10): "Jellyfin down fix it?" Jellyfin is fine on frank; the Proxmox host's Tailscale (hms-jellyfin) is offline since ~22:00 11 Dec. Owner to run `systemctl restart tailscaled` (then `tailscale up` if logged out) on the host; stopgap via frank's Tailscale offered, waiting for OK. 12 Dec ~13:30: owner: "Please just fix it", "it's in edge use control pc". Proxmox UI is https://192.168.1.182:8006 (this PC is on the LAN); Edge control needs the one-time computer-use setup sent from the app on this PC (not Remote Control); the pane needs an approval there too. Blocked until the owner is at the PC or someone restarts the box. FIXED 14:25: cause = the host's Tailscale was logged out by control at 20:13 11 Dec (likely node-key expiry; auto-update restarted it at 21:13 still logged out); /etc/hosts also had 192.168.1.182 named "frank" so the PVE Shell failed. Owner fixed hosts, added this PC's key to the host (root), re-signed in. Advised: Disable key expiry for hms-jellyfin.
**Now: web live = de7b326d (11 Dec 22:48). Phone beta = b149.42 (11 Dec 22:55).**
- [ ] **1e** (owner, 11 Dec 20:39, after the fold Now Playing shot): "Why are the buttons spaced like that make use of the space better same for normal phone view". Phone Now Playing, fold and normal phone; web too (one app).
  - Owner, 11 Dec ~23:05: "Keep as is (A) but I meant like on some ss there was gaps at the bottom and badly used space". So: keep the buttons (A); find and fill empty bands at the bottom of screens (phone and web).
  - Fold part ✔ 063b4494 (b149.41): the cover takes the 92 dp that was left empty under the buttons; the panel tabs fit ("Visuals"). Normal phone + web: **waits for the owner's pick** of A/B/C in docs/mockups/np-spacing-2026-12-11.html (B = five play buttons one height; C = B and no loose gaps, bigger cover). Not built, to avoid a silent redesign.
- [x] ✔ de7b326d (b149.42) **1f** (found by me, 11 Dec 22:00, not an owner ask): the phone search walk's "a tap plays the song at once" fails on b149.41 too: a tap on a catalog row shows nothing within 20 s on the test server. Look before the next beta.
- [x] ✔ de7b326d (b149.42; web live 22:48) **1g** (owner, 11 Dec 22:10, on the phone search shot for "you got the love florence"): "where's the top result card ? And playlist / other results ?" Phone search shows Albums then rows: no Top result card, no playlists or other kinds.
- [x] **1h** (7cb20313, deployed 00:10 12 Dec) (owner, 11 Dec ~23:10, on "+10 versions"): "If it's identical like the song from Deezer and the soundlcoud and YouTube then just list it as one song , but if they are diffent like handle it now Spotify handles it or just use common sense like an album with all the different versions or list the in the list of results". Web and phone.
- [x] **1i** (c2020a6d, deployed 00:10 12 Dec: late link still plays up to 15 s while it's the latest tap; timings kept in data/tap-timing.log) (owner, 11 Dec ~23:15): "I downloaded \"hello\" by tap to play and it took like 10s not 0 .5 advertised". Find where the 10 s went (frank's stream timing log) and fix.
- [ ] **1j** (list made: docs/parity-gaps-2026-12-11.md, 164 items; batches e75cff34, cc6cc124 in b149.43 (01:10 12 Dec); remix studio 547be522 + wording 6462a59a web-deployed 01:12, in b149.44 + b149.45 (03:25, Jam page, share links) + b149.46 (04:40, Import/Account/Album) + b149.47 (05:30, Home PLAYING NOW, refused panel, Clear filters) + b149.48 (06:20, Why card, Genres, DJ words) (01:45 12 Dec, web 5efbea97 live 01:33); open: 1i-download-tags 'phone reported' web test fails (report known=false; not from tonight's changes, needs a look)) (owner, 11 Dec ~23:20): "make a list of everything and I mens everything that's different on phone and web that could be improved on phone aswell then work through the rest of the list of task overnight". List: docs/parity-gaps-2026-12-11.md; then work it.
- **Overnight go-ahead** (owner, 11 Dec ~23:20, verbatim parts): "no questions don't stop do them all ill be afk overnight, don't stop at a \"good stopping\" point and set a watch dog so u don't stop working when limits hit and watch limits also"; "I want a beta and push to web as many times as you want , log as you go"; "please get the flax upgrades going quick when it's night also it doesn't matter about using franks resources".
- [x] **1k** (6fed168b, deployed 00:14 12 Dec: midnight-7am, nobody playing: 6 lanes, 200 waiting) (owner, 11 Dec ~23:20): FLAC upgrades quick at night; frank's resources may be used freely.
- [x] **1l** (12 Dec 02:10): not a server bug. The -g run was misleading. The real failure was the spec still expecting the blue 'Streaming' badge on the search Top result, which c1f9e099 removed on purpose (one catalog). Spec updated. The file now passes except its Autoplay '3 rows' test (known failing since 13 Nov, team log).
**NEXT STEPS (11 Dec 20:45, unattended session):** version already bumped to b149.41/205 in the working tree (build.gradle.kts, FLACie.Server.csproj, IpodSync.Maui.csproj, G2Tests.cs; uncommitted). To do: rebuild the APK (assembleRelease), emulator smoke (an emulator may still be held by run-android.ps1 -HoldOnly: touch %TEMP%\flacie-android-stop to end it), check phone Now Playing lyrics at fold size (wm size 1840x2208), MSI, release b149.41 (notes in docs/private/release-bodies), web deploy from HEAD with a rollback tag, then item 3.

1. ✔ DONE (b149.40 released 15:40, smoke 29/29). **Phone beta b149.40** from HEAD (motion, download-log privacy, tap warm-up, CPU fix, no "Various Artists", shelf spread, link kinds, one-catalog search, NP graphs and tabs). Emulator smoke first. Owner asked "where's mobile at?" on 11 Dec 13:20.
1b. ✔ DONE in b113dcb0 (not live yet; ships with b149.41 and the next web deploy): each cover read once and shared by every place; a failed read retries, never sticks on orange; phone CoverColourMemo. **Colours don't match** (owner, 11 Dec 13:35, screenshots: "why is the seek bar and buttons orange and then a different colour in Now Playing"): on Home the player bar's play button, seek bar and heart are orange, while Now Playing for the same song (Fancy) is blue-teal with a pinky-beige play button. One song = one accent everywhere: the bar, the chip, NP, Home. Web and phone.
1d. ✔ DONE (phone) in 201035a6 (not live yet: b149.41): the wide view's lyrics/visualiser ground spans the whole screen; the web already had no box. The volume slider in the screenshot is Android's own. NOT done: the "JELLYFIN" chip on Now Playing (only search rows were asked; Now Playing's chip is the owner's call, no silent redesign). **"Bug"** (owner, 11 Dec 19:50, phone screenshot of Now Playing on a wide/fold screen, Lyrics tab, "(It Goes Like) Nanana - Edit"): the lyric lines are cut off at the right and run under the volume slider ("I can't explain, I g", "a feeling that I jus"); the lyrics sit in a hard-edged dark box; a "JELLYFIN" chip under the title (one catalog: no source labels). Phone (and check the web at the same width).
1c. ✔ DONE (dda3175b, live 15:17: 3 lanes, unreadable files put back with a note, library 60 idle / 12 an hour while playing). Check frank's log tomorrow for real swap rates. **FLAC upgrade must be much quicker** (owner, 11 Dec 13:50: "needs to be quicker idc how, just don't stop JF and FLACie from working"). The pass was 12 songs per 15 min when idle and 3 an hour otherwise, searches one at a time.
2. ✔ MOSTLY DONE in c1f9e099 (not live yet), web and phone: hierarchy (KindOrder), one songs list, no Jellyfin chip on rows, one "In your library", covers pinned per search (web), Top result waits for its colour (web). LEFT: phone cover pinning when a catalog song becomes a library one; "radio" kind waits for item 11. **Search page** (11 Dec 10:40-10:47):
   - nothing changes after a result shows: the accent arrives late, and "Hello Lover" swapped cover;
   - remove the "Jellyfin" chip from rows;
   - make "In your library" the same in every section;
   - **hierarchy**: the Top result, then the most relevant other kinds (album, playlists, artist, radio, versions), then ONE songs list. Never Songs + More songs, no 50/50 for its own sake;
   - adapt to the query: artist / song / mood / game or film / album.
3. ✔ 15de574f (web + phone; web live 22:05, phone b149.42) **Link search**:
   - a recognised link shows only its target, with a cover, laid out like a normal search;
   - no text search of the URL (it showed junk SoundCloud rows);
   - any link from any service: song, album, playlist, artist, profile, share.
4. (12 Dec 06:00: needs a mockup first, it restyles every row; not started unattended) **The ⋯ song menu on every song row everywhere**, web and phone. Rows look "dead": cover art on every row, hover and press life, a play button that reacts, rows cascading in, the playing row animated.
5. **The big motion redo**, web and phone:
   - NP opens from the chip or bar (today it slides up from the bottom with a see-through fade);
   - covers fly between pages;
   - menus unfold from their button;
   - obvious cascades and scroll reveals.
   - Moving mockup first.
6. **NP graphs and tabs**:
   - the graphs page gets the lyrics' vibe, no box;
   - a fixed graph area, so the buttons never move between graphs;
   - the Up next / Lyrics / Visualisers / Info tabs move to the top row;
   - "ALBUM · TRACK n" goes left, centred with the art.
   - Picture first.
7. ✔ 8572015e (web live 08:09 12 Dec; phone b149.50; real Jellyfin sends hashes: 6665 songs) — rule: own picture kept unless the album's other songs (3+) mostly share one picture (takes that one) or the same picture (Jellyfin blur hash) mostly belongs to another album (looked up for its own album; own picture last resort on the web). Check the hashes arrive from the real Jellyfin. **The album art consistency fix**: a song shows its own album's cover, not a compilation's embedded picture ("Where is the Love" shows a CD-compilation cover). It was skipped silently on 10-11 Dec; the owner is annoyed.
8. **Discover / algorithm**:
   - ✔ the spread is live (1 per album, 2 per artist);
   - left: lean shelves towards what the owner actually plays (a month of listens barely shows). 12 Dec: not changed unattended: no measurement of how little the listens show (Recommender weights: plays 2-3 fading by half each 30 days); needs a look at the owner's real listens with them.
9. ✔ 04d935cc (live 09:06 12 Dec): LyricsRetimeService offers every song with saved lyrics to the timing service once a day (starts 15 min after a deploy); admin POST /api/admin/lyrics/retime. **Rerun the Whisper by-ear lyric timing** (~500 songs lost to the cache janitor on 11 Dec; the janitor keeps them now, 39cf6aa4).
10. **Remix studio**:
    - ✔ "Make a version…" on the phone (547be522, b149.44);
    - Best bits needs a listen;
    - the preview loudness is off.
11. (12 Dec ~22:30: mockup APPROVED, see 0s) **Radio stations** UI and stations, web and phone (mockup Radio.dc.html).
12. ✔ already on both (checked 12 Dec 09:20): web ResultSections/CatalogAlbums (Albums, Playlists), phone search sections ALBUMS, WEB_ALBUMS, PLAYLISTS, MADE. **Albums and Playlists rows** in search results.
13. ✔ 1bc7628c (web live 06:05 12 Dec) `/api/downloads` no longer sends source, file or trail to non-admins (DownloadsApi.LogRow, xUnit).
14. ✔ web 9748d6e2 (live 06:36) + server e05556ad (GET /api/dj/shuffle-rules, live 07:02) + phone in b149.49 (07:55 12 Dec): the shuffle button follows the DJ shuffle rules (favourites first, no artist twice in a row) on web and phone; tests both sides.
15. Leftovers dug out on 10-11 Dec, not done:
    - "What's this song?" from the phone's own audio;
    - hum to find a song;
    - design tokens off the scale;
    - the emulator walk scripts;
    - the phone Jam card and admin guide never seen on the emulator;
    - HomeSpeedTests ~256-300 ms against 250 (fails at HEAD);
    - 1i-download-tags:471 — understood 12 Dec 09:40: passes on a fresh run; a second run in the same test data fails because its three suggestions were downloaded by the first run (they show as library songs, screenshot). Test-data reuse, not an app bug. HomeSpeedTests passes in the full xUnit run (2832) tonight.
16. ✔ 12 Dec 09:50, quiet PC (no emulator): 1z-home-speed + 1z-fast-load 4/4 pass. **Recheck on a quiet machine:** 1z-home-speed, 1z-fast-load.
17. ✘ DROPPED (owner, 12 Dec ~20:45: "remvoe the logo redsin"): **The logo** (F + dial, neon): not to be done.

✔ Done 10-11 Dec and live (422744a6):
- web motion pass 1;
- the remix menu (web);
- lossless album searches;
- the cold-tap race;
- the sync throttle;
- DJ shuffle rules;
- search as one catalog;
- music links in search;
- the graphs page and text tabs;
- lyrics fade;
- the cache keeps lyric timing;
- Shazam downloads straight away;
- no "Various Artists" artist;
- the mini player cover holds still;
- Home shelves spread out;
- artist, profile and short links.

The mic worked again by itself (11 Dec); if it goes dead again, look at the browser speech recogniser start.
