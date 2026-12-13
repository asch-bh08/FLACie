# Overnight 13 Dec: build plan (owner AFK, queue item 1a3)

The owner's words are logged in docs/HANDOVER-RULES-AND-QUEUE.md, item 1a3. Claude's picks for every screen are in the picker at https://claude.ai/artifact/1DYVWcsHwCRA5LmgCsQATH. The source for those picks is scratchpad/picker/mypicks.json, and the difference notes are in notes.json.

**Rules:**
- Web AND phone together.
- TDD.
- Vibe test on every page: full pages go full-screen on the phone, pop-ups stay pop-ups.
- No "…" truncation.
- Nothing may sit hidden under the mini player.
- Betas only after the emulator smoke passes; web deploys only from a commit.

Tick each item and note its commit as it lands.

## A. Search (0x)
- [x] A1. (done, see commit "Plain format names") Plain format labels everywhere. A raw codec such as PCM_S16LE becomes WAV (also covers PCM_S24LE, ALAC, etc.). Web chip/bar and phone.
- [x] A2. (29e60cb4 web + phone next commit) Web 50/50: the Top result sits beside the songs, so songs are on the first screen. Phone the same.
- [x] A3. (done: an unknown library cover no longer beats the best-known version) The Top result is the best-known version (catalog popularity). The library never decides, and exact-title obscure covers never win.
- [x] A4. (Search page suggestion row, web + phone) Suggestions while typing (Spotify-style) on web and phone. Rows are one line, with no "Enter" hint on touch.
- [x] A5. Filter chips sit on one scrolling row. The tab row scrolls rather than cutting "Artis".

## B. One ⋯ menu (0w)
- [x] B1. The same Now Playing ⋯ menu and song ⋯ menu on web and phone: the web's layout, words on the four tiles, Song / Playback / More sections. Add Sound and EQ.
- [x] B2. Remove the web sliders button and its strip.
- [x] B3. (13 Dec 13:40: phone sheets open as tall as their rows up to 90%) Menus open at full height with nothing cut off. Rate, speed and sleep get their own sheets on the phone.

## C. Song rows (0r)
- [x] C1. Every row has: time, heart, a small rounded "+" box, ⋯. Same for catalog songs.
- [x] C2. Format pill as one piece ("FLAC ✓"), colour per format: FLAC green, M4A blue, Hi-Res gold. Use one token set on web and phone. Phone: a round tick dot on the cover's corner (option 6).
- [x] C3. (web rows at ≤600px: title + artist; album/year/source word drop out whole; length drops at ≤420px; test 1z-rows-narrow) Rows stay on one line at phone width on the web (no 3-4 line wraps).

## D. Phone pages full-screen (0z) + picker picks
- [x] D1. (WEB DONE 07:40: no frames + stats 2x2 at ≤600px, test 1z-list-frameless; PHONE: owner said "Yes" 13 Dec 09:15 to match; frameless in PlaylistLookUi.kt) Playlist, album, artist, genre, favourites: no box or frame. Buttons are consistent and properly sized. Stats are 2x2 on phones.
- [x] D2. (DJ already on both; phone Download → ⋯ "Keep on this phone"; phone Favourites Share) Both apps get DJ on playlists; the phone's Download moves to the ⋯ menu (Keep on this phone). Favourites gets Share.
- [x] D3. (test 1z-under-bar: web pages end above the bar at 390 + 1440; phone pages sit above the mini player by layout) Nothing hidden under the mini player on any page (bottom padding = the mini player's height).
- [x] D4. (phone: header card with Settings + Sign out, 3-per-row tiles; account menu already on phone) Account page: the web's layout on the phone (Settings, Sign out, Shortcuts). The web's account menu also on the phone.
- [x] D5. (phone SharedEq: the web's 7 presets + 5 sliders, same names in Settings, ⋯ and the iPod menu) EQ: the web's sliders + presets on the phone, with one set of preset names.
- [x] D6. (phone Up next rows get ↑ ↓ ✕ as the web; Info File section + 24sp lyrics were already there) Up next: move/remove buttons on the phone. Info: a File section on the phone. Lyrics: big text.
- [x] D7. (web: New songs tile → /songs?sort=new; artists + genres lists at ≤600px, grids on PC; phone already had "Where your music is") Library: the phone's shortcut tiles on the web, and the web's "Where your music is" on the phone. Artists/genres are lists on phones and grids on PC.
- [x] D8. (13 Dec 13:40: toggles outlined when off, sliders 8px/26px, web + phone) Settings: one scrolling tab row. Sliders at a proper size. Toggles clearly on or off.
- [x] D9. (phone car mode: graph ‹ › arrows + tap the time for the start, as the web; other controls already matched) Car mode: the web's fuller controls on the phone.

## E. Bigger asks
- [x] E1. (web 14:34, phone b149.64) Home redesign (0t, approved). Keep the web's Home button (owner: it's better).
- [x] E2. (13 Dec: web phone-width bigger cover + wrapping top line; phone already C-sized) Now Playing layout C + A's buttons (0u), with the VU seek bar fitting.
- [x] E3. (already so: Downloads admin-only on web + phone; lists fetch on open) Downloads (0v): no page for non-admins on either app. Collections auto-fetch their songs on open.
- [x] E4. Radio (0s): themed stations on Home. Pull from Spotify if a key exists, else self-made or public sources. Plus live radio via radio-browser.info, nearest first by device country, with filters. — DONE 03:30 web + phone (Radio page, station page, live radio); Home row still to add with E1.
- [x] E5. (13 Dec 13:30: server recs per account already; rush/fav skips in Recommender; ListenLog backups; phone sign-out now keeps unsent listens) Recommendations per account from the server (0y). Rush skips and skipped favourites don't count. Data is backed up and never wiped.
- [x] E6. (063a3efd: a tap no longer queues behind the sweep; it was sent ~48 s late) The download wait the owner reported (1a0). Hi-Res-first look-ahead is not a tap; find the 10 s.
- [ ] E7. Soulseek: watch it. Pacing is live (670abc72), and the watchdog reattaches its network.

## F. Close-out
- [x] F1. (picker 2 up 10:07: https://claude.ai/artifact/E78CWew9eevKv5x2UntkXD) Fresh shots (run.mjs --buttons --all-shots) → a NEW picker for the owner. Keep the filled one as it is.
- [ ] F2. Beta(s) + web deploy(s), the emulator smoke, live checks.
- [ ] F3. Handoff + team log.

## G. Missed from this plan (owner, 13 Dec ~09:20: "Why wasn't that in the que"): numbered items 4-15 of the queue's list that were open but never copied here
- [x] G1. (BUILT b149.59, web 10:46) (PICKED 10:08: 1B 2B 3B 4A, building; queue 5; MOCKUP UP 09:24 https://claude.ai/artifact/Y54B23SS6CPirWL1Q158hU, waits for picks) The big motion redo, web + phone: NP grows from the chip/bar tapped, covers fly between pages, menus unfold from their button, obvious cascades + scroll reveals. Moving mockup FIRST (artifact, real motion, tap-to-pick).
- [ ] G2. (MOCKUP UP 15:50 https://claude.ai/artifact/8L86UTHbyYhEJCnSziYCPX, waits for the owner's A/B/C pick) (queue 4) The ⋯ song menu on every song row everywhere, with rows that feel alive (cover on every row, hover/press life, cascades). Mockup first.
- [ ] G3. (ON HOLD, owner 10:05 "Don't do now playing tabs on top ATM"; queue 6; PICTURE UP 09:37 on the motion canvas, page "Now Playing layout", waits for the owner) NP graphs and tabs: graphs page gets the lyrics' vibe, no box; fixed graph area so buttons never move; Up next/Lyrics/Visualisers/Info tabs to the top row; "ALBUM · TRACK n" left, centred with the art. Picture first (overlaps E2).
- [x] G4. (15:25 deployed: heat score, month songs no longer hidden, never-played back; HomeQuickPicksTasteTests) (queue 8) Algorithm: lean shelves towards what the owner actually plays (measure how little a month of listens shows first).
- [ ] G5. (13 Dec 17:20: preview loudness FIXED web+phone: the preview now plays at the app volume times the song's even-out gain, as the song does; web live, phone in the next beta. Best bits still needs a listen. NOTE 1z-remix-studio "Make a version" menu test fails on the mock even before this change: the mock's songs get no "Make a version") (queue 10) Remix studio: Best bits needs a listen; preview loudness is off.
- [ ] G6. (13 Dec 16:00: HomeSpeedTests passes now; the rest are big features — phone-audio recognition needs screen-audio capture permission, hum search needs a melody model — left for the owner to rank) (queue 15) Leftovers: "What's this song?" from the phone's own audio; hum to find a song; design tokens off the scale; emulator walk scripts; phone Jam card + admin guide never seen on the emulator; HomeSpeedTests ~256-300 ms vs 250.
