# ONE APP step 5: clean and optimise, the starting point (28 Nov, cloud)

Nothing is deleted or optimised yet. This is the measured "before" and what was found, so the clean-up can start from facts.

## Web, before (origin/ui/living-sleeve at 987d746c, measured from wwwroot)
| What every page loads | Files | Raw | gzip |
|---|---|---|---|
| Stylesheets (App.razor) | 23 | 663 KB | 167 KB |
| Scripts (flacie-pip, flacie, motion, headphones, desk, retro) | 6 | 260 KB | 88 KB |
| of which only the Retro / iPod theme uses (ipod.css, ipod-touch.css, desk.css, retro.css, design-j-retro.css, desk.js, retro.js) | 7 | 284 KB | 77 KB |

The biggest first-load win measured so far: the Retro / iPod theme's 7 files are about 30% of what every page downloads (77 of 255 KB gzipped) and
are only needed on /retro and /ipod. Loading them only there needs a change to how the Retro pages load their assets; Retro is outside the frame
and "untouched", so this is listed for the owner rather than done. Not measured yet: first page load time, the web Now Playing frame time, the
graph's frame time; the phone's cold start, first song, 10,000-song scroll, memory and APK size (the phone needs the emulator).

## Done on cloud/clean
- **Web, dead CSS:** 103 classes that no razor, C#, JS or HTML file uses (checked one by one, also against class names built from a prefix;
  k-*, vt-*, s1..s9 and the reconnect classes left alone) removed from the 18 stylesheets every page loads: 431,157 -> 397,276 bytes
  (-7.9%), gzipped 108,853 -> 102,982 (-5.4%).
- **Web, Retro load (cloud/retro-lazy, merged before this):** the Retro / iPod files load only on /retro and /ipod: Home's first load
  932 KB -> 649 KB of CSS and JS (-30%).
- **Phone, dead code:** 11 functions nothing calls (ArtCache.prefetchFull, NasSmb.moveFile, JellyfinGate.resetPeak,
  PlayerController.removeFromQueue / stepSpeed, Widgets.HiResPill, PlayerUi.OwnedTag, LivingSleeve.optionsSheet, Modern.LibRow,
  ForYouUi.forYouShelves, DownloadTagUi.tagKeyOf). Debug APK 81,668,153 -> 81,631,405 bytes.
- **Test fixed:** 1z-bar-tap (on cloud/retro-lazy): it failed about half the runs because the mock's songs are short; the song, and with it the
  bar's layout, changed between the test finding a point and clicking it. It pauses first now (8 of 8 green).

## Kept: still used, so not deleted (listed, as the brief says)
- Phone: the "second DeviceCard" is the iPod picker's (IpodPicker.kt, iPod theme); the two AlbumCards are different things (a library album and
  a catalog album, both used); ActionSheet has one caller left. Moving any of them is a redesign, not a clean-up.
- Web: .badge (21 places), .tag (24), .dv-btn (9), .pl-tool, .chipbtn are in the markup, with context rules (track rows, the graph head, light
  theme, the EQ menu). Swapping them for kit classes changes how those places look; that is design work, and the look is locked.
- **Txt sizes (owner, 28 Nov: "snap them").** Every hand-sized Txt on a modern screen is one of the kit's five styles now: 372 calls in 32 files
  go through KitTxt(text, KitStyle.X, ipod = N): on the modern look the kit style, on an iPod skin the old size in its own face (so the iPod is
  unchanged). Nearest size, ties up (12.5 -> Small, 15 -> Body, 20 -> Section); at 12 sp and under only capitals, times, counts and tags became Label
  (DM Mono capitals): sentences, field captions, URLs and second lines became Small (Label would have turned "http://your-server:8096" into capitals).
  KitLintTest checks modern code only: no Txt(size = number) anywhere but the iPod theme's own files (IpodPicker, NowPlayingUi, UpNextDrawer: 43
  calls), and the list may name no other file. Checked with unit tests and the build; the owner walks every phone screen on the emulator once.

## The known failing tests (investigated, not fixed)
- `1i-download-tags:469` (Autoplay lists: songs being fetched show as "Downloading"): the three suggestions never reach `Player.AutoplayFetching`
  with the mock, so Up next shows no pending rows (0 of 3). The next step is to trace prefetch -> catalog -> the download jobs for Autoplay.
- `1z-bar-tap` (one click anywhere on the bar opens Now Playing): it fails at the very first point, 3% along the bar at 1400 wide. That point is the
  cover placeholder's svg inside the bar's song button; the test counts it as "not a button" (it excludes .bar-song) and expects the click to open
  Now Playing, which it does not there. Next: see whether the cover's own handling stops the click, or whether the test's point is wrong.
- `1o-ipod-desk-sizes` classic6: Retro; not looked at.
- Every Retro / iPod spec (1o, 1r, 1t, 1v) also fails in the cloud only: the newer cloud Chromium logs "Permissions policy violation: unload is
  not allowed" and those specs fail on any console error. Environment, not code (1-pages already ignores that notice).

## Deleting the duplicates (the plan as written before the work)
The plan's list stands: the second DeviceCard, AlbumCard, old headings, empty states and text fields on the phone, ActionSheet outside the iPod
theme; .badge / .tag / .dev-chip, .dv-btn / .pl-tool / .chipbtn, old .btn variants and unused design-i / design-j rules on the web (kit.css maps
them today, so each needs its markup moved to the kit class first, then the old rule removed); the Txt-size allowlist down to zero on modern
screens (the 1d/1e passes took ~70 calls off it).
