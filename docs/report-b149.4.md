# Report: 1.0 b149.4 (2 Dec 2026, evening, owner AFK)

Screenshots: `docs/screens-b149.4/`. Web changes are committed but **not deployed** (deploys wait for your word).

| # | Item | State | Proof |
|---|------|-------|-------|
| 1c.1 | Top-bar "centred search" rule reverted (box pushed right, account H in the middle) | Done (dc72f1fe), **web not deployed** | - |
| 1c.2 | Search page: a big search box near the top of the page, centred; the top bar keeps its box on other pages | Done, not deployed. Spec 1w-search updated (60/52 px, round, centred, no box in the top bar there) | search-page-box-1440.jpg, search-390.jpg |
| 1c.3 | Circle selector moved up into Home's hero over the art, bigger, readable (rims, shadows, text shadow) | Done, not deployed. Three options tried (A overlap, B wings, C dial); after your message the **infinity** look: two rings side by side, the big display where they meet, overlapping both | hero-before-1440.jpg, hero-option-A/B/C, **hero-chosen-infinity-1440.jpg**, home-playing-1440.jpg, home-390.jpg |
| 1c.4 | Search chips/filters | Left as they are (fine with the new box) | search-page-box-1440.jpg |
| 2.1 | Last web run (clean4) and phone walk | clean4's one failure (1z-home-orbit laptop hover) passes now. Walk: playlist/favourites "content left 20 dp (usual 16)" is the one-card design (rows sit inside the card), not a fault | - |
| 2.3 | Phone Home "Carry on" card | Already gone (phone hero has only Shuffle all / Resume) | - |
| 2.4 | DJ panel volume sliders "a bit buggy" | Fixed: the track never showed its filled part (so it looked empty at any value) and the grip only showed on hover; now fill + grip always, full width, 28 px grab area. 1z-dj-panel checks it | dj-panel-sliders.png |
| new | Server admin said "only for administrators" to an admin when Jellyfin answered the admin check late | Fixed: the page opens once the session knows (found by 1y-home) | - |
| new | 1z-search-top: More menu closed by a late redraw of the results on a slow PC | Spec presses again; works by hand | - |
| 2.5 | Known test-only failures: 1l-ratings, 1j-speed-sleep, 1i-download-tags 355/532/576, Retro discman | Not re-run (Playwright-only on this PC, as before) | - |
| 2.3 | Owner's "in Home just have a text search that brings up results" (web) | **Not done**: still unclear (results on Home, or a simpler Search page?) - needs your answer | - |
| 2.3 | Item 36 (timing tools, web + phone) | Done (after the release): the web speed report now times search properly; the phone smoke now times a song start (~1.3 s) and a single skip (~0.7 s) on the emulator, coarse (each read goes through adb) | docs/audit/speed-web.md, docs/audit/speed-phone.md |
| 2.4 | DJ panel as the model for older menus/settings pages | **Not done**: a redesign of several menus, better with you around to pick | - |
| §2 morning | Search speed | Done (after the release): measured properly it's 380 ms median, 300 of it the deliberate pause after the last key; the server and drawing take ~80 ms. The speed report used to time Playwright's own polling (and could match the overview list): it now times in the page | docs/audit/speed-web.md |
| §2 morning | Phone spacing off the scale | Done what's real (Home headline 6/10 -> 8/12 dp, after the release); the rest are the iPod picker's own look, room for bars, or the 20 dp title line | docs/audit/phone.md |
| §2 morning | Logo pick; DJ panel phone walk | **Waiting on you** (logo: docs/logo-options/dial/sheet.png); the phone DJ walk needs FLACie Web, not the plain mock | - |

## Checks
- Web specs (Home, selector, search, align, carry-on, shortcuts, song start, DJ panel): all pass after the fixes (24 + 17 + 8).
- C# 2430 pass + 1 skipped; the 4 speed tests that failed while Gradle and the emulator shared this 4-core PC pass on a quiet PC.
- Phone: release build + unit tests pass; **smoke 23/23** on the release APK (two earlier tries were spoilt by load: a missed mini player tap,
  then "System UI isn't responding" while the MSI built alongside; run alone it passed).
- MSI built: FLACie-1.0.149.4-windows-x64.msi.
- Released: https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b149.4 (pre-release, APK + MSI).

## Deployed 2 Dec ~19:55 (your word): everything below is now live; rollback image rollback-20261202-pre-b149.4

## Was waiting for your word
- **Web deploy** of: the top-bar revert, the Search page box, the Home hero selector, the DJ sliders, the Server admin late-admin fix, and everything listed in HANDOFF-2026-12-02-evening §1 (selector rework, half circles, Import column, sign-in, 503 caller check).

## The 1-40 list
All done except what waits on you: **32** pick a logo (docs/logo-options/dial/sheet.png); **40** press "Favourites copied between accounts" in Server admin (it takes your hearts back out of Dad's, both backed up first); **9** (Settings slow) needs it to happen again so the server log can name it.
