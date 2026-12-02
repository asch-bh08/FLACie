# Handoff, 2 Dec 2026 evening: to the next session (another account, same PC)

Branch `ui/living-sleeve` (C:\FLACie), all pushed as you read this. Start here, then `docs/HANDOFF-2026-12-02.md` (the morning one) and the bottom of
`docs/waves/team-log.md`. This is the old PC (4 cores, 16 GB, swiftshader emulator): runs are slow; one heavy job per lane.

## PROGRESS 2 Dec ~19:20: b149.4 RELEASED (pre-release), report docs/report-b149.4.md (its table lists what is not done). Web not deployed.
Left: owner's "Home text search" (needs their answer), item 36, DJ-panel style for older menus, phone off-scale spacing, search speed.

## PROGRESS 2 Dec ~13:50 (session on the other account; stopped at 90% weekly, resumes after the 18:00 weekly reset)
- 1c item 2 DONE (committed + pushed, NOT deployed): Search page has its own big box (Shared/SearchBox.razor, used by TopBar too), centred below
  the top bar; the top bar leaves its box out on /search (empty `.top-search-gap` cell keeps the account right). CSS at the end of orbit.css
  (`.app .content .top-search.page-search`, needed to beat design-i.css `.app:not(.full) .top-search`). Shot: docs/screens-b149.4/search-page-box-1440.jpg.
  Not yet run: the specs that use `.top-search input` (3 files) and 1z-search-top / 1z-align at 390 for the new box.
- NEXT: 1c item 3 (selector into Home's hero, 2-3 options with screenshots, pick one), then section 2, then b149.4 pre-release + report.
- Web fixes waiting for the owner's deploy word: the top-bar revert (dc72f1fe), the Search page box, and everything in section 1.

## 0. Read first: memory, rules, tools
- **Claude's memory** for this project: `C:\Users\ashle\.claude\projects\C--FLACie\memory\` (MEMORY.md is the index). A copy as of this handoff is in
  `C:\FLACie-handoff\memory-2026-12-02\`. Read `user-working-style.md`, `release-permission.md`, `b150-full-release.md`, `deploy-recipe.md`,
  `quick-screenshots.md`, `overnight-b149-3.md`, `owner-decisions-2026-12-01.md`.
- **Rules (the owner's, all still in force):**
  - Pre-releases (1.0 b149.x) are pre-approved. **b150 is the FULL release: never offer it, only on the owner's word.**
  - **Web deploys only on the owner's word**, each time (the owner said yes twice on 2 Dec; that does not carry over). Recipe: memory `deploy-recipe.md`.
  - Emulator **emulator-5554 only**, never the owner's phone; tests use the **mock** only (tester / pw), never the real Jellyfin or a real password.
  - The home server is read-only except for approved deploys; never print the Cloudflare token; keep server hostnames out of pushed docs.
  - Comments say *why*, short, plain English. `git add` named files only. No Haiku for agents. Make tools for checks rather than eyeballing.
  - Watch usage: stop near 95% of the 5-hour window; at 90% weekly write a handoff, push, copy local files to `\\Raspberrypi\cs-1\FLACie`.
  - The owner is direct and wants everything done, not "most of it": never stop at a "good point" while the list has items (memory `overnight-b149-3.md`).
  - Screenshots for the owner: the quick preview server (`flacie-shots` in .claude/launch.json), not queued Playwright runs.
  - Use they/them for the owner in anything written.
- **Tools:**
  - Heavy jobs: `powershell -File C:\FLACie-handoff\heavy.ps1 -Lane phone|web|main|build -Dir <dir> -Cmd "<cmd>"` (one job per lane).
  - **Before any web spec run: stop stale servers** (they are reused between local runs, reuseExistingServer): `Get-Process FLACie.Server | ? Path -notlike '*pub-shots*' | Stop-Process -Force`
    and node processes running `mock-jellyfin` without `--shots`. Left-over state made download-tags and Retro specs fail on 2 Dec.
  - Web specs: `cd ipodsync/tests/web-smoke; npx playwright test <spec> --reporter=line`. Full run ~1.6 h here (850 specs).
  - Gates added 1-2 Dec: `1z-align` (centring, equal shares, one lit side-menu item), `1z-focus-ring`, `speed-report` (SPEED=1, docs/audit/speed-web.md),
    `1z-lyrics-retro`. Phone: `ipodsync/tools/parity/walk-1129.mjs` flags alignment, overlaps, ANRs (saves the report) and a **page frame** check
    (title position and content edge per page, printed as `frame <size>:` at the end); it keeps the last layout tree as `last-ui.xml`.
  - Phone walk / smoke: scripts in `C:\FLACie-handoff\night\` (`main-walk.ps1` builds + walks; edit its `--screens/--sizes`; `release-phone.ps1`
    builds the release APK and runs the 23-check smoke). Emulator trap: kill `qemu-system-x86_64-headless` and delete `*.lock` in
    `%USERPROFILE%\.android\avd\flacie_phone.avd` if a boot sits at "booting" > 2 min.
  - Design: `node design/gen.mjs` (tokens + icons to web/phone), `node design/audit-phone.mjs`, `node design/snap-phone-spacing.mjs <files> [--dry]`.
  - Disk: it filled up on 2 Dec (2.9 GB free); keep an eye on it (old MSI folders are on GitHub releases).

## 1. Where things stand (2 Dec ~12:30)
- **Released:** 1.0 b149.3 pre-release (APK + MSI) at 05:00. **Web live:** b149.3 + the morning's fixes (deployed ~11:15 on the owner's word).
- **Committed since, NOT deployed, NOT in an APK** (the owner wants them; ask before deploying, release as b149.4 pre-release):
  - Home selector: floating (no dial), even spacing and the same count both sides, one cover size, the playing song spinning in the middle
    ("PLAYING NOW"), a pointed cover stays, headings inside the rings, shorter so "Browse by mood" shows; hero words below the top bar.
  - Phone + web half circles: loop, turn with a sideways swipe (up/down scroll the page), Play on the picked cover, the phone's sway, sized to their
    own room (unfolded Fold).
  - Import page a centred column (the big-screen rule that spread short pages over the window is gone for every page); sign-in without the lone
    Jellyfin tab and with a chevron button for username/password.
  - Phone: the playing song lit in every list; Library title on the 20 dp frame; Explore gaps; playlist page ONE card (header and songs joined,
    Play / Shuffle / Share / Edit / Save offline / DJ on one row); Home: the search box is a real text field with results under the hero, the hero
    300 dp with the cover, the words and Shuffle all / Resume in one band at its foot.
  - API: a caller check that can't reach Jellyfin answers 503, not 401.
- **Checks:** C# 2433 pass. Phone unit tests pass. Web: the selector/fit/align/lyrics/wide-pages/import specs passed clean before the looping and
  the mini Play; a final run (`clean4`) was going; the phone Home/playlist walk was going at handoff (see the team log's last entry).

## 1b. The search crash (2 Dec ~13:10, FIXED and DEPLOYED)
Search on the live web "did nothing" and then every link stopped (the address changed, the page didn't): `SearchMore.Around` built a case-blind
`ToDictionary` of artists, and the owner's library has one artist spelled two ways ("Ace Of Base" / "Ace of Base"); the throw killed the page's live
connection. Fixed with TryAdd (+ the same pattern in DjPronounceCheck, DjService, SpotifyEmbed; a C# test). Also made every list key unique by place
(Home shelves, New songs, selectors, artist/album grids) and added the gate `1z-circuit-health` (every page + many searches; fails if the circuit
breaks). Lesson: when the web "does nothing", read `docker logs --since 15m flacie-web` on the server first (read-only), it names the line.
The owner's item 9 (Settings 15 s) is probably the same family: check the log when it happens.
Web live: b149.3 + all of 2 Dec up to e0b5deff + this fix. Rollback images: rollback-20261202-1115, rollback-20261202-b149.3.

## 1c. FIRST (owner, 2 Dec ~13:25, with screenshots), in this order
1. BUG from the last deploy: the "search box centred in the top bar on a PC" rule (orbit.css, end: `.topbar .top-search` absolute) pushed the box
   right and pulled the account "H" button into the middle on Home. Revert that rule; the owner meant something else (next item).
2. Search PAGE (/search): the search box big, in the middle, near the top of the page itself (centred, "middle-middle top, not very top"), not in
   the top bar. Keep the top bar's box on the other pages.
3. Home hero + circle selector (web PC): use the hero's room (the album-art wash) - move the circle selector UP into it, so it sits over the
   cover art below the greeting/"Playing now" line; it must fit well, and nothing may be hard to read over the art (a dark scrim under the
   words, ring covers with rims/shadow). The owner's mock (docs: their Canva image): the two rings close together with the big display between and
   overlapping them, compact. The selector is "very dull": make it bigger and better - a new design is allowed. Owner: "make it all bigger and better
   with a new design completely, or do something else". Show the owner screenshots of 2-3 options (flacie-shots preview) before building one fully.
4. Search page chips/filters (owner's crop): Overview/Songs/Albums/Artists/Genres/Charts and SORT/Filters bar - fine as they are unless the
   redesign of the page (item 2) needs them moved.

## 2. Still to do (in this order)
1. Check the last phone walk (Home: hero, inline search; playlist: one card, one row of buttons with the DJ) and the `clean4` web run; fix.
2. Screenshots to the owner (web Home at 1440x900 and 390, Import, phone Home and playlist), then ask to deploy and release **b149.4**
   (release notes: docs/private/release-bodies/, `git add -f`).
3. Owner, 2 Dec ~13:15: "in Home just have a text search that then brings up results" (web) - unclear: ask whether results should show on Home
   itself (as the phone now does) or the Search page should be simpler; the top bar search is now centred on a PC.
   Owner's open asks from 2 Dec not done yet: the phone Home's "Carry on" card (the owner: the now-playing card on Home isn't relevant on the phone;
   keep it on the web) - check whether HomeHero still shows one; items 36 (phone timing tool, Now Playing memory) and the rest in the morning
   handoff's section 2.
4. The owner, 2 Dec ~12:40, on the web DJ panel:
   - FIXED (not deployed): it now opens over the DJ button (flacie.placeDjPop) instead of the window's bottom right; pressing DJ two or three times
     quickly closed Now Playing (the sheet-entry history race in flacie.js: a late history.back after a quick reopen) - fixed, check 1z-dj-panel.
   - TO DO: "the sliders for volume are a bit buggy" in the DJ panel (DJ volume, Music under the DJ): reproduce in the pane, fix.
   - "This is a good menu": use the DJ panel as the model for the older menus and settings pages (memory dj-panel-style.md).
5. Known test-only failures (the app works by hand): `1l-ratings`, `1j-speed-sleep` (Playwright hangs on the second bottom sheet on this PC),
   `1i-download-tags` 355/532/576 (the account's session drops during 230 rapid reports), Retro discman (flaky).
