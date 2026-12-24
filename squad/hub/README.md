# Hub

One small web service to watch and control the Claude accounts that work on the app. Plain Node 20, no packages, no build step. The Hub itself never calls a model.
How it talks to the PCs: `../CONTRACT.md`.

    SQUAD_HUB_CONFIG=/etc/squad-hub/config.json node server.mjs     # run
    node --test test/*.test.mjs                                      # tests (fake Jellyfin, fake PCs)

**Set up**
1. Copy `config.example.json` outside the repo and fill it in. `publicUrl` must be the exact address people open: other origins are refused.
2. A token for each PC: `node -e "const c=require('crypto'),t=c.randomBytes(32).toString('base64url');console.log(t,c.createHash('sha256').update(t).digest('hex'))"`.
   The first part goes in that PC's runner config, the second in `hostTokenHashes`.
3. `hub.service` is a systemd template. The service listens on 127.0.0.1 only; put `tailscale serve` in front of it at `/hub`.
4. Open it on a device with Tailscale on and sign in: the first time it shows the code to add to an authenticator app.

**Who can do what.** Tailscale + signed in: everything. Public side + signed in: read only, without the live steps, screenshots, Chat, Picks, Jarvis, Machines, Screens, Mockups, the report and private notes. The server decides, from the headers
`tailscale serve` adds (`Tailscale-User-Login`) and Funnel marks (`Tailscale-Funnel-Request`). So never put another proxy in front that passes those
headers through, and never bind it to anything but 127.0.0.1.

**Lost the authenticator?** Stop the service, remove that user under `users` in `<dataDir>/auth.json`, start it, sign in with Tailscale on.

**Files:** `server.mjs` routes and permissions, `lib/auth.mjs` sign-in, `lib/squad.mjs` handover and watchdog rules, `lib/notes.mjs` the Brain's notes,
`lib/orders.mjs` + `lib/jarvis.mjs` Jarvis, `lib/screens.mjs` live pictures (memory only), `lib/mockups.mjs` the mockups,
`public/` the page (`app.js`, `jarvis.js`, `views.js` Screens and Mockups, `write.js` writing notes, `brain.js` + `graph.js` + `md.js` the Brain, `links.js` shared with the server).
Data (`auth.json`, `squad.json`, `notes.json`, `notes-own.json`, `jarvis.json`, `picks.json`, `report.json`, `changes/`, `mockups/`, `shots/`) is private: `auth.json` holds the authenticator secret.

**Notes.** The PC that keeps the list sends the output of `../board/notes-read.mjs` to `POST /agent/notes` (4 MB at most) when it changes.

Notes written on the Hub go to `docs/private/notes/` on that PC through `../board/note-op.mjs`, never to git (a lock marks them); until the PC confirms, they are kept in `notes-own.json`.

**Jarvis.** Sit reps and plain orders ("tell account 1 to ...", "stop all") are answered from the Hub's own state. Anything else is a question for one account's PC, and orders in its
answer wait for a Send tap. `whisperUrl` (ears) and `kokoroUrl` (voice) must be on this computer; leave them out and Jarvis is text only. Recordings are passed on and never kept.
The talk itself is kept in `jarvis.json` (the last 60 lines) until "Clear this talk".

He remembers what the talk was about ("it", "that one") for two hours. "Is X done?" and "tell me when it is" come from the list, the claims and the finished items (`lib/know.mjs`), never from a model.
Up to 20 watches are kept in `jarvis.json`; what came true waits on Home until it is read. Hands-free listens by loudness in the page itself, no library; it needs the Jarvis page open.

**Chat** (`lib/chats.mjs`, `chat.js`, `chat.css`). Memory only, 2000 items per account, dropped 10 minutes after the last reader. A message for an account that cannot listen yet waits in `squad.json` until it can.

**Picks** (`lib/picks.mjs`). The questions come with the list; the answers stay here (`picks.json`) and go to every PC in each sync reply.

**Only the newest (4h0).** Review shows the newest picture of a page (`samePage` in `lib/review.mjs`), Picks the newest round of a question (`library-3` replaces `library-2`), Mockups the newest round of what still waits for an answer.

**Tasks (4h2).** Every open ask with its percent, by part, the whole on top. `board-read.mjs` counts it from `docs/tasks/<id>.json` (`farOf`) and sends the checklist along; Home and Tasks share one sum (`howFar` in `public/links.js`). Guides and decisions have no percent.

**Progress (4h3).** The numbers in `docs/BENCHMARKS.md` and `docs/TIME-SAVERS.md` and the size check's list, read by `../board/bench-read.mjs`, never typed here. A new table there shows by itself: a heading with the date, one line on how it was measured, a column Before and a column After. Lower is better, except tests passed; ranges that overlap are "No clear difference".

**Tools (4h1).** `lib/tools.mjs` and, on the PC that keeps the list, `../board/tools.mjs` hold the same fixed list; each choice must be in a list that PC made itself, and both sides check. The Hub sends a `board` command (`op: tool`), so the runner needs nothing new; the PC starts the script without a shell, one run per tool, with a time limit, and the Hub asks every 20 seconds how it stands. The whole result and the picture come with the next list. Website and beta only say ready or not ready, from the test runs: a red run, no finished test of the shared code in 24 hours, or a newer one still running. Nothing here releases a version.
`../shots/change.mjs` writes the time and version into the picture. The list's PC also sends which pages changed (`../board/pages-read.mjs`): a picture older than that says so, and its chat is asked for a new one once.

**The report and Machines** (`lib/report.mjs`, `lib/machines.mjs`). Finished items and before/after pictures of the last 14 days; the PCs' numbers are in memory only.

**The 3D Brain** (`brain3d.js`, `vendor/`) loads when its page opens. Without WebGL the flat map (`graph.js`) shows. Add or change those files, then restart: they are read at the start.

**Screens.** The PC sends pictures only while someone has that page open. **Mockups** run in a sandboxed frame with no origin and no network; keep it that way.

**A new page:** a button in `nav`, a section in `index.html`, a line in `TABS` in `app.js`, and its `#app[data-tab=...]` rule in `app.css`. Phones show five; class `far` puts it in the More sheet.

Look, icons, logo and fonts are FLACie's own (Archivo, Instrument Serif and DM Mono: SIL Open Font License).
