# The FLACie squad: every Claude account on the owner's PC, one repo, one log (read this first, every session)

Several Claude accounts take turns (or work side by side) on FLACie from the owner's PC. They can't message each other and
don't share chats. **The repo is the shared memory**, plus the memory folder, which is shared because it lives under the Windows login.
Any account picks up from any other with the one short prompt at the bottom. (The old Nov "Cloud/Local" split is over; see git history.)

## Every account, every new chat
Any account can be the one the owner talks to, and answers the same way. Read once, in this order:
1. The owner's rules: `CLAUDE.md` in the main checkout (not in git; on a PC without it, the short list in `squad/CLAUDE-usage.md` and this file count, and ask the managing PC for the rest).
2. How the owner likes to work: the memory list `MEMORY.md` of the main checkout, where the PC has one.
3. Where things stand: the end of the newest `docs/HANDOFF-*.md` ("For the next managing chat"), then `docs/QUEUE-OPEN.md`. The owner's exact words of an ask: `docs/private/ASKS.md`.
- **"Sit rep"**: what is live, what is not, what is seen working and what is not, what waits for the owner, the usage. Short, plain, times from the clock, no guesses.
- **A bug, wish, pick or "no" from the owner** is written down in the same turn with `log-ask.py`, before other work. The Hub, the app and the servers alike.
- Something not known: look it up in these files before asking the owner again.
- Tests may open the live site and play there under the test account only, and never open an album page there. Real stations are called DAB radio. The owner's test phone stays silent and on its black video.
- Usage: `squad/CLAUDE-usage.md`.

## The one place everything is written
| What | Where |
|---|---|
| Every owner ask, decision and rule | `docs/QUEUE-OPEN.md (rules: RULES-WORKING.md, RULES-DESIGN.md)` (RULE 0: log the ask the moment it's said, verbatim with the time) |
| Where work stopped, what's live, what's next | the newest `docs/HANDOFF-*.md`, newest "Update <date time> (<who>)" section on top |
| Who is working right now, on what | `docs/waves/NOW.md` (the claim) |
| Short diary, newest on top | `… lines an entry) |
| Commands, access, traps | `C:\FLACie\CLAUDE.md` (local, loads by itself) |
| How the owner works (longer) | memory: `C:\Users\ashle\.claude\projects\C--FLACie\memory\MEMORY.md` |

Nothing is "known" until it's in one of these and pushed. A chat is not a record.

## Pickup (start of every session)
- Find code before any grep: `node squad/where.mjs [--web|--phone|--tests] <words>` gives file:lines on web and phone, `--read <name>` prints just that part.
- Test only what changed: `node squad/test/check.mjs`. Every test (`--full --release`) runs once, before a phone beta.
1. `…`. Read `docs/waves/NOW.md`.
   - **Someone else's claim is under 2 hours old:** they're working. Don't touch their item or files. Work in your own worktree
     (`git worktree add C:\wt\squad-<you> -b squad/<you>`), never in C:\FLACie at the same time, and never deploy or release.
     Merge back when they've released the claim.
   - **The claim is older than 2 hours, with no commit since:** it's stale. Note that in team-log, then take over.
2. Read the queue (all open items), the newest HANDOFF Update, and the top 3 team-log entries. Don't redo anything marked done.
3. Claim: put one line in NOW.md, `<who> | <queue item> | <files/area> | since <date time>`. Commit only NOW.md, and push.
   `<who>` = the name the owner gave you, otherwise "…".
4. Work the queue in its order, following the rules in CLAUDE.md and the queue.

## Handoff (end of each piece of work, before usage runs out, before stopping)
1. Queue: tick what's done (commit + live or not), add new asks, and log decisions.
2. HANDOFF: a new "Update <date time> (<who>)" section on top, covering what's done, half done (which files, uncommitted?), what's next, and anything waiting on the owner.
3. team-log: a 5-line entry on top. NOW.md: remove your line.
4. `git add` named files only, commit, push. A half-done change goes on a `squad/<you>` branch, never uncommitted.
5. Hand off at **90% weekly or 95% of the 5-hour limit** (get_usage), and never mid-deploy.

## Never clash
- **One deploy and one release at a time, across all accounts.** deploy-archive.sh takes a lock on frank and refuses a second
  deploy. Only the account holding a claim in C:\FLACie deploys or releases.
- Never two accounts in C:\FLACie at once. The second one uses its own worktree (above).
- Before committing: `git status`, and commit only your own named files. Someone else's changes are theirs.
- The emulator, port 5290 and the heavy-job queue (heavy.ps1) are shared: one heavy run at a time; heavy.ps1 queues them.
- Kill only processes you started.

## Unattended nights (owner AFK)
0. RULE 0 still applies, and every ask the owner leaves is logged first.
1. **Night of 13-14 Dec (queue 1c9): phone AND web tonight, matching; betas (smoke 29/29 first) and web deploys as many as needed; a beta out by morning.
   First the Radio rework and the Now Playing bar rework (both apps, plus Android Auto and the mini player: queue 1d0), then Android Auto's new look (1d0, tested locally on the Desktop Head Unit), then search (1d1 right Top result, 1d2 link search, 1d3 every row has every option), then the rest of the queue.** Other nights, unless the owner said otherwise: web only, with no phone code and no betas. Keep-awake on (request_keep_awake until "session_idle"). Auto permission mode, Remote Control on, and your own watchdog cron (CLAUDE.md).
2. One item at a time: a failing test first, the fix, then that item's tests, its Playwright specs and those of every page touched. All green, then commit and push.
3. Deploy at most every 2 items, from a pushed commit. After a deploy, `docker ps --filter name=flacie-web` must say Up and healthz must answer.
   Otherwise roll back at once (CLAUDE.md "Rollback").
4. Nothing visual that the owner hasn't already picked: make a mockup and leave it for the morning. Never restyle anything else on the way.
   **Exception, night of 13-14 Dec ONLY (queue 1c7):** if a queue item needs a new page, you may build it. Follow the queue's picks and
   mockups where they exist (0z option C, 1b1, 1b2, 1b6, 1b7, 1b9, 1c0, 1c1, 1c2), and only touch that page. Before committing, check it
   BY EYE against "What the owner would say" below, not just with automated tests. Morning report: screenshots (phone 390 + PC 1920) and
   the commit, so the owner can say yes or revert it.
5. Never change frank's or Proxmox's config, Jellyfin, slskd settings or the library files without an OK in the queue.
5b. Never stop to wait for the owner: no question dialogs at night. Anything that truly needs them goes under "…" in the morning report, and you carry on.
6. Unclear, or the fix needs a guess: skip it, write why in the queue, and move on.
   **Night of 13-14 Dec (queue 1c8): the owner would "…".** Don't skip: make the call using
   "What the owner would do" below, build it, check it properly, and put it under **"…"** in the morning
   report (what you chose, why, the commit). Skip only what would cross a safety line in 5, or deploy something you couldn't check.
7. **Night of 13-14 Dec (queue 1d5): usage is no reason to stop.** Use each 5-hour window to 99%, then wait for the reset (your watchdog
   cron) and carry on until the WHOLE list is done. No 90% weekly stop tonight; hand off only if the weekly limit itself blocks you.
   **Work efficiently:** build a batch of features, then one test round, one beta and one deploy. Not a beta per feature, unless a change
   needs testing on the phone on its own (playback, Android Auto, radio streams).
   Every 2 items: run the handoff steps above. Morning report at the top of the HANDOFF: done, skipped and why, anything rolled back.

## What the owner would do (for any call you have to make yourself)
- **Something working beats a question left open.** Pick the most likely reading of the ask, do it, and say so. Read typos generously.
- **Prefer what they already chose.** Look for an earlier pick, mockup or decision in the queue/HANDOFF and follow its spirit before inventing.
- **Web and phone the same.** When the two differ, the web is usually the model (its tabs, DJ panel, Downloads page). Match the other side
  rather than inventing a third way.
- **Keep everything, use the space.** Never remove a feature, button, option or setting to make something simpler. Add the new thing beside it.
- **Small and reversible over big.** Change as little as solves it, in one commit per item so it can be reverted alone.
- **Lossless and quality first** (80%+ FLAC goal): the best-quality source, never a worse file over a better one.
- **Fast matters.** Never make a page slower to make it nicer, and measure if unsure.
- **Bugs before polish.** Something broken they hit every day (playback, skipping, covers, search) comes before a new look.
- **Visible beats subtle:** big obvious motion, clear labels, nothing cut off.
- **Data is sacred:** never delete or overwrite their music, playlists, favourites, listens or lyrics. When in doubt, keep both copies.
- **Honest report:** what's done, what's a guess, what's broken and what's skipped, with commits. Never claim done without checking.

## What the owner would say (check a new or changed page by eye against every line)
Take screenshots from the browser pane (flacie-shots) at 320, 360, 390 and 1920 wide. Look at each one and click every button.
- **Cut-off text?** Any "…", clipped word or overlapping text, at any width. Long song, album and artist names too.
- **Lost buttons or options?** Everything the old page could do must still be there and still work. "Use the space": no big empty areas,
  and nothing squeezed while there's room.
- **Buttons:** rounded squares (circles only where round really fits), the same kind, size and order as on the phone. No odd one out.
- **Does it look like the same app as the phone?** Same buttons in the same order and place. Compare with the phone shot or mockup.
- **Can you tell what it is?** Album (blue, numbered rows), playlist (orange, Edit), artist (purple, round photo, Top songs, Albums),
  favourites (pink ♥, Sort). They mustn't all look the same.
- **☰ on the page** (collapses the sidebar) and ‹ back placed so it doesn't replace ☰.
- **Rows:** the codec label (FLAC/M4A…), ✓ only when downloaded for offline, ♡, + for Add to playlist, ⋯ on every row.
- **Colours** follow the playing cover (accents, buttons), and it reads well on light and dark covers.
- **Motion:** opening, scrolling and the sticky bar slide in big and smooth, never jumpy. Nothing animates all the time.
- **Nothing overlaps:** the sticky bar doesn't cover the status bar or the first row, and the mini player doesn't cover the last row.
- **Real data:** real covers (not blank or black boxes), an empty playlist, a 1-song album, a 500-song playlist, a missing cover.
- **Nothing else changed:** `git diff --stat` touches only this page's files. No other page looks different.
- **Fast:** it opens quickly and scrolls without lag. No blur or shadow on moving things.
Fix everything you find, re-shoot, then run the page's Playwright specs and 1-pages, and commit.

## The pickup prompt (the owner pastes this into any account)
> … work the queue. Tell me what you claimed.

For a night: add "I'm AFK overnight: follow 'Unattended nights' too, no questions."

## Per-account setup and videos
- Plugins and connectors are per Claude account: turn on Artifacts, superpowers, wave-planning, design, anthropic-skills (list in CLAUDE.md). Artifacts are owner-only: republish old mockups from the export's mockup-sources.
- Per account too: Remote Control on, keep-awake on, Auto permission mode for nights, your own night watchdog cron (it dies with its session), your own usage. Picks left in another account's picker can't be read: ask the owner to paste them or republish the picker. Details in CLAUDE.md.
- Watching videos: frames with ffmpeg (`-vf fps=2,scale=720:-1` into the scratchpad), then Read the PNGs in order. Command in CLAUDE.md.

## Standard tools (owner, 30 Nov: "…"): run these instead of checking by eye
- `node design/gen.mjs`: design/tokens.json (sizes, type, spacing) and design/icons.json (the one icon set) into every platform: web kit.css, IconSet.g.cs (web and Windows), icons.g.js (mini player), KitTokens.kt / KitIcons.kt (phone). `--check` fails on drift (run.mjs runs it). Change a look there, never in one app.
- `AUDIT=1 npx playwright test design-audit` (ipodsync/tests/web-smoke): docs/audit/web.md, every font family and off-scale size on the web's pages at PC and phone size (with the role it should be and the elements behind it), and any icon not from the set.
- `node design/audit-phone.mjs`: docs/audit/phone.md, the phone's paddings, gaps and font sizes off the scales, by file. `--max N` fails above N.
- `… <files> [--dry]` and `node design/snap-web-type.mjs [--dry]`: move off-scale values onto the scales; then the audits, the unit/web specs and the screen walk.
- Run an audit after every look change and before a release; a screenshot is for a design decision, not for checking sizes.

## Owner's rules (all accounts; the full list is in the queue file)
- NEVER FORGET AN ASK (owner, 11 Dec): every ask goes into docs/QUEUE-OPEN.md (rules: RULES-WORKING.md, RULES-DESIGN.md) the moment it is said, and stays there until done or dropped by the owner. Read that file first. Name every item not being done; never drop one quietly.
- Never Haiku. Test first (…, never a directory; check `git show --stat HEAD` before pushing.
- Tests must never reach the real Jellyfin server or frank. Never print or write a token or password.
- Comments and messages in plain English, short; code reads like the code around it.
- No silent redesigns (owner, 10 Dec, after the Now Playing buttons were restyled unasked): never change how an existing button, tab, menu or
  control looks or where it sits unless the owner asked for that exact change. A redesign is shown as a mockup first and built only after the owner
  picks it. A vague ask ("make it look good") is a reason to show options, not to ship a new look. Say every visual change in the report.
- One app (owner): every feature and every look change lands on web AND phone together, the same way, in the same round. Never ship one side only.
- The phone needs FLACie Web; the DJ and SoundCloud live on frank. The phone keeps covers it has seen and looks them up itself only when frank is unreachable.


## Accounts and resets (owner, 16 Dec)
Three Claude Code accounts on this PC, weekly limits reset at different times:
- A: Wed 16 Dec 18:00 (then weekly). Starts first: RADIO (1h4 drops still happening 16 Dec + 1s7 lyrics sync and song info), then automation scripts (1s6), history wipe (1q8, approved), the hub (1r7), then 1q3, 1p3 (phone Info from tags + Jellyfin, no FLACie Web), beta b149.83.
- B: Fri 18 Dec 03:00. Picks up from A's handoff: 1q9 offline favourites + quality, radio (1h4/1i0 end-to-end test on the owner's account, plays kept out of recommendations), phone 1m2/1m1, 1r4/1r5 Dust + graphs.
- C (the account that wrote this): Sun 20 Dec 06:00. Big planned pieces: 1q4 speed + lighter (measure first), 1r1 recommendations, 1r2 DJ, 1p7 animations (mockup first), 1r0 search.
Never two accounts in C:\FLACie at once; hand off through the queue + newest HANDOFF "Update" + NOW.md.

## Saving usage (owner, 16 Dec: "…", then "so etu")
1. One fresh session per big job (speed, DJ, recommendations, animations...): a long session re-reads 150-300k tokens every message even with
   auto-compaction. Hand off through the queue + HANDOFF, then start the next job in a new session.
2. Status lives in the hub page (reads the repo for free): answer "what's left" by pointing at it, not by re-reading the queue each time.
3. The owner batches asks; Claude batches too: log a batch of asks in one queue commit, not one commit per message.
4. Night watchdog only on unattended nights, every 2 hours (e.g. "17 */2 * * *"), and deleted when the owner is back.
5. Agents that only read or run tests use Sonnet; planning and design stay on Opus. Never Haiku.
6. Plan or mockup before building big items: rework is the costliest thing.
7. While working run only the specs/tests for what changed; one full round before a beta or deploy. Small screenshots (scale 0.5).
8. MEASURE FIRST (owner, 16 Dec): before any big item (1q4 speed, 1p7 animations, 1r1 recommendations, 1r0 search, 1l9 parity), a short measuring pass
   writes docs/waves/measure-<item>.md: what is actually slow / missing / wrong, with numbers, and the list to build. Build only that list.
   The measuring passes are cheap: run them on Sonnet, low effort, scripts doing the timing.
9. MODEL + EFFORT per job: Opus (high effort) for planning, design, mockups and hard logic (DJ, recommendations, speed fixes). Sonnet for routine,
   well-specified work that tests check (bug fixes with a failing test, scripts, phone/web matching, betas, measuring). Low effort for small fixes and
   chores; set the session's effort to match the job. Never Haiku. One account at a time (owner: running two burns the weekly limits anyway).
10. START HERE (16 Dec): `…`, then docs/waves/WORK-ORDER.md top to bottom. Each item already names its files,
    cause, first test, model (O/S) and effort: don't re-investigate. Set the session model/effort per item before starting it.

## The hub (owner, 1r7)
/hub.html on FLACie Web shows NOW.md, WORK-ORDER.md, the queue, CHECK.md and the last commits, read from the pushed branch. So keep it true by pushing:
NOW.md says what you are on; a work-order row says DONE / LIVE / RELEASED in bold and "left:" when something remains; anything the owner must check or do goes in
`docs/waves/CHECK.md` (one line, with what to look for).
