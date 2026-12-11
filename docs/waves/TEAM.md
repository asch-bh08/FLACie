# Two Claudes, one repo (read this first, every session)

Two Claude sessions build the 5 Nov list together: **Local** (the owner's PC, can reach frank, the phone and the emulator) and **Cloud** (a second
account in claude.ai/code on this GitHub repo; no frank, no phone, no emulator). They cannot message each other. **The repo is the shared memory.**

## Every session, both of you
1. At the start: `git fetch`, read this file and the newest entries of `docs/waves/team-log.md`. Nothing else is required; read a spec only when you work on it.
2. At the end of each piece of work (and before you run out of usage): add a short entry at the TOP of `docs/waves/team-log.md`, commit, push.
   Entry: date and who (Local/Cloud), what is done (commits), what is half done, what you need from the other. Five lines at most.
3. Keep it cheap: read only the files your spec names, run only the tests for what you changed while building, the full suite before you hand over.
4. (29 Nov) What only this PC can check: the Retro / iPod web specs (1o, 1r, 1v, 1t: the cloud's Chromium fails them all on its own), 1z-np-curve and 1z-np-open-steady (.data-real-ls/), and anything on the phone (emulator). A Cloud change that touches Retro / iPod or the phone is not done until Local has run those here; say so in the team log ("needs a local run: ...") and Local runs them before merging. Local: run web specs with nothing heavy alongside (no Gradle daemons, no emulator): Chromium crashes when memory is short and looks like a real failure.
5. (29 Nov) Owner's goal, ONE APP: the same buttons on every page and on web and phone (kind, icon or word, order, where it sits; colours follow the cover). The parity tool's button check (ipodsync/tools/parity) is part of the release gate once it lands.

## Standard tools (owner, 30 Nov: "log them as standard use"): run these instead of checking by eye
- `node design/gen.mjs`: design/tokens.json (sizes, type, spacing) and design/icons.json (the one icon set) into every platform: web kit.css, IconSet.g.cs (web and Windows), icons.g.js (mini player), KitTokens.kt / KitIcons.kt (phone). `--check` fails on drift (run.mjs runs it). Change a look there, never in one app.
- `AUDIT=1 npx playwright test design-audit` (ipodsync/tests/web-smoke): docs/audit/web.md, every font family and off-scale size on the web's pages at PC and phone size (with the role it should be and the elements behind it), and any icon not from the set.
- `node design/audit-phone.mjs`: docs/audit/phone.md, the phone's paddings, gaps and font sizes off the scales, by file. `--max N` fails above N.
- `node design/snap-phone-spacing.mjs <files> [--dry]` and `node design/snap-web-type.mjs [--dry]`: move off-scale values onto the scales; then the audits, the unit/web specs and the screen walk.
- Run an audit after every look change and before a release; a screenshot is for a design decision, not for checking sizes.

## Who builds what (specs in docs/waves/specs/, list in docs/waves/features-2026-11-05.md)
- **Cloud**, branch `cloud/dj-server` from `ui/living-sleeve`: server-side work that needs no device:
  F9 (the step format in FLACie.Core and the web runner), F10, F11, F12 (server part), F15 (server part), F16, F7.
  Then, on branch `cloud/covers-search` from `ui/living-sleeve`: the server parts of F1 (ArtistGuess, cover chain, generated cover, fill pass)
  and F6 (SearchRank on the server, the web search page), and F13's FLACie.Core part (QueueShuffle).
  Then F18.1 (NetEase lyrics source). Spend usage on progress, not volume: the most useful unblocked work first, small commits, no repeated runs or re-reads.
- **Local**: F2-F5, the phone parts of F1/F6/F9/F12/F13/F15, F8, F14, F17, F18.2 (lyrics alignment on frank), F19 (mini player), F20 (Android Auto), merging, releases and deploys.
- Never edit a file the other side's specs own. If you must, write it in the log as a request instead.
- Local merges `cloud/dj-server` after reading its log entry and diff, then runs every test.

## Owner's rules (both)
- NEVER FORGET AN ASK (owner, 11 Dec): every ask goes into docs/HANDOVER-RULES-AND-QUEUE.md the moment it is said, and stays there until done or dropped by the owner. Read that file first. Name every item not being done; never drop one quietly.
- Never Haiku. Test first (TDD). `git add` named files only, never a directory; check `git show --stat HEAD` before pushing.
- Tests must never reach the real Jellyfin server or frank. Never print or write a token or password.
- Comments and messages in plain English, short; code reads like the code around it.
- Cloud never deploys, never releases, never pushes to `main` or `ui/living-sleeve`: only its own branch.
- No silent redesigns (owner, 10 Dec, after the Now Playing buttons were restyled unasked): never change how an existing button, tab, menu or
  control looks or where it sits unless the owner asked for that exact change. A redesign is shown as a mockup first and built only after the owner
  picks it. A vague ask ("make it look good") is a reason to show options, not to ship a new look. Say every visual change in the report.
- One app (owner): every feature and every look change lands on web AND phone together, the same way, in the same round. Never ship one side only.
- The phone needs FLACie Web; the DJ and SoundCloud live on frank. The phone keeps covers it has seen and looks them up itself only when frank is unreachable.

## Round 2 (from 5 Nov afternoon): everything fully built
New split: **Cloud = all server and web work. Local = all Android and Android Auto work, frank deploys, device tests, merges, releases.**
Cloud works on branch `cloud/round2`, from `ui/living-sleeve` at or after "Merge cloud/covers-search" (485c6d41). Finish each item fully: no
placeholder values, no "the existing one" gaps. Order:
1. F11: real popularity. Deezer track `rank` from the catalog search, cached on disk on frank; combined with the person's plays. Test with
   fixtures: "rhythm of the night" picks Corona's The Rhythm of the Night over DeBarge's when neither was played.
2. F1: the full chain before the made cover: the folder picture (Jellyfin's image for the song's folder/album item), then the artist photo
   (Jellyfin artist image, then the catalog's artist picture). Tests per step.
3. F12 end to end: "remove this from the playlist" -> "are you sure?" -> "yes" removes, "no" keeps; "make a backroads playlist" -> made and
   named -> "call it Country Roads" renames; "not that one" across turns. The web runner runs every step kind and reopens the mic after an ask.
4. F13 web: the shuffle toggle button in the web player (uses QueueShuffle). F15 web: the first-song switch in the web DJ settings.
5. F6.2: the web search page: Top result on the left with that artist's top 5 songs beside it (no big empty card); then rows Popular,
   Albums, Singles & EPs (newest first), Playlists (Best of, Radio, decade and genre lists), Other artists with similar names (small).
   A song query keeps today's song-first layout. Playwright test for the "prodigy" page. Owner reviews it live afterwards.
6. F19: the mini player (spec F19). 7. F4.2: web preloads the next song. 8. F17 web part: captions shown when their audio plays.
9. /art?fmt=png (PNG made cover). 10. F21.1 Frequently played (server + web Home), Listen again keeps all played songs but moves further down Home. 11. F22 DJ favourites. 12. F23 Spotify playlists downloaded as you go (spec F23). 14. F24 artist names fixed at the source in Jellyfin, dry-run list approved by the owner first (spec F24). 13. Vibe pass (VibeFillService) also analyses MP3, M4A, AAC, OGG, OPUS, WMA songs, not only FLAC (about 3,800 songs get no DJ intro or vibe today); test it.
Log after each item (five lines), push `cloud/round2`.
