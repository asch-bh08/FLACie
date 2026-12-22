---
name: save-time
description: Once a day, find what wastes the most time and usage in this account's work and build the one tool or automation that fixes it. Use when the runner says the daily time check is due, or when the same slow or repeated step has come up three times.
---

# Save time (once a day, 45 minutes at most)

1. Run `node squad/runner/waste.mjs`. It is free and shows the last day: what was waited for, what put the most text into the chats, what failed again and again.
   Its output stays on this PC: never copy it into the repo.
2. Read `docs/TIME-SAVERS.md` (what was built, what was tried and didn't pay). Check yesterday's top line: did its number really drop? Write the new number beside it. A tool nobody uses or that saved nothing is removed.
3. Pick ONE thing, the biggest in minutes or tokens that a small change can fix. Your account's side first, so three accounts don't build the same:
   account 1 = releases and waiting; account 2 = phone builds, emulators and test speed; account 3 = web tests, reading and searching code.
   Add your line to docs/TIME-SAVERS.md and push it before building, so the others see it is taken.
4. The cheapest fix that works, in this order: stop doing it; do it once and keep the answer; do it while something else runs; make one command of it with a short answer; make the tool itself faster.
   Prefer changing a tool everybody already uses over adding a new one nobody knows about. Something new is named in squad/runner/ACCOUNT-RULES.md in one line.
5. Never save time by testing less, by skipping a check, or by lowering quality. Never weaken permissions, safety checks or the privacy rules. No new paid service, no change on the home server: those are the owner's to decide ("OWNER: ..." in your last message).
6. Prove it: the same step timed before and after, one small test for the tool. Write both numbers in docs/TIME-SAVERS.md, land it, and go on with the board.

Nothing over 20 minutes or 50k tokens a day? Say so in one line and go on with the board.
