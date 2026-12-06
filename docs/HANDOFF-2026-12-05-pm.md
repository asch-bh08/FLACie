# Handoff, 5 Dec afternoon (weekly limit at 87–90% on this account)

Owner is AFK. Their words: "release test deploy fix" and "watch limits, handoff at 90% weekly for another account". The web deploy is approved by those words. Pre-releases never need asking. Never offer b150.

## State
- **Released:** b149.15 (Android 179 + MSI 1.0.149.15), tag at c800fafc.
- **Web live:** 280c94eb (deployed ~17:00: b149.15 plus the 280c94eb web fixes below). Rollbacks kept on the server: `rollback-20261205-pre-b149.15`, `rollback-20261204-pre-b149.12`.
- **Committed since, NOT released or deployed** (branch ui/living-sleeve, pushed):
  - 280c94eb, web (DEPLOYED ~17:00, not in a release yet):
    - the song menu opened from Search's Top result had a 380 px cover and 340 px playlist thumbs over its choices (live bug);
    - "Add to <playlist>" named for screen readers again;
    - phone and tablet Home: five whole covers a side, evenly spaced, the big cover centred even with no playlists;
    - the old failing web specs updated to today's looks.
  - Uncommitted phone fixes (commit them first):
    - `android/.../player/PlayerUi.kt`, HomeSearchField: the whole pill takes the tap.
    - `android/.../player/Focus.kt`, SearchPill: the first tap no longer ends editing (`held` flag).
    - The owner said: "I have to click search twice to get into the text box".

## Not measured yet: Home's 2 s first paint
`C:\FLACie-handoff
ight5\home-time.ps1` was written to time it, but the emulator would not boot (stopped at 17:20; the AVD's *.lock files were cleared after). Run it under `heavy.ps1 -Lane phone` and read `home-time.log`. It boots the emulator, smokes the current APK with the 10,000-song mock, then cold-starts the app 3 times and prints the FLACieBoot lines. The owner said on 5 Dec: "loading the home screen is like 2s then everything pops up".

## Next, in order
1. Read `home-time.log`: which step sits between "first frame" and "home: shelves drawn". Leads:
   - `HomeScreen` in `PlayerUi.kt` around line 770: `home` comes from `HomeCache.last` or the disk snapshot `app.homeSnapshot` (read in `App.onCreate`);
   - the Infinity selector's playlists resolve through `lib.byPath()`, empty until the library loads, so the covers pop in later;
   - `entranceRise`'s 30 ms stagger;
   - the hero covers.
   Fix what the log shows.
2. Bump to b149.16 / Android 180 in four files:
   - `android/app/build.gradle.kts`
   - `FLACie.Server.csproj` InformationalVersion
   - `IpodSync.Maui.csproj` InstallerVersion
   - `ipodsync/tests/FLACie.Tests/G2Tests.cs`
3. Phone: build `C:\FLACie-handoff\night\release-phone-b14916.ps1`. Make it with `sed 's/b14915/b14916/g; s/b149\.15/b149.15/...'` from `release-phone-b14915.ps1`. It runs the release build, the unit tests and the smoke (27 checks).
   - If the smoke fails with "no login screen", the emulator is still at a walk's wm size: boot it, `adb shell wm size reset; wm density reset`, then rerun `C:\FLACie-handoff\night\smoke.ps1`.
   - Never run the emulator alongside gradle, Playwright or the MSI build (16 GB PC).
4. MSI: `heavy.ps1 -Lane phone -Dir C:/FLACie/ipodsync -Cmd "powershell -File tools\build-installer.ps1 -Out C:\FLACie-handoff\release-b149.16"`.
5. Tests:
   - all server and web: `dotnet test ipodsync/tests/FLACie.Tests` (2,453, all green at 14:30);
   - the web batch: `npx playwright test 1z-signin-look 2-login 1z-playlists 1z-polish 1z-home-orbit 1z-home-pick 1y-home 1z-library 1w-library 1w-normal-user 1z-song-lists 1z-search-top 1z-search-tags 1w-sizes 1z-fit-everywhere 1i-download-tags 1z-playing-row 1-pages` under `heavy.ps1 -Lane web` (all passed in parts by 16:45).
6. Release notes: `docs/private/release-bodies/v1.0.0-b149.16.md` (gitignored, like the others). Then `gh release create v1.0.0-b149.16 --prerelease --target $(git rev-parse HEAD) --title "FLACie 1.0 b149.16" --notes-file ... <apk> <msi>`.
7. Deploy the web with the recipe in memory (deploy-recipe.md). Tag a rollback first, `rollback-20261205-pre-b149.16`, and remove the oldest. Then check healthz and the logs.

## Today's other work (all in b149.15)
- Jellyfin label, tags, Library source tiles and sign-in cards.
- "My favs" plays the hearted list.
- No Autoplay artist caps: Engine.Blend's soft costs.
- Car search and mic work offline.
- Every-size sweep fixes.
- The report: `docs/report-overnight-2026-12-05.md`.

## Owner, 6 Dec ~11:20 (phone screenshots, Gold Dust playing from Favourites). Do these with the b149.16 work
1. **The Up next line under the controls vanishes after toggling shuffle** (in Favourites), and doesn't come back after pressing repeat or shuffle again.
   - Code: `SleeveUpNextPeek` in `android/.../player/LivingSleeve.kt` (~line 1499).
   - Likely cause: `remember(snap.index, snap.rev, snap.count, snap.shuffle, snap.track?.path) { app.player.upNext(1)... }` caches null if the shuffle order is rebuilt a moment after the toggle, and `snap.repeat` isn't a key. Read `upNext(1)` live, or key it on the player's order change too.
   - Test: toggle shuffle on and off on a list; the line must always show the next song.
2. **Repeat one: no Up next line, and the controls get bigger instead.** The owner said "use the extra space, and if for some reason it's not there just use the space anyway": whenever the Up next line isn't shown (repeat one, the end of the queue, or anything else), the transport row and the Lyrics / Info / More row grow to fill the space.
   - Code: the Now Playing column layout around `SleeveUpNextPeek` and the controls, in `LivingSleeve.kt` / `NowPlayingFit.kt`.
   - Check at 360x780 (S22), 412x915 and the Fold.
3. **Lyrics slightly out of sync** (Gold Dust, DJ Fresh, 3:11, FLAC): "can we add a check for this".
   - Code: phone `android/.../library/Lyrics.kt`, web `ipodsync/src/FLACie.Core/Lyrics.cs`. They already prefer LRCLIB's same artist and title within 3 s of the song's length (1 Dec).
   - Idea: score each synced candidate against the file. Compare the length difference, check that the first lyric line isn't before the song's first audible sound (the file's leading silence or intro, from the analysis or the waveform), and check that the last line isn't after the end. Shift by the measured offset when there's a constant lead or lag. Add a per-song "Lyrics early / late" nudge (±0.5 s steps) in the Lyrics sheet, saved per song, on phone and web.
   - Test with Gold Dust.
4. **"A big improvement of the circle selector"** (owner, 6 Dec; the Home Quick picks / playlists selector, phone and web). Mockups first; the owner picks from a numbered set, as with the playlist page (mockup 14).
   - Make ~10 options on the design canvas, three per page for the phone plus "all 10".
   - Cover what's been asked over the last days:
     - whole covers, never cut at the edge;
     - a slow scroll turns the wheel, a flick scrolls the page;
     - drift on its own;
     - tap any cover;
     - the middle is a rounded square;
     - the hover doesn't change the middle (PC);
     - it fills the Fold and tablets properly;
     - its colours follow the cover.
   - Ideas: a true wheel with depth (covers shrink and fade toward the ends), a carousel arc above the big cover, both rings merged into one dial with a Quick picks / Playlists switch, covers that snap with haptics, a mini "now playing" ring.
   - Build the chosen one on phone (`player/Infinity.kt`) and web (`OrbitPair.razor` + `orbit.css`), then sweep every size.
