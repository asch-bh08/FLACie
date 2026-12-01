# Handoff, 1 Dec 2026 night: new PC evening → overnight session (other PC, less powerful)

Branch `ui/living-sleeve`, all pushed. Owner AFK: "don't stop, don't ask questions, watch limits; heavy stuff first, then eat into the rest".
Rules unchanged: pre-releases are pre-approved; **b150 (the full release) and web deploys only on the owner's word**. Stop near 95% of the 5-hour window.
Read first: the bottom of `docs/waves/team-log.md` (1 Dec ~20:45 onwards), and section 0 below.
## 0. LATEST (1 Dec ~23:25, at 84% of the 5-hour window): read this first

Owner decisions tonight (record them, act on them):
- **Recommended songs: FETCH them on their own** (owner answered "yes" to "fetch recommended songs on their own or only suggest"). Build it carefully: a
  setting (on by default), a daily cap, only while there is disk room (as Daily charts), the user's own recommendations only, shown as "Fetching for you".
- **Logo: keep it an F with a DIAL of ticks round the edge**, in the current icon's neon style (cyan > blue > purple, glow). A first set is in
  docs/logo-options/dial/ (sheet.png; 8 versions: rounded square + circle on navy / black / white / transparent; SVG + PNG 16-1024; make-logos.mjs).
  Sent to the owner; NOT applied. When the owner picks one: Android adaptive icon (foreground = F + dial, background = tile), Windows .ico, favicon, PWA.
- `1w-kit`: owner said "I don't know, fix it". Decided: tags (.k-tag/.tag/.dv-chip/.badge) all on the label role 11 px; tight sizes apply BELOW 640 tall.

Branches waiting:
- **`wip/new-pc-unverified`** (00a31f11) MERGED 23:22 after the emulator shot at 412x915 (every chip whole). STILL: Explore's tab row (Songs/Albums/Artists/Genres/Cha...) runs off the edge, and the walk flags the A-Z rail overlapping the SETTINGS tab. Was: phone Explore chips WRAP (no chip cut at the edge), six top genres; tags on 11 px; 1w-kit updated; a walk step
  `dj-panel`. Phone unit 1239 pass. To do: emulator shot of `library-filters-on`, then 1w-kit: it now fails further on: song **row 87 px vs 72**, row cover
  differs (layout drift: find which CSS makes .k-row 87 tall at 390x844), then merge.
- **`item18-dj-panel`**: DJ panel, web + phone. Trial-merged cleanly; web specs 27/27 (1z-dj-panel, 1q-dj, 1z-one-close, 1z-back-closes, 1z-bar-fit,
  1z-np-swap); phone unit 1239. To do: the walk `--screens dj-panel --sizes p412x915` (at 360x780 Now Playing has no room for the DJ button), then merge.

Specs: `1z-dj-ask:190` (Lovegame) FIXED (6724d037). Still to fix: `1j-speed-sleep:81` ("Turn off" in the sleep pop-up is "not stable": something keeps
moving it, likely the pop-up re-anchoring as the countdown ticks; not the hover lift), `1i-download-tags:477` (the queue never shows the 3 `li.q-pending`
autoplay downloads), Retro discman specs (flaky before).

EMULATOR TRAP (cost an hour tonight): the emulator process is **qemu-system-x86_64-headless.exe**. Killing `qemu-system-x86_64` misses it; the old one
then holds `multiinstance.lock` and every new boot hangs at "booting AVD". Stop `qemu-system-x86_64-headless`, delete `*.lock` in
%USERPROFILE%\.android\avd\flacie_phone.avd, then boot. A walk that sits at "booting" for more than 2 minutes is hung.

## 1. What happened this evening (new PC: i7-13700K, RTX 4080 Super, 32 GB)

- New PC set up from HANDOFF-2026-12-01-new-pc.md; snags and fixes are in the team log (Playwright's installer hangs unpacking → unpacked by hand;
  `NoDefaultCurrentDirectoryInExePath` → say `.\gradlew.bat`; MAUI refuses 4-part versions → Windows app `1.0.149` + `InstallerVersion 1.0.149.2`).
- heavy.ps1 has lanes now (`-Lane phone|web|main|build`, guessed from the command). Copy in `docs/heavy.ps1`.
- Merged and checked:
  - `agent/chips-songmenu`: phone Explore filters as one-tap chips (item 20, seen on the emulator: Search > Explore > Filters), song menu groups (item 27).
  - `search-15-16`: web Search whole rims (15), more results, "Playlists for you" off the page thread (16; slow part is /find-sets via flacie-ytdl).
  - Phone sheets (item 7 for 27): open at about half height **ending on a whole row**, rise as you scroll, scroll down past the top closes. One helper,
    `rememberSheetRise` / `SheetRise.row(key)` in Kit.kt, used by the kit Sheet and Now Playing's More sheet. Seen at 360 and 390.
- Test fixes: 1w-kit's swallowed title checks; kit specs follow the web type roles (section 26 px); phone smoke drags slowly to find Storage;
  walk-1129 goes to the list top, slides Search's chip row to Explore, matches "More options for Song N".
- Late fix (in the b149.2 build): flacie.js MutationObservers wait for a body (1n-ipod-desk harness threw; passes now).
- Checks: C# 2423 (2426 with Search), phone unit 1237, phone smoke 23/23 on the release APK, full web run in 3 shards: ~812 pass.

## 2. b149.2

PUBLISHED 1 Dec ~21:50: https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b149.2 . (Was: see the team log for whether it was published (APK FLACie-1.0-b149.2.apk, MSI FLACie-1.0.149.2-windows-x64.msi, notes in
docs/private/release-bodies/v1.0.0-b149.2.md). If it was NOT published yet: the files are in C:\FLACie-handoff\release-b149.2 on the new PC; rebuild on
the other PC only if needed (`ipodsync/tools/build-installer.ps1 -Out <dir>`, `android: .\gradlew.bat assembleRelease`).

## 3. Waiting, not merged

- **`item18-dj-panel`** (agent, pushed): the DJ button opens a DJ panel (web: DjPanel.razor pop-up by the bar, phone: djPanelSheet in DjPanelUi.kt on the kit
  Sheet). Web specs 1z-dj-panel / 1q-dj / 1z-one-close / 1z-back-closes pass; phone unit + build pass. NOT seen on the emulator; "Requests" has no setting
  so no control. To do: rebase on ui/living-sleeve, run its specs + a phone walk of the DJ sheet, then merge.

## 4. Still failing web specs (after reruns on their own)

- `1w-kit` (4 sizes): `.dv-chip` is 11 px (spec 11.5, the label role is 11), `.btn` height 56 vs 52 at one size. Decide from design/tokens.json which is meant;
  fix the CSS or the spec, never just the number.
- `1i-download-tags:477`: the three autoplay suggestions being fetched never show (0 of 3) in 60 s. Unknown; check the catalog stand-in in that spec.
- `1j-speed-sleep:81`: the sleep-timer option in `#speed-sleep .chip-pop` can't be clicked (likely moved/covered by the one-close or Sound pop-up changes).
- `1z-dj-ask:190`: the player bar cuts the descenders of "Lovegame" (text bottom 725 vs clip 720.5). The clip is an ANCESTOR of `.bar-text b` (more padding on b made it 743): find which box clips (the spec's loop) and give the bar's text room there.
- `1v-retro-touch:198` (discman stop tap), `1z-discman-fit` at 1024: Retro discman; flaky before 1 Dec.

## 5. The rest of the list (team-log items), for the overnight PC: LIGHT work first

Light (code + unit tests + single specs, fine on a small PC):
- Item 37: "Download" vs "Save offline": two names, two icons, explained where they appear (web + phone; item 25 words already done on the phone).
- Item 10 on the phone: Settings section shortcuts as an underlined row (check: SettingsUi.kt already has SectionLink), Clear quiet.
- Item 29 leftovers: one X everywhere on the phone sheets/panels (web done).
- Item 30: Retro panel chips cut at the right edge; Retro's "< Back" → the app's back; Done → one close.
- The phone Explore chip rows scroll sideways and cut the last chip at the edge ("CD qua…", "Jazz"): owner wants nothing clipped. Make them wrap (FlowRow)
  or fade the edge so it reads as "more", and check the Search page's chip row the same way.
- Item 36: a timing tool (start/skip/seek/search-to-results on web + phone) before any speed work.
- 1w-kit decision above.
Heavy (leave for the new PC, or do one at a time): emulator walks of the DJ sheet, item 35 Now Playing spacing (NowPlayingFit tests + the fit walk),
old bug 4 (Home rows under the mini player: a shot with the mini player up), item 11 (wide pages, full spec run), full web reruns.
Needs a repro first: item 9 (Settings 15 s), item 31 (lyrics after Retro).
Waiting on the owner: logo pick (docs/logo-options/new/sheet.png), fetch recommended songs or only suggest, favourites clean-up, any web deploy, b150.

## 6. Running things on the other PC

- Single web spec: `cd ipodsync/tests/web-smoke; npx playwright test <spec> --reporter=line` (workers 1; a second run needs its own MOCK_PORT/WEB_PORT/FM_PORT).
- Phone: `cd android; .\gradlew.bat testReleaseUnitTest`. Emulator only `emulator-5554`; on a weak PC use `run-android.ps1 -Gpu swiftshader_indirect`.
- Walk: `ipodsync/tools/loadtest/run-android.ps1 -Apk <apk> -Label x -Port 8297 -Driver ..\parity\walk-1129.mjs -Extra "--screens a,b --sizes p360x780"`.
