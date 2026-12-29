# Spend less: every project, every account
Every step (each tool call) reads the whole chat again. Long chats and many small steps cost the most.

## Chats
- One task, one chat. At about 120,000 tokens, or when the subject changes: write the handoff (asked, decided, done, what failed, next step), tell the user in one line, suggest a new chat. Past 150,000, say so.
- **Never forget:** what the user asks, decides, refuses or dislikes goes to its file (the open list, else the handoff) in the same turn, in their words, before other work. A new chat is offered only once everything open is written there.
- Start from the handoff and the open list. Something missing or unsure: search the exact words or the old transcript for that one thing (`grep -m`), never read it whole, never guess, and don't ask the user again first.

## Steps
- Join commands that belong together in one call; send independent calls together in one message.
- Ask for little: `head`, `grep -m`, `cut -c`, a line range. Long output goes to a file, then read only the lines that matter. Never print a whole log, page or JSON.
- Search first, then read only that part, once.
- Pictures: one small one that shows several states, only when words can't tell.
- Load a tool, skill or long document only when it is needed now.
- Never poll. Start long work in the background and end the turn.

## Work
- Collect the small fixes, build them together, then one test round of what changed, one release. The full test run only before a release.
- A job of a minute or two is done at once: no plan, no research round, no mockup.
- Two tries at the same fault without new facts: stop and find the cause.
- Helpers only when asked, with a short brief, on a cheaper model where that is good enough; their report comes back short.

## Limits
- Look at the usage before big work and after it. At 80% of the 5-hour window or 90% of the week: save, write the handoff, stop, and say so. Other rules of the project or the user go first.
- Saving never means skipping a needed check, or calling something done that was not seen working.

## Files read at every start (CLAUDE.md, the memory list)
- Keep them short: rules that still hold, one line each. Old news goes to an archive file that is not loaded.
