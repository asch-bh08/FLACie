# Time savers

One line per tool or automation built by the daily time check (`.claude/skills/save-time`, 4b9). Before and after are measured. No commands, names or private words here.

| Day | Who | What wasted time | What was built | Before | After |
|---|---|---|---|---|---|
| 22 Dec | main | A chat sat waiting for tests, often in plain sleep | Rule: never wait, the runner brings the answer; one command checks a small change on a fast PC | 14 h a day over two chats | to be measured 23 Dec |
| 22 Dec | main | One phone emulator at a time per PC | Each run gets its own emulator, up to 4 on a fast PC | 1 at a time | 3 at once, two pictures in 95 s |
| 22 Dec | a1 | Every full browser run waited for one of its ten machines | Specs are shared out by measured minutes (split-specs.mjs, --learn after a full run), and the longest file is four | the last machine 32 min, the others 5 to 21 | about 10 min of tests on each by the sums; the real run to be written here |
| 23 Dec | a3 | Heavy jobs on the home PC waited for a turn that nobody was using: build helpers left behind kept the lock | One wrapper for a turn that never passes the lock on, and says who has it (squad/runner/heavy.sh) | 10 min stalled with the PC idle, four jobs waiting | free at once after the job (its test); a day's total to be measured 24 Dec |
