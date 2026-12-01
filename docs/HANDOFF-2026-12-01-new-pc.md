# Handoff, 1 Dec 2026: moving to a new PC

Branch: `ui/living-sleeve` (all pushed, latest f6543677). Repo: github.com/asch-bh08/FLACie.
Read first: `docs/waves/team-log.md` (the 1 Dec entries at the bottom) and the 40-item list in it (~line 800-975).

## 1. Set up the new PC (once)

1. Git and the GitHub CLI: `winget install Git.Git GitHub.cli`, then `gh auth login`.
2. Clone: `git clone https://github.com/asch-bh08/FLACie C:\FLACie`, then `git checkout ui/living-sleeve`.
3. .NET 9 SDK: `winget install Microsoft.DotNet.SDK.9`. WiX for the installer: `dotnet tool install --global wix`.
4. Node.js LTS: `winget install OpenJS.NodeJS.LTS`. Then in `C:\FLACie\ipodsync\tests\web-smoke`: `npm ci` and `npx playwright install chromium`.
5. Android Studio (`winget install Google.AndroidStudio`): install the SDK (API 34), JDK 17, the emulator, and an AVD named **flacie_phone** (Pixel-style phone, API 34, x86_64). It must come up as **emulator-5554**.
6. The heavy-job queue: copy `C:\FLACie-handoff\heavy.ps1` from the old PC (it runs one heavy job at a time). On a big PC it can still be used; it just queues less.
7. Claude's memory (how the owner likes to work, release rules): copy `C:\Users\<you>\.claude\projects\C--FLACie\memory\` from the old PC to the same place on the new one.
8. Optional, only for deploys to the home server: an SSH key the server accepts. Deploys always need the owner's go-ahead.

Check it works: `cd C:\FLACie\ipodsync; dotnet test tests/FLACie.Tests` (about 2,423 pass), and from `C:\FLACie\android`: `.\gradlew.bat testReleaseUnitTest` (1,225 pass).

## 2. Where things stand

- **b149.2 pre-release: prepared, not released.** Version 1.0 b149.2 / Android 166 is committed. Release notes: `docs/private/release-bodies/v1.0.0-b149.2.md` (docs/private is git-ignored on purpose: `git add -f`).
  - Still failing web specs, fix these first: `1w-kit` / `1w-settings` / `1w-devices-kit` (re-run after the 34 px title fix in f6543677), `1z-discman-fit` (flaky before), `1z-scroll-kept` (Back to a list: check the sheet-entry Back change in flacie.js), `1i-download-tags` lines 401 and 582 (the player bar's download tag position, probably older than 1 Dec).
  - Then: phone build + emulator smoke 23/23, MSI (`powershell -ExecutionPolicy Bypass -File ipodsync/tools/build-installer.ps1 -Out <dir>`), `gh release create v1.0.0-b149.2 --prerelease --title "FLACie 1.0 b149.2" --notes-file docs/private/release-bodies/v1.0.0-b149.2.md <apk> <msi>`. Pre-releases are pre-approved; **b150 is the full release, only on the owner's word; web deploys need the owner's go-ahead.**
- **Two agents were working on the old PC** in their own worktrees (branches `worktree-agent-*`): phone filters as one-tap chips + phone song menu groups; web Search (the clipped Top-card outline, richer results, why "Playlists for you" took 10-15 s). If their branches were pushed, review and merge them; if not, redo those tasks.
- **Still on the list:** 4, 6, 7 (half-height menu), 9 (needs a repro), 10 (phone Settings links), 11 (use the room), 15/16 (Search, see the agent), 18 (DJ pop-up), 20/27 (phone, see the agent), 23 and 29 (check on the phone), 30, 31 (needs a repro), 35 (Now Playing spacing, carefully), 36 (seek/search timing tools), 37 (Download vs save-offline icons); old bug 4 (Home under the mini player).
- **Waiting on the owner:** the logo pick (docs/logo-options/new/sheet.png); whether to fetch recommended songs on its own or only suggest; the favourites clean-up in Server admin; deploying today's web fixes.

## 3. Tools worth knowing

- Quick web screenshots: run the mock on its own (`PORT=8199 node mock-jellyfin.mjs --shots` in tests/web-smoke), then the preview "flacie-shots" (.claude/launch.json → run-shots.cmd).
- Emulator walk: `tools/loadtest/run-android.ps1 -Apk <apk> -Label <x> -Driver ..\parity\walk-1129.mjs -Extra "--screens home,library --sizes p360x780"` (put it in a .ps1 to keep the quoting).
- Design tools: `node design/gen.mjs --check`, `node design/audit-phone.mjs`, `node design/snap-phone-spacing.mjs <files> [--dry]`, `AUDIT=1 npx playwright test design-audit`.

## 4. The new PC is big: use it (owner, 1 Dec: i7-13700K 16 cores / 24 threads, RTX 4080 Super, 32 GB DDR5, fast NVMe, wired)

- **Two lanes instead of one queue.** The old PC (4 cores, 16 GB) ran one heavy job at a time through heavy.ps1. Here, let the emulator lane and the web-test lane run side by side: give heavy.ps1 a lane name (e.g. a second mutex for web specs) so a phone build or emulator walk no longer waits for a Playwright run, and the other way round. Keep one job per lane.
- **Emulator on the GPU:** in tools/loadtest/run-android.ps1 the AVD starts with `-gpu swiftshader_indirect` (software drawing); try `-gpu host` here, with `-memory 4096`. Optionally keep the emulator running between walks (`-Reuse`) to skip the ~3-4 min boot.
- **Gradle:** `org.gradle.jvmargs=-Xmx6g`, `org.gradle.parallel=true` and the build cache in android/gradle.properties if they aren't set already.
- **Web specs:** they run with workers 1 because they share one mock library; leave that, but the server build and run are much faster here anyway.
- **Agents:** 2-3 background agents in their own worktrees are fine on this PC (the old one choked on more than one heavy job). Watch the owner's usage: stop near 95% of the 5-hour window.

## 5. Files to copy from the old PC (not in git)

| File | Why | Must? |
|---|---|---|
| `C:\Users\ashle\.android\debug.keystore` → same path on the new PC | Release APKs are signed with it (build.gradle.kts: signingConfig debug). A different key means phones can't update over the installed app (uninstall, losing offline songs and settings) | **Yes** |
| `C:\Users\ashle\.claude\projects\C--FLACie\memory\` (whole folder) | Claude's notes: how the owner works, release and deploy rules | **Yes** |
| `C:\FLACie-handoff\heavy.ps1` | the heavy-job queue every script calls | **Yes** (or rewrite it with lanes, section 4) |
| `C:\FLACie\.claude\launch.json` | the browser-pane servers (flacie-shots etc.) | Yes |
| `C:\FLACie\ipodsync\tests\web-smoke\.data-real-ls\` | real cover art some specs use (1z-np-open-steady) | Nice |
| `C:\FLACie-handoff\b148\`, `b147\` APKs | speed comparisons against older builds (gh release download can fetch them again) | No |
| `C:\Users\ashle\.ssh\` | only for deploys to the home server, if the owner wants that from the new PC | Owner's call |

## 6. The two agents, stopped mid-task (owner, 1 Dec ~20:00)

Their unfinished work is pushed, NOT merged, NOT tested:
- `agent/chips-songmenu`: phone filters as one-tap chips (item 20) and the phone song menu groups (item 27).
- `search-15-16`: web Search: the clipped Top-card outline (15), richer results and the slow "Playlists for you" (16); it was part way through Search.razor.
Check each out, look at the diff against ui/living-sleeve, finish and test, then merge. Or redo the task if the diff isn't worth keeping.

## 7. FIRST: copy the local files from the Raspberry Pi share

The files from section 5 are waiting at `\Raspberrypi\cs-1\FLACie` (README.txt there says where each goes). Copy them before building anything:
- `to-user-android\debug.keystore` -> `C:\Users\<you>\.android\debug.keystore` (signing key: MUST, or phones can't update)
- `to-claude-memory\*` -> `C:\Users\<you>\.claude\projects\C--FLACie\memory\`
- `to-C-FLACie-handoff\heavy.ps1` -> `C:\FLACie-handoff\heavy.ps1`
- `to-C-FLACie\*` -> merge into `C:\FLACie\` (.claude\launch.json, the test cover art in ipodsync\tests\web-smoke\.data-real-ls)
