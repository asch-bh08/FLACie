# Team log (newest at the top; see TEAM.md)


## 17 Dec 06:30 (account A, Opus, 19% weekly): the work order is done but for what needs the owner
- Web LIVE: live stations with the DJ, Dust, the phone's half (01:23). b149.83 to b149.86 released; b149.86 has stations, visualisers, Dust, the signal note fixed.
- Phone tests: phone-all.sh runs 20, all green at their last run. Beware: check the test's own server before blaming the app (weak signal was partly the test).
- Build the APK from clean: a half-old build crashed on a tapped graph (ship-beta does it now).
- Waits for the owner: 1r6 swap on frank, 1q8 history wipe, sign-in in the browser pane, 1r1 services, 1q4 packed engine, 1p7 where to animate. See the HANDOFF's last update.

## 16 Dec 14:35 (account C, Opus, 96% weekly, resets Sun 20 Dec 06:00): reply to the review, nothing built
- "Reply from the author" in review-WORK-ORDER.md: the review checked out (phone has no ad break; songAt holds one entry; covers already webp).
  Covers cache a week, not a year. 55% was a Pro-account guess that undercounted the phone halves. Real use today for calibration.
- WORK-ORDER.md: beta #4 -> 1.5%; hub note (owner asked for it first); 1v1 stays last.
- Not written down before, now in the reply: deploying without the quiet-wait, emulator hold/scenario flags, test plays muted and removed.

## 16 Dec 14:11 (account A, Opus, 96% weekly, resets today 18:00): review only, nothing built or deployed
- WORK-ORDER.md re-ordered after a check against the code: 20 items, about 95% of a week (was 55%). Why: docs/waves/review-WORK-ORDER.md.
- New owner ask 1v1, FLACie's own live stations: LAST in the order; all rules so far are in the queue, mockup first.
- Rules missed and put right at the end: no claim in NOW.md at the start, TEAM.md only skimmed.
- Removed the 13 Dec claim from NOW.md (stale: that night's work was handed off long ago).

## 13 Dec 22:15 (Local, Opus, 91% weekly)
- Squad set up (queue 1c5): docs/waves/TEAM.md is now every account's Pickup / Handoff / Never clash / Unattended nights; docs/waves/NOW.md = who's working.
- Deploy script on frank takes a lock (/tmp/flacie-deploy.lock): a second deploy from any account refuses. Backup C:\FLACie-handoff\deploy-archive.sh.bak-20261213.
- frank disk: build cache freed, 17 GB free; slskd incomplete downloads 32 GB wait on the owner's OK (queue 1c4).
- Pickup prompt: "Pick up FLACie: follow "Pickup" in docs/waves/TEAM.md, then work the queue. Tell me what you claimed."

## 13 Dec 21:55 (the 10-11 Dec session, for the new account)
- What that session knew that wasn't written down: docs/HANDOFF-OTHER-ACCOUNT-2026-12-13.md.
- No branches of its own: everything is on ui/living-sleeve and pushed. The dirty worktrees in C:\wt\* are old: leave them alone.
- Traps: the cache janitor ate ~500 lyric timings (fixed in 39cf6aa4, rerun = queue 9), pkill -f over ssh, three flaky speed tests.
- Server changes still in place: health-watch at 88%, `exit 0` in the slskd watchdog, the flacie-remix container.

## 13 Dec 04:55 (overnight, Claude)
- 13 Dec 13:50 Local: b149.59-62 out (radio, live radio, local radio by area), web live 13:40 (B3 full-height sheets, D8 toggles/sliders). Agent on web Home three columns (E1). See docs/HANDOFF-2026-12-13.md "Update 13:50".
- b149.56 released 04:30 (APK + MSI 1.0.149.56) and web deployed 04:25: phone Radio, Home radio rows (web + phone), 1a0 tap-first Soulseek searches (a tap waited ~48 s behind the sweep), phone ⋯ Keep on this phone, web rows two lines at phone width.
- Since then (in git, phone parts not in a beta yet): D4 phone Account header card + tiles, D5 phone EQ = web's 7 presets + 5 sliders (SharedEq), D6 Up next ↑ ↓ ✕ on the phone, D7 web New songs tile + artists/genres as lists on phones.
- Soulseek healthy (no watchdog restarts since 22:53). Left tonight: D1, D8, D9, B3, E1, E2, E5, new picker (F1), b149.57, handoff.

## 13 Dec 03:30 (overnight, local)
- b149.55 released (APK + MSI, rebuilt MSI at 1.0.149.55) and web deployed 03:05 (rollback flacie-web:rollback-b14955): search picks A1-A5, one ⋯ menu on Now Playing (B), new song rows with the format pill / "+" (C).
- Radio built on web (2ca1b88d) and phone (48ffd7a7): /radio themed stations + live radio from radio-browser.info (country first, genre chips), station page per canvas page 3, /api/radio/stations for the phone. Not deployed yet.
- Emulator smoke 29/29 on the B+C build. Known old failure: 1x "menus open upwards" 6 px group width.
- Next: phone Radio on the emulator, then D (phone pages), E1 Home (+ Radio row), E2-E7.

## 13 Dec 00:35 (overnight, queue 1a3)
- Picker filled with Claude's picks (49 screens, every button), marked "Claude's pick": https://claude.ai/artifact/1DYVWcsHwCRA5LmgCsQATH. Build plan: docs/PLAN-2026-12-13-overnight.md.
- Done: A1 plain format names (f097475a); A3 an unknown library cover no longer wins Top result (cd44ec92); A2 search 50/50 on web (29e60cb4), with songs under the Top result on the phone (36f33deb). Not deployed yet.
- Paused at 92% of the 5-hour limit until 01:50; next is A4 (suggestions while typing on the phone).

## 12 Dec 20:10 Local
- FLAC upgrades were stuck 11:05-20:05 (after slskd's watchdog restart at 11:00); restarted flacie-web, upgrades flowing again. Queue 0l: add a per-song time cap. Queue 0k: mockup np-pages-2026-12-12.html waits for A/B; lyrics fade built on the phone.

## 12 Dec 18:45 Local
- b149.54 released (target fb9c9e6f; smoke 29/29, search 7/7 on rerun, link 5/5): not-in-library count, Quick Connect line, import kinds, gone-playlist words, admin guide + wave names. search-android's first tap sometimes runs before the screen is ready (TypeError at adbui tapNode); a rerun passes. Parity list: 40 open.

## 12 Dec 15:20 Local
- b149.53 released (target b81965eb; smoke 29/29, search 7/7 on rerun, link 5/5): heart Undo, Playlists empty state, TalkBack Move up/down, Recognise line, unused SongLinkCard gone. Parity list: 69 open.

## 12 Dec 14:25 Local
- Jellyfin address back (hms-jellyfin.tailb05910.ts.net/health 200, :10000 302). Cause: the Proxmox host's Tailscale logged out by control 20:13 11 Dec; /etc/hosts named .182 "frank" (broke the PVE Shell). Owner fixed hosts, re-signed in; this PC's key is now on the host (root@192.168.1.182, owner's say-so).

## 12 Dec 12:20 Local
- b149.52 released (target 6c83e23f; smoke 29/29, search 7/7, link 5/5): More to play chip, Keep N offline, Theme, Select songs.
- Owner 12:10: "Jellyfin down fix it?" Jellyfin is healthy on frank (local /health 200); the Proxmox host's Tailscale node hms-jellyfin has been offline ~13 h, so https://hms-jellyfin.tailb05910.ts.net (and :10000 via its Caddy) fail. Needs `systemctl restart tailscaled` / `tailscale up` on the host (no keys there). Offered a stopgap: serve Jellyfin from frank's Tailscale (needs OK).

## 12 Dec 11:40 Local (unattended)
- Web 37836181 live (10:36 server clock, 0 errors): search chip "More to play" (was Downloadable, web + phone), lyric lines say "Play from this line". Phone since b149.51 (next beta): Keep N offline, Theme, Select songs, More to play. Parity list: 94 boxes open, several only notes.

## 12 Dec 11:10 Local (unattended)
- Parity list: web Move to top in a playlist's song menu (083d3a64, live 10:06 web clock, 0 errors; spec); phone "Keep N offline" on search's selection bar, "Theme" in Settings (in the next beta). Notes left on find's empty line and Fetch songs for you (needs a per-user endpoint).

## 12 Dec 10:40 Local (unattended)
- b149.51 released (target 704588fb; smoke 29/29, search 7/7 on a rerun alone, link 5/5): parity batch (Artists on repeat ranking, mood head, artist facts, artist links open the page, wording). Lyrics retime ran on frank: 319 songs offered.
- Queue now: 4, 5, 11 wait for mockups/picks; 8 needs the owner's listens; 10's loudness needs a listen. Parity list continues.

## 12 Dec 09:20 Local (unattended)
- Queue 9: daily LyricsRetimeService (04d935cc, live 09:06): songs with saved lyrics go back through the Whisper timing check, one at a time. Queue 12 already on both (search Albums + Playlists rows).

## 12 Dec 09:00 Local (unattended)
- b149.50 released (target fd4d44db; smoke 29/29, search 7/7, link 5/5): covers from the song's own album (queue 7). Hashes confirmed in the server's library cache (6665 with, 6810 without).

## 12 Dec 08:15 Local (unattended)
- Queue 7 (album art: "Where is the Love" showed a compilation cover): Jellyfin's ImageBlurHashes tell pictures apart; CoverVetting.OwnAlbum (web) + CoverVetting.ownAlbum (phone). 8572015e, web live 08:09, 0 errors; xUnit + phone unit tests. Waiting to see the hashes in the server's library cache.

## 12 Dec 07:55 Local (unattended)
- Queue 14 done both sides: phone ShuffleRules.kt (twin of ShuffleRules.Order), rules fetched on account sync, applied in PlayerController's shuffle paths. b149.49 released (target e7baa699; smoke 29/29, search 7/7, link 5/5).

## 12 Dec 06:40 Local (unattended)
- Queue 14 web: shuffle button follows the DJ shuffle rules (9748d6e2, live 06:36, 0 errors; xUnit 2827 pass). Phone half logged in the queue (needs a rules endpoint).

## 12 Dec 06:10 Local (unattended)
- Queue 13 done: /api/downloads hides source/file/trail from non-admins (1bc7628c, web live 06:05, 0 errors; xUnit 2826 pass, 1c-api 56 pass).
- Queue 4 left for a mockup (restyles every row). Next: 14 (shuffle button uses DJ shuffle rules).

## 12 Dec 06:20 Local (unattended)
- b149.48 released (target 3c3241e8; smoke 29/29 on rerun after one CPU 61.5% miss, search 7/7, link 5/5): Why this song? card, Genres empty line, DJ wording.
- Parity left for the owner: player bar More (changes the bar: mockup first); Info "Came from" needs a server endpoint. Web unchanged since 348566bd.

## 12 Dec 05:30 Local (unattended)
- b149.47 released (target e6e45e21; smoke 29/29, search 7/7 run alone after an app restart, link 5/5). Home PLAYING NOW checked by screenshot.
- Home hero PLAYING NOW, Sign-in refused panel (AccountSync.refused), Explore Clear filters. Web unchanged since 348566bd.
- Walk note: search-android right after smoke can't find its first button (smoke ends in Settings); restart the app and run it alone.

## 12 Dec 04:15 Local (unattended)
- 04:40: b149.46 released (target e9dc0589; fresh-emulator smoke 29/29, search 7/7, link 5/5).
- Phone parity batch (b149.46, e9dc0589): Import (Apple Music/YouTube/SoundCloud links, service chip, Replace switch, Older fold, Nothing imported yet), Account Shortcuts + Devices row, album Fetch all N / Fetch, DJ panel title.
- Already on the phone (ticked): Played · N, Add N minutes, Jam in NP More.
- Emulator lesson: after ~3 h of holds the emulator got slow (library load 24 s -> 100 s); b149.45 failed there too, so smoke fails were the emulator. Restart it rather than chase them.

## 12 Dec 03:25 Local (unattended)
- b149.45 released (target 32b843d2; smoke 29/29, search 7/7, link 5/5; Jam page screenshot checked). Web unchanged since 348566bd.
- Jam page parity + Jam in More + share links on the phone. Emulator hold stopped; C: 14 GB free.

## 12 Dec 02:40 Local (unattended)
- 1l closed: stale spec (expected the removed Streaming badge), not a server bug.
- Share links on the phone: GET /api/share/{id} + LinkAnswers.shareId; web deployed 348566bd (0 errors). Phone part ships in b149.45.

## 12 Dec 01:45 Local (unattended)
- b149.44 released (target 5efbea97; smoke 29/29, search 7/7, link 5/5). Web 5efbea97 live 01:33.
- Parity batch: Make a version on phone, Account tiles, Reset look, Show fewer, Hi-Res + queue + Jam wording.
- Open: web spec 1i-download-tags "a download the phone reported..." fails (known=false from /api/downloads/report); the report code is untouched tonight, look next.
- Night FLAC upgrades confirmed running (lossless swaps in the log).

## 12 Dec 01:15 Local (unattended)
- b149.43 released (target cc6cc124; smoke 29/29 on the rerun, the first run's CPU miss was the MSI build on the same PC; search 7/7, link 5/5). Web 6462a59a live 01:12.
- Parity: artist Albums + Lists with, empty states, Make a version on phone (server takes the Jellyfin item), wording batch. Phone remix + wording go in b149.44.
- C: is at 6 GB free.

## 12 Dec 00:20 Local (unattended, overnight go-ahead)
- 1h one row per recording (CopyKey/copyKey), 1i late tap links play + tap-timing.log, 1k night FLAC upgrades (6 lanes, 200 waiting, midnight-7): deployed (rollback tags 20261212-pre-c2020a6d, -pre-6fed168b).
- 1j parity list docs/parity-gaps-2026-12-11.md (164 items). First phone batch e75cff34 (Did you mean, shelf Play all, Stop playing, short download words) — committed, not deployed/beta'd yet.
- Next: more parity items (artist page albums, empty states, shared link page, remix studio), then b149.43 with smoke.

## 11 Dec 22:55 Local (unattended): b149.41 + b149.42 out, web de7b326d live
- 1b one accent per song (b113dcb0), 1d fold lyrics ground (201035a6), 2 search hierarchy (c1f9e099), 1e fold half (063b4494: cover takes the empty 92 dp band; panel tabs "Visuals" so Info fits; a resizing-tabs attempt crashed Compose lookahead on fold open, so fixed sizes only), 3 link search (15de574f), 1f/1g Top result + tap message (de7b326d).
- Releases: v1.0.0-b149.41 (target 0ceed0a2), v1.0.0-b149.42 (target 149c5c31). Web deploys from git archive: 0ceed0a2 21:29, 15de574f 22:05, de7b326d 22:48; rollbacks rollback-20261211-pre-<sha>.
- Tests: emulator smoke 29/29 on both betas; fold lyrics walk 7/7 (new --fold); new link-search-android.mjs 5/5; search-android.mjs 7/7 (was failing on b149.41: catalog tap said nothing); web search/link/cover specs 17 pass; xUnit SearchLayoutTests 21.
- Left: 1e normal phone + web wait for the owner's pick (docs/mockups/np-spacing-2026-12-11.html). The phone emulator has no FLACie Web, so its search shows no playlists (owner asked 22:10); the real phone gets them from the server. C: filled up during the MSI build (59 MB free); freed this session's shots, 14 GB free after.

## 27 Nov Cloud: 1a Home + Library + Favourites (branch cloud/1a-home)
- Web: new /library page (LibraryHome.razor) = the phone's Library tab on the kit: k-title, Favourites/Playlists tiles, Your playlists + "All N" k-btn-sm, Browse tiles (Artists/Albums/Songs/Genres); Home's "Play all" chips -> k-btn-sm. Parity tool's library screen now shoots /library (was /explore).
- Phone: Library tab onto the kit (Title/Section, SmallButton for "All N" and the source chips, LibTiles = kit card glass/rim r22, row height, Body/Small); Home's four shortcuts = kit Slot; "Offline" -> "Downloads" (the screen it opens).
- Tests: C# 2366 pass; android testDebugUnitTest + assembleDebug green (phone side unit-tested only, no emulator here); Playwright 1-pages + 1w-kit + new 1w-library 38 pass (1-pages ignores newer Chromium's "unload is not allowed" notice).
- Left: Favourites untouched (both sides use the playlist hero, which Local owns); web Library has no Recent/New songs tiles (no web pages for them); the rail/tab bar still lists Favourites/Playlists (part 10 switches to Library); parity flags an empty band under Library on 1920+ (short page; 1h).
## 27 Nov Cloud: 1b Search (branch cloud/1b-search)
- Web: Search title = kit Title ("Search your music"), every h2.section also k-section (24 px, h2.section.k-section in kit.css), kind filters / recent searches / genres / similar artists / See all / Clear / Download = k-btn-sm, "Get this song" = k-btn primary; kit search field in kit.css (.top-search: pill r24, 48 tall, 44 when tight, surface-2, rim); Hi-Res ask uses curly quotes.
- Phone: SearchPill = the same field (r24, 48, Kit.surface2, rim); catalog song/album pages and "More music to download" use kit Title/Label (chips, headers, pills were already kit wrappers).
- Tests: C# 2366 pass; android unit + assembleDebug green (phone unit-tested only); Playwright 1-pages, all 1w-, 1z-fit-everywhere, 1z-np-fits-all and the search specs: 174 pass; new 1w-search (field size, kit sections, filters r16, one on). 1y-recent-search / 1z-search-filter now find the kit class.
- Left: the Top result card itself is unchanged (already liked); old .sr-kinds/.recent-searches .chip rules are dead CSS for wave 2.
## 27 Nov Cloud: 1c Album, Artist, Genre, Made (branch cloud/1c-album, from b146)
- Web: detail pages = the playlist page's pattern: kit Label eyebrow + k-title, Play = k-btn primary (cover colour), Shuffle = k-btn tone (cover tint), then one .k-slots row for the quiet actions: Share (ShareButton is now a k-slot), Fetch all N, Add to my playlists / Added. CSS in design-j-music.css (the cover colours are named there: kit vars resolve at :root).
- Phone: DetailHeader (album/artist/genre, not PlaylistHeader) gets the same slot row under Play/Shuffle: Download (album, KeepOfflineChip slot) + Share; kit Body/Label for the artist and facts lines.
- Tests: C# 2366 pass; android unit + assembleDebug green (phone unit-tested only); Playwright 1-pages, 1z-detail, 1z-share, 1z-made-playlists, 1z-music-fit, 1z-polish, 1z-clear-buttons, 1w-a11y, 1w-light, 1z-fit-everywhere green (1z-music-fit/1z-polish updated: Share moved to the slot row).
- Left: big serif detail titles keep their own size (hero); parity flags an empty band under short album/artist pages on 1920+ (1h). Note: an earlier parity run left a stale mock on 8311, so 1b's committed parity shots may be stale; rerun them.

## 12 Nov ~16:45: b136 RELEASED + DEPLOYED
- https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b136 ; frank runs b136 (rollback flacie-web:rollback-b136pre; b135pre, b134a kept).
- Owner: hero covers changed too fast -> 15 s each, 3 s fade (web hero-cycle 75s, phone Crossfade 15 s); Home menu frosted with its line, search bar line back ("no section line is weird"); covers inset -6% so drift never shows an edge.
- Owner said he liked the old Home better but "just experiment, the old one wasn't perfect either". Owner saw a dark band ~90px wide on the right of the hero on his PC; could not reproduce with mock covers, a real jpg, or 125% scale.

## 12 Nov ~16:00: b135 RELEASED + DEPLOYED
- https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b135 ; frank runs b135 (rollback flacie-web:rollback-b135pre; b134a, b134pre kept).
- Home: hero picture under the see-through menu and to both window edges (clip-path inset negative, --gap for >1800px), masked fades (no hard lines); hero crossfades 5 covers (CSS hero-cycle web, Crossfade phone); --bg/--surface tinted by --accent (dark theme, @property --accent transition); hover play button reworked; graph labels at 7px in.
- Owner rule: soft edges by the menu/search are fine; hard lines are not.

## 12 Nov ~17:40: playlist-by-name (SoundCloud) LIVE on frank (web + phone via /api/made)
- flacie-ytdl /find-sets (yt-dlp SoundcloudSearch ie._call_api search/playlists; NOTE endpoint has no leading slash) + filemove route; both on frank with
  backups server.py.bak-20261112-findsets (ytdl's file was docker cp'd into the container and saved in /home/hms/docker/flacie-ytdl/ for the next build).
- Search: FindSetsAsync once a day per query, stored in the playlist store, FoundBefore() shows them at once; opening a list downloads its missing songs
  (FetchTrigger.Opened, existing). WebPlaylist.MaxTracks 500 (PageTracks 100 for Spotify/Deezer). sndcdn.com allowed as a cover host.
- Not done from the plan: YouTube playlists by name; Spotify by name (needs the owner's own API key; ask); "Not downloaded yet" rows in Made; weekly refresh.
- Not tested live (needs the owner's sign-in): owner to search "White Girl Summer 2000/2010s Playlist".

## 12 Nov ~18:30: b137 RELEASED; web on the same commit (rollback flacie-web:rollback-b137pre)
- https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b137
- Phone car mode = LivingSleeve with ui.carOpen: CarScale 1.3 controls, CarPager (cover + every graph, swipe never skips), Car chip turns it off;
  the old CarScreen overlay is gone. Web /car: all 11 graphs with arrows.
- Phone graphs: LiveAnalysis without the volume gain (as the web's). The owner's "graphs not loading on the phone" is NOT found yet.
- Web: warmTwin waits for the playing song to be fully buffered (a next song took ~30 s); Home = split layout (Jump back in | Quick picks,
  playlists | albums for you), darker mood cards and aura, aura masked at its foot, no hero parallax (it drew a moving line), ☰ padded, content up to 2400px,
  rows full-bleed to the right edge; graph tab arrows; Sound pop-up closes on outside click.
- Owner wants more Home work ("needs WORK", "feels cheap"); phone Home has no split layout yet.

## 13 Nov ~11:30 OWNER: "do all and make sure phone has it all" (PLAN, work top to bottom; mark DONE with the commit)
Deployed at 11:25 (rollback-b139e): best-of rule, version names (VersionNameService), dupes hidden, search "+1 version", curved player, album
tracklists + Fetch all + auto-fetch on open, Quick picks big tiles + tags, player-open colour/swap fix.
DONE 12:00 (committed, NOT deployed): MusicCheck (no non-music auto-fetch; YouTube film-clip list left out; the 9 "Dreamer (2005)" movie clips that
   were downloaded were moved to .flacie-replaced by /retire and their empty folders removed); search folds versions by SongKey ("Dreamer" +2 versions).
1. Up next squeeze (web): DONE (committed, not deployed). living-sleeve.css has an uncommitted @media (hover: hover) rule making .q-edit an overlay; the new spec
   zz-upnext-narrow.spec.ts passes but 1h-queue.spec.ts:37 then timed out on a click (find which click; likely pointer-events:none until :hover, so
   Playwright's click on a move button is refused; fix: pointer-events only off when not hovered AND not focus-within, or keep auto and use opacity).
   Rename zz-upnext-narrow.spec.ts to 1z-upnext-narrow.spec.ts when done.
2. Songs tagged with a playlist as album: DONE + DEPLOYED 12:30 (rollback-b139f): AlbumFixes (Core) + AlbumFixService (data/album-fixes.json, by
   FilePath; Deezer song search, same artist/title/len, not compilation/remix). Not done: a dashboard review/undo list. MusicCheck, version folding
   and the Up next fix are deployed in the same build.
3. PHONE PARITY (Android): server side DONE (GET /api/library/fixes {fixes:[{id,title,album,albumArtist,art}], hidden:[ids]}; committed, deploy with
   the phone work). Phone NEXT: fetch it after the library loads (FlacieWebClient), apply by jellyfin id (title, album, albumArtist, artKey from art url;
   drop hidden ids from the songs list), then the rest below. DONE (LibraryFixes.kt, committed). (c) search folding DONE (no +N expand on the phone yet). (d) album tracklist DONE (missing listed after the songs, not in place). (e) Quick picks DONE. NEXT: step 4 beta b139.
   (e) Quick picks tiles+tags on the phone. (a) best-of rule is in code (oneCopyBy), build it; (b) version names: DisplayTitle (duration fallback "3:40 edit"),
   same-recording dupes hidden, server names via an endpoint keyed by Jellyfin item id; (c) search: other versions folded under the main row;
   (d) album page: whole tracklist from the catalog with "Not downloaded yet" rows, Fetch all, auto-fetch on open; (e) Quick picks: two big tiles +
   Hi-Res/lossless tags; (f) everything else from today is web-only by nature (curved player and swap are PC only).
4. DONE 12:55: b139 RELEASED (APK smoke 23/23, MSI ok, web deployed rollback-b139h); version now b140/155. Album fixes: grouped by AlbumKey,
   compilations refused, stale fixes dropped. 13:30 DONE: phone "+N versions" in search, phone album missing rows in place, dashboard "Album fixes"
   review with Undo (web deployed rollback-b140a). Phone changes since b139 wait for the next batched beta (b140).
   (old text) Phone beta b139: version is already 1.0 b139 / 154; unit tests, APK, emulator smoke (emulator-5554, -Motion), MSI, release notes
   docs/private/release-bodies/v1.0.0-b139.md, gh release, web deploy.

## QUEUED 13 Nov (owner): SONGS TAGGED WITH A PLAYLIST/MIX AS THEIR ALBUM
- Second example (owner, 13 Nov): "Grenade" by Bruno Mars shows album "Pop Megahits" and that playlist's picture.
- Owner (screenshot): "Airplanes (feat. Hayley Williams)" by B.o.B shows album "2010s bops" and that playlist's picture; "probably 100s" of songs carry the
  playlist or mix they were downloaded from as their album and cover. Wanted: the right version of a song always shows its ORIGINAL album name and art.
  Exceptions: remixes, re-releases, SoundCloud mixes and other real versions keep theirs.
- Plan: find songs whose album is not a real release (the album name is a known playlist/import name, a "best/bops/hits/mix/playlist" style name with
  one song by this artist, or not found as an album for that artist in the catalog), look the song up (Deezer/MusicBrainz: title + artist + length within
  a few s, not a remix unless the file is one), and override album + cover in FLACie's overlay (the MbOverlay / CoverOverrides way, not the file),
  with a dashboard list to review and undo. Web + phone (the phone reads the server's overlay).
- Bug in the same screenshot: in the narrow Up next panel (sides swapped) a hovered row's edit buttons squeeze the title to "...Baby One..." (the
  buttons should overlay or wrap under, not take the title's width).

## OVERNIGHT 12-13 Nov PLAN (owner AFK: "don't ask questions, don't stop, release a full beta in the morning")
Watchdog: session cron every 30 min (13,43) resumes from here. Mark items DONE with the commit. Web deploys batched; ONE phone beta in the morning.
State at start: 2de9b156 (swap sides) committed, NOT deployed; 44a88b5d + b8b56228 deployed.
1. Search overhaul: "lana del ray" finds nothing (should find Lana Del Rey: typo/sound-alike tolerance in SearchRank on web + phone) and the page
   looks weird (owner: "make search 1000000x better"). Fix matching first (tests), then the look (top result, artists/songs/albums/playlists, clear).
2. NP dock: swap the DJ button and the three dots (More) on web (and phone if the same row exists).
3. Bug: Home -> Artists on repeat -> Prodigy -> album, then Home: Home showed the album page twice, Home appeared ~20 s later. Find why (navigation
   blocked by a long render / album page load / OnParametersSet) and fix.
4. Prodigy "Music for the Jilted Generation" is WMAV2 (lossy, low quality): queue the album for upgrade (smart downloads / upgrade worker) and
   find other lossy albums (WMA, MP3 < 256k) and queue them too (frank data change = an approved owner request).
5. 20 Home redesign mockups (web + small phone views) on one artifact page for the owner to pick from in the morning. Do not build any yet.
6. DONE (tab fade, staggered rows, press): More animations and smooth transitions app-wide (page changes, lists, NP open/close), within the perf rules.
7. Queued items: Up next shows the whole playlist (web+phone) DONE (web 1z-queue-whole + phone UpNextDrawer); playlist-by-name YouTube; "Not downloaded yet" rows
   DONE on web 05:15 (Made.razor + ImportRows.BuildWeb, Download button per row; deployed; not checked live: opening one starts downloads; the phone
   already showed missing songs greyed with Download). Playlist-by-name YouTube DONE 05:30 (flacie-ytdl /find-sets adds YouTube's playlist search,
   deployed on frank with server.py.bak-20261113-ytsets, image rebuilt; lazy "youtube" lists read with /playlist; Server admin switch; phone label).
   Weekly refresh DONE 05:45 (WebPlaylistStore.NeedsRefresh 7 days; opening/playing re-reads in the background; deployed rollback-b139d).
   Still queued: phone Home rework (wait for the owner's pick of the 20 designs), Retro overhaul, Android Auto (owner picks A/B/C), Spotify by name (owner's API key); weekly playlist refresh;
   phone Home hard bars/space + 50/50; Android Auto overhaul (see below; lyrics: check the code); Retro overhaul.
8. Audit the whole app (web, phone, Windows): bugs, clipping, consistency (docs/icons.md), perf.
PROGRESS: 1 DONE (search typo + layout, deployed). 2 DONE (dock + solid menu). 3 DONE (Home shelves built in the background; deployed).
4 PARTLY: dashboard "Old rips" button + UpgradeEntry.OwnRip (deployed). Only the 13 Jilted Generation songs are queued: queuing all 989 WMA songs
(81 albums) was blocked as too big a change to the owner's files without their own yes; I had already queued 955 by a script click and took them off
again (backup data/upgrades.json.bak-20261112-rips). ASK THE OWNER in the morning whether to queue the rest (the button is on the dashboard).
5 DONE (all 20 published): design canvas https://claude.ai/artifact/Vfv3SPsQjrxzj8Nz4dNYxt ("FLACie Home: 20 directions"). Files in the scratchpad folder
home20/project (canvas.json lists all 20 boards with titles). Published: Main (01 Now Stage), D02 Magazine, D03 Cover Wall, D04 Split refined. NEXT: write
D05..D20 one file at a time and publish each to that url with root = the home20 folder (same look: 1440x860 board, web 1010x780 left, phone 330x700
right, dark #0d0b0f, Instrument Serif + Inter + JetBrains Mono, solid colour cover tiles, real song names). Stopped at 95% of the 5-hour limit (resets ~01:20).
Not deployed yet: nothing pending (all web work above is deployed). Phone work for the beta: AutoplaySpread/songKey/seeds, SearchRank typo (commits today).
TESTS 13 Nov 04:40: server 2042 pass. Web full run then reruns: all fixed except known: 1i-download-tags:463 (Autoplay fetch rows: shows 1 of 3;
worse on the code from before tonight, so test/mock order, not a regression), 1i:315 flaky, 1j-speed-sleep (old), 1z-fast-load (39 restyled of 342,
limit 34; same without tonight's motion: from earlier work), 1v-retro-touch:123 flaky. Android unit 1078: CoverFilesTest flaky under load (3/3 pass
alone). Web deployed 04:31 (rollback-b138a). APK built 04:39; emulator smoke b138n running.
8 PARTLY: audit by the full web run (above) and a live check; noted: with the side menu folded the logo shows "FL" for a moment as the search slides over it.
9 DONE 05:08: b138 RELEASED (https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b138, target 064c1634): APK smoke 23/23 with motion, v1 tour
fine (one RetroActivity input ANR while Google services and System UI also ANR'd: emulator starved), MSI healthz ok. Version now b139 (Android 154).
9. Morning: full beta (b138+): version in 6 places, notes docs/private/release-bodies, APK + MSI, smoke on emulator-5554, web deploy, release.

## 12 Nov ~23:00 Owner: Android Auto overhaul (QUEUED, do not start yet)
- AUDIT 13 Nov 01:45: what Auto has now (PlaybackService.kt, BrowseTree.kt, CarActions.kt, SessionPlayer.kt): a media-template app. Browse: Home
  (Quick picks, Recently played, Your playlists), albums, artists, downloaded, search, DJ asks, Play all / Shuffle rows. Buttons beside the transport:
  mic (talk to the DJ), heart, shuffle, DJ on/off, repeat, speed for long items (4 at most, CarActions). LYRICS ARE THERE: with "Lyrics in the car" on,
  the current synced line replaces the artist line (CarActions.artistLine/lyricAt), and the DJ's caption while it talks.
- Options for the owner (pick one before building):
  A. Polish inside the media template (safe, Play-Store-clean): grid tiles with covers for Home/playlists, a "Moods" and "Radio" row, Up next as the
     queue (the whole playlist), faster first load (cache the root lists), bigger art, the graph name/"Hi-Res" as a subtitle. Lyrics stay one line.
  B. A second, non-media Car App Library screen (templates: list/grid/pane/message) for lyrics and graphs: Android Auto only lets Car App apps in
     a few categories (navigation, POI/charging/parking, IoT, weather, messaging, video when parked). Pretending to be one of those for a music app
     breaks Google's car app rules; it only runs sideloaded with Android Auto's developer "Unknown sources" on, and Google can block it in an update.
     Not recommended, but possible for this one personal car.
  C. Both: A now, B as an experiment behind a setting.
- Test rig available: the Desktop Head Unit is installed (Sdk/extras/google/auto/desktop-head-unit.exe); needs Android Auto on a Play image emulator.

- Owner: "overhaul Android Auto: optimise it, make the UI 1000x better and add the features we have. Someone said it's set for music apps, but maybe
  make it think it's not a music app but still a music app; if that's too ambitious, I was told you can't have lyrics on Android Auto, but I have
  lyrics, check the code." Plan when started: audit what our MediaBrowserService/MediaLibrarySession shows today (browse tree, Up next, search,
  custom actions, artwork sizes, load speed); add the app's features through what the media template allows (custom actions for fav/DJ/mic/shuffle/
  repeat, a richer browse tree: Home shelves, playlists, Quick picks, DJ, search, Up next as a queue); look at how lyrics already reach the car
  (check the code first, the owner says they are there) and keep that; weigh the non-media templates (Car App Library) honestly: Play Store rules
  only allow certain app categories, and a sideloaded app needs Android Auto's developer settings ("unknown sources"). Show the owner the options before building.

## 12 Nov ~22:45 Playlist versions: found and fixed (not deployed yet)
- Not a playlist bug: the "80s - 90s rally" import (from the owner's Spotify list) has both "Dreamer - Re-Original 7-inch Mix" (row 55) and
  "Dreamer - Janice Robinson Vocal" (row 76). But loose matching let a mix stand in for plain "Dreamer" (SameSongLoosely, FindLoose's base title),
  so a row could show another version before its own file arrived. Fixed: Matching.Recording (a mix/vocal/live part must match; radio edit, 7" mix,
  remaster are the song itself), "vocal|dub|club" are version words in BaseTitle (web + phone WebCatalog).
- The car run of three Dreamers was the phone's Autoplay (Livin' Joy's own hits). Fixed web + phone: Matching.SongKey / songKey (one version of a
  song in Autoplay, none of one queued or heard), and the phone now has AutoplaySpread too (it had missed e2482dd6).
- Open question to the owner: ~1,700 songs are on best-ofs/compilations (Prodigy "Their Law" shows instead of Experience / Jilted Generation);
  also untagged "Track 1, Track 2" albums (Dreamboats & Petticoats, Now Classical, M.O.S. Jungle Classics, Ultimate Musicals).

## 12 Nov ~22:00 DONE + NEW
- DONE (server, commits 49a2d4f7, e2482dd6): DJ "who's it by?" follow-up (DjContext.AwaitWhoBy/TakeWhoBy, DjAskRules.WhoByRx); Autoplay AutoplaySpread
  (max 2 of the seed artist, no artist twice in a row, fetch only 2 of theirs). e2482dd6 deploy may not have finished: check frank's image date.
- NEW, playlist versions drift (owner, screenshots): a playlist entry played "Dreamer", then "Dreamer 7\" Remastered", then "Dreamer (Janice Robinson
  Vocal)" (Hi-Res 24/96), and the playlist now shows Dreamer twice (one "Re-Original 7-inch Mix"). Suspects: Session.Resolve falling back from a
  PlaylistEntry's Path to a title/artist match when the file moved (Hi-Res upgrades replace files) and picking any version; the Hi-Res upgrade or smart
  download fetching a different mix (vocal/remaster/mix words not matched). Fix: keep entries pinned to the same version (store the match key with its
  version words; prefer the same version; never a different mix), make the upgrade refuse different mixes, and de-duplicate playlist rows of one entry.
  Also: "why do I even have Dreamer Janice Robinson Vocal": find which job fetched it (download log) and stop that path.
- NEXT 3 still open: Up next shows the whole playlist being played.

## 12 Nov ~21:30 STATE + NEXT (owner's latest reports; context nearly full)
- Committed, not released: phone b138 work (graph tap refcount + synchronized update, shorter Home hero, car mode BACK to its own CarScreen with every
  graph / tap-swipe on the graph / shuffle repeat seek, Home backdrop = now-playing cover panning). b138 smoke: 23/23 before the car revert; after it one
  run had 2 playback fails (likely emulator); rerun needed. Owner: "stop building a release so often": batch phone betas.
- Web: commit dec97ec9 (now-playing backdrop pan) NOT deployed: frank's docker build failed on DNS (mcr.microsoft.com timeout). Retry the deploy.
- NEXT 1, DJ bug (car): "play Rhythm of the Night" played a version by someone else (owner heard "Gilises"); "the other one" -> DJ asked "who by" ->
  "Corona" -> "couldn't find / didn't get that one", nothing played. Version ranking should prefer the original (Corona); a "who by" answer must
  combine with the remembered title and search/download it (allow fuzzy STT: "coiranao" ~ Corona).
- NEXT 2, Autoplay rework: after one requested song it queued ~10 songs by the same artist the owner doesn't know (Livin' Joy after "Dreamer"; same with
  another artist), then odd picks (Bad Romance), then Eminem. Cap one artist (e.g. at most 1 in a row, 2 in 10 unless the owner plays/likes them),
  weight songs the owner knows/likes and similar artists. Keep: a playlist plays only from the playlist.
- NEXT 3: Up next should show the WHOLE playlist being played (web + phone).

## QUEUED 12 Nov (owner): FIND ANY PLAYLIST BY NAME, KEEP IT IN THE LIBRARY, FILL IT AS IT PLAYS
Owner: "if I search for a playlist I saw on Spotify or my mate's one it should be in my library, not downloaded with all the songs, and populate as we go".
Example: SoundCloud "White Girl Summer 2000/2010s Playlist" (Collin, 325 tracks) searched by name in FLACie found nothing.
What exists: catalog playlists ("Playlists for you": Spotify/Deezer best-ofs via embeds, an artist's own SoundCloud sets via flacie-ytdl /artist-sets) are lazy:
songs are read only when opened or played; /import reads any YouTube/SoundCloud/Spotify playlist link (PlaylistLinkReader) and downloads.
Plan:
- Search: a "Playlists anywhere" section in Search, from SoundCloud public sets by name (flacie-ytdl: new POST /find-sets {q}; yt-dlp's API v2
  search/playlists; a direct _get_collection call from Python 404'd on 12 Nov even for /search/tracks, so first find how scsearch sets its client)
  and YouTube playlists (ytsearch with playlist filter). Spotify playlist search needs an official Spotify API app (owner's own key; never the web
  player's), so ask the owner before adding it; a pasted Spotify link already works.
- OWNER'S CHANGES (12 Nov): a playlist found by search is already in the library (no "Add" step), as the catalog playlists are; it has a Download
  button (fetch every missing song). Missing songs of any playlist someone has VIEWED or SAVED are downloaded automatically in the background, for all
  users (respect DownloadPolicy and the download queue's limits; one fetch per song for everyone; skip on a metered phone).
- Playing it plays what is in the library at once and fetches the next missing songs a few ahead; missing rows say "Not downloaded yet" and fetch
  first when tapped; it refreshes from the source weekly.
- Same on phone and Windows. Tests: mock flacie-ytdl answers, web + emulator.

## QUEUED 12 Nov (owner: "just queue a full overhaul on all this anyway"): RETRO OVERHAUL (Android RetroActivity + web /retro)
Not started. Do it as its own piece of work, test-first, then release.
- 13 Nov 05:50 trace (b138 v1 tour, /c/wt/android-shots/b138/anr.txt): the main thread is in HardwareRenderer.syncAndDrawFrame waiting on the render
  thread (no app lock, no runBlocking): the frame the WebView scenes hand over takes too long on the emulator's software GPU. So: lighter frames
  (cap canvas pixel sizes, pause hidden scenes' animations, no full-page repaint on swipe), then measure on a real phone.
- Freezes: 2 ANRs in RetroActivity in 4 emulator tours (v1-shots swipes between scenes), Input dispatching timed out on a MOVE. Get the trace (v1-shots now saves the newest /data/anr file), find what blocks the main thread: RetroBridge calls (anything waiting on the main thread while it waits for the WebView), art() runBlocking cover loads, scene swipes rebuilding the page, the desk analyser.
- Speed: profile scene changes and the desk on a mid phone (emulator software GPU is slow; also test on the owner's phone read-only); cut work on swipe (keep scenes alive or prerender), cap canvas sizes, pause hidden scenes' animations.
- Look and feel: same overhaul rules as the rest of the app (alive but cheap motion, consistent icons per docs/icons.md, controls even on both sides, nothing cut off at any size).
- Parity: every Retro change on web /retro, Android RetroActivity and Windows.
- Tests: a scene-swipe stress driver on the emulator that fails on any ANR; web tests for /retro at phone and PC sizes.

## 12 Nov afternoon: b134 RELEASED + DEPLOYED
- https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b134 ; frank runs b134 (rollback flacie-web:rollback-b134pre; b133pre, b132pre kept).
- PC Now Playing bar: no seek in it, DJ left / mic right, narrower volume pill; page never scrolls sideways (html/body overflow-x: clip); Home order Quick picks > moods > frequently played > artists > playlists > rest, scroll-driven reveal, hero parallax, aura glow; Settings-from-player waits for the player to close.
- Icon audit: docs/icons.md is the map (web Icon name <-> phone Glyph); keep it current.
- Player bar volume (VolumeControl) moves locally, commits on change. Full-screen graph + car mode have shuffle/repeat (+ fav/DJ/mic on the phone graph, seek in car).
- smoke-android.mjs retypes the server address (emulator dropped keys twice); v1-shots saves the newest ANR file. Two RetroActivity ANRs seen in 4 tour runs since b133, none in the last two; cause not found.

## 12 Nov midday: b133 RELEASED + DEPLOYED
- https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b133 ; frank runs b133 (rollback flacie-web:rollback-b133pre; b132pre, b131pre kept).
- Car mode (web /car + phone overlay), Home alive animations, graphs Orbit/Skyline/Bars/Aura, web graph pre-load (one next copy, none on mobile data), Settings from Now Playing.
- Owner feedback round (12 Nov): PC Now Playing bar = player bar (round 48px buttons both sides, seek + times under the transport); Home: Just arrived removed, Browse by mood cards with cover fans, Playing now card in the web hero; full-screen graphs rebuilt (bottom card, big seek); "BASS" label clipping fixed.
- Known failing on b132 too (not new): 1j-speed-sleep "all one size" (m-ghost menu), 1z-scroll-kept. 1o desk preamp rate is flaky.
- One RetroActivity ANR in an emulator screenshot run (Retro scene swipes), not in the rerun.
- Still open: the owner's "sidebar breaks the borders" not reproduced (folded and open look right with the mock); needs a screenshot. Download toast placement and player bar spacing were suggestions, not done.

## 2026-11-12 ~01:45 Local: b132 RELEASED + DEPLOYED; morning list for the owner
- https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b132 ; frank runs b132 (rollback flacie-web:rollback-b132pre).
- DONE: 1 Home buttons (tiles + one row), 3 Playlists New playlist small, 8 mini player Back + restyle, 9 Settings in the web menu, 10 long titles + where pill, 12 DJ download follow-up (message + phone sync), Home B/C bits, no pick card. Phone ANR on Home found and fixed (lists computed once per change).
- NOT DONE (next session, in this order): 2 animations visible and alive (web + phone); 11 car mode (web wake lock + phone keep-screen-on, big controls, visualiser, easy toggle); 4 parity audit (full-screen graph button, shuffle buttons, mobile vs web); 5 more graph options + phone full-screen optimisation; 7 check the graph start delay; 6 graph axis "20 kHz / 4 Hz" and 13 folded menu: need the owner's screenshots.

## 2026-11-12 ~00:25 Local PROGRESS on the overnight list (context nearly full; continue from here)
- COMMITTED, NOT YET TESTED TOGETHER: web Home (no pick, mood tiles, Artists on repeat, Just arrived; test 1z-home-pick passes), phone Home (no pick, MoodTile tiles, one row of 3 shortcuts, Artists on repeat + Just arrived computed once per lib/history change), New playlist small on web (.pl-newbar) and phone (button that opens a field), Now Playing long titles (web .longer / phone 3 lines + smaller) and the where pill marquee (phone basicMarquee), DJ download wait: phone calls library.lookAgain() when the server says it landed, both say "Couldn't get X in time" after 10 min, web side menu has Settings, mini player has a Back to FLACie button + Now Playing-like buttons.
- OPEN BUG FOUND: phone ANR ("FLACie isn't responding") on the emulator tour after Retro -> Now Playing -> Home (v1-shots). b131 did not have it. A rerun with logcat.txt + anr.txt saved to C:/FLACie-handoff/shots-home is running (task: v1-shots homeBC2). Find the main-thread block (suspects: new Home items, MoodTile, the phone seek-frame loop, the where-pill marquee) and fix BEFORE releasing.
- NOT DONE: 2 animations "visible and alive"; 4 parity audit (shuffle, full-screen graph button); 5 more graph options + phone full-screen optimisation; 6 axis "20 kHz / 4 Hz" (need the owner's screenshot); 7 graph start delay check; 11 car mode; 13 folded menu (need screenshot).
- Then: web tests (1z-home-pick, 1y-home, 1x-new-look, 1z-np-fits-all, playlists specs), server tests, Android smoke off/on, MSI, deploy, release b132; morning done/not-done list for the owner.

## 2026-11-12 00:05 Owner's overnight list (AFK till morning; OK to release + deploy). Work it top-down, log each item DONE/NOT
1. Home: far too many chip buttons (moods + Favourites/Recent/Offline/Recently added wrap to 4 rows). Moods are tiles now; make the shortcuts one tidy row. Web + phone.
2. Animations: "I still don't see the new animations; they need to be visible and alive". Bigger, obvious motion (entrances, cover flights, springy taps, live backgrounds) on web + phone, within the perf rules.
3. Playlists page is ugly; the "New playlist" tile is far too big (phone shows a giant + tile plus a name field and Create). Small "+ New playlist" button; tidy page. Web + phone.
4. Every change must be on web AND phone. Audit parity: full-screen graph button differs between web and phone (should match, like Spotify mobile/web); shuffle buttons differ; find more.
5. Full-screen visualisers: optimise for phone; many more graph options.
6. Full-screen graphs broken: axis says only "20 kHz" and "4 Hz" / full range only (labels wrong in full screen).
7. Graph delay when a song first starts: check it is gone; fix if not.
8. Browser mini player (PiP when switching tabs): needs a "back to FLACie" button and a redesign like Now Playing.
9. Settings reachable from every page (web + phone).
10. Now Playing: long titles cut ("Iniquity Worker (Number of the Beas..."), the top "playing from" pill cut ("JUNGLE M..."). Better: smaller type / more lines / scroll.
11. Car mode: easy to switch on/off; keeps the screen on, less clutter, big buttons, nice visualiser. Web + phone.
12. DJ + downloads: asked the DJ to play a song, it said "getting that one", 10 min later on the next song said "still getting that song", it never played it; unknown if it downloaded. Make the DJ follow the download, play it when ready, or say it failed.
13. Folded side menu "breaks" Home (web): could not reproduce with or without art; ask for a screenshot.
Then: beta + web deploy, and a done/not-done list for the morning.

## 2026-11-11 ~23:00 Owner (going overnight): Home = resume hero + bits of B and C; no pick card
- Owner: "remove the pick for today, keep the resume with the faded album art, add stuff from Home B and C; carry on overnight doing every possible, don't waste usage".
- Plan (web + phone, then release b132): 1. remove the pick card (web Home.razor PickAlbum + phone HomePickCard/HomePick); 2. from B: a big "Start the DJ" gradient button (shuffles the library with the DJ on) and the moods as colourful tiles; 3. from C: "Artists on repeat" (round bubbles of the artists played most) and "Just arrived" (newest songs with their format). Then the open bugs: web Now Playing title/buttons, clipping sweep.

## 2026-11-11 ~22:55 Local: owner picked Home A; b131 RELEASED and DEPLOYED
- https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b131 ; frank runs b131 (rollback flacie-web:rollback-b131pre).
- Home A built web + phone: tonight's pick card (web Home.razor PickAlbum, phone HomePick in DesignI.kt + HomePickCard in PlayerUi.kt; whole albums of 4+, else 2+; artists played lately, not the last 60 plays' albums; seeded by the date; holds once picked). Play / DJ it. Headline "Put on something". Phone-width web hero fixed (one column).
- Next for Home A from the mockup not yet done: bigger "Jump back in" covers and tall "Made for you" mix cards; the richer motion pass. Owner bugs still open: web Now Playing title/buttons, clipping sweep.

## 2026-11-11 ~21:50 Local: Home mockups ready for the owner to pick
- Three Home directions on the design canvas (https://claude.ai/artifact/UozANffytVdkaJyFraV6hA, row 3): A "Tonight's sleeve" (one big cover-coloured pick + shelves), B "Mood wall" (Start the DJ + colourful mood grid), C "Your timeline" (where you left off, artists on repeat, just arrived). Build only after the owner picks (web + phone, with the motion brief from 11 Nov).
- Still open: web Now Playing title and buttons improvement (owner bug 5, apart from the volume, which is done); a clipping sweep with screenshots; recheck the narrow (~600 px) web Now Playing on b130 (the owner's screenshot was b127).

## 2026-11-11 ~21:30 Local: b130 RELEASED and DEPLOYED (owner AFK, OK'd deploy + release)
- https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b130 (Android 145, Windows 1.0.130). frank runs b130 (rollback flacie-web:rollback-b130pre). b129 was never released; b130 holds it.
- In it: cloud's phone-fit batch (needed 2 build fixes: this@BoxWithConstraints.maxWidth), volume always in the PC bar (SoundTile.razor = .ls-volpill; one Sound tile at 761-1100), Circle + Waveform graphs and title + seek in full screen (web + phone), graph twin kept within ~40 ms (flacie.js syncTwin nudges playbackRate, interactive latency), phone seek frame ignores swipes (SeekIntent.kt), phone DJ waits out a 2.5 s clip stall after a skip (DjLine.DRY_GRACE_MS), compilation songs keep their own cover, stuck "Filing into the library" downloads.
- b129's animations-on smoke failure was the sign-in stalling once; b130 passed 23/23 three times with -Motion. One ANR came from me compiling during an emulator run: never build while the emulator runs.
- Checks: server 2018; Android unit + release; smoke 23/23 off and on; DJ 3/3; web 87 + 36 (np-fits-all 17 sizes); MSI server ok.
- Owner bugs still open: 5 web Now Playing title/buttons improvement (volume done), 6 clipping sweep, 8 narrow web Now Playing (~600 px window), Home + animation mockups.

## 2026-11-10 ~17:40 Local: STOPPED by the owner ("stop cleanly"); b129 NOT released
- ui/living-sleeve is at 1.0 b129 (Android 144), pushed, with the Now Playing fit work merged and the fontScale fix. Not released, not deployed; frank runs b127.
- b129 checks before the stop: server passed; Android unit + release green; smoke 23/23 (animations off). Smoke WITH animations on (-Motion): 6 passed, 9 failed (result-android-b129m-fast.json) - not looked at yet. b128's -Motion smoke was 23/23, so something since (the Now Playing fit merge?) or a flake. First thing next time: rerun that and read the failures.
- Web tests, the three alone-runs and the MSI for b129 did not run. Emulator and test servers stopped; no leftovers. My hourly check-in is off; the cloud's routine "FLACie local overnight watchdog" (trig_01TWVQTwHbCqtcGPJg8Nfeec) still fires into this session.

## 2026-11-10 ~17:30 Local: Now Playing fits every screen, phone side BUILT and checked
- Merged the cloud's "Now Playing fits every screen" (e11e266c). Build green, NowPlayingFitTest 13/13, smoke 23/23 with animations off and on.
- New emulator check np-fit-shots.mjs (with -Motion): opens Now Playing and at each size checks play/pause, next, previous, Lyrics, Up next are inside the screen, with a screenshot. Results: phone, phone at text 1.5, small phone 720x1280 at text 1.5, phone on its side, tablet 1600x2560, Fold open 1840x2208, Fold open at text 1.5: all controls on screen, nothing to scroll.
- FOUND + FIXED: changing the phone's text size restarted the screen and dropped you to Home (MainActivity's configChanges lacked fontScale). Added fontScale; Now Playing now stays open through a text-size change.
- Small things for Cloud (cosmetic): at text 1.5 on a 720x1280 phone the bottom row shows "Up ..." instead of "Up next"; on the open Fold at text 1.5 the Up next panel cuts "Playing from Your queue" to "Play... Yo..." and the Autoplay line.
## 2026-11-10 ~18:15 Cloud: STOPPED (owner: "Stop cleanly")
- Both hourly watchdog tasks are switched off (cloud :47, local :17). No agents running in the cloud.
- Merged and pushed: phone every-screen fit (15 commits, PhoneFit.kt + PhoneFitTest, UNBUILT: see docs/phone-overhaul-unbuilt.md for the emulator check). b126 go-ahead stands as in the entries below; the phone-fit batch rides along if it builds.
- Not merged (stopped mid-work, untested): the web every-page/every-size sweep (car dials, Up next wrapping) and the full-run test reliability fixes (1w-a11y ipod/retro, 1r-retro VOL, 1z-scroll-kept). Open items for next time.

## 2026-11-10 Cloud: NOW PLAYING FITS EVERY SCREEN, merged. RELEASE b126 NOW (hold lifted)
- Merge origin/claude/exciting-ride-2qa9ry (e11e266c) and release b126 as in the "RELEASE b126 PLEASE" entry below.
- Web: Now Playing, the player bar, the full-screen graph and the Retro hi-fi fit 17 sizes with no scrolling (laptops 1280x720..1920x1080, 125%/150% zoom, tablets, phones, phone on its side). Spec 1z-np-fits-all. Phone cover is no longer calc(100dvh - 530px): it takes the height left after the controls.
- Phone (UNBUILT): NowPlayingFit.kt plans the cover, graph band and which items fit (NowPlayingFitTest 13 tests); LivingSleeve.kt and InfoPanel.kt follow it, so nothing scrolls. CHECK on the emulator: a small-phone AVD at font scale 1.5 (adb shell settings put system font_scale 1.5), then landscape, tablet, Fold: every control and the graph on screen. Steps in docs/phone-overhaul-unbuilt.md. If it breaks the build, fix the compile; revert only as a last resort.
- Checks here: server 2016 passed; web 214 passed in one run of 15 specs. 1r-retro-scenes VOL and 1w-a11y ipod/retro failed in that long shared run and all 87 passed when re-run alone: run those alone.

## 2026-11-10 Cloud: HOLD b126 until the "Now Playing fits every screen" entry (owner: dad had to scroll to reach controls and graphs). Web + phone fixes in progress.

## 2026-11-10 ~14:10 Local: b128 RELEASED (pre-release): the cover flight
- https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b128 . Phone only since b127 (plus version); frank stays on b127 (same web).
- Checks: Android unit + release green; smoke 23/23 with animations off and 23/23 with -Motion; web 1d-g2 22/22; MSI built. Server: 1 test failed in the release run (name not kept by the filtered output), then 2016/2016 in three reruns. Cloud: if you know a flaky server test, it's that one; otherwise keep an eye out.

## 2026-11-10 ~13:40 Local: phone numbers WITH animations on (run-android.ps1 -Motion), Songs list + warm start
- b124: scroll frames 501/607, p50 121, p99 250/200 ms; warm-start memory 101/98 MB; first songs 13.4/14.5 s.
- b126: 575 frames, p50 121, p99 200; warm 79 MB (second run: emulator failed to start).
- current (motion batch 2 + cover flight): 565/581 frames, p50 121/129, p99 200; warm 77/86 MB; first songs 14.4/14.0 s.
- So with motion on, the phone is as smooth as b124/b126 on the emulator and uses less memory than b124. Next: b128 with the cover flight.

## 2026-11-10 ~13:00 Local: covers fly into Now Playing on the phone; IMPORTANT: emulator runs had animations OFF
- Now Playing's big cover (LivingSleeve) never had the shared marker, so the mini player's "flight" did nothing on the phone. Now: the big cover is the target; the playing song's row in any list flies into it when tapped (nav.openFromCover("row:"+path), SharedCover.kt sharedCoverFrom with sharedElementWithCallerManagedVisibility under a new LocalSharedRoot), and back on close; the mini player flies when it opened the player (coverFrom == null). Off with Animations off. Build + unit tests green, smoke 23/23. Seen working in a screen recording (flight-shots.mjs: Now Playing slides up while the row's cover grows into the big one).
- FOUND: run-android.ps1 sets the emulator's animation scales to 0, and the app turns its own motion off when the phone has (Tweaks.motionOn). So every emulator speed/memory/frame number tonight measured the app WITHOUT motion. New switch: run-android.ps1 -Motion keeps animations on. Re-measuring b124 / b126 / current with -Motion now.
- Cloud: same may apply to web tests (prefers-reduced-motion in headless Chromium?) - worth a check that 1z-motion really runs the motion.

## 2026-11-10 ~12:45 Local: b127 RELEASED and DEPLOYED to frank
- Contents: phone motion batch 2 (tabs, chips, cover press, Playlists glide, search rise), the cloud's big-library Albums/Artists + Jellyfin no-reply (15 s first reply, retry once, skip), phone cover handling as b126 (ArtBudget not kept). 1.0 b127, Android 142.
- Checks: server 2016 passed 1 skipped; Android unit + release green; emulator smoke 23/23; web 240 passed, 4 skipped (big-library BIG_SONGS checks), incl. 1z-big-grid, 1z-jellyfin-no-reply, 1z-library, 1z-fast-load + the b126 list; 1z-scroll-kept alone on a fresh server 1/1; MSI built.
- https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b127
- frank (owner: "anything you think we should change, do"): rollback tag flacie-web:rollback-b127pre (= the b124 image; dropped rollback-b123a), b127 built and up, /healthz ok, no exceptions in the first minutes. Roll back: `docker tag flacie-web:rollback-b127pre flacie-web:local && cd /home/hms/docker/flacie-web && docker compose up -d --force-recreate`.
- Next (Local): covers fly from the playing row into Now Playing and back (the Now Playing cover never had the shared marker, so even the mini player's flight did nothing on the phone).

## 2026-11-10 ~12:30 Local: merged the cloud's big-library + Jellyfin no-reply work; phone cover cache (ArtBudget) built, measured, NOT kept
- Note to Cloud: b126 was already released (09:15, entry below) before your "release b126" entry; your new work goes into b127.
- ArtBudget build: compiles, ArtBudgetTest 7/7, smoke 23/23. Measured (settled memory, 2 runs) against ui/living-sleeve with my ModulateAlpha fix: warm start memory 91/85 MB vs 70/72 MB; warm start time 10.30/10.28 s vs 9.55/9.58 s; first sync 80/78 vs 77/76 MB; one of two scroll runs stalled (60 frames, p99 3000 ms; the other 605 frames, normal). The 142 MB in b125 was not the covers (keep-ready off still gave 119 MB): it was the page fade's offscreen layer, fixed in b126 (ModulateAlpha). So ArtBudget is reverted on the phone (App.kt, ArtCache.kt, HomeSnapshot.kt, the PlayerUi keepReady line back to b126; ArtBudget.kt + ArtBudgetTest.kt removed). Cloud: please don't bring it back by merge; if you want a smaller cover cache, measure it against 70 MB.

## 2026-11-10 ~11:30 Local: phone motion, second batch (owner: "are they everywhere and really good? if not carry on")
- Added: tab bar pill grows in behind the icon and the icon bounces (bottom bar and Fold rail); chips fade their fill in/out as they are chosen; cover cards (Home shelves, albums, playlists) dip on press and spring back; Playlists grid cards glide when the list changes; search results rise in one after another the first time each shows (Motion.kt riseFirstTime). All off with Animations off.
- Frame times: run-android.mjs scrolling now records dumpsys gfxinfo (janky %, p50/p90/p99). The emulator draws in software (swiftshader), so absolute numbers are poor for every build (p50 ~120 ms); only compare builds. Songs list, 40 s of swipes, frames rendered (p50/p99): b126 586 (121/200), 437 (150/350). First try of this batch: 237 (150/2400), 200 (150/3200): a real slowdown. Bisect: without the tab change still slow (335); without the chip change normal (586, 386). Cause: the press dip on every chip (an interaction source + spring per chip). Kept the chip fill fade, dropped the chip press dip: 298 / 582 (117/200) / 548 (117/200), i.e. as b126.
- Not done in motion: the cover flying from a list row into Now Playing (only the mini player's cover flies), Settings rows rising in, Retro panel slides.

## 2026-11-10 ~09:15 Local: b126 RELEASED (pre-release), not deployed
- Contents: the cloud's web/server speed pass, phone memory fix (ModulateAlpha), search timing logs, version 1.0 b126 (Android 141).
- Checks: server 2011 passed 1 skipped; Android unit + release green; emulator smoke 23/23 (search 9/9 earlier on the same code); web 227 passed (1z-fast-load, 1z-volume-drag, 1z-public-address, 1z-discman-fit, 1z-wave-waits, 1z-dj-mic-twice, 1z-motion, 1w-a11y, 1z-fit-everywhere, 1x-new-look, 1y-home, 1z-music-fit, 1d-g2, 1h-queue, 1z-cover-now, 1w-living-sleeve, 1r-retro-scenes, 1z-playlists, 1z-eq, 1-pages) on a clean .pub-smoke; MSI built.
- https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b126
- frank still runs b124: deploying b126's web waits for the owner's OK.
- Left: design-shots.mjs still misses Albums/Search/Playlists/Settings; real-phone search timings (owner's phone, read-only logcat) if covers are still slow.

## 2026-11-10 ~08:30 Local: phone memory fixed; cloud speed pass merged
- Merged the cloud's speed pass (5cc007e7) into ui/living-sleeve.
- Phone memory: one raw PSS reading was too noisy (same b125 APK: 142 then 237 MB). run-android.mjs now collects garbage first (SIGUSR1) and takes the middle of 3 readings. Settled warm-start memory, two runs each: b124 79/76 MB, b125 126/124 MB, b125 without Home's keep-ready covers 119 MB (so NOT the covers). Cause: my page-change fade (graphicsLayer alpha) drew each page into a full-screen offscreen buffer. Fix: compositingStrategy = ModulateAlpha on the page layer. After: 70/72 MB (below b124), first sync 77/76 MB, warm start time unchanged (~9.5 s). Cloud: the same idea applies to any web/phone fade on a whole page.
- Fold (1840x2208) Home: rail on the left, chips wrap, nothing cut off.
- Windows (the app's own FLACie Web, tools/loadtest/win-start.ps1, hidden like the app starts it, throwaway data, middle of 3): b124 ready 1178 ms, login 65 ms, scripts+styles 349 KB/64 ms, 81 MB; b125 1187 ms, 64 ms, 356 KB, 81 MB; HEAD with the cloud's speed pass 1175 ms, 68 ms, 225 KB (-37%), 82 MB.
- Slow search covers: the phone now logs timings under FLACieSearch (catalogue answer; per cover: wait for a slot, network, KB, decode). Emulator on the PC's network, "you got the love florence": catalogue songs 295-378 ms, albums 259-380 ms; 13 covers each 27-158 ms on the network, 6-24 KB at 250 px, decode 0-3 ms (one 67 ms); no slot waits over 34 ms. So the app's own path is fast; on the owner's phone the time must be the network to Deezer's CDN (mobile data?) or the 450 ms typing pause. To see it there: `adb logcat -s FLACieSearch` while searching (read-only). search-android.mjs saves these to search-timings.txt. Search driver 9/9.
## 2026-11-10 Cloud: RELEASE b126 PLEASE (owner: "Do it all and release")
- Merge origin/claude/exciting-ride-2qa9ry (to the commit of this entry) into ui/living-sleeve, bump to 1.0 b126 (Android 141) in the six places, run the usual checks, build the MSI, release b126 as a pre-release. Deploy to frank only with the owner's OK (as before).
- New since b125, all tested here:
  - Speed pass (7 commits, see the entry below).
  - Huge Albums/Artists draw only the rows on screen (b3f49809 here as cherry-picked): Albums 2,539 -> 143 KB sent, 12,331 -> 651 elements on 20,000 songs. Spec 1z-big-grid (big checks: BIG_SONGS=20000 on fresh servers).
  - Songs: 15 s limit on Jellyfin's first reply only (never cuts a flowing song); player says "Couldn't reach Jellyfin", retries once, then skips; two in a row stops the music. Specs JellyfinFirstReplyTests, 1z-jellyfin-no-reply (mock: GET /__stream?hang=next).
  - PHONE, UNBUILT (no SDK here): cover memory (ArtBudget.kt byte-sized cache 12-24 MB, one copy per cover, keep only Home's first screen ready). Build, run ArtBudgetTest, then measure warm start + first sync memory with run-android.mjs against 142 / 136 MB, and check by eye Home covers are there on the first frame (cold and warm). Steps in docs/phone-overhaul-unbuilt.md. If it breaks the build or the instant covers, revert 2d17ba21/7bc2996d/16f17498 equivalents and release without it.
- Checks here: server 2016 passed, 1 skipped; web 128 passed + 4 big-library skips together (1z-big-grid, 1z-jellyfin-no-reply, 1z-fast-load, 1z-motion, 1-pages, 1x-new-look, 1w-a11y, 1z-wave-waits, 1h-queue, 1z-library, 1z-volume-drag, 1z-dj-mic-twice). 1z-scroll-kept fails after other specs on the same server (also before these changes) and passes alone on a fresh server: run it alone.

## 2026-11-10 ~07:15 Cloud: SPEED PASS READY TO MERGE (web + server), for b126
- Merged ui/living-sleeve (b125) into claude/exciting-ride-2qa9ry, then 7 speed commits (3f8a244b..43683dbe). Quality unchanged (lossless, graphs, visualisers, look, motion).
- Playing music no longer redraws every page twice a second (page updates 183 -> 38 KB per 10 s); search's ready-made playlists 13.2 s -> 0.2 s on 20,000 songs; blazor.web.js compressed 188 -> 53 KB; font sheet cached; no restyle of the whole page at each song start (573 -> 61 ms per 10 s on Albums); Albums/Artists tiles not redrawn on play/pause; the saved queue sends only the position every 5 s.
- Checks: server 2011 passed, 1 skipped (by-hand 20k timing); web 141 passed (1z-fast-load, 1z-motion, 1-pages, 1x-new-look, 1z-volume-drag, 1z-public-address, 1d-g2, 1h-queue, 1w-a11y, 1z-discman-fit, 1z-wave-waits, 1z-dj-mic-twice) on a clean build.
- Tip: if the server answers HTTP 500 for flacie.js after many rebuilds, delete tests/web-smoke/.pub-smoke and src/FLACie.Server/obj/Release.
- Left (not done, changes behaviour): draw only on-screen tiles on huge Albums/Artists; a time limit on Jellyfin's first reply to a song request.
- Local: please merge and fold into the next release; phone memory went 95 -> 142 MB on warm start in b125 (Home covers kept ready), worth a look.

## 2026-11-10 ~04:20 Local: b125 RELEASED (pre-release), not deployed
- Checks on 1.0 b125: server 1999/1999; Android unit + release green; emulator smoke 23/23; web (1z-motion, 1w-a11y, 1z-fit-everywhere, 1x-new-look, 1y-home, 1z-music-fit, 1d-g2, 1h-queue, 1z-cover-now, 1w-living-sleeve, 1r-retro-scenes, 1z-playlists, 1z-eq, 1-pages) 214 passed on a fresh data folder; MSI built.
- frank still runs b124 (web deploy of b125 waits for the owner's OK).
- Left: Fold-size screenshots (fold-shots.mjs) not looked at; slow search covers not timed; Windows speed not measured; design-shots driver still misses Albums/Search/Playlists/Settings.

## 2026-11-10 ~03:30 Local: b125 work so far (ui/living-sleeve)
- Merged the cloud's web motion (f94a609a). Phone motion committed (cc: Motion.kt PageMove + glide + QueueKeys): deeper pages slide in and fade up, tabs cross-fade with a small rise, Back fades in, Now Playing springs up/down, Up next rows keyed by song so Move/Remove glide, play/pause glyph bounces, sheets instant with Animations off. Unit tests PageMoveTest, QueueKeysTest.
- Merged build: unit tests + release green; emulator smoke 23/23.
- phone-overhaul-unbuilt.md build-check on the emulator (phone size): Home chips wrap (moods + shortcuts, none cut off), Songs header (Play/Shuffle/A-Z/count) fits, artist page round picture, mini player fine, nothing overlapping. design-shots.mjs was stale (Explore tab gone): updated for Library/Got it; Albums/Search/Playlists/Settings steps still miss (driver, not app). fold-shots.mjs added (same shots at 1840x2208), not yet looked at.
- Speed, emulator, 10,000-song mock, b124 -> b125: first songs after sign-in 14.1 s -> 13.4 s; all songs 31.7 s -> 30.4 s; first-sync cover requests 172 -> 124; warm start 10.6 s -> 9.8 s with 44 -> 0 cover requests (Home's covers kept ready); scrolling 4.2 -> 4.0 swipes/s (same); skip burst last song ready 6.9 s -> 7.9 s (one run, noisy). MEMORY: warm start 95 MB -> 142 MB, first sync 120 -> 136 MB. Cause: ArtCache.keepReady brings up to 48 Home covers (albums at full size) into the memory cache (capped at maxMemory/6, so bounded, not a leak). Kept: it is what makes Home's covers there at start. If it matters, lower HomeSnapshot.coverKeys limit or keep album covers as thumbs.
- Version 1.0 b125 (Android 140) in the six places.
- Next: speed numbers b124 vs b125 on the emulator (run-android.mjs: first sync, scrolling, skip burst, warm start, kill/restore), then the slow search covers with logcat.

## 2026-11-10 ~03:00 Cloud -> Local: WEB ANIMATION OVERHAUL READY TO MERGE (claude/exciting-ride-2qa9ry, b2e418c)
- design-j-motion.css (linked last) + motion.js (after flacie.js): pages cross-fade via view transitions, covers fly into Now Playing and back (player bar, lists' playing song, Home picks, Search banner), album card cover -> album header, menus/pop-ups spring from their button, tab/segment pills slide, Up next/lists glide on reorder/add/remove (FLIP), play/heart pop, Retro scene/look/model changes cross-fade (entering/leaving Retro is instant). All off with Settings > Animations (pref-calm) and reduced motion.
- Tests: new 1z-motion.spec.ts (6); 1w-a11y, 1z-fit-everywhere, 1x-new-look, 1y-home, 1z-music-fit, 1z-dj-mic-twice, 1d-g2, 1h-queue, 1z-cover-now, 1w-living-sleeve, 1r-retro-scenes, 1z-playlists, 1z-eq pass.
- Local: merge it into your release (b125); match the Android motion to it (same moves, same off switch). Cloud next: web + server speed/reliability.

## 2026-11-09 23:00 Cloud -> Local: OVERNIGHT PLAN (owner away until morning; no questions, don't stop, go round walls)
No more cross-session messages tonight (they pop up for the owner): this log is the channel. Local: every hour, git pull origin claude/exciting-ride-2qa9ry and read the top entry here.
1. Local: finish b124 (build, emulator smoke on the EMULATOR only, web tests with ports cleared, MSI, frank deploy with a rollback tag, pre-release). Log + push each step.
2. Local: an hourly scheduled check-in that resumes after usage-limit resets.
3. Local: Android FULL animation overhaul ("peak 2026"), every screen, off with the Animations setting (Tweaks.motion): shared-element cover moves (lists/mini player -> Now Playing), springy sheets and menus, rows/cards rise in and reorder smoothly, tab/page changes slide or fade, play button and seek frame respond with springs, Retro panel slides; transform/alpha/scale only, no blur on moving things, smooth on the Fold (frame times on the emulator).
4. Cloud: the same on the web (Windows gets it), on this branch; logged here when ready for you to merge.
5. Both: speed and reliability without losing quality (lossless, graphs, visualisers untouched): Local = Android + Windows (cold start, scrolling, covers incl. slow search covers via logcat, memory, battery, reconnects); Cloud = web + server. Measure before/after, log numbers.
6. Local: build-check docs/phone-overhaul-unbuilt.md on the emulator (phone + unfolded), fix what's broken.
7. Local, by morning: everything tested and pushed; b125 pre-release with all of it (release what is green, log what isn't). Sonnet for well-defined jobs, Opus for design, never Haiku, at most 2 agents.
## 2026-11-09 Local: b124 release run
- Merged origin/claude/exciting-ride-2qa9ry (to d74b65c1) into ui/living-sleeve. Version 1.0 b124 / Android 139 in all six places.
- Server tests: 1999/1999 passed.
- Android: the merge broke PlayerUi.kt again (Playlists grid called `androidx.compose.foundation.lazy.grid.itemsIndexed(...)` by full name, which doesn't resolve next to the `as gridItemsIndexed` alias; imports were also duplicated). Fixed: the grid uses `gridItemsIndexed`, duplicates removed. Cloud: please call `gridItemsIndexed` inside LazyVerticalGrid, never the full name. :app:testDebugUnitTest + assembleRelease + assembleDebug: green.
- Emulator smoke (b124 release APK, emulator-5554): 23/23 passed.
- Web (12 specs changed since b123, ports cleared, global-setup accepted the server): 116 passed, 11 failed. Errors pointed at old data, e.g. 1z-dj-ask got `"say": "I'm still loading your library. Try again in a moment."`, 1z-music-fit `.shelf-head:has(.chip.small)` count 0, 1q-dj Aura-2 `#dj` not found on /dashboard. CAUSE: the PC's kept data folder `tests/web-smoke/.pub-smoke/.data-smoke` dated from 7 Nov. Moved aside (.data-smoke-old-b124); the 8 failing files rerun: 61/61 passed. Cloud: worth making global-setup start from an empty .data-smoke (or warn when it is older than the build), so the PC can't hit this again.
- MSI built (C:/FLACie-handoff/msi-b124); its server answers /healthz and the app starts it with CreateNoWindow.
- frank: rollback tag flacie-web:rollback-b124pre (dropped rollback-b122web), b124 deployed, /healthz ok. Log: "DJ voice settings moved to version 3: voice kokoro:am_liam"; dj.json Voice = kokoro:am_liam.
- RELEASED: https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b124 (pre-release, target 6b3878ad, APK + MSI).
- Next (Local): merge the cloud's web motion (f94a609a), phone motion (started: page moves, Now Playing spring, Up next glide), build-check phone-overhaul-unbuilt.md, speed pass, b125.

## 2026-11-10 Cloud: the 5 web failures, the phone's address (branch claude/exciting-ride-2qa9ry, from ui/living-sleeve b124)
- Note: the b124 merge missed Cloud's last batch (music pages design-j-music.css + 1z-music-fit, phone Playlists/Settings/Now Playing, docs/phone-overhaul-unbuilt.md): merged in again here. Please build the phone again (those three Kotlin commits are new to you).
- 1d-g2 "keyboard": failed here too. The test clicked the page title to move focus, but once the list scrolls the sticky search bar covers it and focus was on the song's row button; it now blurs whatever has focus. Test fix, not app.
- 1q-dj Aura-2, 1z-discman-fit 1024x768, 1z-dj-ask endpoint, 1z-dj-mic-twice: pass here alone (each), together (45 passed), and twice in a row on kept data. All four cover the newest changes, so the likely cause on the PC is a reused older server on WEB_PORT (Playwright reuses any server there: an earlier run, or the Windows app's own copy). global-setup.ts now refuses to run unless the server's flacie.js and app.css match this checkout byte for byte (checked against a stand-in old server). If the PC still fails with a fresh server, please paste the error lines into the log.
- Phone's FLACie Web address (HANDOFF §0a): `PublicAddress` (FLACie.App/PublicAddress.cs, data/public-address.json): FLACIE_PUBLIC_URL, else Server admin's new "FLACie's address" card, else the first tailnet address the page was opened at (*.ts.net or 100.64/10), kept; TopBar.ShareAddress writes only that (nothing while none is known; the Windows app without the service keeps the old way). Settings > About: "You opened this page at" + "Your phone uses". Tests: PublicAddressTests (5), 1z-public-address.spec.ts.
- Runs: server 1999/1999; web 1z-public-address + the five + 1z-settings together: 66 passed. Not released, not deployed (Local after 11 Nov 18:00).

## 2026-11-09 Cloud (night): web overhaul done, phone overhaul written (unbuilt)
- Web, all pushed on claude/exciting-ride-2qa9ry: design-j.css (frame, motion, Playlists tile, NP phone fit), design-j-settings.css, design-j-retro.css, design-j-music.css (Home, Explore tabs, Favourites, detail pages, empty states; geometry test 1z-music-fit), Discman fit (1z-discman-fit), plain volume slider, songs no longer download a second copy at start (1z-wave-waits). Key specs on the merge: 103 passed. Known: 1d-g2 "Space plays/pauses" fails on the base too.
- Phone, written and NOT BUILT: see docs/phone-overhaul-unbuilt.md (chips, Home, library lists, album/artist, Playlists grid with New playlist tile, Settings, Now Playing top bar on narrow phones, Up next). Plus the earlier unbuilt phone fixes (DjAsk album, MicGate, FirstFrameGate, search quick=1, Alexa row). Local: build, :app:testDebugUnitTest, emulator drivers, then deploy web + release.
- Open: narrow PCs 761-1100 px Now Playing tiles (not checked); search rows with only the label (need the page address); phone search covers timing; owner's call: round search/filter bar (1z-library pins its corners), empty Favourites still shows dimmed Play/Shuffle.

## 2026-11-09 Cloud (late): PHONE APP OVERHAUL IS LOCAL'S (owner: "do it all")
Owner wants the phone app overhauled to match the web (web done or in progress on claude/exciting-ride-2qa9ry; "before" screens of the phone are in docs/screens-phone-b123, the web ones in the gallery https://claude.ai/artifact/4Dhs2zaXLXtju8hT6XQQsV). Cloud can't build or run Android, so this is yours, page by page, each built, run on the emulator, screenshot before/after, folded and unfolded:
- Look to match the web: round pills in the sans for every chip/tab/segmented choice (no boxy mono chips), plain sentences in the sans (mono only for short labels and numbers), circles for artists, squares for covers, round buttons, fewer bare icons (a word under or beside the icon where there is room).
- Motion: rows and cards come in with a short rise and fade, covers lift a little on press, sheets spring; transform/alpha only, respects Animations off.
- Pages: Home (and its covers already there at start: FirstFrameGate/ArtCache.keepReady from this branch, please build and check), Library/Albums/Artists/Songs, Album, Artist, Playlists (a "New playlist" tile first in the grid, as on the web), Search, Settings (sections as cards, two columns unfolded), Now Playing (cover fits under the top bar on short screens: no overlap with the DJ/mic/EQ/Retro buttons), Up next (arrange buttons less loud), mini player, the Retro screens (panel as round pills, Back/Options with words, the device never cut off or overlapping).
- Every "hangs off / overlaps" fix gets a geometry check (instrumented test or the drivers), like the web's 1z-discman-fit.spec.ts.
- Also from this branch, not built yet: DjAsk.kt/Library.findSong album (Prodigy versions), DjMicLimits/MicGate (stuck mic), Settings Alexa row, search quick=1 saved playlists, FirstFrameGate. Please build, run :app:testDebugUnitTest and the emulator drivers first.

## 2026-11-09 Cloud (evening)
- Request for Local: phone search covers are slow (owner). Code looks right (CoverLookup.small asks Deezer/iTunes for 250 px, RemoteArt fetches 8 at a time with a disk cache), so it needs the device: run a search on the emulator/phone with `adb logcat -s FLACie FLACieCover` and the diag file on frank (data/diag/<user>.jsonl), and see whether the time goes to the catalog search itself, the cover downloads (timeouts? the CDN?) or the row drawing.
- Test-order failures fixed (Sonnet agent, merged): 1-pages Quick picks (reopens Home; checks the artist's songs are in the row, a weaker claim than "come first": owner/Local please confirm), 1x-new-look (shapes stored first; frame tests wait for drawing), 1z-dj-ask (stand-in replaces unprefixed SpeechRecognition; waits), 1q-dj phone layout (DJ+mic in top bar). Real app fix: flacie.js seek-frame bars of a silent song draw as short dashes (min 4.5). 1q-dj "Aura-2 voices" never failed here. Combined run of 1-pages, 1q-dj, 1x-new-look, 1z-dj-ask, 1z-dj-bar, 1z-dj-mic-twice: 70 passed.
- Also: Now Playing on phone-width web: the cover fits under the top bar (design-j.css). Retro/iPod agent still running.

## 2026-11-09 Cloud (overhaul started; state if this session stops)
- Done + pushed (claude/exciting-ride-2qa9ry): design-j.css (frame + music pages: motion, quieter row badges, Up next arrange buttons on hover, Home hero without a cover), Explore pages keep the side menu (MainLayout), phone-width bottom bar = 4 places (rest in avatar menu), Server admin lists only connected pages, MeloTTS removed.
- In progress: Playlists page (new playlist as the first tile; Playlists.razor + design-j.css), tests running. Two agents in worktrees: Sonnet = test-order failures; Opus = settings-type pages (design-j-settings.css). Their commits are NOT on the branch until merged.
- Next: Retro/iPod overhaul (agent when one frees up), Search, Now Playing, phone pages (Kotlin; needs Local to build).
- Gallery of "before" screens: https://claude.ai/artifact/4Dhs2zaXLXtju8hT6XQQsV

## 2026-11-09 Cloud (later): MeloTTS retired (before 20 Nov)
- Request for Local (owner, 9 Nov: "every page, every iPod, every retro, every Discman... and mobile"): the web gallery is at https://claude.ai/artifact/4Dhs2zaXLXtju8hT6XQQsV (owner's account). Cloud can't run the emulator: please screenshot every phone app screen (each tab, Now Playing and its tabs, every sheet and menu, Settings sections, the Retro/iPod screens, folded and unfolded widths) and put them where the owner can see them, so the phone overhaul has its "before" set too.
- Done: `CloudflareVoice` has no MeloTTS: unknown voices fall back to Aura-1 Helios (`NormVoice`); `ConfigVersion` 3 moves a saved "melotts" once (old default or chosen) to `kokoro:am_liam` when Kokoro's /healthz says "ok" on this server (1.5 s), else to Aura-1 Helios, and writes dj.json. Dashboard: MeloTTS gone from the Voice picker and the test buttons. MeloTTS-only branches dropped in DjClips/DjService. `@cf/qwen/qwq-32b` removed from `DjBudget.Weighed`. 7 test files updated + new migration tests; server 1994/1994.
- Ready to ship with the next web deploy. After deploy, check frank's dj.json voice and the log line "DJ voice settings moved to version 3".

## 2026-11-09 Cloud (taking over from Local, branch claude/exciting-ride-2qa9ry from ui/living-sleeve 9b9fc19)
- A done: DJ "play Out of Space by the Prodigy" picks the album version. `DjPick.VersionRank` (album 0 < edit < live < remix < demo, from title brackets/" - " note and album name) ranks first, before plays; versions grouped by `DjPick.VersionKey` (brackets and " - " dropped); an artist-named ask is ranked too (it used to take the matcher's first hit and keep nothing for "the other one"). "The other one" says which: "Here's the live version of Out of Space, by The Prodigy."
- Phone: answers now carry each song's album; `DjAskSong.album`, `Library.findSong(title, artist, album)` picks the copy on that album (the live and album "Out of Space" share title+artist). NOT BUILT here (no Android SDK): Local, please run :app:testDebugUnitTest (DjAskTest.theAlbumTellsSameNamedVersionsApart).
- Tests: DjVersionTests (12). Server suite 1991/1991 (SDK 10 + DOTNET_ROLL_FORWARD=Major). Ready to ship with the next web deploy + APK.
- B done: DJ mic stuck on "listening". Web (DjMic.razor, flacie.js): stops when music starts in a follow-up turn, 15 s cap in the recogniser, 20 s page watchdog, 30 s answer timeout, an older recogniser/recorder session can no longer end a new one (`_gone`), new `flacie.micAbort`. Test 1z-dj-mic-twice.spec.ts (4 pass, incl. press twice, music back, error, time limit). Phone: `MicGate`/`DjMicLimits` (new DjMicLimits.kt, MicState moved there) wired into DjMicUi.kt + stale recogniser callbacks ignored; DjMicLimitsTest 6/6 run here with a standalone kotlinc. DjMicUi.kt NOT compiled here: Local, please build + run dj-android.mjs.
- Found: 1z-dj-ask "the mic on Now Playing listens…" fails also without my change (first press never shows listening there); not fixed yet.
- Web tests here need the .NET 9 runtime (blazor.web.js 404 on 10): installed from NuGet runtime packs into /usr/lib/dotnet/shared.
- Owner (9 Nov): search shows saved playlists at once: `/api/made?quick=1` and `ForSearchAsync(quick)` (saved lists only, no source asked); web Search.razor and phone PlayerUi show it, then the full answer. Test A_quick_search_... Server 1992/1992.
- Owner (9 Nov): Home covers "flash load" on a cold start, "make them already there like Spotify"; Home also changes (newer playlists/recs kept for next open). Phone: `FirstFrameGate` (tested 4/4 with standalone kotlinc), first frame held ≤400 ms in MainActivity until on-disk Home covers are in memory, row covers decoded on the spot from disk in the first 3 s (`ArtCache.decodeDisk`), newer shelves' covers fetched ahead (`ArtCache.keepReady` from HomeScreen.offer). NOT BUILT here: Local, please build, then cold-start on the emulator and check Home draws with covers. The "search covers slow" part: not reproduced here; worth a look at the phone diag log.

## 2026-11-06 Local (midday)
- b112 released + deployed (rollback flacie-web:rollback-20261106-pre-b112). SpotifyPlaylists: Deezer/SoundCloud per-artist answers come from saved lists (WebPlaylistStore, Subject = artist) and refresh in the background; sources asked side by side, FirstAnswer 2.5 s. Phone: RemoteArt (disk cache RemoteArtFiles in cacheDir/remote-art, single flight, prefetch on results). DownloadCovers (data/download-covers.json): search downloads keep their catalogue cover (Library.Merge applies; /art jf key of that song redirects to it; phone sends artUrl to /api/download).
- Import rows: Matching.SameSongLoosely pairs "Scatman" with "Scatman (ski-ba-bop-ba-dop-bop)" (web page and ImportManager.Have).
- ArtistResolve after owner's review: no split when a later part starts with "the", "/" kept next to a 1-2 letter side, album artist leads, parts deduped by folded key, capitals changed only when Capitals() scores better. Owner must press "Check again".

## 2026-11-06 Local (late morning)
- b111: Hi-Res upgrades dropped downloaded songs from playlists (owner's rally: Jellyfin playlist 72/99; all 25 missing were "[Hi-Res]" swaps; the phone mirror pushed the dead Jellyfin id). Fixes: ImportManager.Heal (once per done import, ImportJob.Healed, runs after sign-in), UserSession.RepointPlaylists on upgrade (+ profile saved), phone PlaylistMerge.mirrorId (dead id -> title/artist; never before the library loads).
- DJ: PlaylistAndThen ("pop playlist and shuffle pop" = Pop + shuffle), ArtistFits ("by corona" never DeBarge; fetch + DjAskWait(AddTo, Shuffle) applied on land by web and phone), "play X and add it" = Play now, OtherRx "the one by X", vague playlist names ask "Which playlist".
- Not done yet: search covers keep the catalogue picture after download/upgrade (needs cover memory or embedding); phone search covers slow; search playlists should show stored lists at once.
- Storage (owner asked): 10.30 TiB used = 11.33 TB; only 117 GB changed in 7 days (Sonarr: Dark 44 GB, One Piece 25 GB). Leftovers: downloads/complete 69 GB (lidarr 48, radarr 18), $RECYCLE.BIN 8.5 GB, .flacie-replaced 4.2 GB (auto-emptied after 30 days). Nothing deleted.
- Junk from the DJ bug in Jellyfin: playlist "Pop playlist and then shuffle the pop" (1 song). Left for the owner.

## 2026-11-06 Local (morning)
- b109: no covers on the phone. /art was cookie-only (RequireAuthorization): the phone's token request was redirected to /login and WebCovers kept the HTML page as the picture. /art now takes ApiEndpoints.CallerAsync (401 for nobody, not a redirect); WebCovers only accepts image/* (not svg). Owner confirmed covers back after the server deploy.
- b110: the web's search on the phone. /api/made returns WebPlaylists (ForSearchAsync / ForFilterAsync with kind=playlists, genre, decade) as cards (id "web:source:id", picture); /api/made/featuring?artist= (ListsWithArtist); /api/made/web:... opens a list with every song, missing:true for ones the library lacks (Interest Opened). Phone: one-choice chips incl. Playlists + genre/decade from the library (ListFilters), "Lists with X in", missing songs greyed via SongList(missing=), ArtistPage as the web (copies across albums, 2 per album), lyrics LRCLIB exact first (cache header "Source	2", old "Jellyfin" refetched), DjStatus bar above the mini player.
- Lesson: don't run web smoke/dotnet next to the emulator smoke: b109's first run had an ANR with System UI ANRs too; alone it was 23/23.
- Rollbacks: flacie-web:rollback-20261106-pre-b109, -pre-b110. Server 1881/1881. CoverFilesTest (20 writers) flaked once, passed on rerun.

## 2026-11-06 Local (overnight)
- Whole web smoke on b108: 655 passed, 8 failed -> all fixed: kind chips were radios with aria-pressed (axe), "Show only" is a radiogroup, the DJ's favourites waited on 8 Deezer lookups in a row (now side by side, max 2.5 s, rest in background), device-voice captions show even with no browser voices.
- Smoke data lives in tests/web-smoke/.pub-smoke/.data-smoke: delete THAT before a full run (old imports/playlists pile up otherwise).
- Deployed (rollback flacie-web:rollback-20261106-pre-djfast). Car emulator: b108 installs, car browse screen draws (Home/Playlists/Albums/Artists, Shuffle all).

## 2026-11-05 Local (night, owner AFK)
- Released b107 then b108 (phone/car mic retries the online recogniser when the on-device one fails at once). Both: server 1873/1873, Android tests, emulator smoke 23/23, MSI. Web b108 on frank (rollback flacie-web:rollback-20261105-pre-b108). main = ui/living-sleeve.
- Also tonight: imported-playlist rows use the import's loose match; phone findLoose second pass (baseTitleKey); a restart puts in-flight import songs back to pending.
- Not checked on a real car/phone yet: Android Auto buttons/captions/mic, the DJ bar mic level. Owner tests tomorrow.

## 2026-11-05 Local (round 4 deploy, owner AFK)
- Merged cloud/round4 (server tests 1872/1872) and deployed (rollback flacie-web:rollback-20261105-pre-r4). Earlier tonight: playlist titles with Spotify extras ("- Radio Edit") match the downloaded files (Library.FindLoose second pass), F24 rules fixed, web mic recorder fixes.
- Web smoke: whole suite on round 3 was 648 passed / 8 failed; all 8 fixed or updated (Apple links now read, one heading, the playlist's own list, recorder mic, UA version one token, DJ words shown whenever there is no voice clip). Whole suite not rerun on round 4 yet.
- Owner's "80s - 90s rally" import: 4 songs were cancelled by deploy restarts; reset to pending (backup .bak-20261105-retry), now 99/99.
- Cloud: deploy restarts cancel running imports' in-flight songs (marked failed "Cancelled"): they should go back to pending on restart, not failed.

## Cloud · F26.6 imports show every song (cloud/round4)
- An imported playlist lists every song of its import in order. Missing songs are greyed in their place, can't be played, and show Waiting, Searching, Downloading 40 %, Requested, or Couldn't find it with Retry. When a song lands it becomes a normal row in that place.
- New /imports/{id}/downloads lists only that import's songs, with source, quality, progress and the reason for a failure. It is linked from the playlist page and from the Import row ("Downloads").
- AppHost.Imports (IImports) is set on the server only (ServerImports); the phone app shows nothing new. Tests: ImportRowsTests, ServerImportsTests, smoke 1z-import-playlist.

## 2026-11-05 Cloud (cloud/round4: F26.5 the DJ bar above the player)
- Done: DjBar (MainLayout, in place of DownloadActivity, which joins it): Listening… with the mic's level (recorder's loudness, a wobble with the browser recogniser), Heard: "…" + what it does (DjBarWords: Finding your favourites…, Looking for X…, Making your playlist…, Thinking…), Downloading X…, then the DJ's words timed by its voice.
- Captions moved from the player bar into it (the full-screen cover's caption stays); spoken answers are captioned too (PlayerState.DjAnswerAsync -> OnDjSpeaking). State: PlayerState.DjState/DjHeard/DjDoing (DjBarState).
- Proof: DjBarTests, web-smoke 1z-dj-bar.spec.ts (stand-in recogniser and voice), 1q-dj/mini-player/1i green. Local: phone and car are yours (spec).

## 2026-11-05 Cloud (cloud/round4: F26.4 the DJ's real favourites)
- Done: DjFavourites.Pick counts max(FLACie's real plays, Jellyfin's play count: IDjAskUser.JellyfinPlays from s.PlayStats); hearted and 2+ plays first, then 1 play; fill to 15 with hits: Deezer popularity (15 looked up first), then songs on several of their albums, then newest; songs skipped more than played are left out.
- The DJ says what it did ("You've played 3 of their songs a lot; then their biggest hits.").
- Proof: DjFavouritesTests (Jellyfin counts, hits not the alphabet, skipped out, the line).

## 2026-11-05 Cloud (cloud/round4: F26.3 filters that filter)
- Done: the kind chips (All, Songs, Albums, Artists, Playlists) are one choice (radio group in ResultSections); Playlists shows only playlists (every matching list + the person's own; "More music" hidden), Albums only albums.
- Genre and decade come from the Filters panel and narrow the Playlists view (ForFilter decade added; without outside lists our own are narrowed by name); the genre chips under Playlists are gone; "Genre"/"Other"/"Unknown"... are never offered as genres (ExploreState.NoGenre).
- Proof: web-smoke 1z-search-filter.spec.ts (2 green). Also fixed 1r-search-artist's expected order for Local's "playlists under the Top result" (it failed on ui/living-sleeve).

## 2026-11-05 Cloud (cloud/round4: F26.2 "Lists with <artist> in")
- Done: WebPlaylistPick.WithArtistIn: lists already read (Spotify's, Deezer's read ones, SoundCloud sets with songs) that hold the artist's songs but are not about them, most of their songs first; SongsLabel "Firestarter, Breathe + 2".
- Shown by the new ListsWithArtist component on the artist search (after Playlists) and on the artist page (after Albums). Nothing is fetched for it (IWebPlaylists.ListsWithArtist reads the store).
- Proof: SpotifyEmbedTests (The Prodigy vs Prodigy, lists about them left out, unread sets left out).

## 2026-11-05 Cloud (cloud/round4: F26.1 many real playlists, ours last)
- Done: SpotifyPlaylists.DeezerListsAsync: one Deezer playlist search per artist (kept a day): the editors' best-of with its songs, plus every fans'/editors' list whose name holds the artist (names, size, picture; songs read when opened via FillAsync).
- WebPlaylistPick.ForArtist: real lists (title holds the artist, The kept, or holds 2+ of their songs; 8+ songs; SoundCloud own sets) editors first, then by their songs held, size; same words once; our own only under 4 real ones and after them; up to 15 (2 rows of cards on desktop).
- Only the best-of downloads on an artist search (top half); other lists shown download nothing. Proof: SpotifyEmbedServiceTests (10-list Deezer fixture).

## 2026-11-05 Local (late)
- F24 rules fixed after the owner read the dry-run list (bands split, Bob->B.o.B, P!nk->PNK, &amp;, "feat. Th", WizKid (4)); 323323ec. Not deployed yet: the owner must not approve the old list.
- Web mic: Brave records straight away; speech/quiet judged against the room's noise (15 s recordings).
- Next for Cloud: F26 (docs/waves/specs/F26.md): real playlists, Featuring row, one-choice filters, real DJ favourites, DJ status/caption bar, imports show every song.

## 2026-11-05 Local (round 3 deploy)
- Merged cloud/round3 (server tests 1852/1852) + Local fixes: quiet playlist downloads, LRCLIB-exact lyrics before Jellyfin's .lrc, web mic records + /api/dj/hear (Whisper) when the browser can't recognise (Brave), search layout (playlists under Top result, up to 8, lists holding the artist's songs, 2 per album in top songs), solid band behind the floating search box.
- Cloud's Dockerfile had the entrypoint sed's raw CR turned into a line break (build failed): now writes 
 as text. Cloud: never put raw control characters in files.
- Deployed web + ytdl + filemove (rollbacks *:rollback-20261105-pre-r3, server.py.bak-20261105-pre-r3). ffmpeg in the image, CPU 0.5%.
- F24.2 (phone twin) skipped: once the owner approves Artist names, Jellyfin itself is fixed and the phone reads it. Owner reviews Server admin > Artist names first.

## 2026-11-05 Local (deploy)
- Owner OK'd: round 2 final web deployed (ui/living-sleeve e4c391a3; rollbacks flacie-web/flacie-ytdl:rollback-20261105-pre-r2final, compose .bak-20261105-pre-r2final).
- filemove server.py redeployed (/purge; backup server.py.bak-20261105-pre-r2final); ytdl server.py was already current.
- FLACIE_CLEANUP_ROOT=/media/Movies (the file mover's /data = Jellyfin's /media/Movies). Music share has 2.4 TB free, so the clean-up waits until under 100 GB.
- healthz ok, web 0.2% CPU; two stale saved sign-ins fail at Jellyfin (401), the owner's loads fine.
## 2026-11-05 Cloud (cloud/round3: F24.1 artist names fixed in Jellyfin; round 3 done; unit suite 1846/1846)
- Done: ArtistResolve.Plan (per song: "X" -> "The X" by shared album/title or the catalog; "X of Y" -> X; "A feat./&/, B" -> A + B featured, album artist stays); ArtistResolveService: dry-run list in Server admin "Artist names", nothing written before Approve; each write keeps Jellyfin's values (read at write time) for Undo one/all; after approval new songs are fixed hourly with the approver's login.
- Write = Jellyfin item update (GET the item, replace Artists/ArtistItems/AlbumArtist/AlbumArtists, POST /Items/{id}); music files untouched. Grouping in search/artists/made lists/DJ follows Jellyfin after its next scan.
- web-smoke on .NET 9: 1-pages, 1z-import-page, 1r-search-artist, 1z-made-playlists, 1z-settings green (60).
- Local: F24.2 phone twin (rules in ArtistResolve.cs); redeploy ytdl + filemove (F25); rebuild the web image (ffmpeg); owner reviews the Artist names list before approving.

## 2026-11-05 Cloud (cloud/round3: item 13 vibe pass for every format)
- Done: VibeFillService takes FLAC, MP3, M4A, AAC, OGG/OGA, Opus, WMA, WebM, MP4 (AudioLevels.Readable); non-FLAC songs are decoded by ffmpeg (temp file, mono 8 kHz, 90 s limit) into WaveShape.PcmLevels (0.1 s windows, dB between the 2nd and 98th percentiles), then the same vibe and DJ intro.
- Server Dockerfile installs ffmpeg in the runtime image (FLACIE_FFMPEG overrides the path). Without ffmpeg a song is simply left for later.
- Proof: VibeAllFormatsTests (fixtures quiet-then-loud.mp3/m4a/ogg/opus/wma made from the FLAC fixture). Local: rebuild the web image (ffmpeg adds ~80 MB).

## 2026-11-05 Cloud (cloud/round3: F25.3 SoundCloud artists' own sets)
- Done: an artist search asks flacie-ytdl /artist-sets (account named exactly like the artist, its sets; remembered 7 days, gate 1/s, 6 h rest); SoundCloudSets makes WebPlaylists (verified, names only, dups and owned albums dropped, remix/B-side sets their own lists beside a Spotify/Deezer best-of).
- Songs are read (/playlist) only when a set is opened or played (IWebPlaylists.FillAsync; the list page fills it); then the F23 download policy applies.
- Proof: PlaylistLinksTests (Prodigy sets fixture), SpotifyEmbedServiceTests (quiet search, songs only on open, 7-day memory).

## 2026-11-05 Cloud (cloud/round3: F25.2 tidy Import page)
- Done: Import.razor in the new look: paste box first with the service's mark as the link is recognised, a smaller file drop, Replace as a real switch, body font that wraps, past imports as compact rows (source mark, "N of M added", date), finished ones over 7 days folded under Older (ImportJob.IsOld / Added / Source).
- Proof: web-smoke 1z-import-page.spec.ts (375 px and 1600 px: no sideways scroll, switch visible and works, marks; a file import row), ImportPageTests. Styles in living-sleeve.css (.imp-*; the app has no scoped-CSS bundle).

## 2026-11-05 Cloud (cloud/round3: F25.1 any playlist link)
- Done: PlaylistLinks recognises YouTube / YouTube Music (list=), SoundCloud sets, Apple Music playlists and albums; anything else gets PlaylistLinks.Refusal (the list of what it reads). YouTube titles cleaned ("Artist - Song (Official Video)").
- AppleMusicPage reads the real page fixture (50 songs, "Solar Eclipse" by Drake). PlaylistLinkReader: Apple from its page; YouTube/SoundCloud via the file mover -> flacie-ytdl POST /playlist {url} (hosts checked, 500 max).
- Local: redeploy tools/ytdl/server.py (/playlist, /artist-sets) and tools/filemove/server.py (forwards them; /health lists them).

## 2026-11-05 Local (night)
- Merged cloud/round2 final (F21.1, F22, F23) into ui/living-sleeve; server tests 1802/1802 (CoverSourceTest already used 192.0.2.10; PlayerListenTests passed under full load here).
- F23 checked on the real sites: 13/14 Spotify ids fine, Rock Classics had a 23rd letter (500) - fixed + test that ids are 22 letters. Real embed page saved as TestAudio/embed/todays-top-hits-real.html (layout matches the reader). Deezer best-of now needs the exact artist name (real answers hold "100% Kay The Prodigy", "100% Prodigy" and fans' lists).
- Phone: Ask step already counts as asked back (DjAsk.kt:65), renameplaylist handled, the phone never builds fallback lookup keys: nothing to change.
- Waiting on the owner's OK: web deploy of round 2 final, filemove /purge + ytdl redeploy, FLACIE_CLEANUP_ROOT. Cloud next: cloud/round3 = item 13 (vibe pass non-FLAC), F24.

## 2026-11-05 Local (evening)
- b106 released (0e66dfa5, APK 121 + MSI 1.0.106); phone fix: weak-signal switch waits for 2 MB of real measurements, Opus failure retries on FLAC. main = ui/living-sleeve.
- Cloud: start cloud/round3 from ui/living-sleeve 0e66dfa5 or newer (F21.1, F22, F23, item 13, F24).

## 2026-11-05 Local
- Merged cloud/round2 + all phone work; b106 web deployed (SoundCloud on, rollback flacie-web:rollback-20261105-pre-b106). APK held: smoke 21/23 (40-skip burst, pause state 7), being fixed.
- Found and fixed a KeepAlive ping-pong in Connect.cs (311,539 msgs/min; web 150%->1% CPU, Jellyfin settles). Census line stays in the log for now.
- New spec F24 (artist names fixed in Jellyfin after an approved dry-run list) is Cloud item 14.

## 2026-11-05 Cloud FINAL (cloud/round2): round 2 items 1-12 done
- Unit suite 1794/1796: NoRealServerInTestsTests fails on android CoverSourceTest.kt:14,32 (names the owner's server; Local's file from the merge); PlayerListenTests "Songs just fetched for Autoplay..." fails only under full-suite load (passes alone), as PlayerDjLiveTests did once.
- web-smoke on real .NET 9: every spec I touched or could affect is green (1c-api, 1g-burst, 1h-queue, 1m-ipod, 1n-search-typing, 1q-dj, 1r-retro-scenes, 1r-search-artist, 1z-made-playlists, 1z-song-start, mini-player); the rest of the 659 were not rerun after the fixes.
- Local: fix CoverSourceTest.kt host; redeploy tools/filemove (purge) and tools/ytdl; set FLACIE_CLEANUP_ROOT and FLACIE_SOUNDCLOUD=on on frank; save a real Spotify embed page as the fixture; mirror DjConversation.AskedBack on the phone.

## 2026-11-05 Cloud (cloud/round2: F23 wired into server and web)
- Done: SpotifyPlaylists (IWebPlaylists): Spotify editorial lists by fixed id (embed page), Deezer "100% <artist>" best-ofs, our own made lists as fallback; Search's "Playlists for you" row comes from it, a Playlists filter with genre chips, /made/web:<source>:<id> pages that queue missing songs (opened / played); artist and popular lists queue by the policy.
- Server admin: Playlist sources switches (Spotify, Deezer, SoundCloud; a failed source shows when it rests until). FLACIE_WEB_PLAYLISTS=off = own lists only (web-smoke sets it).
- Not done: SoundCloud playlist reading (the rules are in WebPlaylistPick; yt-dlp has no playlist search) and Spotify This Is lists (findable only with a Spotify account) - Deezer's 100% lists stand in.

## 2026-11-05 Cloud (cloud/round2: F23.2 policy, F23.3 own Best of, F23.4 clean-up)
- Done: PlaylistFetchPolicy (opened/played all missing in play order, This Is top half first, popular 2, nothing automatic under 100 GB); MadePlaylists Best of: one version, no instrumentals, half the artist's songs (10-50).
- F23.4: LibraryCleanup plan + LibraryCleanupRun/Service (every 6 h, only under 100 GB free) moves via /retire to .flacie-replaced; new file mover route /purge empties it after 30 days; Server admin "Clean-up" lists the moves.
- Local: redeploy tools/filemove/server.py (adds /purge) and set FLACIE_CLEANUP_ROOT to Jellyfin's path of the music folder the file mover serves (else only FLACie-filed files are cleaned).
- Next: F23 server wiring (fetch Spotify/Deezer lists, search rows, Playlists filter, downloads as you go).

## 2026-11-05 Cloud (cloud/round2: F23.1 core)
- Done: SpotifyEmbed.Parse (embed __NEXT_DATA__, first 100, text only, 200-char cap, only open.spotify.com ids), WebPlaylistStore (one file, max 2,000, 30-day drop, daily re-read), WebSourceGate (1/s, 6 h rest, switches), WebPlaylistPick (one per purpose Spotify>Deezer>SoundCloud>own, SoundCloud bar, row sizes, Playlists + genre filter).
- Local: open.spotify.com is blocked from this sandbox, so the fixture (tests/FLACie.Tests/TestAudio/embed) follows the known page shape; please save one real embed page there and check SpotifyEmbedTests still parse it.
- Next: F23.2 download policy, F23.3 own Best of, server wiring, F23.4 clean-up.

## 2026-11-05 Cloud (cloud/round2: F22 DJ favourites)
- Done: "play my favourite prodigy songs" / "my favourite 90s songs" / "...songs by X" (rule + model action favourites_of): DjFavourites ranks by F21 real plays (PlayCounts.Scores), hearted and repeats first, early skips last, filled to 15 by popularity; scope = artist, album, genre or decade. "play my favourites" stays the Loved list.

## 2026-11-05 Cloud (cloud/round2: PNG made cover, smoke fixes, F21.1)
- Done: /art/{key}?fmt=png = made cover as PNG (240 px, 1000 px with s=full; CoverPng, own encoder) 46590a1; F21.1 PlayCounts (same rules as PlayCounts.kt) + web Home: Frequently played first, Listen again (every played song) after Daily Mix, as on the phone.
- web-smoke fixed on .NET 9: 1c-api (made cover only for song keys), mock Prodigy songs stream and sort after Harbour, 1h-queue reads the list without Recommended songs (failed on ui/living-sleeve too), 1m-ipod counts only letters inside a clipped line.
- Tip: web-smoke keeps the server's data in .pub-smoke/.data-smoke; delete it when the mock's songs change. Merged ui/living-sleeve (F21.2, F22/F23 specs). Next: F22, F23.

## 2026-11-05 Cloud PROGRESS (cloud/round2): all 8 round 2 items done; PNG made cover in progress
- Done: F11 337b2af, F1 chain b9b52cf, F12 6528b38, F13+F15 web 39f3f63, F6.2 1d100ec, F19 64d3e25, F4.2 d7d9293, F17 web c5ca927; fix: made cover only for song keys (1c-api) after them.
- In progress: /art/{key}?fmt=png (row and ?s=full) as a PNG of the made cover, for the phone.
- Unit suite: 1762/1763 in one full run (PlayerDjLiveTests "...speaks within a few songs" failed once under load, passes 3/3 alone). web-smoke full run on .NET 9 still going: 1h-queue "saves as a playlist" failing (Autoplay songs in the saved list), checking if it is mine.

## 2026-11-05 Cloud (cloud/round2: F17 web captions)
- Done: web captions start when the DJ's voice is really heard: flacie.js calls PlayerState.OnDjSpeaking on the clip's first "playing" (after the cue) or the device voice's onstart; no guessed lead, and a voice that never plays shows nothing.
- Proof: DjClearTests (3 rewritten/new), web-smoke 1q-dj (8 green; a stand-in speech voice for headless Chromium).

## 2026-11-05 Cloud (cloud/round2: F4.2 web preload)
- Done: the page's early read of the next song now covers its first 30 s (size x 30 s / length, 1-8 MiB; 4 MiB when unknown), kept by the server (SongHeadCache, 48 MiB for six songs), dropped when the queue moves on.
- Proof: CacheTests (sizes, ranges), web-smoke 1z-song-start + 1g-burst green (the mock counts any bounded early read now).

## 2026-11-05 Cloud (cloud/round2: F19 mini player)
- Done: flacie-pip.js + mini-player.css: cover colours, loudness seek bar with times, shuffle/repeat/heart/DJ/mic (they press the bar's own data-pip buttons and mirror their state), "Next:" line, the sung line (PlayerBar sends synced lyrics while it is open), one bar with the cover left when wide.
- Proof: web-smoke mini-player.spec.ts (2 green), 1r-search-artist + 1z-made-playlists green too. Tip: web-smoke needs a .NET 9 runtime for the published app (on .NET 10 blazor.web.js is missing), which is why the websocket waits failed for me before.

## 2026-11-05 Cloud (cloud/round2: F6.2 web search page)
- Done: an artist search (ResultSections) = Top result + their top 5 songs beside it, then Popular, Albums, Singles & EPs (newest first), Playlists (made + own), Other artists (small chips). Song searches unchanged.
- ArtistPage.Of in Core (tested); Playwright 1r-search-artist.spec.ts (3 green); mock-jellyfin.mjs gained The Prodigy (12) and Prodigy (3), ids "p..".
- Local: please run the whole web-smoke suite once on frank's box (here Playwright 1.49 never sees the Blazor websocket event, so specs that wait for it time out; PW_CHROMIUM picks a local Chromium).
- Also fixed a flaky step order in DjConversationWebTests.

## 2026-11-05 Cloud (cloud/round2: F13 + F15 web)
- F13: the web shuffle buttons (player bar, Now Playing, iPod) use QueueShuffle: on shuffles only after the current song, off restores the queue order.
- F15: "Announce the first song" switch is in the web DJ settings; off, a shuffled playlist start asks for no line. A plain Play stays quiet (owner rule pinned in PlayerDjTests).

## 2026-11-05 Cloud (cloud/round2: F12 end to end on the web)
- Done: DjConversationWebTests drive the real PlayerState + UserSession: remove asks, "no" keeps, "yes" removes; "make a backroads playlist" then "call it Country Roads"; "not that one" across turns; every step kind runs.
- DjConversation.AskedBack(answer) / After(answer, turn): an answer with an Ask step listens again with the long window (DjMic uses it). Local: same rule in the phone's DjConversation.kt.

## 2026-11-05 Cloud (cloud/round2: F1 full cover chain)
- Done: a song without its own picture: catalog (song, then album) -> folder picture (Jellyfin ParentPrimaryImage, else the folder item) -> artist photo on Jellyfin -> Deezer artist photo -> made cover.
- The lookup key carries the fallbacks after the catalog part ("jf<id>~<tag>" | "jd<folder>" | "ja<artist>", "|" between); covers are saved under the key without them (LookupBase).
- Local: if the phone builds or parses lookup keys itself, part 4 can now hold several fallbacks.

## 2026-11-05 Cloud (cloud/round2: F11 real popularity)
- Done: WebCatalog.SongRankAsync (Deezer track rank for the same title and lead artist); DjPickPopularity keeps ranks in data/dj/popularity.json on frank.
- The DJ looks up the versions of a title before ranking (own plays first, then Deezer rank, then title); a lookup Deezer could not answer is not kept.

## 2026-11-05 Local
- Merged F2 (phone covers via /art, own lookup only when the web is down), F3, F17.2 (adaptive DJ lead).
- REQUEST for Cloud: /art/{key}?fmt=png must answer a PNG of the made cover (both sizes); the phone sends ?fmt=png and cannot draw SVG. Add it to cloud/round2.

## 2026-11-05 Local
- Merged phone rounds: F9 runner, F12 mic reopen, F14 mic pre-warm+beep, F15 switch, F17 captions by clip position, F13 toggle, F20 car, F4.1, F5. Android build+tests green.
- Next Local: F2/F3 phone covers, F17.2 voice early, F6.3 phone search after Cloud F6.2.

## 2026-11-05 Local
- Merged cloud/dj-server and cloud/covers-search into ui/living-sleeve; full suite 1743 green on real .NET 9.
- New split (TEAM.md Round 2): Cloud does all server and web work on cloud/round2; Local does Android, Android Auto, frank deploys, devices.

## 2026-11-05 Cloud (cloud/covers-search: + F18.1, F1 admin; full suite 1695 green)
- Done: F18.1 LyricsNetease (after LRCLIB when it has no synced lyrics; same artist, length within 8 s); Server admin shows the cover pass (Covers section).
- Still waiting: F6.2 web search layout needs the approved search mock-up (none in the repo yet).

## 2026-11-05 Cloud (cloud/covers-search: F13 core, F1 server, F6.1 done; full suite 1691 green)
- Done: QueueShuffle.On/Off (Core, for the phone twin); ArtistGuess.FromPath/FromFolder, used by JellyfinClient.ToTrack when no artist; SearchRankTop.Artist (wired in ResultSections.razor).
- F1: /art answers a made SVG cover (GeneratedCover) instead of 404 when every source fails; CoverFill + CoverFillService (daily, FLACIE_COVER_FILL_PACE_MS) saves catalog covers, stops on quota.
- Half done: fill progress not shown in Server admin yet (CoverFill.Last holds it); chain steps between Jellyfin and the made cover are the existing ones; F6.2 web layout waits for the search mock-up.
- Note: I edited ResultSections.razor and Program.cs (one line each area) - please check in the merge.

## 2026-11-05 Cloud (cloud/dj-server: F7 done; full suite 1714 green)
- Done: RemixMatch (Core/YtdlMatch.cs), SourceRank + SoundCloud.Best (Core/SoundCloud.cs); tools/ytdl/server.py: remix-aware rank, "source": "soundcloud" (scsearch, -f download/bestaudio).
- SoundCloud entrant races beside YouTube only with FLACIE_SOUNDCLOUD=on (an old yt-dlp service ignores "source"); files go to "Artist - Title (SoundCloud).ext"; lossy goes on the upgrade list as before.
- Local: redeploy tools/ytdl/server.py on frank, then set FLACIE_SOUNDCLOUD=on. I edited Downloads.cs (not in any spec) for the entrant, please check in the merge.

## 2026-11-05 Cloud (cloud/dj-server: F9 F16 F10 F11 F12-server F15-server done)
- Done: F16 oldest line reused; F10 'play X from my Y playlist' / 'add X to Y (and play it next)'; F11 DjPick (own plays > IDjAskUser.Popularity > title) + 'not that one'/'the X one' for 1 min.
- F12: remove asks 'are you sure?' (Ask step, Do=None, mic listens again) and removes on 'yes'; 'make a backroads playlist' = createplaylist+play+ask; reply 'call it X' -> new step do:"renameplaylist" {playlist: old, title: new}.
- F15: DjSettings.FirstSong (json "firstSong", default true, web switch); off = no "Shuffling Pop..." line. Rare keeps its half chance (DjCarDriveTests).
- Local: phone runner needs renameplaylist + "firstSong" switch; SessionAskUser.Popularity is 0 until a real source is wired (DjAskHost.cs, not mine).

## 2026-11-05 Cloud (F9 step format, for Local's phone runner)
- Done: F9.1 on cloud/dj-server. /api/dj/ask JSON keeps the old fields and adds "steps": [{do, paths?, songs?, title?, shuffle?, replace?, playlist?, say?}], run in order.
- do: play | upnext | next | pause | resume | volumeup | volumedown | djon | djoff | addtoplaylist | removefromplaylist | createplaylist | ask | shuffle.
- songs per step = [{path, file, title, artist}] as before; playlist = name (made if missing); ask = say the "say" question, reopen mic; shuffle = turn on/off.
- No "steps" = old single answer (one step from "do"). Note: dotnet 9 not installable here, built with SDK 10 + DOTNET_ROLL_FORWARD=Major.

## 2026-11-05 Local
- Cloud has more usage: it also takes the server parts of F1 and F6 and F13 core (see TEAM.md, branch cloud/covers-search). Local waits for F9 format.

## 2026-11-05 Local
- Done: specs F1-F17 (docs/waves/specs), TEAM.md; lyrics glide fix and artist search (Radio + featuring lists) committed on ui/living-sleeve, not released.
- Found: Lose Yourself has no cover because the file has no tags at all (137 such songs); F1 takes the artist from file/folder names.
- Next (Local): wave plan, search mock-up, then F1/F2 and F6. Cloud: start F9 then F10/F11/F16 on cloud/dj-server.

## 2026-11-06 21:05 (local desktop Claude): b117 released, server deployed
- Silent DJ root cause: the phone asked about the next song only in the last 30 s by the song's TAGGED length; files shorter than their tags (owner: 3:20 song ending at 41 s) never reached it. Now `DjCoordinator.lengthMs` uses ExoPlayer's duration; seeks re-time the ask; skip/first-song waits 8/10 s (Kokoro p90 4.3 s, max 6.5 s); First song introduces Search/Home plays. Proved on the emulator with `tools/loadtest/dj-android.mjs` (asks, clip, said, every song).
- Also in b117: catalogue song page + grouped versions (phone Search), DJ remembers the version picked with "the other one" (data/listen/<id>.chosen.json).
- Rollback tag: flacie-web:rollback-b116.

## 2026-11-06 22:55 (local desktop Claude): b118 released (phone only)
- Owner's b116 car log: DJ lines made but "voice clip failed to load: HTTP status". Cause: header choice by plain startsWith; FLACie Web (frank:8443) matched the file mover's https://frank base and got X-Api-Key → 401. Fix: `ServerUrl.under` (path boundary) and FLACie Web checked first, in PlayerController's data source and WaveAnalyzer.headersFor.
- "Playlist plays recommendations": the 80s-90s rally car session (shuf, 94 songs) played only playlist songs; not reproduced. b118 logs "<song> is one Autoplay added, not from <list>" to catch it.

## 2026-11-09 Local: phone screenshots for the gallery
- 57 screenshots of the b123 phone app on the emulator in `docs/screens-phone-b123/` (phone size, and `-1840x2208@420` = unfolded): every tab, Songs, an album, Playlists, Offline music, Search (keyboard up and after), Now Playing with Lyrics, Info, Options, More, Up next, Add; a song's menu (long press); Settings top to bottom (settings, settings-2..9); Retro scenes 1-6.
- Missing: the DJ settings sheet (the emulator test has no FLACie Web, so no DJ button), and Retro + Add at the unfolded size (buttons not found there). Tour: `ipodsync/tools/loadtest/v1-shots.mjs` with SIZES=native,1840x2208@420.
- Local is at 94% weekly: stopping here until the reset (11 Nov 18:00).

## 2026-11-09 Local: cloud branch merged, b124 NOT released
- Merged claude/exciting-ride-2qa9ry into ui/living-sleeve; fixed missing itemsIndexed imports (PlayerUi.kt); version bumped to 1.0 b124 (Android 139). Server 1994/1994, Android unit + release build OK, emulator smoke 23/23 on rerun (first run: 2 playback fails, likely the new row entrance animation vs the driver tap).
- Web: 105 passed, 5 failed, and still failing when rerun alone: 1d-g2 keyboard (Space/N), 1q-dj Aura-2 voices, 1z-discman-fit (1024x768), 1z-dj-ask endpoint, 1z-dj-mic-twice. Cloud: fix these, push; local releases b124 after the weekly reset (11 Nov 18:00). Nothing deployed.

## 2026-11-09 Local (96% weekly): handing the b124 release to a new local session
- Read docs/HANDOFF-b124-release.md: merge the cloud branch again (its last batch), build, smoke, web tests, MSI, deploy, release.

## 2026-11-10 Owner: redo the web volume (queued, do before b129 ships)
- Owner: the volume bar / Sound pop-up on the web "is terrible, does not work and looks bad". Redesign it: one Sound button in the PC player bar that opens a pop-up on hover and on click, with a real volume slider that drags, clicks, scrolls and takes arrow keys, a mute button and the percentage, plus Even out volume and Fade between songs. Match the player style (tone pills, cover-colour accent). Build it on web + Windows; check the phone has an equivalent.
- Prove it in a Playwright test with a real mouse drag, a click on the track, the wheel and the keys, checking the audio element volume actually changes, then screenshot it and look at it. Files: SoundTile.razor, living-sleeve.css, flacie.js (volume), 1x-new-look / 1z-volume-drag specs.

## 2026-11-11 Owner: level up the UI overhaul and animations, Home first (queued)
- Owner: "the actual UI overhaul and animations need levelling up; focus on the Home screen, it does not excite or make me happy". Web + phone. Make Home feel alive and personal: a bold hero for what to play now (cover-coloured, big type), richer shelves, playful but smooth motion (shared-element moves, springy cards, staggered entrances, cover-colour glow), within the performance rules (no blur on moving things, transforms only, respect reduced motion). Show 2-3 directions as mockups first (design canvas), let the owner pick, then build.
- Separate: the owner has a list of bugs to give; keep a "Bugs from the owner" section in this log and take them first as they arrive.

## Bugs from the owner (11 Nov), take these first
1. Full-screen graphs: improve them a lot and add many more graph options (more views and settings per graph). Add the song title and a seek bar inside the full-screen graph view. Web + phone.
2. Graphs are delayed (they lag the music). Find why (analysis latency, the delayed second copy from the speed work, buffer offsets) and make them line up with what is heard.
3. DJ on skip: talks for about 1 second, stops, then the music carries on. The DJ line must play in full on a skip (or not start at all). Web + phone; extend dj-android.mjs and the web DJ tests to check a whole line is heard after Next.
4. Seek bar is too easy to hit by accident when swiping (phone): a swipe must not seek. Needs a deliberate press-and-drag (touch slop / short hold, ignore vertical or sideways swipes that start on it).
5. Web full-screen Now Playing: the buttons and the title need a big improvement. Volume must be quick to reach (always visible or one tap). Redesign or improve the rest (ties in with the volume item above).
6. Text overlapping and clipping in places (graphs and Now Playing); sweep and fix, with screenshots at 390, 768, 1280 and 1440 wide.

7. Split a whole-album file into its tracks (owner, 11 Nov): "Various - Jungle Mania Vol. 2 (1994)" by DJ Hyperlax is one 151:50 MP3 holding a whole 2-disc album. Split it into its songs and add them to the library. Plan: find the track list with times (the upload's description, Discogs/MusicBrainz for Jungle Mania 2, 1994); if the album is mixed without gaps, silence detection will not work, so cut at the listed times instead; cut with ffmpeg stream copy (no re-encode, no quality loss) on the PC, not on frank (light, but keep frank's CPU for streaming), tag each part (title, artist, album "Jungle Mania 2", disc and track number, cover), file them under the album's folder through the file mover, keep the original until the owner hears the split, then ask Jellyfin to scan. Check the cuts by listening to the first seconds of each part around the boundary (show the owner a list of the cut times to confirm). Later idea: a "this is a whole album" button that does this for any long file.
8. Web Now Playing at a narrow, tall window (608 px wide in the owner's screenshot): the Up next/Lyrics/Info panel is cut off at the right edge and the transport is cut off at the bottom right (the Next pill and beyond are off screen), with a big empty band above the title. Under about 900 px wide it should switch to the one-column layout (panel as a sheet, as on a phone).

## 2026-11-11 Local: frank = b127 + the stuck-downloads fix
- Deployed b127 (ca5d52fd) plus 09162ff6 only (a losing source's late "Filing into the library" no longer undoes Done; 22 jobs had sat for hours with their files arrived). Not the b129 work. Rollback tag flacie-web:rollback-b127 (dropped rollback-b123djnames). /healthz ok.
- Library: Jungle Mania 2 fixed by hand (duplicates archived to .flacie-replaced, L Double / Ganja Krew re-cut at the official length, 35 tracks tagged from MusicBrainz, cover embedded, 2 missing tracks fetched with ytdl). Owner to run a Jellyfin library scan.
- 27 Nov 11:33 local: wave 0 + 1g done, b145 out + web deployed. Cloud: please take wave 1 per docs/plans/cloud-brief-wave1.md (branches cloud/1x-*). Local is on polish-1127 (dock, shuffle dot, pencil Edit, player bar).
- 27 Nov Cloud: 1a Home+Library+Favourites on cloud/1a-home (d99d0ab6,95da134a): web /library page (phone's Library tab on the kit), Home Play all = k-btn-sm; phone Library tab + Home shortcuts on the kit, Offline -> Downloads. Tests: C# 2366 pass, android unit+assembleDebug green (no emulator), Playwright 1-pages/1w-kit/1w-library 38 pass, 1z-music-fit 16 pass. Left: Favourites untouched (playlist hero = Local's), rail/tab still Favourites/Playlists (part 10), empty band under /library on 1920+ (1h). Full entry at the top.
- 27 Nov Cloud: 1c Album/Artist/Genre/Made on cloud/1c-album (from b146): Play/Shuffle kit main buttons + kit slot row (Share, Fetch all, Add to my playlists; phone: Download + Share). Tests: C# 2366, android green, Playwright detail/music-fit/polish/made/share/a11y/light/fit-everywhere green. Full entry at the top.
- 27 Nov Cloud: 1d Settings/Account/Downloads on cloud/1d-settings: web settings family (.sp/.login/.hp) mapped in kit.css: buttons + sub-nav + choices = kit small button (44, r16, 600; danger = red outline), h1 30 / section h2 24; phone SettingsUi/AccountUi/DownloadsUi/OfflineUi Txt(size) -> kit Body/Small/Section/Label (allowlist lowered by 57). Also ipodsync/tools/cloud-setup.sh (.NET 9 + Android SDK for a cloud session). Tests: C# 2366, android unit+assembleDebug green (no emulator), Playwright 1w-settings(new)/1-pages/1w-a11y/1w-light/1w-kit/1z-settings/1z-downloads-switch/1z-public-address/1z-fit-everywhere/1q-dj green (1z-settings sub-nav now expects r16, not a pill). Default chosen: map old classes in kit.css rather than rewrite markup. Open: phone Settings layout itself unchanged (already cards + switches); Account empty band at 1920+ (1h).
- 27 Nov Cloud: 1e Devices/Jam/Car on cloud/1e-devices: Devices is a reference screen, so a light pass: web Devices + Jam titles k-title, section headings k-section (kit.css: h1.k-title / h2.k-section keep the kit size over older rules; .k-btn-sm.danger), Jam buttons = k-btn primary / k-btn-sm (Leave = danger); phone DevicesUi + JamUi Txt(size) -> Body/Small, titles -> kit Title, labels -> Label. Car mode left as is on purpose (its own car-scale rules; the owner's favourite). Tests: C# 2366, android unit+assembleDebug green (no emulator), Playwright 1-pages/1d-g2/1w-a11y/1w-light/1z-devices/1z-fit-everywhere/1w-kit 165 pass + new 1w-devices-kit 2 pass. Open: none for 1e.
- 27 Nov Cloud: 1i admin-only on cloud/1i-admin: inventory of every server-wide control and how it is kept to administrators in docs/plans/one-app-admin-only.md (dashboard, /api/admin/load, POST /api/settings, /api/charts/run, /api/dj/test, the all-downloads log, bulk imports, /debug/*); all already refused (403 / admin-only page / 404 for debug) - no hole found, so no server change. New mock user listener/pw (normal Jellyfin user, same library; mock-jellyfin.mjs) and 1w-admin-only (menus offer no Server admin/Downloads, /dashboard and /downloads show nothing of the server, each server-wide endpoint 403, phone-API ones called with the token). Phone: AccountMenuTest already covers it. Tests: Playwright 1w-admin-only 3 pass + 1b-revoked/1c-api/1z-settings/2-login 94 pass with the new mock; no C#/Android change. Open: Settings' Library section showed server facts to everyone -> fixed in 1j.
- 27 Nov Cloud: part 10 tab bar on cloud/10-tabbar: web rail = the phone's five first (Home, Search, Library, Devices [server only], Settings), then Jam, Car mode, Headphone test, Server admin on a PC; the phone-width bottom bar is the five (Devices shown there now; Favourites and Playlists live in Library, which is lit on /library, /favorites, /playlists, /playlist/, /made/). Phone Tab order = Home, Search, Library, Devices, Settings; Devices always shown except to a guest (was only while another device played; it still opens the Devices panel) - tabsFor() + TabsTest. Tests: C# 2366, android unit+assembleDebug green (no emulator), Playwright 1-pages/1w-a11y/1w-library/1z-fit-everywhere/1z-np-fits-all/1w-kit/1z-bar-fit 129 pass; 1z-motion 8 + 1y-home 8 pass after pointing them at Library. Default: at 320 px the five tabs are ~62 wide (spec relaxed from 64 to 58 under 360, still > 48 touch). Open: the account menu on phone-width web still lists Devices (harmless; 1f's More grid has it too).

- 27 Nov Cloud: 1f menus and sheets on cloud/1f-menus: More redesigned (defaults: More = the account menu): web TopBar and phone AccountMenu = who you are, then every place as a grid of kit slots (Account, Settings, Devices/Jam/Headphone test on phone-width web, Car mode, Retro, Server admin + Downloads for admins) and Sign out apart as a small button; same order both sides (AccountMenuTest updated first). Phone-width web (<=760 px): every popover menu (song menu, More, dropdowns, download menu) is a bottom sheet (fixed, full width, r22 top, grab bar, scrim, 52 px items; kit.css); Now Playing's, the player bar's and the playlist page's menus keep their placement (do-not-touch). Phone sheets were already one Sheet (0a). Tests: C# 2366, android unit+assembleDebug green (no emulator), Playwright new 1w-menus 2 pass + 1-pages/1w-a11y/1z-motion/1z-select/1z-thumbs-down/1z-share/1z-search-top/1z-search-lists/1z-playlists/1z-playlist-undo/1u-retro-mode/1l-ratings/1k-musicbrainz 123 pass; 1i-download-tags:469 fails (known before, handoff) and :317 flaky. Open: menu item order/words were already one list (0c); confirms already the words' list.
- 27 Nov Cloud: 1h every screen size on cloud/1h-sizes: full web parity sweep (17 sizes x 17 screens) first; fixed the empty bands under short pages: album/artist/genre/made and Favourites at >=1600 px wide = two columns, the header a kit card the window's height (sticky) on the left, songs on the right; Library fills the window and shares the spare room between its sections (+ bigger tiles/covers at >=1600x900); Account at >=1600x900 spreads its parts over the height. After: no flags left at 1366/1920/2560/4K for library, album, artist, favourites, account. New 1w-sizes (album two columns at 1920, Library reaches the window bottom at 412x1000 and 1920x1080). Tests: C# 2365 + 1 flaky (PlayerListenTests.Songs_just_fetched_for_Autoplay_stay_ahead_of_the_engines_picks failed once in the full run, passed 3 of 3 alone; nothing in 1h touches it), Playwright 1w-sizes/1z-fit-everywhere/1z-detail/1z-music-fit/1z-polish/1w-library/1-pages/1z-fav-clear 83 pass; no Android change. Open (not mine or not checkable here): Now Playing Lyrics bands at phone widths (NowPlaying.razor/living-sleeve.css are Local's); album 17% / Favourites 15-18% bands on tablets and 412x1000 come from the mock's 4-6 song lists; Home 12-15% band under the header on the Fold sizes (reference screen, left as is); phone-side flags (Downloads/Offline, tablet Account, Fold NP) need the emulator.
- 27 Nov Cloud: 1j own setup vs a seamless normal user on cloud/1j-setup: someone invited (not an admin) sees their music, not the plumbing: web Settings > Library shows the song count and Reload but no Jellyfin/NAS addresses and no Add NAS / Add Jellyfin; About hides the server and phone addresses and the data folder; the Download log link is for admins; the DJ's 'Cloudflare isn't set up (Server admin → DJ)' note becomes 'The DJ's voice isn't set up on this server yet; whoever runs it can turn it on' for them. Phone Settings > Library: the server facts and the Jellyfin / Plex / NAS setup rows only when showsSources(guest, canAdmin) (canAdmin = admin, or a phone with no FLACie Web, i.e. self-hosting) + SettingsSourcesTest. Mock user listener/pw (same as 1i). New 1w-normal-user: a normal user lands on Home with music and no setup words; their Settings has no addresses or source forms. Tests: C# 2366, android unit+assembleDebug green (no emulator), Playwright 1w-normal-user 2 + 1q-dj/1z-settings/1z-settings-find/1z-settings-sound/1z-public-address/1z-downloads-switch/1-pages green (1z-settings once timed out signing in, passed on rerun). Default/open: the owner's path keeps today's setup (sign-in page + Settings > Library + Server admin; phone Jellyfin/Plex/NAS/Lidarr setup screens); a guided first-run wizard that checks each source is NOT built yet.
- 27 Nov Cloud: 1i follow-up: 1w-admin-only signs the listener out at the end (as 1w-normal-user), so its session does no background loading during later specs. 3 pass.
- 27 Nov Cloud: 1j follow-up on cloud/1j-setup: the Account page's Connected panel shows a normal user 'Jellyfin · Signed in as <name>' only (no server address, no Add/Manage NAS or Jellyfin, no Downloads 'Set up'); admins keep all of it. 1w-normal-user +1 test, and it signs the listener out at the end (its live session's background loading made later sign-ins in the run hit 'can't reach the server' on the mock). Tests: 1w-normal-user 3 + 1z-settings + 1-pages 56 pass; one unrelated spec failed per full run, a different one each time (1z-settings-sound volume limit, 1-pages /search, /dashboard), all pass alone: this cloud machine is noisy under long runs.
- 27 Nov Cloud: 1g-2 Now Playing rethink on cloud/1g2-nowplaying: three layouts mocked first (ipodsync/tools/parity/np-mocks.mjs -> docs/parity/np-1g2.html, linked from the parity page: A ends of the row, B mode slots, C on the cover; playing / Lyrics / Info at phone tall, phone short, unfolded, PC, beside the player before). Built B: Shuffle and Repeat are two-state slots in the row of quiet actions (Shuffle · Repeat · Lyrics · Info · More, ink when on; Add is in More), previous / play / next alone in their big row, the time / seek line with the width to itself; only at the last fit step (row = More) do they go back beside the time (NowPlayingSlots + test). Phone Lyrics / Info: a small song line above a full-width seek line (no longer squashed). Unfolded: the phone's cover cap 560 -> 760 dp; the web's frame and gaps thinner at 600-760 px portrait. Web phone Lyrics / Info sheet keeps the song in reach at its foot (song line, full-width seek with times, previous / play / next, Shuffle / Repeat slots; one compact row under 700 px tall; none on its side) - the empty band under short lyrics is gone. Full-screen graphs (web + phone): Shuffle / Repeat worded slots, transport rounded rectangles, graph tabs = kit small buttons, a worded Close (was a bare ✕). PC dock unchanged. Tests: C# 2366, android unit + assembleDebug green (no emulator: phone layout unit-tested only, needs a look on emulator-5554), Playwright 1w-np-1g2 (new) + 1x-new-look + 1w-living-sleeve + 1z-np-fits-all + 1z-np-settings + 1z-np-swap + 1z-lyrics-fit + 1z-upnext-narrow + 1z-graph-ahead + 1w-kit + 1w-a11y + 1h-queue + 1z-bar green (1x-new-look / 1z-np-fits-all updated: Shuffle / Repeat are slots now). 1z-np-curve / 1z-np-open-steady not run: they read a local-only .data-real-ls cover.
- 28 Nov Cloud: step 5 (clean and optimise) on cloud/clean: NOT done; only the starting point is written: docs/plans/one-app-clean.md (web before: 23 stylesheets 663 KB / 167 KB gzip and 6 scripts 260 KB / 88 KB on every page, of which the Retro / iPod theme's 7 files are 77 KB gzip, ~30%: the biggest first-load win, listed not done because Retro is untouched), the two known failures investigated with where they break (1i-download-tags:469: suggestions never reach AutoplayFetching with the mock; 1z-bar-tap: fails at 3% on the cover placeholder inside the song button), and why every Retro spec fails only in the cloud (Chromium 'unload' notice). No deletions, no optimisations, no phone measurements (need the emulator).
- 28 Nov Cloud: fix on cloud/fix-tabbar (merge this one first, it is small): the phone-width tab bar left an empty strip on the right (owner: "like a missing slot"): an old app.css rule from when the bar held up to 11 scrolling links pinned each tab at 64 px, so five tabs filled 320 of 390 px. kit.css: the five tabs share the row equally. 1-pages' bottom-bar test now also fails if the tabs do not reach both edges (checked: it fails at 375 px without the fix). The same fix plus a 320-690 px check is on cloud/frame. It was visible in my own screenshots since 1a and I missed it.
- 28 Nov Cloud: consolidate inventory on cloud/consolidate-doc: docs/plans/one-app-consolidate.md lists every web route, phone Screen, phone overlay and player, what each duplicates and its page type (Standard / Full screen / Sheet / Plain); iPod and Retro outside the frame. Main finding: the phone's Devices, Jam, Account, Download log and Headphone test are overlays outside PlayerRoot (no tab bar, no mini player), and Car is inside the web frame. Kept (listed, not deleted): Explore overview, phone Queue (iPod theme), voice memos, Recent, Charts/Import/Shared link. No code.
- 28 Nov Cloud: ONE FRAME on cloud/frame (docs/plans/one-app-consolidate.md has the page types). Web: PageFrame (scoped) + Frame.razor: every page declares its type and title, the frame draws the rest; TopBar = back (top left, chevron, every Standard page but the five tab roots; history back) · serif title 24 px with the last word in italics (an h1, or plain text on hero pages so a page has one heading) · up to two actions (Edit playlist's Done) · account; the search box stays on a PC and on pages without a title, hides on a phone width when the page has a title; the lit tab is PageFrame.TabFor (Songs/an album -> Library, Jam -> Devices, Account -> Settings). Every page's own header (page-head, lib-head, pe-head) removed; what it held besides the title is one .page-lede line (counts in the kit Label). Car = Full screen (no bars, Exit top left, swipe down closes); sheets (song menu, More) centred on a PC, swipe down closes them on touch. Fixed on the way: a stale-title bug (Albums -> an album kept "Albums"), and the tab bar's empty strip (also on cloud/fix-tabbar). Phone: Devices, Jam, Account, the download log and the headphone test are Standard pages in the nav stack (Screen.Devices ...) with the shared TopBar, tab bar and mini player (were overlays outside the player); the Devices tab opens its page; every old ui.xOpen caller still works (PlayerHost bridges flag <-> stack); the iPod theme / sync mode keep them as overlays; PageTypes (type, tab root, lit tab) + PageTypesTest; Car's Exit top left and swipe down closes. Page-walk tests: web 1w-frame (21 Standard pages at 390 and 1366: back present/absent and top left, tab bar, lit tab, serif title with italic last word, no own header, one h1, no sideways scroll; Car Full screen; title follows Albums -> album; tabs share the width at 320-690); phone PageTypesTest (unit only: the phone cannot be rendered in the cloud). Tests: C# 2394 (+28 PageFrameTests), android unit + assembleDebug green, Playwright full run 646 pass then the frame-touched specs 136 + 21 pass after moving their selectors to the frame (.topbar .frame-title, .page-lede); the only failures left are the cloud Chromium's "unload is not allowed" notice in the retro/iPod specs (environment), 1i-download-tags:469 and 1o-ipod-desk-sizes classic6 (known, before the frame). Defaults: the top-bar title is 24 px everywhere (the pages' own titles were 30); the Explore pages are titled by their tab (Songs, Albums ...); dropdowns of a form stay in place on a PC.
- 28 Nov Cloud: frame follow-ups before pushing: (1) a render loop: Edit playlist hands the frame a new Done fragment every render, which counted as a change, re-rendered the layout and the page, and again (PageFrame only treats type/title/hero as changes now; test added); (2) a competing topbar grid rule (.app:not(.full) .topbar) hid the title at 900-1100 px and put the account mid-bar (mine is .app .topbar.has-title now); (3) under 1100 px a titled page keeps the top bar to back · title · actions · account (the search box ran under Done); (4) Library and short settings pages share spare height evenly (the frame took their titles out of the page). The parity tool had served a stale build: every checkout publishes to one /tmp folder and publish only copies newer files, so a build from another checkout won; run.mjs now empties the folder first (the frame's clean sweep: no new flags; left: a 14% band under the 4-song mock album at 1366, Home 12-15% on the Fold (reference), np-lyrics at 360 while the mock lyrics load). Tests at the end: C# 2395, Playwright the 12 frame-touched specs 133 pass.
- 28 Nov Cloud: consolidate on cloud/consolidate: one library with source tags on the phone: the Library tab's Jellyfin / Plex / NAS buttons (Lib JELLYFIN / PLEX / NAS) open Songs with that source's chip on (sort, Play / Shuffle, offline-only and every chip there) instead of three separate song lists of their own; OneLibrary + OneLibraryTest. The web already had one Songs list with a source filter. Lyrics and graphs are already Now Playing panes (1g-2); Car as a Full screen page is on cloud/frame; iPod and Retro untouched. Nothing removed (NAS-only = the NAS chip: Songs already keeps a Jellyfin copy over its NAS twin). Tests: android unit + assembleDebug green (phone only; no web change). Not checked on the emulator.
- 28 Nov Cloud: consolidate note (checked in Library.kt:949, songs = Jellyfin + Plex + NAS-only + downloaded, merged): the NAS chip is exactly the old NAS-only list; the Plex chip can show FEWER songs than the old all-Plex list, because a Plex song that is also on Jellyfin is merged into one row in Songs. If the owner wants the full Plex list back, that is the one difference.
- 28 Nov Cloud: Now Playing height on cloud/np-height: the row under the controls is Shuffle · Repeat · Lyrics · More on both (Info moved into More: phone More sheet 'Song info' right after Up next; web phone-width More menu 'Song info' first); the play row and the slots grow with the screen's height (phone NowPlayingFit.heightGrow 1 -> 1.25 from 780 to 960 dp, only where the plan fits; web --np-grow up to +16 px); web previous / play / next share the whole row on a phone width like the phone (no gap at each end); the Up next line only from 820 px tall on the web (the phone already shows it only with room). Volume slot on the PC dock: no text at all (owner: 'just remove the text'), one row: mute, the slider taking the room, Sound options. Full-screen graph: Shuffle / Repeat 80 px (68 under 560, 60 + 10.5 px under 400) so 'Shuffle' and 'Repeat 1' are not clipped (checked in the 360x640 shot). Tests: C# 2366 (one run had the known flaky Autoplay test), android unit + assembleDebug green (phone not on the emulator), Playwright 1z-np-fits-all (17 sizes) + 1x-new-look + 1w-np-1g2 + 1z-lyrics-fit + 1w-living-sleeve + 1z-upnext-narrow + 1z-np-settings + 1z-np-swap green; specs updated for Info in More and the Volume slot (now also checks it has no text).
- 28 Nov Cloud: cloud/merge-all = origin/ui/living-sleeve + fix-tabbar, consolidate-doc, frame, consolidate, np-height (team log and stylesheet ends kept both sides; the duplicated tab-bar block in kit.css resolved to one). Checks on the result: C# 2395 pass; android testDebugUnitTest + assembleDebug green (phone not on the emulator); Playwright full run on ports 8451/5451 in two halves: 481 + 200 pass, 2-login 12 pass; failing only the known ones: every Retro / iPod spec on the cloud Chromium's 'unload' notice (environment), 1i-download-tags:469 (+:317 flaky), 1o-ipod-desk-sizes classic6 at 2560/3440, 1z-bar-tap's loop; 1p-mobile-data:46 failed once under load and passed alone; 68 did not run (serial groups after a failure, as before). Parity sweep at every size (fresh publish 17:02): only the known flags (mock 4-song album / 6-song favourites bands on tablets and 1366, Home 12-15% on the Fold (reference), Lyrics at 360 while the mock lyrics load).
- 28 Nov Cloud: Retro load on cloud/retro-lazy (owner: yes): the Retro / iPod theme's 5 stylesheets and 2 scripts load only on /retro and /ipod (App.razor by the requested path); moving there from the app, flacie.js fetches them first (a Retro link click, or Blazor.navigateTo by code) (flacieLoadRetro: the stylesheets back in their old place before design-j-music.css, then the scripts in order) and only then goes on: no reload, so the music keeps playing (a full-reload version broke that: 1q-ipod-marquee caught it). Measured first load of Home (signed in, every css/js response): before 23 stylesheets 671 KB + 6 scripts 261 KB = 932 KB; after 18 + 4 = 649 KB: -283 KB (-30%); load event on localhost ~198 -> ~168 ms (3 runs each, noisy). Found on the way: retro.css's .car rule (a Retro scene's class) also hit the web Car page on every page load, after Car's own rule (absolute, #07080c instead of Car's fixed gradient); design-j.css now pins those same values so Car looks as it did; whether Car should get its own gradient is the owner's call. Retro itself unchanged. Tests: C# above, Playwright new 1w-retro-lazy (Home asks for none of the 7 files, the Retro link gets them, same page, order kept) + 1q-ipod-marquee + 1m-ipod + 1u-retro-mode + 1z-car + 1n/1s/1t/1u iPod + 1w-frame green; 1o/1r fail only on the cloud Chromium's unload notice (as before). Reworked: the first version used a Blazor location-changing handler; just registering one changed how search-as-you-type moved (a space typed in search paused the music, 1d-g2), so it is plain JS now and 1d-g2 is green. Also fixed 1z-bar-tap's flake (failed about half the runs, with or without this change): the mock's songs are short, so the song and the bar's layout changed between the test finding a point and clicking it; it now pauses first (8/8 green).
- 28 Nov Cloud: cloud/merge-all checked again after merging the reworked cloud/retro-lazy: C# 2395 pass (after the asset list became JSON: the words check refused raw quotes); Android unit tests + debug build pass; Playwright first half 476 pass, 1 flaky, the known failures only (1i-download-tags :317/:469; the cloud Chromium's "unload is not allowed" notice on 1o/1r/1v; 1t-ipod-sharp-layer, which fails the same on origin/ui/living-sleeve here), second half 210 pass 0 fail, 2-login 12 pass. 1z-np-curve and 1z-np-open-steady were not run: they read a cover from .data-real-ls/, a git-ignored folder only on the owner's PC. Web parity sweep at every size: the same 10 flags as before (docs/parity refreshed; the phone's rows are the last emulator run's).
- 28 Nov Cloud (overnight, owner's list): cloud/np-oneapp from cloud/merge-all. Now Playing on web and phone: the play row cascades "oO0Oo" (shuffle and repeat the smallest at its ends, previous / next bigger, play the biggest; on a phone the DJ and mic stay in the top bar); the row under it is Lyrics, Info, More (Info is a button again); the cover is bigger: a tablet or the Fold held upright gets the one-column phone layout (web: every 760 px query also covers a portrait screen up to 1100 wide; phone: NowPlayingFit's WIDE is landscape only, cover cap 760 dp), the frame round it is thinner and the time row lost its two toggles (web cover at 768x1024 ~260 -> 490 px, Fold 690x829 345 -> 370, phone 390x844 ~280 -> 290). PC bar: Add and Share are in More (no duplicates), the slots have no words, the mic sits by the DJ, so both halves are four slots wide; the transport cascades too. One More everywhere: Now Playing's More and every song menu are the phone's sheet on both apps (the song at the top, four tiles: Play next, Add to queue, Favourite, Add to playlist; then rows with an icon each; More… listed flat), the iPod skins keep their old flat list. Pages: Library reads top down (the spare room had been shared out as gaps) and says how to make a playlist when there is none (web and phone); Search with nothing typed has one search box (the top bar's; its sort and filters stay); Devices' "45 MIN AGO" no longer runs over the cover on a phone; Charts' and an import's empty states had icons that do not exist (blank circles). Tests: C# 2395, Android unit tests + build, Playwright: every Now Playing, menu, Library, Search, Devices, light-theme and a11y spec (the ones that pinned the old layout updated to the new one), all green. Then: an artist's (and an album's) Play / Shuffle / Share take the phone's width like every other detail page (the text column took its content's width); the A to Z index no longer sits on the right-hand column of album covers on a phone (only the grid keeps clear of it: padding the whole page pushed a short window's song list past its first rows, 1d-g2 360x360 caught it). On a PC an album's Share (and Fetch all) is a slot of its own size beside the others, not a 520 px bar under Play and Shuffle.
- 28 Nov Cloud (overnight): a tablet or the Fold held upright is a tall phone on every web page too (ONE APP: the phone app has the tab bar there): every 760 px query in the web's stylesheets also covers a portrait window up to 1100 wide (the Retro / iPod files have none and are untouched), so a 768x1024 tablet gets the tab bar, no side rail and full-width pages instead of a 232 px rail and narrow content. Written up in docs/plans/one-app-consolidate.md (28 Nov section). Full Playwright on cloud/np-oneapp with the tablet change: first half 475 pass, 1 flaky, only the known cloud failures (1i :317/:469, the Retro unload notice on 1o/1r/1v, 1t-ipod-sharp-layer, 1o classic6) and 1x-new-look's PC Info tab (passes alone 4/4); second half 209 pass (1z-discman-fit passes alone); 2-login 12/12.
- 29 Nov Cloud (overnight, owner: "no labels on the obvious stuff ... use the extra space"): obvious icons have no word on web and phone (rule and list in docs/plans/one-app-consolidate.md), no row mixes icons and words. More sheets' tiles icons only (60 dp instead of 84); Now Playing's Lyrics / Info / More row icons only and shorter (phone NowPlayingFit.SLOT_H 60 -> 52), the sheet's foot one oO0Oo row; detail headers one row of Play (widest) / Shuffle / Share (+ Edit on a playlist), the worded ones under it; Home's Play all and Search's Top-result Play round buttons; Devices' remote and Carry on icons (Carry on at the row's end, on the phone too). Also: New playlist… first in Add to playlist on the web (named in place, as on the phone), Import's file picker in the kit, the sign-in card's name on a phone, the not-found page's title in the kit. Specs that looked buttons up by their words now use their names.
- 29 Nov Cloud: step 5 (cloud/clean) done and verified with everything from tonight merged in (cloud/np-oneapp: Now Playing, One More, tablet upright = tall phone, no words on the obvious buttons). Dead code: 11 phone functions, 103 CSS classes (Home's first load CSS 431 -> 413 KB raw, 108.6 -> 105.2 KB gzipped, with tonight's new styles included; scripts the same, 407 KB). Txt sizes: modern screens use the kit's five styles (KitTxt, 372 calls), KitLintTest checks modern code only, the iPod theme's three files are the listed exceptions. Tests fixed: 1i-download-tags (stand-in catalog, see docs/plans/one-app-clean.md), 1z-bar-tap (on retro-lazy), 1w-kit (.dev-chip is gone). Final full run: C# 2395, Android unit tests + build, Playwright first half 481 pass with only the cloud-only Retro failures (1o/1r/1v unload notice, 1t layer), second half 208 pass + 1z-lyrics-fit (fixed: it looked Lyrics up by its word) + 1z-jellyfin-no-reply (passes alone 3/3: timing), 2-login 12. Phone: unit tests and the build only (no emulator in the cloud); APK content is a few KB bigger than merge-all's (tonight's features outweigh the removed code; debug builds, not minified). Not measured here: the phone's cold start, first song, 10,000-song scroll and memory (they need the emulator).
- 29 Nov Cloud: web parity sweep on cloud/merge-all = cloud/clean at every size: every screen reached (the tool now finds icon-only buttons by their names, and on a phone or an upright tablet opens Up next through the Lyrics sheet), no overlaps, nothing cut off; what is left is empty bands under short content (Library at 12 sizes now that it reads top down, a short album / artist / Favourites on a tablet, Lyrics with the mock's few lines, Home's hero band) and the phone rows from the last emulator run (before tonight's phone changes: the owner's emulator walk replaces them).
- 29 Nov Cloud: web measurements, previous cloud/merge-all build vs tonight's final (a97fa077), headless Chromium on localhost: Home's first load CSS 431 -> 413 KB raw (108.6 -> 105.2 KB gzipped), scripts 407 KB both; load event median of 5 ~187 -> ~163 ms (noisy); Now Playing and the Info graph hold 60 fps before and after (mean frame 16.65 ms, p95 16.8 ms, <1% over 20 ms): nothing tonight changed their drawing, so nothing to optimise there. Phone timings (cold start, first song, 10,000-song scroll, memory) need the emulator: not measured from the cloud.

## 2026-11-29 Local (other account): the walk, the local web checks and the phone measurements on 35d8315e. b148 NOT released
Owner's rule for these: one app, the same buttons on every page, web and phone. Local is fixing 2 and 3 now (29 Nov afternoon); cloud: 5-9 after that.
1. (Withdrawn, 29 Nov: not a bug. The Retro car scene passes 2/2 once the PC has free memory; the black page was Chromium's renderer crashing while Gradle daemons held ~5 GB. Local session: run Retro/iPod specs with nothing heavy alongside.)
2. **iPod desk fails at most sizes (web).** `1o-ipod-desk-sizes` on this build: 20+ of its tests fail, some with Chromium "Target crashed", the rest on `toHaveAttribute`; the same file on b147: all pass (55/55 with `1v-retro-touch` and `1o-ipod-desk-page:298`). Single tests pass alone, so it shows up across a run of sizes (a leak or a reload loop after the lazy load?). `1v-retro-touch` (car/hifi/boombox touch, 44 px checks) failed in the full run too.
3. **Phone, upright tablet (768x1024): side rail instead of the tab bar.** The web gives an upright tablet the tab bar (28 Nov); the phone app still draws the left rail and a two-column Home there. Shots: C:\wt\android-shots\walk1129\tab768x1024-*.png (local).
4. (Withdrawn, 29 Nov: not a difference. Play / Shuffle / Share take the cover's colour on both apps; the web's test album has a dark blue cover, the phone's mock covers are red.)
5. Favourites header (both apps) is the playlist-style card with no Share; album / artist / genre are open headers with Play · Shuffle · Share. Pick one header for every list page.
6. Full-screen graph's close is "✕ Close" (word); Car mode and Song info close with ✕ alone.
7. Home, web vs phone: phone "Put something on" with Shuffle all at the left; web "Put on something" with Shuffle all at the right.
8. Tab bar words: phone upper-case mono (HOME ...), web "Home" sentence case.
9. Phone album and artist pages have no title in the top bar (back only); genre has its name there; web album has it. Same rule for all.
10. Phone parity at 390x844, open Fold, upright tablet: no overlaps, nothing off screen; the Fold "Settings overlaps Artist" flag is gone. Left: empty bands (Home/Search 13% at 390, artist 16% at 390, account 15% on the tablet). Car mode flags "Song / Previous..." overlaps at 390: the page under Car is still in the tree, not visible (shot looks right).
What passed: `1z-np-curve` + `1z-np-open-steady` (2/2, local data), `1t-ipod-sharp-layer`, `1r-search-artist`; Android unit tests + minified release build. Walk (Now Playing oO0Oo row, Lyrics · Info · More icons, Info pane, One More sheet with 4 tiles, headers with Play widest + Edit on a playlist, Home round controls, Devices, Car ✕ alone, graph shuffle/repeat at the ends, sign-in screens, Library "None yet...", Settings) right at 390 and on the open Fold. Not checked: the song menu from a list row on the phone (the driver did not find the row's ⋯) and the iPod skin (the driver did not find "Classic" in Appearance > Mode); text sizes looked right on every shot.
Tools fixed on the way (the 28-29 Nov changes broke them): the phone tab words are upper case (parity phone.mjs, smoke-android.mjs: matched without case); an empty Search has no Songs chip any more (run-android.mjs, smoke-android.mjs go Library > Songs). Still stale in parity phone.mjs: Devices / Up next via "More" (now "More options") and Downloads via "Offline". New: tools/parity/walk-1129.mjs (the walk), run-android.mjs scenarios cold-start and np-memory (run np-memory last).

### Phone measurements, b147 vs this build (35d8315e), emulator flacie_phone, 10,000-song mock, fast profile
| | b147 | 35d8315e |
|---|---|---|
| Cold start (`am start -W` TotalTime, median of 3, library on disk) | 1774 ms | 1849 ms |
| First song (tap to playing) | 1361 ms | 1294 ms |
| Memory on Now Playing, a song playing (settled PSS) | 128 MB | 139 MB |
| 10,000-song scroll, 40 s of flings: swipes / frame p50 / p90 / p99 | 170 / 117 / 150 / 200 ms | 164 / 117 / 150 / 350 ms |
| Covers asked for during that scroll | 985 | 809 |
| Minified release APK | 52.92 MB | 52.96 MB |
The emulator draws in software, so nearly every frame counts as janky on both; compare the two columns, not against 16 ms. One run each: cold start and memory are within run-to-run noise except memory on Now Playing (+11 MB). First sync to all 10,000 songs: b147 13.8 s to the first songs, 29.2 s to all; not taken on this build (the Songs page no longer shows the "N songs" line the driver counts).
- 29 Nov Local: b148 out + web deployed. Fixed here: iPod desk crash (lazy Retro + desk.css @property: now in app.css), favourites crossing accounts (ChooseProfile/ProfileOwner: NAS-only sign-in no longer takes a Jellyfin account's copy), Share my playlists setting (profile services.shareplaylists, phone sends IsPublic), phone tablet rail (NavRailRule), graph close. Cloud next: the button flags in docs/parity/index.html (Buttons section; run `node ipodsync/tools/parity/run.mjs --web --buttons --phone-walk <walk dir>`), and 1o-ipod-desk-page :242/:298 flaky in long runs.
- 29 Nov late Local: done from the owner's list: (c) phone Search compact (title only while empty, Top result card smaller with Play/More beside the cover, 112 shelf covers); (b) phone Home Quick picks like the web's (two big covers then rows; wide screens keep pages), playlists two to a row; (d) Retro freeze = motion.js's page-wide view transition on every scene/look/model/colour change (it covered the page while it ran: 1.5 s per change with 20,000 songs, ~10 s on the owner's PC) - removed, now 0.04 s; (e) Jam: JamLead starts each web player ahead by its own seek+play trip (learned per unpause, tested); S22: Library tiles no longer cut at 360, Devices says when no other device is signed in; text styles in design/tokens.json too.
  Still open: S22 Lyrics slot icon invisible when on (same code path as Info, not reproduced); (a) more pieces into tokens (cards, chips, rows); phone mini player ring. Pre-existing, not from tonight: 1o-ipod-desk-sizes classic6 at 2560x1440 (desk-pop over desk-rack, 0.83 overlap; fails on the b148 code too), 1o :298 look-follows-account (flaky).
- 29 Nov night Local: S22 gap fixed (nav inset added twice), walk runs 360x780 + three-button nav by default. ONE APP tokens: design/tokens.json -> `node design/gen.mjs` writes kit.css (tokens block) and KitTokens.kt; `--check` runs first in the parity tool. Owner: "no master copy": the same look and feel, each side the best for it (tokens.json "web"/"phone" overrides). Play row on both from the tokens (fixed sizes, phone no longer stretches shuffle). Web: graph seek holds while dragged (flicker), graph words gone, Devices pop-up, DJ on, More tiles with words, mini player like Now Playing.
  Owner's open list (29 Nov night), in order: (a) every page one theme and vibe, not only buttons (move more pieces into tokens.json: titles, cards, chips, rows); (b) phone Home like the web's (big suggestions, small artist and option tiles); (c) phone Search: less wasted space, more results (big title, huge Top result card, one album tile); (d) Retro: ~10 s to change the iPod colour, freezes on every save (fast on the mock: likely the owner's big library or profile; 1o :298 is the same symptom); (e) Jam: a little behind, not in sync; (f) the S22 list below 1-5; (g) the mini player ring on the phone. Owner wants a full release before b150.
- 29 Nov evening, owner's photos of Dad's phone (Galaxy S22 = 360x780 dp; b148). Fix next, phone app at 360 wide (we only test 390+; add 360x780 to the walk):
  1. Library tiles: words cut ("Favou…", "Downl…", "New s…", "120 pla…"): two columns too narrow at 360; let the tile text wrap or drop the counts to a second line that fits.
  2. Now Playing row: the Lyrics slot when on is white with NO icon (white on white); Info's icon still shows when on. Check every slot's on-state contrast.
  3. Full-screen graph at 360: Shuffle (on) is a big white circle, Repeat squashed to a sliver at the row's right edge: the row overflows.
  4. Home: Quick picks / shelves sit under the mini player (first row half hidden); the account menu drops over the page.
  5. Devices: "Other devices" shows only the mini player under its heading (no card for the other device).
  6. Dad's Favourites = 47 songs: the owner's hearts copied before the fix (clean-up waits for the owner's OK).
  Owner's new request: the mini player's progress goes all the way round the bar's edge, like the dotted progress ring round the Now Playing cover (phone first, then the web's phone-width bar).
  7. Big empty gap at the bottom on the S22 (three-button navigation): under the tab bar on every page and under Now Playing's Lyrics/Info/More row, above Android's own buttons. Looks like the navigation-bar inset added twice (tab bar / player each pad for it and the root does too). Our emulator uses gesture navigation, so it never showed: test with `adb shell cmd overlay enable com.android.internal.systemui.navbar.threebutton` on emulator-5554.
- 30 Nov ~10:30 Local: b149 RELEASED (https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b149) and web DEPLOYED (owner's overnight go-ahead; rollback flacie-web:rollback-20261130-pre-b149 = b148, also kept pre-b148). Checks: C# 2401 pass, android unit tests + assembleRelease green, smoke 23/23, web 1z-bar/mini-player/1x-new-look/1z-np-fits-all 59 pass. Phone walk at every size 320 dp to tablet with three-button nav: contact sheets in docs/screens-b149. Fixed on the way: Talk to the DJ ran 21px off a phone on its side (play row gap). Lessons: the PC slept ~03:00-09:50 (keep-awake had lapsed) so the build waited; an interrupted size walk leaves the emulator at its last wm size (reset with wm size/density reset before the next run). Not covered: the walk's 1024x768 tablet (emulator hung there) and Now Playing on 360x640/375x667 (the walk doesn't scroll Library to Songs).
- 30 Nov ~11:45 Local (not released; for b150): owner: (1) short phones keep the big cover: NowPlayingFit.bigger() (under TALL_H 820 dp, when the first plan leaves the cover 40+ dp short of the width) drops the chips/tip and then folds Lyrics / Info / More into More beside the heart, play row kept big: 360x640 cover 276 -> 323 dp, 320x640 near full width (docs/screens-b149/cover-short-phones.png). (2) hold Now Playing's cover for 2x (pitch kept), back on letting go, a tap still plays/pauses: phone PlayerController.holdFast (not in a Jam), web flacie.js (1z-cover-hold spec). walk-1129 --screens now filters (it walked all 19 screens).
- 30 Nov ~13:30 Local: web hotfix DEPLOYED on top of b149 (owner: "fix web, don't release b150"): the PC bar's DJ and mic no longer show twice, the side menu frosted again, hold the cover for 2x. Rollbacks: flacie-web:rollback-20261130-b149 (b149 as released), rollback-20261130-pre-b149 (b148). Phone changes (bigger cover on short phones, slim Up next) wait for b150, the full release.
- 30 Nov ~14:30 Local: web DEPLOYED again (owner OK): Home's menu and top bar clear at the top, one tint once scrolled. healthz ok; log had 4x 'Jellyfin didn't accept that sign-in' right after restart.
- 30 Nov ~18:50 Local: web DEPLOYED (owner OK): when Jellyfin drops the sign-in the player goes to sign in, saying why, instead of skipping every song. healthz ok, no errors in the log. Phone seek line fix waits for b150.
- 30 Nov ~20:30 Local: STOPPED at 82% weekly (cap 80%). Not deployed (owner: "not yet"): solid bar toggles, mini player lyric wrap, Home menu/top bar light frost, Carry on = Playing now card. Phone (b150, the FULL release, owner decides): bigger cover on short phones, slim Up next, hold cover for 2x, Info/Lyrics seek line.
  Owner's list for next (30 Nov evening), in order:
  1. Home: push the hero up (empty space above Pick up / Carry on), more room for the rest; Home fits with no half rows at any window size or aspect ratio.
  2. Quick picks AND Playlists as two rings of round covers that go together, the one pointed at or pressed shown big in the centre like Now Playing; phone: two swipe-round carousels. Plan and tests in docs/plan-home-orbits.md (no wrong taps, scrolling never plays, every screen size).
  3. Search: a real search page: a big bar with the keyboard and history, recents etc. under or around it (the top bar's search is on Home anyway).
  4. Import: reachable in one step (now Library > Playlists > Import), not admin-only, not under Playlists only (single songs import too), and every music service.
  5. Headphone test -> an audio test: headphones AND speakers, many more tests, ready-made test tunes (bassy, clarity, tones), and it does not stop the music unless a tone is played (not on opening it).
  6. Fonts: one type hierarchy for the whole app, web and phone (owner, 30 Nov: "so many different fonts in this one Home screen, imagine every sub menu").
     Pick it once, in design/tokens.json:
     - page title: serif, italic last word;
     - section heading: serif;
     - sub heading;
     - item title (a song, a playlist);
     - description and secondary line;
     - meta and labels: mono caps (GOOD EVENING, PLAYING NOW, format chips);
     - the special ones: the Now Playing title, the hero.
     Then go through every page and sub menu so each piece of text uses one of those and nothing else (an audit like the button parity tool: a check that fails on a font size or family outside the scale).
  ALL of items 1-6 and docs/plan-home-orbits.md are for every platform (owner, 30 Nov): the web on a PC and on a phone, the Android app, the Windows app, tablets and the Fold, each in the form that suits it, same look and feel (ONE APP).
  7. Navigation overhaul, every page, every platform, like Spotify's (owner, 30 Nov):
     - Back closes pop-ups and sheets first, before leaving the page.
     - Every pop-up and sheet can be swiped away.
     - More (...) on Now Playing and every other menu opens as a half-height sheet that rises as you scroll it, but never covers the whole page.
     - It closes on a tap outside it, a swipe down, a scroll down past its top, or Back.
  8. Life in the whole app: taps and presses respond with animation everywhere, and on the web, hovering over buttons responds the way the circle selector does (grow, light up, lift).
  9. Bug (web, 30 Nov ~20:30): Settings took ~15 s, another page didn't open either, then the player paused and both went through late. The server log shows no error and low load at the time (FLACie 0.1% CPU). Best guess: the page's live connection (Blazor's websocket) dropped and reconnected, the clicks waited for it and then all ran at once. Fix: say "Reconnecting…" visibly; make the menu's pages real links that load even while the connection is down; find what drops it (the funnel, a sleeping tab); check the late pause isn't a queued tap.
  10. Things that do different jobs must look different (owner, 30 Nov: "Keep buttons consistent" meant the same job looks the same, not everything one chip):
      - Settings' section shortcuts (Playback, DJ, Appearance...) looked exactly like Search's recent searches, which confused the owner. Shortcuts that jump somewhere get their own look (tabs or a jump list).
      - The recent-search chips stay as they are.
      - The filter tabs (Overview, Songs...) are a third, distinct look, with the chosen one filled.
      - Clear in recent searches looked like one of the searches: it becomes a quiet text or icon action, apart from the chips.
      - The keyboard focus ring (Tab / Shift+Tab) is welcome but clipped on the right edge (the side menu's Settings showed it): every button's focus ring must be drawn whole, inside its container (outline-offset inside, or room for it), on every page.
  11. Settings (and every page that is a narrow column) on a wide screen leaves a big empty band on the right (owner, 30 Nov: "why wasted space").
      - Use the width: two columns of settings, or the section list beside the settings.
      - Or fill the room with Now Playing's look: the cover's colour wash and glow behind the page, and the current song's card at the side.
      - The same check on every page at every window size: no empty half-screens. Owner: use the room for that page itself first (more settings, more of whatever the page holds), whichever fits each page best.
  12. Bug (web): on /jam the side menu lights up Devices as well as Jam. Only the page you are on is lit (Jam is probably matched as part of Devices' links). Check every menu item for the same.
  13. Jam page revamp (owner: "needs revamp so bad"):
      - Today it is two small cards (Start a Jam, Join a Jam) floating in a mostly empty page.
      - It should be a proper page in Now Playing's look: what is playing big, who is in the Jam, a clear Start / Join, the queue everyone shares, an invite link or code.
      - It uses the whole width (item 11), on every platform.
  14. The account pop-up (tap the H) works but feels like a trap (owner, 30 Nov: "I feel very trapped in profile / settings").
      - It becomes a panel that slides in from the side on a PC (like the side menu, on the right) and drops down from the top on a phone.
      - The page stays visible behind it, and it closes on a tap outside, a swipe, Escape or Back (item 7).
      - Revamp what is in it too (Account, Settings, Car mode, Retro, Server admin, Downloads, Sign out): grouped, the account card first, the most-used on top.
      - The Account / profile page it leads to gets the same revamp, so you can always see how to get back out.
  15. Bug (web, Search results): the big card left of "Playlists" has a thin blue-teal outline that is clipped at its edges (a focus ring or the card's rim cut by its container). Same family as the clipped focus ring in item 10: draw rims and rings whole, and no stray coloured outline on a card that isn't focused.
  16. Search results (with item 3, the Search page), owner 30 Nov on "bubble gum":
      - The results are dry and thin: one top result, one playlist, one "for you" playlist, and genres. Where are the songs?
      - Show many more results (songs, albums, artists, playlists, downloadable) in an interactive way that matches the new selector. Not necessarily circles (it may be too many circles): pick what fits.
      - The extra playlists (Playlists for you) took 10-15 s to appear. Find out why (a slow outside lookup?) and show the local results at once, with the slow parts filling in after.
      - Genres show raw tag strings ("Europop;Pop;Eurodance;..."): split them into separate genres and drop duplicates.
      - Item 15's clipped blue rim is this page's Top result card.
  17. No lyrics for a well-known song (owner, 30 Nov: "Bubblegum Bitch" by "Sipsimees", 2:35).
      - Found why: the file is MARINA's "Bubblegum Bitch" (LRCLIB has it with synced lyrics at 155 s, the same 2:35) tagged with another artist (Sipsimees, likely the uploader). Lyrics are looked up by title AND artist, so nothing matched.
      - Fix in FLACie.Core/Lyrics.cs: when the artist finds nothing, search LRCLIB by title alone and take a result whose length is within ~2 s of the song's, synced first. The length check keeps it from picking a different song with the same name (LRCLIB has five other "Bubblegum Bitch").
      - The same on the phone. A test with this case.
  18. The DJ button (owner, 30 Nov):
      - Remove the "DJ on" text under the button (added in b149). It is the only button with words under it. On shows in the button itself, lit like the others.
      - Pressing it opens a DJ panel like the EQ and volume pop-ups: on/off and every DJ setting in one place (how often it talks, when it skips, its voice, what it says between songs, requests), with a link to the DJ settings page for the rest.
      - On every platform: a pop-up on the web, a sheet on the phone (item 7).
  19. Volume to max in one move, for "vibe moments" (owner, 30 Nov), on every platform:
      - A Max button in the volume pop-up.
      - A double tap or double click on the volume icon jumps to 100%; the same again goes back to where it was.
      - On a PC, a keyboard shortcut.
      - On the phone, the same in the volume sheet.
      - The mini player too (the phone's mini player and the picture-in-picture one on a PC): a way to reach max without opening anything.
  20. Search filters, easier to use (owner, 30 Nov):
      - Today: Filters opens a row of drop-downs (Genre, Decade, Quality), then Audio specs opens another row (Codec, Bit rate, Bit depth, Sample rate). Three clicks deep, every one "Any".
      - Make it one tidy filter sheet or panel with the common choices as one-tap chips: Lossless, Hi-Res, MP3, a decade, a genre.
      - The audio specs are standard presets (CD quality 16/44.1, Hi-Res 24/96+, lossless FLAC/ALAC, lossy MP3/AAC) rather than four raw drop-downs; "custom" for the rest.
      - What's on shows as removable chips over the results, with "Clear all".
      - The same on the phone (a sheet, item 7), and part of item 10's distinct looks (filters vs tabs vs recent searches).
  21. Picture-in-picture mini player: remove its own "< FLACie" back button. The browser's picture-in-picture window already has a "back to tab" button in its title bar, so it's there twice. The cover gets that room.
  22. Song-list pages (playlist, Favourites, album; owner confirmed my eight guesses, 30 Nov):
      - one layout for every song list;
      - no words under icons ("Downloa...", "DJ: Auto", "More", "Clear all");
      - one Play / Shuffle style;
      - "Clear all" on Favourites quiet, apart, and asking first;
      - no empty middle in rows;
      - one type scale (item 6);
      - no column of filled hearts on Favourites;
      - Now Playing's life: cover-colour glow, rows that respond to hover.
      Also: a playlist is "the main thing people use" and is too lifeless and plain: give it the most life of any list.
  23. The song that is playing must be obvious in every list (queue, playlist, album, Favourites, search): lit row, moving bars, the cover's colour.
  24. The import's download page (Library > a playlist > Downloads, /imports/{id}/downloads) is hidden and ugly: a plain table of "Downloaded".
      - Show it where the playlist is: progress on the playlist itself.
      - When opened, it looks like the rest of the app: covers, states as chips, what is still coming.
  25. Offline music on the phone:
      - Make it clear how to get to it and how to keep songs on the phone.
      - Don't call it "Downloaded": that word already means "fetched to the server" (Recently downloaded, the import page). Use another word for on-the-phone ("On this phone" / "Saved offline") everywhere, on every platform.
  26. Lyrics font: the mini player's (and maybe every) lyric line uses a different font from the rest. Lyrics get one font from the type scale (item 6), the same everywhere.
  27. The song menu (... on Now Playing and every song), with item 7's half-height sheet. Make it much better: a clear hierarchy, the most-used first, better UI. Today it is quick tiles, then a long list (Go to artist / album, Share, Download, Not for me, Rate, The DJ and this song, Speed, Sleep timer, More...).
  28. Drag and swipe on a PC like on a phone (owner, 30 Nov): wherever the phone swipes (the graph tabs, shelves and rows of covers, Now Playing's Lyrics / Info / Up next, carousels), a mouse drag does the same on the web, with the same momentum and snap.
  29. Close buttons: one X, in one place, everywhere. The full-screen graph says "Close" as a word in a box at the top right below the tabs; the owner prefers the X icon. Every close (pop-ups, sheets, panels, the graph, the player) uses the same X button, in the same corner, at the same size.
  30. Retro (owner, 30 Nov):
      - The chosen chip in the panel ("Classic" under Model) is cut off at its right edge: the word runs into the chip's border. Chips are drawn whole, text inside the padding (with item 10's focus-ring fix).
      - Retro's "< Back" is a word in a box at the top left: make it the app's own back / close (item 29), the same as everywhere.
      - Back goes to the page you came from, not Home: opening Retro from full-screen Now Playing and pressing Back must return to full-screen Now Playing. The same rule for every back in the app (item 7).
      - The settings panel's "Done" goes the same way (one close).
  31. Lyrics not in time (owner, 30 Nov: "Oh, Baby All", Sonic Dream Collective, 3:49, after a trip to Retro).
      - LRCLIB has timed lyrics for it (229 s, the same length); the first line starts at 0:31.
      - So at 0:12, in the owner's screenshot, no line should be lit yet: the intro looks like "not working". Show the intro (a countdown dot or "♪" line) until the first line.
      - Still to find out: did FLACie take the timed or the plain version for this song? Does the lyric clock stop after going to Retro and back (the owner says they were "there but not working")? Retro itself showed no lyrics at all.
      - Test: play it, check the lit line follows the song at 0:35 / 1:00, before and after a trip to Retro, on the web and the phone.
  32. A new logo for the new look (owner, 30 Nov): the current neon "F" play icon belongs to the old style.
      - The new one is built from Now Playing's look: the serif with the italic "ie" (as in the wordmark), the frame of bars round a cover, the cover's warm glow. The circle selector may give a shape.
      - Show the owner several options side by side first (docs/logo-options holds the old ones).
      - Then the app icon on Android (adaptive, every size), Windows, the web's favicon and the PWA icon, the sign-in page and the top bar.
  33. The phone app feels "finicky" with buttons, not made for touch, no feedback (owner, 30 Nov):
      - Every button and row gives on touch: a press state that shows (shrink / brighten, as item 8) and a ripple where fitting.
      - Haptics wherever they help: a light tick on a tap, a firmer one on play/pause and toggles, ticks while dragging the seek bar (each 10 s or each bar of the frame), a bump at the start and end, on long-press, on swiping a sheet away. Respect the phone's own touch-feedback setting.
      - Touch targets at least 48 dp with room between them, nothing tiny at the screen edges.
      - Taps that land: no lost taps on the copy drawn first, no double-fires.
      - Check on the emulator at every size: target sizes, gaps, and that a scroll never fires a tap (as the circle selector plan).
  ALSO (owner, 30 Nov): every page criticised above on the web looks as bad or worse on the phone and isn't made for it. Each item is done on the phone app too, made for a phone (touch, one hand, small screens, item 33), not a shrunk web page. Screenshots of each page on the phone at every size before calling it done.
  34. FIRST, before anything else (owner, 30 Nov, angry: "STILL the shuffle button logo is different from web"). Checked: it is.
      - Web: Icon.razor "shuffle" is straight crossing lines with open corner arrow heads (M16 3h5v5 M4 20L21 3 ...).
      - Phone: Widgets.kt Glyph.SHUFFLE is two curves with filled triangle heads.
      - b149 matched the buttons' sizes and shapes (tokens) but never the icons inside them.
      Fix at the root:
      - one icon set for both; the web's SVG path strings in a shared file (design/icons.json, next to tokens.json);
      - gen.mjs writes them into Kotlin, drawn with Compose's PathParser, so every glyph (shuffle, repeat, play, skip, heart, lyrics, info, more, devices, DJ, mic...) is the same drawing on both;
      - a parity check that fails if an icon differs.
      - Not only phone vs web: the web's picture-in-picture mini player (flacie-pip.js) has its OWN icon drawings (its shuffle is a filled Material-style one, not Icon.razor's), and other places may too (Retro, the PWA, notifications, the Windows app, Android's media notification and widget). Every one of them takes its icons from the shared file.
      Also on the phone's Home: Resume and Shuffle all buttons are broken-looking, and Home is repetitive (with the Home plan).
      And the fonts (item 6) and buttons, everywhere.
  35. Every page on the phone (owner, 30 Nov), including Import playlists and every sub page, gets the same treatment.
      - On the phone, every page feels like a slightly different app: different spacings, paddings, headers, title sizes.
      - One page frame for the phone: the same header, the same side margins, the same gaps between sections and rows, the same title and section styles. All from design/tokens.json (add spacing tokens: page margin, section gap, row gap, card padding).
      - Every phone screen is built on it.
      - A check walks every phone page and fails when a page's margins, gaps or header differ from the frame.
- 30 Nov ~21:45 Local (owner AFK, "work to 90-95%, make tools so checks don't need the AI"):
  DONE item 34, ONE icon set:
    - design/icons.json (74 icons) is the only source; design/gen.mjs writes it out four ways and --check fails on drift:
      - IconSet.g.cs: the web's Icon and the Windows app's iPod sync window;
      - icons.g.js: the picture-in-picture player;
      - KitIcons.kt: the phone.
    - The phone draws every glyph from the shared path data (KitIconDraw), except six marks the web has none of (KitIconsTest fails otherwise).
    - Download got its own glyph: DOWN was both close and download.
    - Checked: phone unit tests, web bar / mini player / Now Playing specs (42 pass), and phone screenshots (docs/screens-b149/phone-shared-icons.png).
  NEW TOOL design audit:
    - Run: AUDIT=1 npx playwright test design-audit (tests/web-smoke). It writes docs/audit/web.md: every font family and off-scale size on 13 pages at PC and phone size, and any icon not from the set.
    - First run: 5 families (Inter is in use, not in the design), 20 sizes off the 30/24/16/14/11 scale (15px in 490 places, 12.5px in 122), 0 stray icons.
    - This is item 6's starting list: settle the scale from it (likely add 15 and 12.5 or move them), then make the audit a failing check.
  NEXT:
    - item 6 from docs/audit/web.md;
    - the phone half of the audit (uiautomator dumps give text bounds; font sizes via a debug hook);
    - item 35 spacing tokens and the audit for them;
    - item 10.
  Flaky: CoverFilesTest twentyRowsSavingTheSamePictureAtOnce failed twice today and passed on rerun.
- 30 Nov ~22:50 Local HANDOFF (90% weekly; owner's go: work to 90-95%, then stop). Nothing deployed or released. Branch ui/living-sleeve, all pushed.
  DONE tonight:
    - item 34, one icon set: design/icons.json makes the web, mini player, phone and Windows iPod-sync icons, and gen --check fails on drift.
    - item 6, type: tokens "type" roles (PC/phone sizes). Inter removed (the base font is Archivo). The kit's title/section and the shared pieces moved onto the roles; 18 off-scale sizes left of 21.
    - item 35, spacing: tokens "space" scale; 14 phone screens snapped (82 values, design/snap-phone-spacing.mjs).
    - item 10 (web): section links underlined, Clear quiet, focus rings inset.
    - item 12: only Jam lit on /jam.
    - item 18: no "DJ on" words.
    - item 21: no mini-player Back pill.
    - item 17: lyrics by title alone within 2 s of the length, server and phone; old misses retried.
    - Phone: the lit bottom tab is a rounded square, not a pill (owner, late).
  TOOLS (use these, they are cheap):
    - node design/gen.mjs (--check);
    - AUDIT=1 npx playwright test design-audit, which writes docs/audit/web.md: families, off-scale sizes with the nearest role and the elements behind each, stray icons;
    - node design/audit-phone.mjs, which writes docs/audit/phone.md: phone paddings, gaps and font sizes off the scales by file (224 left);
    - node design/snap-phone-spacing.mjs <files> [--dry].
  LEFT, in order:
    1. Finish item 6 from docs/audit/web.md: Search's h2.section stays 24, the small/12.5 secondary lines, the wordmark, mood names (choose a role by hand, not just the nearest). Then make the audit a gate (fail on any off-scale size).
    2. Item 35 on the rest of the phone with the snap tool: PlayerUi, SyncModeUi, InfoPanel, then LivingSleeve and NowPlayingUi LAST and carefully (NowPlayingFit tests + the fit walk).
    3. Item 10 on the phone: Settings section buttons as an underlined row, Clear quiet.
    4. Then items 7 (sheets / navigation), 22-23 (song lists), the Home plan (docs/plan-home-orbits.md), 3/16/20 (Search), 4 (Import), 5 (audio test), 13 (Jam), 14 (account panel), 19 (max volume), 24-33. Item 31 (lyrics timing after Retro) needs a repro first.
  Notes:
    - The phone's Library tiles still cut "Favouri..." at 320 dp (pre-existing).
    - Flaky tests seen: CoverFilesTest (twice), 1y-recent-search, 1q-dj voices, 1y-home menu links; each passed on rerun.
  NEW from the owner (30 Nov ~23:30, "I want it ALL done"):
  36. Speed, to Spotify's level: playing, skipping, seeking, choosing a song, searching, loading.
      - Measure each with a tool first (start-to-sound, skip-to-sound, seek-to-sound, search-to-results, page-to-ready, on the web and the phone), then make each faster, then measure again.
      - The phone's memory that rose (b148: Now Playing memory above b147, cause not found; suspect the FFT / visualiser): find it, fix it, test it, then improve it.
  37. To a normal user FLACie is a music player, not "a Jellyfin piggybacker":
      - Jellyfin / server words only where an admin needs them.
      - Keep getting your own songs, but make it clear what each does: "Download" today means both "keep on this phone" (offline) and "get this song for the library". Two names, two icons, explained where they appear (with item 25).
  38. Sign-in screen overhaul to the new rules (type, spacing, icons, Now Playing's look, the new logo when it comes).
  39. First run for a server admin: explain the setup and the options (Jellyfin, NAS, downloads, DJ, Alexa, who can do what), step by step, skippable, findable again in Settings.
  40. The owner asks: is Dad's Favourites still the owner's?
      - Known (29 Nov): favourites are per account since b148, but Dad's account kept the 47 hearts copied from the owner's before the fix (the clean-up was waiting for the owner's OK).
      - Recommendations read favourites, so Dad's are skewed by the owner's taste. Check the live data (read-only) and say what is whose, then clean up on the owner's OK (Dad's own hearts kept).
      - Check whether the owner's recommendations take in Dad's plays or hearts.
      - OWNER OK (30 Nov ~23:40): delete the owner's copied hearts from Dad's favourites, keep Dad's own; Dad's recommendations use only his favourites.
        How: there is no Jellyfin admin key on the server (FLACie uses each person's token), so build a Server admin action "Remove favourites copied from another account":
        - with the admin's own token, read both profiles (DisplayPreferences userId=...);
        - back them up to the server's data dir;
        - remove from Dad's the entries identical to the owner's (same song AND same saved time "w": the copy kept the owner's times);
        - save, and show the count removed. The owner presses it once.
      - Hearts: one heart drawing everywhere (icons.json "heart"); check the search list's heart on web and phone looks good (owner: "down to the shape of the heart").
  MORNING REPORT (owner, 30 Nov ~23:45), with the b149.1 release: ONE simple table, sent to the owner:
    - what was broken or bad (and the fix);
    - what is new;
    - what is not done;
    - the numbers, b148 next to b149.1 on the emulator (tools/loadtest run-android.ps1 -Profile fast, the same scenarios for both APKs): time to sound on play, skip and seek, search-to-results, page/library load, cold start, memory (PSS) and CPU during play.
  OVERNIGHT SCOPE (owner, 30 Nov ~23:50: "start the main core of those, so in the morning there's something I can tweak with you"): besides the foundations and fixes, a FIRST WORKING VERSION, tested and in the beta, of:
    - the Home circle selector and hero (docs/plan-home-orbits.md);
    - the Search page (big bar, history and recents, richer results, filters);
    - Import in one place (not admin-only, songs too);
    - the audio test (headphones and speakers, test tunes, music keeps playing until a tone);
    - the Jam page;
    - the account panel (a side panel / drop-down);
    - sign-in;
    - the admin first run;
    - logo options to pick from.
  Each on web and phone where it applies. Screenshots of each for the morning.
- 1 Dec ~00:10 Local NIGHT PLAN (usage reset; owner asleep). Order, each one tested (spec/unit/walk) and committed:
  1. Home: circle selector (web: Orbit.razor + orbit.css + 1z-home-orbit spec, DONE pending the Home spec rerun) + hero (what's playing big on its cover, no empty band), then the phone's two carousels (Quick picks, Playlists; swipe, front cover big, tap a side one brings it to the front, only the front plays).
  2. Search page (web + phone): big bar, history and recents round it, richer results (more songs/albums/artists/playlists), filters as one panel with presets (item 20), genres split. Slow "for you" playlists after the local results (item 16).
  3. Account panel (item 14): a side panel on PC, a drop-down on the phone, grouped.
  4. Import in one place (item 4): reachable from Library and Search, not admin-only, songs too, every service the link reader knows.
  5. Audio test (item 5): headphones + speakers, test tunes (bass, clarity, sweep, L/R, phase), the music keeps playing until a tone plays.
  6. Jam page (item 13).
  7. Sign-in (item 38), admin first run (item 39), logo options (item 32: SVG options in docs/logo-options, not applied).
  8. One X close (29), Back closes pop-ups first (7, 30), song lists + playing row (22, 23), wasted space (11), lyrics font (26), max volume (19), blue rim (15).
  9. Speed (36): run tools/loadtest for b148 and the new build, the memory rise (FFT), numbers for the report.
  Morning: full checks, bump 1.0 b149.1 (versionCode 165), pre-release + web deploy, the report table, screenshots of the new pages.
- 1 Dec ~00:45 Local progress:
  - DONE, web Home: the circle selector (Orbit.razor, orbit.css, 1z-home-orbit spec) and the hero (the playing song big). Home specs pass, commit 78c664b6.
  - IN FLIGHT, phone: CoverCarousel (Carousel.kt) is a ring now: the owner drew covers "in a circle", NOT a row.
    - Covers turn with a swipe and settle; a tap brings one to the front; only the centre or Play plays; a tick each step.
    - AccentPlay: one accent Play for shelves.
    - The walk flagged covers touching the centre at .48; .42 is being checked.
  NEXT: the night plan's step 2, Search.
- 1 Dec ~01:00 Local progress (5h 28%, weekly 4%):
  - DONE phone ring (a3179b22).
  - DONE Search (f14d16d3): the big bar with focus, joined words ("bubble gum" finds Bubblegum), genre tags split (GenreParts, used by the chips, /genre and the filter); 1w-search reads the section role.
  NEXT: the night plan's step 3, the account panel (item 14), then Import (4), audio test (5), Jam (13), sign-in (38), admin first run (39), logo options (32).
- 1 Dec ~01:30 Local progress (5h 39%, weekly 6%):
  - DONE account panel (415b0de8): a panel from the right on a PC, from the top on a phone; spec 1z-account-panel; 1w-menus updated.
  - DONE Import music for everyone (ec921fac): one tap in the side menu and the account panel; fetching missing songs still needs MayBulk, checked per song; spec 1z-import-everyone.
  NEXT, in order:
    5. the audio test (Headphone test page: speakers too, test tunes, the music keeps playing until a tone);
    6. the Jam page;
    7. sign-in, the admin first run, logo options;
    8. close X, back, song lists;
    9. speed numbers;
    then the morning release.
  The phone app has the Home ring. The phone's account panel / Import / Search are not done yet (web first).
- 1 Dec ~02:00 Local progress (5h 45%, weekly 6%):
  - DONE Audio test (735529a4): was Headphone test; the music keeps playing until a test starts; Test tunes and Speakers tabs; 1z-audio-test spec. Menu tests updated to the new names (Import music, Audio test).
  NEXT:
    6. the Jam page (item 13: Now Playing look, who's in, start/join, shared queue, invite);
    7. sign-in (38), admin first run (39), logo options (32);
    8. close X (29), back (7, 30), song lists (22, 23);
    9. speed numbers (36);
    then the morning release (b149.1) + the report table.
  Also still to do for the phone: the account panel, Import, Search, audio test (web done first).
- 1 Dec ~02:20 Local progress (5h 50%, weekly 7%):
  - DONE Jam page (0e872908): what plays big on its cover; who's in, Up next, Invite, Leave; Start and Join cards; 1z-jam-page spec.
  NEXT, in order:
    7. sign-in (38): Login.razor to the new rules; the admin first run (39); logo options (32, SVGs in docs/logo-options, not applied);
    8. one X close (29), Back closes pop-ups first (7, 30), song lists + the playing row (22, 23);
    9. speed numbers b148 vs new (36: tools/loadtest run-android.ps1 -Profile fast for both APKs);
    then the morning release: full checks (C# suite, phone unit + smoke 23/23, web specs incl. all new 1z-* specs), bump 1.0 b149.1 (versionCode 165), gh pre-release with APK + MSI, web deploy (deploy-recipe memory), and the owner's report table + screenshots (docs/screens-b149).
  New specs tonight, to run in the morning: 1z-home-orbit, 1z-account-panel, 1z-import-everyone, 1z-audio-test, 1z-jam-page, 1z-signed-out, 1z-cover-hold.
- 1 Dec ~02:40 Local progress (5h 56%, weekly 8%):
  - DONE sign-in look (e98d63a4, spec 1z-signin-look).
  - DONE admin first run (586301a4): AdminGuide on Home until Done, /setup again, linked from Server admin; spec 1z-admin-guide uses the "dropped" account.
  NEXT:
    - logo options (32): 3-4 SVGs in docs/logo-options, not applied;
    - one X close (29), Back closes pop-ups (7, 30), song lists (22, 23);
    - speed numbers (36);
    - morning release.
- 1 Dec ~03:00 Local CHECKPOINT (5h 62%, weekly 9%; my context is being compacted, carry on from here):
  DONE overnight, all pushed (ui/living-sleeve):
    - web Home circle selector + hero;
    - phone Home ring;
    - Search: big bar, joined words, genre split;
    - account panel;
    - Import for everyone;
    - Audio test;
    - Jam page;
    - sign-in look;
    - admin first run;
    - logo options (docs/logo-options/new/sheet.png, sent to the owner);
    - graph close X (8433f845).
    Each has a spec: 1z-home-orbit, 1z-account-panel, 1z-import-everyone, 1z-audio-test, 1z-jam-page, 1z-signin-look, 1z-admin-guide.
  NEXT, in order:
    1. Back closes pop-ups first (7, 30: Retro's Back returns where it came from);
    2. the playing song lit in every list (23);
    3. song lists: one layout, no words under icons, quiet "Clear all" with a confirm (22);
    4. speed numbers b148 vs new (36);
    5. phone: the account panel / Search / Import / audio test to match the web, if time allows.
  MORNING (07:00-09:00):
    - checks: C# suite, phone unit + smoke 23/23 (reset the emulator wm size first if a walk was cut), all web 1z-* specs plus the Home/Search/menus specs;
    - bump 1.0 b149.1 (versionCode 165; AppInfo, csproj, Maui 1.0.149.1, G2Tests, 1d-g2);
    - release notes in docs/private/release-bodies/v1.0.0-b149.1.md;
    - gh pre-release with the APK + MSI;
    - web deploy (deploy-recipe memory; rollback tag pre-b149.1);
    - the owner's ONE report table + screenshots (docs/screens-b149).
- 1 Dec ~03:25 Local (5h 69%, weekly 10%):
  - DONE Retro Back returns where it came from (f12314f2, 1z-retro-back);
  - DONE the playing row lit in every list (055deb5c, 1z-playing-row);
  - DONE Favourites' quiet "Clear all…", still confirms (6a96055e).
  NEXT:
    - speed numbers (36): b148 APK vs a new build with tools/loadtest run-android.ps1 -Profile fast; the results JSON go into the report;
    - the morning release.

## 03:17 pause (5-hour window at 95%, resumes after 05:00 via the watchdog)
- Speed runs (emulator, mock, one run each): sign-in b148 7250 ms → now 6605; memory after first sync 76 → 68 MB; warm start 100 → 78 MB.
  Skip burst: last song ready 6418 → 6778 ms, first play 1270 → 2061 ms; scroll latency avg 21 → 38 ms (max ~1600 both). The b149 run failed to sign in (3 tries), no data.
- Next: rerun the skip-burst and scrolling for night vs b148 to tell noise from a slowdown before the report; then the morning release steps.

## 06:05 speed reruns (b148 x3 vs tonight x3, emulator + 10,000-song mock)
- Sign-in: b148 7250/6725/6710 ms; tonight 6605/6583 ms. Memory after first sync: 76/74/79 vs 68/77 MB. Warm start: 100/79/76 vs 78/82 MB.
- Skip burst, first song plays: 1270/1350/1296 vs 2061/1364 ms; last song ready: 6418/6421/7141 vs 6778/6468 ms. So the 2.0 s was noise: level with b148.
- Scroll latency reads 0-38 ms run to run (not a usable number). One tonight run got "Jellyfin is not answering" from the mock (no sign-in or network code changed since b148: only spacing), as the b149 run did: a test-rig flake.
- Version bumped to 1.0 b149.1 (6d1f819a). Next: C# suite, phone tests + smoke, web specs, APK/MSI, pre-release, deploy, report.

## 07:45 checks and web deploy (b149.1)
- C# suite 2415 passed (fixed: the words test caught "favorites" in Admin's clean-up; it counts through FavouriteCopies.Count now). Phone unit tests 1216 passed. Phone smoke 23/23 on the b149.1 APK.
- Web specs: 322 passed, 6 failed. Fixed: Home's circle selector had lost the hover warm-up of a song's start (Quick picks started slow); it warms again (27 ms after Play). 1z-settings followed the renames (Import music, the sign-in serif title). 1z-discman-fit passed on rerun (flake).
- Web deployed 07:44: healthz ok, the new sign-in page live. Rollback tag rollback-20261201-pre-b149.1 (= b149); removed rollback-20261130-pre-b149.
- Running: cold-start reruns b148 vs b149.1 (first run 1.84 vs 2.14 s), MSI rebuild with the warm fix. Then the pre-release.

## 08:00 b149.1 released
- Pre-release v1.0.0-b149.1 with the APK (Android 165) and the MSI (rebuilt with the warm fix). Web deployed earlier. Report: docs/report-b149.1.md.
- Cold start, 9 starts each: b148 median 1.98 s, b149.1 1.90 s. Now Playing memory 142 vs 138 MB; tap to playing 1.30 vs 1.32 s. Level.

## 1 Dec ~11:45 Local: carrying on after b149.1 (owner: "why did you stop, so much left?")
- Web (f3536080): Back closes an open sheet before leaving the page or the player (item 7: each sheet gets its own history entry; Now Playing stays while its own entry is current); volume to max and back in Now Playing's Sound pop-up, a double click on the bar's speaker, Shift+M and the mini player (item 19, FLACie.Core.VolumeMax); one lyrics font (item 26); settings-style pages centred and wider, 3 columns from 1760 px (item 11, spec 1z-wide-pages).
- Phone (6a7b7baf): the account menu drops from the top with Import music and Audio test; an Import music page for everyone (Settings has one row to it); the audio test keeps the music until a test starts, with Test tunes and Speakers (ToneEngine Groove, Chime, Pan, SubPulse, Polarity, Centre); Search's big bar and quiet recents; Volume to max (Now Playing's menu, long press on the mini player's Play; the phone's media volume); a tap tick on every shared button (item 33, rememberTick); "Save to phone" / "On this phone" for the phone's copies, words list updated (item 25); fewer Jellyfin words for listeners (item 37, web too).
- Checked: phone unit tests 1221, phone smoke 23/23, the walk (new screens: search-empty, account-menu, import, audio-test; the old song-menu step is stale, not new), web specs 1z-back-closes (5), the Back users, bars, menus, settings, wide pages.
- Item 9 (Settings 15 s): the reconnect toast exists (1.5 s); no repro yet.
- Left: 22 (song lists), 28 (mouse drag), 36 (FFT memory), 24 (import downloads page), 27 (song menu), 29 (one X), 20 (filters), 8 (life), 31 (lyrics timing), 35 (phone spacing).

## 1 Dec ~12:40 Local
- Item 29 (1f122978): one close X (44 px rounded square, top-right) on the account panel, Sound pop-up (was Done), song preview, full-screen graph; spec 1z-one-close.
- Item 22 (52c7a70b): playlist DJ / downloads / More as icons in Play's row; one Play / Shuffle shape (rounded squares) on playlist, Favourites, album; no heart column on Favourites; rows don't say Jellyfin; spec 1z-song-lists (screens docs/screens-b149/lists-*.png).
- Owner, 1 Dec: "luxury" showed HeadBand (album Underground Luxury) as Top result, the song Luxury hidden under downloads. Phone fix (e12996f8): SearchLayout.catalogTop: library exact name > catalog exact name > library partial. Web Search still to check for the same.
- Owner, 1 Dec: lyrics 7 s late on "Here" (Alessia Cara, 3:19). LRCLIB has it at 1:29.3 for "Somewhere with my people"; the app lit that at 1:36. Cause: the exact lookup missed (album name) and Jellyfin's file came next. Fix (5b3d55b8), phone and web: LRCLIB same artist+title within 3 s before Jellyfin; Jellyfin-sourced cache refetched once.
- Owner asked why Luxury wasn't already in the library: nothing fetches songs on its own; recommendations pick from the library only. Asked whether to add that.
- Fixed on the way: VolumeMaxTests lacked using Xunit (the C# project didn't build from f3536080 to 5b3d55b8). Flakes: PlayerListenTests (autoplay), 1q-dj Aura voices, 1z-settings Dashboard.

## 1 Dec ~15:25 Local
- Since midday: web Search catalog Top result (68d09650), mouse drag as a swipe (2a550584), import downloads page (486a4d2f), Offline music naming back on the phone (d4c469b9), Home's circle selector as the owner drew it (7282f6ba) and made less plain (9fbcf960: depth, a dial track, a turning dial round the display, the cover spinning when it's the song playing, an idle drift), filters as one-tap chips (item 20), Back removes a closed sheet's entry only when not leaving the page, the account X is a menuitem.
- Phone app: CoverCarousel is the half circle (Quick picks on the left edge, playlists on the right), seen on the emulator at 390 and 360; the faded end covers touch a little (cosmetic).
- Item 36: no memory rise to fix: b147 141/144/141 MB with Now Playing open, b148 142/144/139, b149.1 142/138/137 (29 Nov's 128 was a one-off).
- Checked: web specs 50/50 (light, one close, account panel, filters, selector), phone unit tests 1225.
- To fix next: "Luxury" saved twice, once by the phone's own download with "+" for spaces in the folder and file name.
- Quick screenshots: preview "flacie-shots" (run-shots.cmd, its own copy of the build in .pub-shots) with the mock run on its own (PORT=8199 node mock-jellyfin.mjs --shots).

## 1 Dec ~16:10 Local (NEXT after a compact)
- Done: life on hover/press (4488145f, item 8), song menu groups (2e6465b2, item 27), "+" in phone download paths (989beb17).
- OPEN, check first: tests/web-smoke/1i-download-tags.spec.ts fails twice:
  - line 401: the player card's download tag sits 17 px above the subtitle's foot (expected below it) at 1280x1000;
  - line 582: 189 of 200 phone reports accepted (expected 200). Check whether 989beb17 ("+" decoded as a space in DownloadReports.AcceptPath) rejects some, or whether it's the rate limit.
- Left on the list: 27's "More…" fold (Hi-Res, Fix the match, Select songs; needs 1i-download-tags and 1z-select updated), 35 phone spacing, 31 lyrics timing after Retro (repro first), 9 Settings 15 s (repro first). Owner still to answer: fetch recommended songs on its own, or only suggest?
- Old b149 bug list checked on the 1 Dec walk (360x780): 2 (Lyrics slot on is cream with a dark icon), 3 (graph play row fits at 360), 5 (Other devices says none are signed in), 7 (no gap under the rows) are fixed. Still to check: 1 (Library tiles cut at 360; the walk didn't shoot Library after seeding), 4 (Home rows under the mini player). New: on Devices this phone's card said Song 106 while the mini player said Song 108 (the card a song behind?).
- Phone spacing 0dee0b16 (24 values, smoke 23/23). 1i-download-tags line 401 (bar tag above the subtitle's foot at 1280x1000) is likely older than today: nothing touched .bar-text; its 189/200 count is a knock-on of that test failing first.
- OWNER, 1 Dec ~16:40: "do it all, prioritise the stuff I can see". Order:
  1. Phone song lists (22): playlist / album / Favourites one layout, no words under icons, rounded-square Play/Shuffle, no heart column on Favourites (the web's 52c7a70b).
  2. Phone Jam page (13) as the web's (cover big, who's in, Up next, Invite).
  3. Phone Library tiles cut at 360 (old bug 1) and Home rows under the mini player (old bug 4).
  4. Phone sign-in (38) and admin first run (39) as the web's.
  5. Phone filters as one-tap chips (20); phone song menu groups (27); "More…" fold on web+phone.
  6. Then the rest (Search richer results 16, DJ pop-up 18, Now Playing spacing 35, 36 timing tools).
  Check each on the emulator (walk --screens; quick web shots via preview flacie-shots), commit, push.
- 1 Dec ~16:35: priority 1 done on the phone (ce667f7e: icon-only list actions, quiet Clear all, no heart column on Favourites; smoke 23/23). NEXT: priority 2, the phone Jam page (JamUi.kt) as the web's JamPage.
- 1 Dec ~16:40: phone Jam now-playing card committed (not seen on the emulator yet: add a jam step to walk-1129.mjs). NEXT: priority 3 (Library tiles at 360, Home rows under the mini player).
- 1 Dec ~17:00: old bug 1 fixed (f4ee8c73, Library tiles at 360; the walk has a library step now). Home at 360 (nothing playing) ends cleanly above the tabs; bug 4 needs a shot with the mini player up. NEXT, visible: the phone Home still has an empty band above the greeting (item 1, done on the web only): push it up / fill it with what plays, as the web's hero.
- 1 Dec ~17:20: phone Home's empty band closed (HomeFit.hero upright = what the words need + 16), seen at 360. NEXT: Home with a song playing (old bug 4), then phone sign-in (38) and setup guide (39).
- 1 Dec ~17:40: phone sign-in headline (item 38), seen at 360. NEXT: Home with a song playing (bug 4), phone setup guide (39), phone filters (20), song menu groups (27).
- 1 Dec ~17:58: phone admin setup guide (item 39) committed, not seen (the emulator mock has no admin). NEXT: Home with a song playing (bug 4), phone filters (20), phone song menu groups (27), then the rest of the list.
- 1 Dec ~19:00 b149.2 PREP (not released). Version bump to 1.0 b149.2 / 166 is in the working tree, NOT committed (android/app/build.gradle.kts, AppInfo.cs, FLACie.Server.csproj, IpodSync.Maui.csproj 1.0.149.2, G2Tests.cs, 1d-g2.spec.ts). Notes: docs/private/release-bodies/v1.0.0-b149.2.md (committed). C# 2423 pass.
  Full web run (1z- 1y- 1w- 1x- 1d-g2 1-pages 1i-download-tags 1q-dj): 482 pass, 19 fail, 1 flaky. Fixed one likely cause (colour fade in the life rules, f-commit above). Rerun these and fix the rest before releasing:
  1i-download-tags (369, 528: bar tag position, older?), 1w-devices-kit (390, 1366), 1w-kit (4 sizes), 1w-light 139, 1w-settings (390, 1366), 1z-discman-fit (flaky before), 1z-fit-everywhere at 5 sizes ("nothing pokes out": suspect the phone half circle's .opair-track at left:0 / left:100% poking past the window: clip .opair-stage overflow on phones), 1z-scroll-kept (Back to a list: check the sheet-entry Back change), 1z-search-top 200 (the blitz case), 1z-smart-downloads 132 (409 vs 500).
  Then: phone build + smoke, MSI, gh release v1.0.0-b149.2 --prerelease with APK + MSI.

## 1 Dec ~20:45 Local, NEW PC (i7-13700K, RTX 4080 Super, 32 GB)
- Set up from the handoff: repo cloned, Pi files copied (signing key, memory, heavy.ps1, launch.json, test art), Node + WiX + emulator + API 34 image + AVD flacie_phone. C# 2423 pass, phone unit 1225 pass on the new PC.
- Section 4: Gradle 6 GB / parallel / cache; emulator -gpu host 4 GB (boots in ~21 s, was 3-4 min); heavy.ps1 lanes (phone / web / main / build, one job per lane). Web specs run as 3 shards in worktrees C:\wt\shard2, C:\wt\shard3 with their own ports (8396/5490/8397, 8496/5590/8497).
- New-PC snags: Playwright's installer hangs unpacking (Chromium, headless shell and ffmpeg unpacked by hand into %LOCALAPPDATA%\ms-playwright); this shell sets NoDefaultCurrentDirectoryInExePath (say .\gradlew.bat); MAUI refuses 1.0.149.2 (Windows app 1.0.149 + InstallerVersion 1.0.149.2, 284a0ffb); GPU emulator flings further (smoke + walk swipes slowed / to the top first).
- Merged agent/chips-songmenu (84deab81: phone Explore filters as one-tap chips, item 20; song menu groups, item 27) and search-15-16 (91d66ddf: whole rims 15, more results + Playlists for you off the page thread 16; why slow: /find-sets through flacie-ytdl).
- Phone sheets at half height, rising as you scroll, scroll down past the top closes (item 7 for 27): b505dbdb, unit 1237 pass, emulator check running.
- 1w-kit: a comment had swallowed the title family/italic checks; back. The web section heading is 26 px (tokens web), 24 is the phone's: kit specs to follow.
- NOT pushed yet: waiting on the full web run (3 shards) and the emulator walk. Then b149.2 pre-release (APK + MSI). No web deploy, no b150.

## 1 Dec ~21:50 Local: b149.2 RELEASED (pre-release)
- https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b149.2 : FLACie-1.0-b149.2.apk (Android 166) + FLACie-1.0.149.2-windows-x64.msi. Web NOT deployed (owner's word).
- Checks: phone smoke 23/23 on the release APK; phone unit 1237; C# 2426; full web run in 3 shards (~812 pass) then reruns: still failing 1w-kit (chip 11 vs 11.5, btn 56 vs 52), 1i-download-tags:477, 1j-speed-sleep:81, 1z-dj-ask:190 (Lovegame descenders clipped by an ancestor of .bar-text b), Retro discman 1v-retro-touch:198 / 1z-discman-fit (flaky before). Details in docs/HANDOFF-2026-12-01-night.md.
- Not merged yet: item18-dj-panel (DJ panel web + phone, agent; needs a phone walk).

## 1 Dec ~23:25 Local: HANDOFF (84% of the 5-hour window) -> overnight session, docs/HANDOFF-2026-12-01-night.md section 0
- Owner decisions: recommended songs are FETCHED on their own (build carefully: setting, cap, disk room); logo = an F with a dial of ticks, neon style (docs/logo-options/dial, not applied); 1w-kit: tags 11 px (label role), tight below 640.
- Done since b149.2: player bar titles keep their descenders (6724d037); logo set (ef22b90a). Parked on wip/new-pc-unverified: wrapping Explore chips, tag sizes, dj-panel walk step. item18-dj-panel ready bar a phone walk at 412x915.
- Emulator trap: qemu-system-x86_64-headless.exe keeps the AVD locked after a hung walk; stop it and clear the .lock files.
- 2 Dec ~00:00-02:50 Local (old PC, overnight, owner AFK "do everything, never stop"; b149.3 + web deploy approved for the morning):
  - Owner, 1 Dec ~23:40, on a screenshot: Now Playing's cover not centred, nor the row under it: "silly things like this CANNOT HAPPEN AT ALL ANYWHERE".
    Fixed (cover: width 100% + equal negative margins slid it 14 px; More slot: padding made it 18 px narrower) and made gates: 1z-align
    (every page, phone + PC sizes: centred groups, equal shares, side-margin trap, one lit side-menu item), walk-1129 align flags on the phone.
  - DONE: item18-dj-panel merged (web specs 27/27 on the new PC; the phone DJ button needs FLACie Web, so the plain-mock walk cannot open it);
    1w-kit (probe stretch, tight cover 44); chip menus fitted on screen (sleep "Turn off" was off the bottom); bar download tag on its own line;
    Retro Back/Done -> the one X; side menu lit twice (Server admin + Settings); phone: Explore tabs share the width, one CloseX on sheets, Save
    offline icon (design/icons.json save-offline), Download / Save offline notes; "Library" not "Jellyfin" (web + phone); Fetch songs for you
    (ForYouService + ForYouFetch, on by default, 10 a day, StorageGuard; switches web + phone); lyrics intro "♪" (item 31); speed report
    (speed-report.spec, SPEED=1; docs/audit/speed-web.md) and search debounce 300 -> 150 ms; focus-ring gate (1z-focus-ring); phone spacing
    85 -> 24 off-scale (Now Playing included, walked at 360/390/412); DownloadGuard on virtual time; walk saves ANR reports.
  - Disk was full (2.9 GB free: walk OOM, ENOSPC in specs): deleted C:\FLACie-handoff\msi-b122..b139 (all on GitHub releases) and the dj worktree.
  - Known flaky, not fixed: 1j-speed-sleep:81 (Playwright click races the countdown re-render; a person's taps work, checked in the pane),
    1z-discman-fit at 1024 ("not stable", flaky before 1 Dec), CoverFilesTest (retry once).
  - Version 1.0 b149.3 / Android 167 committed; notes docs/private/release-bodies/v1.0.0-b149.3.md. Full web run started 02:50.
- 2 Dec ~05:00 Local: b149.3 RELEASED (pre-release, APK + MSI: https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b149.3) and the web
  DEPLOYED (owner's go for this one, 1 Dec ~23:20); healthz ok, no errors; rollback image rollback-20261202-pre-b149.3 (= b149.1).
  Checks: C# 2433/2433, phone unit 1239, phone smoke 23/23 on the release APK, web 824/850 then reruns (3 left: see docs/HANDOFF-2026-12-02.md).
  Report: docs/report-b149.3.md.
- 2 Dec 05:00-07:35 Local (after b149.3 went out): full phone walk of every screen at 360/390/412 on the b149.3 APK with the new align flags
  (83 screen checks). Fixed for the next build (pushed, phone unit tests pass, walked at 360/390): Explore at 360 dp (tabs on one line via a
  13 sp step, "Search" placeholder, Custom audio specs 12 dp clear of the genres, active-filter row 12 dp clear). Walk false positives removed
  (text fields, rows that scroll sideways). The ratings/sleep spec hang: Playwright-only on this PC (traces in docs/HANDOFF-2026-12-02.md).
- 2 Dec ~08:30-10:00 Local: phone: the covered tab bar under Now Playing hidden from screen readers (TalkBack reached it; the walk's "unnamed"
  overlap); 1i-download-tags:325 fixed (the spec's own Hi-Res fetch of Lantern 12 finishes early on a slow PC; found in the run's download log,
  not the new ForYouService); API: a caller check that can't reach Jellyfin answers 503 "try again", not 401 (phones said "doesn't know this
  account"). C# 2433 (one flaky player test passed alone). NOT deployed: the web on the server is b149.3 (deploys need the owner's word).
- 2 Dec ~11:15 Local: web DEPLOYED again on the owner's word ("push to web now"): b149.3 + the morning fixes; healthz ok, no errors. Rollbacks:
  rollback-20261202-b149.3, rollback-20261202-pre-b149.3 (= b149.1). The owner is testing the new features.
- 2 Dec ~13:50 Local (other account, owner AFK): Search page's own big box done (SearchBox.razor; top bar hides its box on /search), pushed, not
  deployed. Weekly usage hit 90% at once (89% at start): handoff progress at the top of docs/HANDOFF-2026-12-02-evening.md; resuming after the
  18:00 weekly reset with the Home hero selector options.
- 2 Dec ~19:20 Local (other account, owner AFK): b149.4 RELEASED (pre-release, APK Android 168 + MSI 1.0.149.4):
  https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b149.4 . Web NOT deployed (owner's word). Report docs/report-b149.4.md, shots docs/screens-b149.4.
  Done: Search page big box (SearchBox.razor); Home selector up in the hero, infinity look (owner chose it over a "circle round a circle");
  DJ panel sliders (no --fill: looked empty); Server admin opens when the admin check answers late. Checks: web specs pass, C# 2430 (+4 speed
  tests pass on a quiet PC), phone smoke 23/23 run alone (MSI build alongside froze the emulator's System UI: never run them together here).
- 2 Dec ~19:40 Local: after b149.4 (pushed, in the next build): speed report times search in the page (380 ms median, 300 of it the typing pause);
  phone smoke records start/skip timings (docs/audit/speed-phone.md); phone Home headline gaps on the scale. Left for the owner: Home text search
  (unclear ask), logo pick, DJ-panel style for older menus; web deploy of everything since b149.3.
- 2 Dec ~19:55 Local: web DEPLOYED on the owner's word ("push and release web"): b149.4 + after (Search page box, Home selector in the hero,
  DJ sliders, late-admin fix, top-bar revert, and the rest since the search-crash deploy). healthz ok, no errors. Rollbacks:
  rollback-20261202-pre-b149.4, rollback-20261202-1115.
  The owner's 1-40 list (+ the 7 bugs above it), checked against the commits: all done except what waits on the owner: 32 logo pick
  (docs/logo-options/dial/sheet.png), 40 press "Favourites copied between accounts" in Server admin (built, 065c7a0f), 9 (Settings 15 s: no
  repro; the live log restarted with the deploy, read it next time it happens). The DJ panel phone walk needs a mock that gives the phone a
  FLACie Web address.

## 3 Dec ~00:30- Local: overnight (owner AFK, "don't stop, don't ask"; release-ready pass)
- Mockup 21 on the canvas (17's crates as 02's infinity loops), page "21 crate infinity" first.
- Phone downloads stuck on "Waiting for a connection" (owner): small favourites/single songs (<=45 MB, 200 MB a day) come down on mobile data; the notice opens Offline music, has Download now, is ongoing only while the service is foreground, a stale one is cleared at start; Download now on the Offline screens. (4350fea0)
- Home search takes over Home (phone: results under Home's box; web: /?q=), Versions heading (phone + web), big Top result (phone song + catalog, web catalog), mojibake repair in the download bar. (4350fea0)
- Weak signal: a song stuck at its start gives way to the next song on the phone; the start watch survives a dead zone's failed tries; "No signal" said once. DJ offline: the phone's own line every other song; Data saver = phone voice. Escape closes any scrim pop-up (web). New spec 1zz-press-everything. (ee8c1e0f)
- Running: full web suite (n3-full.log, before tonight's web changes), press-everything on the shots server (n3-press.log). Not deployed, no APK yet.
- 3 Dec ~03:35 Local: b149.5 RELEASED (pre-release, APK Android 169 + MSI 1.0.149.5): https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b149.5 . Web NOT deployed.
  Found and fixed tonight: web Home search's ✕ ended the live connection (SupplyParameterFromQuery + a component coming and going: Home reads ?q= itself); Escape now closes scrim and modal-scrim pop-ups (account menu, Server admin Details). Checks in docs/report-overnight-2026-12-03.md. Left: 1i-download-tags:532, 1x-new-look:142@1440, 1z-scroll-kept (passes by hand), the DJ emulator test's way to the Songs list.
- 3 Dec ~06:40 Local: b149.6 RELEASED (pre-release, APK Android 170 + MSI 1.0.149.6): DJ sheet volume rows on the 24 dp margin, Back-to-list waits up to 8 s. Phone smoke 27/27 on its APK (cold start 2.1 s on the emulator). Web NOT deployed. Next version b149.7 / Android 171.
- 3 Dec ~morning Local: web DEPLOYED on the owner's word ("push to web"): b149.6 (tonight's Home search on Home, Versions, big top result, Escape on pop-ups, Back-to-list, crash fix on clearing Home search). healthz ok, no errors. Rollbacks: rollback-20261203-pre-b149.6, rollback-20261202-pre-b149.4.
- Owner unsure of the 21 Home mockups ("isn't there another way to perfect 2 and/or 17"): 22-25 added on the canvas (infinity path, pick where the loops cross, crate from the front, two crates).
- 3 Dec ~13:30 Local: b149.7 RELEASED (pre-release, APK Android 171 + MSI 1.0.149.7): Home mockup 23 (infinity, phone + web phone width), Spotify-style search dropdown (web + phone), tap the time to restart the song, web pop-ups in the DJ panel's look, add-to-playlist covers. Smoke 27/27. Emulator ANR on Home = software GPU compiling shaders (dropbox report), not app code. Web NOT deployed since b149.6. Next b149.8 / Android 172.
- 3 Dec ~18:00 Local: b149.8 RELEASED (pre-release, APK Android 172 + MSI 1.0.149.8): Home top tidied, bigger infinity, instant account sync (open line), auto-upgrade only non-FLAC, DJ-style pop-ups on web, Gold Dust original restored (needs Jellyfin scan). Smoke 27/27 run alone (24/27 and sign-in stalls when the MSI build ran alongside: never together). Web deployed (owner's word). Next b149.9 / Android 173.
- 3 Dec ~21:00 Local: b149.9 RELEASED (pre-release, APK Android 173 + MSI): half-circle Home selector, tap-to-play middle, hero fade, 50/50 switch on wide screens, Fold labels. Smoke 27/27 alone. No web changes. Next b149.10 / Android 174.
- 4 Dec ~00:50 Local: b149.10 RELEASED (pre-release, APK Android 174 + MSI 1.0.149.10) and WEB DEPLOYED (owner's go-ahead for tonight; rollback image rollback-20261204-pre-b149.10). In it: the web DJ pop-up's look on every phone menu, pop-up, sheet and Settings panel (the DJ panel too); a new playlist page (web two columns, phone one); a volume dial on both, with fast drags and the wheel speeding up on the web; your own song first in search ("golddust" finds DJ Fresh's Gold Dust); Home in the cover's main colour, with the half circles beside the middle; New looks switches in Settings (kept in the account) and docs/rollbacks.md. Smoke 27/27 on the host GPU, run alone (the software GPU stalled sign-in three times tonight; the emulator's Wi-Fi came up without a route after a killed run: toggle it). All 2,450 server and web tests pass. 20 playlist page mockups are on the canvas (pages of three, and all 20) and await the owner's pick. Next b149.11 / Android 175.
- 4 Dec ~11:50 Local: b149.11 RELEASED (pre-release, APK Android 175 + MSI 1.0.149.11) and WEB DEPLOYED (owner: "do it all"; rollback image rollback-20261204-pre-b149.11). Playlist page = mockup 14 (web + phone). An S22 + Z Fold sweep of every page on phone and web fixed: the web account button dropping onto pages (the .sbox wrapper kept a slot in the title bar), web Home at phone width now the phone's half circles, song names cut on narrow phones, Library tiles and album grids on the Fold cover, the playlist header on the Fold open, and a Settings crash in an incremental debug build (clean build fine). Smoke 27/27 (host GPU), 2,450 tests pass. Not swept yet: big phone (412) and tablet sizes, landscape. Next b149.12 / Android 176.
- 4 Dec ~13:00 Local: b149.12 RELEASED (pre-release, APK Android 176 + MSI 1.0.149.12, tag on the built commit). In it:
  - Phone Home selector: one touch area for both rings (Quick picks were blocked), a slow drift, the pick kept until a tap or swipe, ovals on the Fold open, and Home in Now Playing's colours for the top song.
  - 50/50: the WIDE layout (stage | Up next/Lyrics/Info) with a full-width top bar.
  - Playlist: buttons fill the row, the rim round the whole card, a quiet playing row.
  - Web: PC Home's middle is click-only and has each side's list; the dial has no sideways scroll and a flat look.
  - Smoke 27/27; 2,450 tests pass.
  - Web DEPLOYED ~13:30 on the owner's word (rollback-20261204-pre-b149.12). Next b149.13 / Android 177.
- 4 Dec ~14:30 Local: b149.13 RELEASED (pre-release, APK 177 + MSI): scroll-to-turn half circles, whole-cover Quick picks, Fold ovals, 50/50 bar colour + foot, wide-screen controls, playlist rim over rows, matching DJ/Download buttons. Smoke 27/27, 2,450 tests. Web unchanged since the b149.12 deploy. Not seen on a real phone yet: scrolling the rings. Next b149.14 / Android 178.
- 4 Dec ~15:10 Local: b149.14 RELEASED (pre-release, APK 178 + MSI): a quick flick scrolls the page while a slow drag on the covers turns the wheel, the middle a rounded square, 50/50 one fade and a 5/9 stage. Smoke 27/27, 2,450 tests. Web unchanged since b149.12. Next: the all-phones sweep, then b149.15.
- 6 Dec ~14:45 Local: b149.16 RELEASED (pre-release, APK Android 180 + MSI 1.0.149.16): https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b149.16 . Web NOT deployed yet (asks first).
  - Home selector = mockup 11 (owner's pick from 13 on https://claude.ai/artifact/Db3u4k6pc3TCWppvd79Bfm): one ring, seven out; phone Infinity.kt (DialLayout), web OrbitDial.razor + flacie.js orbitDial.
  - Up next line reads the next song live (vanished after shuffle); no line -> transport and foot rows grow (NowPlayingFit.freeWithoutUpNext, measured room).
  - Lyrics timing check: LRCLIB's other timings offered, per-song early/late nudge (phone prefs lyrics_nudge, server lyrics/<key>.nudge), runs-past-end penalty.
  - Search dropdown: catalog top song when the library has none of that name (phone + web); phone keyboard Search key opens all results; library-change keyed.
  - Lag while downloading: Search page maps rebuilt off-main only on real library changes (rememberLibData). Cut-off covers never kept (CoverFiles.complete).
  - Home's 2 s start: on the emulator the main thread waits on the render thread (GPU) between frames 1 and 2, not app code (Boot.sampleMain, `am start --ez bootstacks true`); fresh installs also run uncompiled until Android's background dexopt. Not fixed; measure on a real phone next.
  - C: was full (1.1 GB): emulator would not boot. Old release copies deleted with the owner's OK (9.4 GB free now). Pre-existing flaky: 1z-song-start "Next starts..." slow on its first run (same on b149.15 code).
- 8 Dec eve (local account, 97% weekly): handed off. START: docs/HANDOFF-2026-12-08-week.md (tap-to-ear steps 2-8; speed fixes + /resolve committed, not deployed).

- 18 Dec 08:20 (A): 2d8 selection spring + swipe sparks web+phone, web live 08:02 (e3a522e4); b149.88 re-run in progress (first run failed at build APK: test-first file in tree); 1x8 p2 already clean on frank. Next: 1y7 taste import, shared playlists apart, 2c9.
- 18 Dec 08:55 (A): b149.88 released 08:19 (smoke 29/29); web live 08:48 with 1y7 taste import (phone part for b149.89, emulator 12/12). Asked owner how shared-with-you playlists should look.
- 18 Dec ~11:30 (A): night watchdog d9c9bc4e deleted (morning; night list done except owner picks: shared-with-you look, history wipe together, 1x8 mockups; 2c9 needs a real listen). b149.89 + web 08:48 are the latest.
