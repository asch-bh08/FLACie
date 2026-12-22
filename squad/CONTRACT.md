# Squad: how the parts talk (21 Dec 2026)

The repo is PUBLIC: no host names, addresses, tokens or user names in any file here. They come from a config file outside the repo.

- `squad/hub/` one small Node 20 service on the server (no Claude there): web page, sign-in, room, watchdog, handover. Plain Node, no build step.
- `squad/runner/` one Node process per PC, runs that PC's accounts (`claude -p` with its own CLAUDE_CONFIG_DIR and worktree). It only makes OUTGOING calls.
- `squad/shots/` screenshots (web headless Playwright, phone emulator queue). `squad/board/` edits to the open list.
- Config (never committed): hub reads `$SQUAD_HUB_CONFIG` (JSON), runner reads `$SQUAD_RUNNER_CONFIG` (JSON).

## Runner -> hub (Authorization: Bearer <host token>, HTTPS; the hub stores only sha256 of each token)
`POST <hub>/agent/sync` every ~5 s. Body:
`{host, accounts:[Status], results:[{id, ok, out}], events:[{account, at, text}], can:["claude","phone","board"]}`
Reply: `{commands:[Command], mode:"together"|"one-at-a-time"}`; a command is resent until its id appears in `results`; the runner ignores ids it already ran.

Status = `{id:"a1", label, state, task, item, branch, lastActivity, lastText, usage:{fiveHour, weekly, resetsAt}, sessionId}`
- state: `signed-out | stopped | idle | working | limit | error`. `item` = the board id claimed (e.g. "3u7"). Times are ISO. usage fields may be null.
- On a limit the runner commits and pushes the account's TRACKED changes to its branch by itself (no model call), then reports `limit` with resetsAt.

Command = `{id, account, type, ...}`
- `start` / `stop`; `prompt {text}` (goes in at once, also in the middle of a turn: Claude reads it at its next step); `nudge {text}` (same, from the watchdog)
- `takeover {from, item, branch, text}`: carry on another account's item from its branch
- `shot {kind:"web"|"phone", page}`; `board {op, edit:{op:"add"|"edit"|"drop"|"reorder", id, text, before}}` (only to a host whose `can` has "board"; `edit` goes to board-op.mjs as it is, its `id` is the board item)

`PUT <hub>/agent/shot?account=a1&kind=web` body image/jpeg or png, max 1 MB. `POST <hub>/agent/board` body = output of `node squad/board/board-read.mjs`.

Status also has `feed:[{at, kind:"say"|"read"|"edit"|"run"|"web"|"done", text}]` (last 12 steps, for the live view; Tailscale visitors only).
`POST <hub>/agent/notes` body = output of `node squad/board/notes-read.mjs` (tracked notes only, never docs/private), for the Brain.

## Handover rules (hub, no model calls)
- Accounts are never hard-coded: one appears when its runner first reports it.
- Mode `together`: when an account goes to `limit` or is stopped by the owner with an unfinished item, that item is offered to the first `idle`
  account at once (`takeover`); if none is idle it waits in "…" and the next idle account gets it. Never the same item to two accounts.
- Mode `one-at-a-time`: only one account runs; on `limit` the next one (not limited, signed in) gets `start` + `takeover`.
- When a limited account resets it becomes idle and takes a NEW item, never the one handed over.

## Watchdog (in the hub, every 30 min, no model calls)
`working` but lastActivity older than 30 min, or `idle` while started: one `nudge` "Carry on with the board. If you are working, reply in 5 words at most."
Once per quiet spell. `limit`: wait for resetsAt. From the config date `singleFrom` (default 2027-01-05) switch the mode to one-at-a-time once.

## Version 2 (3x5): Jarvis, screens, notes you can write, phone shots for any PC
All of this is Tailscale + full sign-in only, checked on the server.
- **Jarvis.** Sit reps and plain orders ("tell account 1 to ...", start/stop/hand over) are answered by the hub itself from its own state, no model call. Anything else becomes a command
  `ask {text, context, history}` to one signed-in account's runner that is not at its limit (`can` has "claude"; prefers a stopped or idle one). The runner runs one short `claude -p` (Sonnet, no tools,
  own chat, never the account's work chat) and answers in `results`: `{id, ok, out:"<JSON {say, orders:[{to, text}]}>"}`, `out` up to 4000 characters for an ask. Orders a MODEL suggests are only
  shown with a Send button; orders the owner typed or said in plain form go at once and are shown.
  Voice: the page records (push to talk) -> hub -> Whisper `POST {whisperUrl}/asr?task=transcribe&language=en&output=json&encode=true` multipart field `audio_file`, answer `{text}` (starts on demand, up to
  90 s the first time); speech: `POST {kokoroUrl}/tts` JSON `{text, voice, speed}` -> audio/mpeg. Both are loopback on the server. Config: `whisperUrl`, `kokoroUrl`, `jarvisVoice`.
- **Screens.** Only while someone has the Screens tab open: `/agent/sync` reply gets `watch:["pc","emulator"]` for a host whose `can` has "screens" and that somebody is looking at (one PC, or all). The runner then sends about one picture every 2 s:
  `PUT /agent/screen?kind=pc|emulator` (JPEG, max 1 MB). The hub keeps the newest in memory only, never on disk, and drops it 30 s after the last one or when nobody watches.
- **Notes.** command `note {edit:{op:"save", path, text, base}}` to the "board" host: only `docs/private/notes/<name>.md`, private to that PC, never in git; `base` = sha256 of the text it was opened with ("" for a new note), refused if it changed since. In the notes payload these have `private:true`.
- **Mockups.** `POST /agent/mockups` body = `{files:[{path, title, html}]}` (tracked .html under design/ and docs/, never private). Shown in a sandboxed frame without the hub's origin.
- **Phone shots for any PC.** A `shot {kind:"phone"}` for an account whose host lacks "phone" goes to a host that has it, as `shot {kind:"phone", page, forAccount}`; that host may upload the picture for `forAccount`
  while the command is open. The account's own runner gets it with `GET /agent/shot?account=&kind=phone&since=`. A runner asks for one with `requests:[{type:"shot", account, kind, page}]` in its sync body.
- **Chats (3x9), Tailscale + full sign-in only.** While someone has an account's chat open the sync reply holds `chats:[{account, after?, before?}]` for its host (`after` = the newest number the hub has, `before` = an older page asked for).
  The runner answers `POST /agent/chat?account=` `{total, items:[{n, at|null, who:"you"|"claude"|"tool", text, more?, sub?}]}` (up to 200 items, n = its place in the chat, oldest first). Kept in the hub's memory only, dropped 10 min after the last viewer.
- **Picks (3x8).** The board payload's `picks` = the questions `{id, item, title, question, options, recommend?, built?:{at, commit}}`, no answers: the repo is public. The owner's answers live in the hub, and EVERY sync reply carries `picks:[{id, choice, note, at}]` (all of them, newest answer each); each runner keeps them for its accounts. No command. State: no answer = waiting, `built.at` >= `answer.at` = built, else picked.
- **Pictures of changes and the morning report (3y3).** A runner sends `PUT /agent/change?account=&item=<board id>&kind=web|phone&name=<a-z0-9-, max 40>&side=before|after` (JPEG/PNG, max 1 MB). Kept on the hub's disk like the
  account shots (newest 300 pictures, 150 MB in all), shown only on Tailscale + full sign-in. The report = everything since the owner last pressed "Seen": per account what was finished (with where: commit/live/beta), its before/after
  pictures side by side or with a slider, betas and web deploys, picks waiting, problems and limits, and usage per account; built from the hub's own state, no model call. Kept for 14 days.
