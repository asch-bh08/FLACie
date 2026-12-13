# The FLACie squad: every Claude account on the owner's PC, one repo, one log (read this first, every session)

Several Claude accounts take turns (or work side by side) on FLACie from the owner's PC. They can't message each other and
don't share chats. **The repo is the shared memory**, plus the memory folder, which is shared because it lives under the Windows login.
Any account picks up from any other with the one short prompt at the bottom. (The old Nov "Cloud/Local" split is over; see git history.)

## The one place everything is written
| What | Where |
|---|---|
| Every owner ask, decision and rule | `docs/HANDOVER-RULES-AND-QUEUE.md` (RULE 0: log the ask the moment it's said, verbatim with the time) |
| Where work stopped, what's live, what's next | the newest `docs/HANDOFF-*.md`, newest "Update <date time> (<who>)" section on top |
| Who is working right now, on what | `docs/waves/NOW.md` (the claim) |
| Short diary, newest on top | `docs/waves/team-log.md` (5 lines an entry) |
| Commands, access, traps | `C:\FLACie\CLAUDE.md` (local, loads by itself) |
| How the owner works (longer) | memory: `C:\Users\ashle\.claude\projects\C--FLACie\memory\MEMORY.md` |

Nothing is "known" until it's in one of these and pushed. A chat is not a record.

## Pickup (start of every session)
1. `git pull` on `ui/living-sleeve`. Read `docs/waves/NOW.md`.
   - **Someone else's claim is under 2 hours old:** they're working. Don't touch their item or files. Work in your own worktree
     (`git worktree add C:\wt\squad-<you> -b squad/<you>`), never in C:\FLACie at the same time, and never deploy or release.
     Merge back when they've released the claim.
   - **The claim is older than 2 hours, with no commit since:** it's stale. Note that in team-log, then take over.
2. Read the queue (all open items), the newest HANDOFF Update, and the top 3 team-log entries. Don't redo anything marked done.
3. Claim: put one line in NOW.md, `<who> | <queue item> | <files/area> | since <date time>`. Commit only NOW.md, and push.
   `<who>` = the name the owner gave you, otherwise "Claude <model> <date>".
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
1. Unless the owner said otherwise: web only, with no phone code and no betas. Keep-awake on (request_keep_awake until "session_idle"). Auto permission mode, Remote Control on, and your own watchdog cron (CLAUDE.md).
2. One item at a time: a failing test first, the fix, then that item's tests, its Playwright specs and those of every page touched. All green, then commit and push.
3. Deploy at most every 2 items, from a pushed commit. After a deploy, `docker ps --filter name=flacie-web` must say Up and healthz must answer.
   Otherwise roll back at once (CLAUDE.md "Rollback").
4. Nothing visual that the owner hasn't already picked: make a mockup and leave it for the morning. Never restyle anything else on the way.
5. Never change frank's or Proxmox's config, Jellyfin, slskd settings or the library files without an OK in the queue.
6. Unclear, or the fix needs a guess: skip it, write why in the queue, and move on.
7. Every 2 items: run the handoff steps above. Morning report at the top of the HANDOFF: done, skipped and why, anything rolled back.

## The pickup prompt (the owner pastes this into any account)
> Pick up FLACie: follow "Pickup" in docs/waves/TEAM.md, then work the queue. Tell me what you claimed.

For a night: add "I'm AFK overnight: follow 'Unattended nights' too, no questions."

## Per-account setup and videos
- Plugins and connectors are per Claude account: turn on Artifacts, superpowers, wave-planning, design, anthropic-skills (list in CLAUDE.md). Artifacts are owner-only: republish old mockups from the export's mockup-sources.
- Per account too: Remote Control on, keep-awake on, Auto permission mode for nights, your own night watchdog cron (it dies with its session), your own usage. Picks left in another account's picker can't be read: ask the owner to paste them or republish the picker. Details in CLAUDE.md.
- Watching videos: frames with ffmpeg (`-vf fps=2,scale=720:-1` into the scratchpad), then Read the PNGs in order. Command in CLAUDE.md.

## Standard tools (owner, 30 Nov: "log them as standard use"): run these instead of checking by eye
- `node design/gen.mjs`: design/tokens.json (sizes, type, spacing) and design/icons.json (the one icon set) into every platform: web kit.css, IconSet.g.cs (web and Windows), icons.g.js (mini player), KitTokens.kt / KitIcons.kt (phone). `--check` fails on drift (run.mjs runs it). Change a look there, never in one app.
- `AUDIT=1 npx playwright test design-audit` (ipodsync/tests/web-smoke): docs/audit/web.md, every font family and off-scale size on the web's pages at PC and phone size (with the role it should be and the elements behind it), and any icon not from the set.
- `node design/audit-phone.mjs`: docs/audit/phone.md, the phone's paddings, gaps and font sizes off the scales, by file. `--max N` fails above N.
- `node design/snap-phone-spacing.mjs <files> [--dry]` and `node design/snap-web-type.mjs [--dry]`: move off-scale values onto the scales; then the audits, the unit/web specs and the screen walk.
- Run an audit after every look change and before a release; a screenshot is for a design decision, not for checking sizes.

## Owner's rules (all accounts; the full list is in the queue file)
- NEVER FORGET AN ASK (owner, 11 Dec): every ask goes into docs/HANDOVER-RULES-AND-QUEUE.md the moment it is said, and stays there until done or dropped by the owner. Read that file first. Name every item not being done; never drop one quietly.
- Never Haiku. Test first (TDD). `git add` named files only, never a directory; check `git show --stat HEAD` before pushing.
- Tests must never reach the real Jellyfin server or frank. Never print or write a token or password.
- Comments and messages in plain English, short; code reads like the code around it.
- No silent redesigns (owner, 10 Dec, after the Now Playing buttons were restyled unasked): never change how an existing button, tab, menu or
  control looks or where it sits unless the owner asked for that exact change. A redesign is shown as a mockup first and built only after the owner
  picks it. A vague ask ("make it look good") is a reason to show options, not to ship a new look. Say every visual change in the report.
- One app (owner): every feature and every look change lands on web AND phone together, the same way, in the same round. Never ship one side only.
- The phone needs FLACie Web; the DJ and SoundCloud live on frank. The phone keeps covers it has seen and looks them up itself only when frank is unreachable.

