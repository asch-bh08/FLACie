# Handoff, 4 Dec afternoon (the old chat is full: /compact failed with "Out of memory")

**State:**
- b149.14 is released (APK Android 178 + MSI) and pushed.
- The web is live at b149.12, deployed on the owner's word; it hasn't changed since. Any new deploy needs the owner's word again.

**Running:** the all-phones sweep on the b149.14 APK.
- Script: `C:\FLACie-handoff\night\walk-allp.ps1`. Sizes p360x780, p412x915, fold-cover, tab768x1024; 15 main screens.
- Shots go to `C:\wt\android-shots\allp`. The 375x667 shots from the first (crashed) run are in `C:\wt\android-shots\allp1`.

**Next:**
1. Review the sweep shots: contact sheets with PIL, one per size.
2. Fix cut-off text and squeezed buttons on every phone size. The owner says the S22 especially, "probably every phone".
3. Build with tests: `heavy.ps1 -Lane phone ... assembleDebug testDebugUnitTest`.
4. Bump to b149.15 / Android 179. Edit these files:
   - `android/app/build.gradle.kts`
   - `FLACie.Server.csproj` InformationalVersion
   - `IpodSync.Maui.csproj` InstallerVersion
   - `G2Tests.cs`
5. Release:
   - Make `release-phone-b14915.ps1` from `release-phone-b14914.ps1` with sed. It uses the host GPU; the software GPU stalls sign-in.
   - Build the MSI with `tools\build-installer.ps1 -Out C:\FLACie-handoff\release-b149.15`.
   - Run `dotnet test`.
   - Publish with `gh release create ... --target $(git rev-parse HEAD)`. Always pass `--target`, or the tag lands on main.

**Rules learned today:**
- Never run the emulator alongside gradle, the MSI build, or Playwright/publish.
- Stop qemu before gradle (the Kotlin daemon runs out of memory).
- If a walk hangs on "uiautomator dump (screen busy)", kill it and rerun the remaining sizes.

**Owner's open notes:**
- The AA playlist (Jellyfin AA1) is 11.08 GB: 336 songs, 1 file missing.
- Not yet tried on a real phone: the wheel scroll vs page flick (b149.14).

**Do first (owner, 4 Dec 19:04, screenshot):** search "bubble gum" puts the catalogue song "Bubble Gum" by Clairo (to download) as the TOP RESULT, above their own offline Hi-Res "Bubblegum Bitch" by Sipsimees.
- Cause: the top-result pick compares library and catalogue by plain score. An exact two-word title beats the joined-words match ("bubblegum"), and the own-song boost (SearchBoost: favourite, offline, rating) only reorders within the library.
- Fix on phone (SearchLayout/BestResultCard) and web (Search.razor top result): a library song the person owns (favourite, offline, played) that matches, joined words included, wins the top result over anything to download. The catalogue match goes to its own row.
