# Overnight 10-11 Dec 2026: report

The owner went AFK at 23:15 with this go-ahead: build everything and test it on every page, menu, device and screen size; graphs and tabs redesigned; the whole app's animation overhauled; leftovers dug out and done. Deploys and betas are OK. Two sessions: the FLACie session does Now Playing (graphs, tabs), search and radio stations. The main session does the motion overhaul, the leftovers and the test sweep.

## Every change to how things look (the no-silent-redesigns rule)
(filled in as work lands)

## Main session
- 23:15 watchdog: a cron every 30 min resumes work if the session goes idle. Keep-awake is on.
- 23:20 watched the TikTok references with yt-dlp and frame sheets on frank:
  - a scroll-story website: parts slide, mask and grow in as they come into view;
  - a phone unlock at 1/8 speed: icons fly out from the centre into the grid, staggered, with a spring;
  - an upload button: one element morphs through drop, progress, tick and "Uploaded".
  - The second link is a photo post, so there was no video.
  We copy the level of motion, not the looks.
- 23:30 started three agents, each in its own files:
  - web motion: page openings staggered on every page, menu items cascading, sheets, the download button morphing, the heart burst, scroll reveals;
  - phone motion: the same language in Compose;
  - a read-only dig through the handoffs, logs, TODOs and skipped tests for leftovers.
  The existing motion layer (design-j-motion.css and motion.js, from 10 Nov) is being extended, not replaced.
- 23:45 owner: "Also do the remixes? It's okay to use 95% weekly". A fourth agent is building the remix studio (docs/PLAN-2026-12-10-remix-studio.md):
  - a flacie-remix container on frank (Demucs stems, Rubber Band, pedalboard; 4 GB memory cap, one job at a time);
  - the styles Bass boosted, Slowed + reverb, Slowed (deeper) and Sped up, with Best bits if time allows;
  - "Make a version" in the song menu with 10 s previews, and progress in Downloads.
  Defaults chosen while the owner sleeps: slowed 0.85x keeping the voice's character, sped up 1.25x, the plate reverb about 25% wet. Made versions go beside the original in the library, so everyone sees them.

- 00:20 the leftovers dig is done: 22 jobs, 9 that need the owner, 7 open bugs (the full list is in the "Leftovers" section below).
  - A server agent is doing: lossless by album, an idle-time faster pass and a fake-FLAC spectral check; the cold-tap race; the Jellyfin listing throttle; the DJ shuffle rules; a speed baseline from real logs; HomeSpeed reruns.
  - Passed to the FLACie session: the phone NP CPU (AliveMotion), the "JME" artist-search bug, the DJ volume sliders.
  - The phone and web leftovers wait until the motion agents finish (same files):
    - the phone Download log hiding sources from non-admins;
    - web Shazam downloading straight away;
    - the phone prepare-ahead;
    - the landscape sweep;
    - dead code;
    - the walk scripts.

- 00:40-02:30 everything (four agents and the FLACie session) hit the 5-hour limit and paused. Nothing was lost: the work sat uncommitted in the tree.
- 02:30 the limit reset (weekly at 63%). All four agents resumed where they stopped; the FLACie session was asked to finish, commit and then take the owner's search asks.

- ~03:30 phone motion committed as 822de2be (compiles; unit tests and the APK build are still to run: the builds kept clashing).
  - Page changes rise and fade in (Back the other way).
  - Rows, cards and tiles stagger in with a spring, the first 16 within 350 ms.
  - Menus and sheets spring up with their rows cascading in.
  - Save offline fills as songs arrive and pops when done.
  - Hearts pop with an 8-dot burst. Visible change: this includes Now Playing's heart.
  - Switch knobs spring across.
  - Offline and download-log rows glide.
  - Everything is instant with animations off or battery saver on.
  Not done: the exit animation for the old page and the song download buttons. Both need PlayerUi.kt, which the other session has.

- ~03:40 remix studio: steps 1-3 committed as 49ba8dfc (web not deployed yet). The flacie-remix container is live on frank on port 8093 (4 GB cap; rollback: `docker rm -f flacie-remix`).
  - Tested on Levitating:
    - Bass boosted: -6.9 LUFS, -1.1 dBTP, about 11 min with a fresh stem split, 22 s once the stems are kept;
    - Slowed + reverb: 106 s;
    - Slowed (deeper): 119 s;
    - Sped up: 57 s.
    - Peak RAM 2.6 GB.
  - One real version is in the library: "Levitating (FLACie Bass Boosted)". Samples for listening are in /home/hms/docker/flacie-remix-cache/scratch.
  - Web: "Make a version…" in the song menu opens a sheet with Preview and Make; progress shows in Downloads.
  - Visible change: a new item in the song menu, styled like the menu's existing boxes.
  - Left:
    - the phone (needs PlayerUi.kt);
    - Best bits in the sheet (built, needs a listen);
    - the preview being quieter than it should;
    - the full test run and its web spec.

- ~04:00 web motion committed as 5b3860ef: pages, menus, sheets and the Download button move.
- 04:00-07:30 the 5-hour limit paused everything again. During that time C: filled to 65 MB free, so builds and tests failed for lack of space.
- 07:35 freed C: to 3.7 GB by deleting only things that rebuild themselves: android/app/build, the agents' test data and the finished remix worktree. Everyone resumed.

- 08:30 web motion finished (5b3860ef plus the spec fix d5d03288). Its new spec, 1z-motion-2, passes 10/10.
  - What moves:
    - every page except Home and Retro opens in steps: the header, then sections, then cards and rows growing in one after another (≤350 ms in total, on-screen items only);
    - menu items cascade in;
    - the DJ panel, the search preview, "What's this song?", admin dialogs and toasts spring in;
    - the heart bursts outside Now Playing;
    - switches spring;
    - scroll reveals on the artist, album, Settings, Library, Devices and Playlists pages;
    - download, import and playlist-edit rows glide.
  - Visible changes at rest: the catalog Download button is now one morphing button that fills while downloading and ends with a tick plus "In your library".
  - Still red: 1z-home-speed and 1z-fast-load, measured at 100% CPU with five builds running. To recheck on a quiet machine before deploying.
  - Not done: toast close animations; the morph on TrackList's and Search's download rows (other session's files).

- 08:40 server leftovers finished, in five commits. The helper is redeployed; the rest goes live with the next web deploy.
  - 71ae5d27, lossless: album searches; up to 12 waiting songs topped up every 15 min while idle; a spectral fake-FLAC check (a peer with 2 fakes is skipped).
  - 37221c6a, cold tap: a race between YouTube Music and SoundCloud, then YouTube. Corona was won by YouTube Music in 1.1 s.
  - 18087ab6, Jellyfin: no listing after plays or during scans; a count check every 5 min.
  - 250fa414, DJ shuffle rules kept per account: "stop shuffling", "no artist back to back", "favourites first".
  - 2a0a8783, speed baseline in docs/audit/speed-2026-12-11.md. Medians: Soulseek 15.6 s, YouTube 21.3 s, SoundCloud 10.1 s.
- 08:45 PROBLEM FOUND AND FIXED: frank's disk was down to 8.7 GB free, below FLACie's own low-space line (10% = 12.5 GB). Its cache janitor then deleted the least recently used cached files: all the cached covers (6 left) and ALL lyrics, including the ~500 lyrics re-timed by ear last night.
  - Freed frank to 28 GB: the Docker build cache and 7 older rollback images (the newest web and helper rollbacks kept).
  - Covers and plain lyrics come back on their own as songs play. The by-ear timing must be run again (Whisper, several hours on frank). It's in the handoff.
  - The health watch now alerts at 88% system disk (was 95%, too late: FLACie starts deleting at 90%).
  - Also fixed: the slskd watchdog showed "failed" every 5 min because its script ended with code 1 on a healthy run. It now ends with exit 0 (backup kept).

## Leftovers needing the owner (from the dig)
- The logo: pick from docs/logo-options/dial/sheet.png.
- Older menus in the DJ panel's style (needs mockups first now).
- Several long song names scrolling at once on Songs at 320 dp: too busy?
- IntroSkipper's automatic analysis in Jellyfin keeps a core busy: turn it off?
- Hi-Res tries for the owner's own songs (off since the 13 Nov rule).
- DONE (owner, 08:00: "free as much space as you need"): C: is up to 21 GB+ free.
  - Removed:
    - the old builds b140-b149.36 (b149.37 kept);
    - the retro_square and retro_test emulators (flacie_phone and flacie_car kept);
    - 14 clean old worktrees (their branches are kept in git);
    - the Temp installer leftovers.
  - Kept, because they have unsaved changes: C:\wt\alexa, desk, scanfix, r-compact, r-fonts, r-touch, and two .claude agent worktrees.
- (old note) C: was full overnight. The options were:
  - old builds b144-b148 in ipodsync/dist (1.1 GB);
  - about 25 old git worktrees in C:\wt and .claude/worktrees (retro/*, beta54, fix72 and others from Oct-Nov);
  - the Temp folder's installer leftovers from 7 Dec (about 4 GB);
  - emulator images in C:\Users\ashle\.android (25 GB): keep one.
- Still open from before: the Android Auto option, the old WMA rips, swappiness on frank.

## Search side session (graphs, tabs, search, radio)
Look changes, all on web AND phone:
- **Search marks the songs you have:** a small green tick on the cover's corner, and "In your library" in green in the line under the title. This is mark B from the search mockup.
- **Search rows are all alike** (owner, 23:55: no "download" or "loading this one"):
  - no Download buttons, no Download menu item and no download progress in the rows;
  - the Downloads panel at the top of Search is gone;
  - no "Searching for more…" or "Getting…" messages;
  - a tapped song shows a small turning ring where Play is, until it starts;
  - album cards lost their Download button.
- **Other copies of a song:** "Other copies to download" now reads "Other versions (N)".
- **One row per recording:** the same song by the same artist (a remaster or radio edit counts as the same; a remix or live take does not) shows once. You get the library's copy if you have it, otherwise the first source's.
- **A music link in the search box** (Spotify, Apple Music, Deezer, Tidal, Amazon Music, YouTube, SoundCloud, Bandcamp and the other sites):
  - a song link shows as one normal row, with no word of the service it came from;
  - a playlist or album link shows its songs, with Play and Import; Import opens the Import page with the link filled in.
  - The old "A song from SoundCloud · Get this song" card is gone.
- **Now Playing's Graphs page:** one graph at a time, big.
  - Its name is in the serif title, with "n of N".
  - ‹ and › step through the graphs; swiping the graph does the same, and so do the arrow keys on the web.
  - A strip of graph names sits under it, with the chosen one centred and underlined in the song's colour.
- **Now Playing's panel tabs:** plain text tabs, the chosen one bright with a short bar in the song's colour that grows in. Before, they were outlined pills.
- **Lyrics fade:** the lyrics fade out at the top and bottom edges.

Built but not yet in the app's look:
- Radio stations from many playlists: the station rule and its tests are done; the shelf and the station page are still to come.
- (A by-kind layout mockup was drawn before the owner's 09:30 correction: not a copy of Spotify's layout, only its behaviour of one catalog. It is not being built.)
- Amazon Music has no open anonymous song search, so it is read only from pasted links (its public page).

## FLACie session
(its own notes)

## Not done / needs the owner
(filled in at the end)
