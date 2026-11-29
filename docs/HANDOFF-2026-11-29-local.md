# Handoff for a local session on this PC (29 Nov)

You are taking over from the local Claude (its account is out of weekly usage). Branch: `ui/living-sleeve`, now at 35d8315e
(= origin/cloud/merge-all: the cloud's ONE APP work, frame, consolidate, Now Playing height, retro-lazy, clean). Last release: b147.

## The job (from the owner)
1. Local-only web checks: `1z-np-curve` and `1z-np-open-steady` (need `ipodsync/tests/web-smoke/.data-real-ls/`, only on this PC), and
   the Retro/iPod specs `1o`, `1r`, `1v`, `1t-ipod-sharp-layer` (fail in the cloud only). Confirm they pass.
2. One emulator walk of every phone screen at 390x844, the open Fold (~673x841) and an upright tablet. What to check is in
   docs/waves/team-log.md (bottom, 28-29 Nov) and the cloud's list: Now Playing (play row "oO0Oo": shuffle/repeat smallest at the
   ends, prev/next medium, play biggest; row under it Lyrics · Info · More icons only, Info opens the Info pane; bigger cover; Fold and
   upright tablet use the one-column layout), the one song-menu sheet (cover + title, four icon tiles, then rows; iPod skins keep the
   old list), album/artist/genre/playlist/Favourites headers (one icon row: Play widest, Shuffle, Share, + Edit on a playlist; worded
   buttons on the row under), Home shelves (round Play all), Devices (remote controls icons on their own row; Carry on = play icon),
   Car mode (close is ✕ alone), full-screen graph (shuffle/repeat icons at the row ends), text sizes (KitTxt everywhere modern: look
   for too big/small/cut off, setup and login screens too; iPod skins exactly as before), Library "None yet…" with no playlists.
   Re-run phone parity: `node ipodsync/tools/parity/run.mjs --phone` (the Fold "Settings overlaps Artist" flag should be gone).
3. Phone measurements before (b147 APK: `ipodsync/dist/FLACie-1.0-b147.apk`) and after (this build): cold start, first song
   starting, scrolling a 10,000-song list, memory on Now Playing, minified release APK size. Write both into docs/waves/team-log.md.
4. Walk fine: release b148 (recipe below). Anything wrong: note screen / size / what's off in docs/waves/team-log.md and push; the
   cloud session fixes it.

## How things are done here
- Build: `cd android && ./gradlew.bat testDebugUnitTest assembleRelease` (APK: android/app/build/outputs/apk/release/app-release.apk).
  C#: `dotnet test ipodsync/tests/FLACie.Tests` (PATH needs "/c/Program Files/dotnet"). One flaky test each side is known
  (CoverFilesTest twentyRows… on Android, one timing test in C#): rerun once before calling it a failure.
- Web tests: `cd ipodsync/tests/web-smoke && WEB_PORT=5391 npx playwright test <spec>`. Kill leftover `dotnet FLACie.Server.dll` and
  `node mock-jellyfin` processes first (a stale server/mock gives false failures).
- Emulator: ONLY emulator-5554, always through the machine lock:
  `powershell -NoProfile -File C:\FLACie-handoff\heavy.ps1 -Dir C:\FLACie\ipodsync\tools\loadtest -Cmd "powershell -NoProfile -File run-android.ps1 -Apk <apk> -Label <name> -Driver <driver.mjs> -Port 8297 -Shots C:\wt\android-shots\<name>"`
  Drivers: `smoke-android.mjs` (release gate, 23 checks), `look-1126.mjs` (signs in, seeds a playlist "Late Night Drive" + favourites,
  shoots Now Playing, playlist, Edit, Settings; copy it to make a walk driver), `run-android.mjs` (load scenarios: first-sync,
  scrolling, skip-burst, warm-start, kill-restore — use it for the measurements). Sizes: `sh('wm size 1080x2400')` / `wm density`
  inside a driver (reset on exit). The flacie_phone AVD needs ~6 GB free on C: (check; remove only finished, clean worktrees in
  .claude/worktrees to free space; if a worktree has a node_modules JUNCTION, `rmdir` the junction first, never its target).
- Release (pre-releases are pre-approved): bump the version in 6 places (android/app/build.gradle.kts versionCode/versionName,
  FLACie.Server/AppInfo.cs FallbackVersion, FLACie.Server.csproj InformationalVersion, IpodSync.Maui.csproj ApplicationDisplayVersion,
  tests/FLACie.Tests/G2Tests.cs, tests/web-smoke/1d-g2.spec.ts), build the APK, copy to ipodsync/dist/FLACie-1.0-bNNN.apk, run the smoke
  driver (23/23), `powershell -ExecutionPolicy Bypass -File ipodsync/tools/build-installer.ps1` (not while the emulator runs),
  notes in docs/private/release-bodies/v1.0.0-bNNN.md, then
  `gh release create v1.0.0-bNNN --prerelease --target <sha> --title "FLACie 1.0 bNNN" --notes-file <notes> <apk> <msi>`.
- Web deploy: ONLY when the owner says so (ask). The recipe (server, paths, health check) is local only, in the memory file
  deploy-recipe.md in this project's Claude memory folder on this PC, not in the repo.
- Log every step at the bottom of docs/HANDOFF-2026-11-25.md and push ui/living-sleeve. Commits end with the Co-Authored-By line.

## Rules (owner, standing)
Mocks only (never the real Jellyfin, never sign in with a password); never the owner's phone (emulator-5554 only); frank is read-only
except an approved deploy; never print the Cloudflare token; keep server hostnames out of pushed docs;
no Haiku; comments say why, short; plain English. The look is LOCKED: no new design ideas, bugs only. The owner wants plain answers,
not agreement for its own sake; give a recommendation, not a list of options.
