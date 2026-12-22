# Prompt for any account: FLACie 1.5 work (owner, 21 Dec)

Paste everything below the line into a Claude Code session opened in C:\FLACie.

---

…`, read CLAUDE.md, then docs/BOARD.md (every open ask in plain words, in working order) and
the newest "Update" in the newest docs/HANDOFF-*.md. Claim your line in docs/waves/NOW.md. The ready-to-run prompt for each ask is in
docs/private/PROMPTS.md (main PC; ~/squad/PROMPTS.md on the NUC) under its id.

Work the board top to bottom, in the owner's order (3s3):
1. Finishing now: the bugs and work already in progress.
2. The feature sweep: build docs/FEATURES.md and docs/ACTIONS.md from the CODE (every page, button, menu, pop-up, setting, background job and user
   action, web and phone), then use, measure, improve and add a test for each one: speed, smoothness, reliability, memory, battery, recovery.
   Includes the back end (downloads, storage, transcoding, devices, invites), recommendations, listening, DJ, mic, playlists, queue, autoplay.
   The result is the baseline: numbers for every feature.
3. Look and feel: mockups first (5 versions, 10 for big pages, live interactive simulations, each clearly different), the owner picks, then build
   on web and phone. Mobile first. Keep FLACie's own buttons; improve everything around them.
4. Fit tool, cars (Android Auto, CarPlay), iPhone/iPad (SideStore), radio.
Goal: FLACie 1.5 out around 4 Jan.

Rules: CLAUDE.md. Log every new ask with good-prompt.py; close one only with proof (close-ask.py, commit and live/beta). Batch: build many, then
one test round, one beta, one deploy. Before stopping: a handoff "Update", commit, push.
