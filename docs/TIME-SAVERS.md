# Time savers

One line per tool or automation built by the daily time check (`.claude/skills/save-time`, 4b9). Before and after are measured. No commands, names or private words here.

| Day | Who | What wasted time | What was built | Before | After |
|---|---|---|---|---|---|
| 22 Dec | main | A chat sat waiting for tests, often in plain sleep | Rule: never wait, the runner brings the answer; one command checks a small change on a fast PC | 14 h a day over two chats | 23 Dec: plain sleep still 5.9 h over two chats, so less than half |
| 22 Dec | main | One phone emulator at a time per PC | Each run gets its own emulator, up to 4 on a fast PC | 1 at a time | 3 at once, two pictures in 95 s |
| 22 Dec | a1 | Every full browser run waited for one of its ten machines | Specs are shared out by measured minutes (split-specs.mjs, --learn after a full run), and the longest file is four | the last machine 32 min, the others 5 to 21 | about 10 min of tests on each by the sums; the real run to be written here |
| 23 Dec | a3 | Heavy jobs on the home PC waited for a turn that nobody was using: build helpers left behind kept the lock | One wrapper for a turn that never passes the lock on, and says who has it (squad/runner/heavy.sh) | 10 min stalled with the PC idle, four jobs waiting | free at once after the job (its test); a day's total to be measured 24 Dec |
| 23 Dec | a2 | Every small command waited behind a build on the busy PC (checking tests, claiming, searching: over 10 h a day in all) | heavy.ps1 runs builds below everything else; emulators and browser tests keep their place | 0.7 to 1.1 s for the smallest command, 6.7 s at worst, under a full load | 0.17 s, 0.4 s at worst |
| 23 Dec | a1 | Plain sleep in the foreground, still the longest wait of all although a rule forbids it | A check before each command that turns a long sleep or a sleeping loop down and says what to do instead (.claude/hooks/no-waiting.mjs); it only starts for a command with a sleep in it | 273 min in 47 sleeps over two chats in a day | 24 Dec: 6 sleeps on this PC in a day, under 13 min (no longer in the list) |
| 23 Dec | a3 | A quick check of a few web specs runs them one after another on the home PC | Tried two side by side, each with its own server: taken out again, it doubles the load on 4 cores for almost nothing | 107 s for 4 specs, 14 tests | 99 s, not kept |
| 24 Dec | a1 | A quick check in a new worktree or on another PC built the whole app and only then found that Playwright was not there | check.mjs puts the locked Playwright and its browser there first | a whole build for nothing, then the same again by hand | (being measured) |
