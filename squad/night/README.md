# squad/night: small jobs for a local model, at night

A model on a fast PC writes small files while nobody uses that PC. Every job has a check that marks the answer by itself. Two tries that do not pass and the job is Claude's. Claude reads only what passed.

**Start it** on the PC with the model, in the evening, in a window of the signed-in user (not as a service), in an up-to-date checkout:

    node squad/night/night.mjs run --config <settings.json>

It waits for the night, takes the jobs in turn, and ends when none is left or the night is over. Copy `config.example.json` to a place outside the repo and fill it in. `url` must be on this PC: plain for Ollama, ending in `/v1` for a server that speaks OpenAI's way (`SQUAD_NIGHT_URL` and `SQUAD_NIGHT_MODEL` win over the file). Needs Node 22.13 or newer. The PC must not go to sleep by itself.

- **Nobody uses it:** no key, mouse or gamepad for `quietMinutes`, and processor and graphics card quiet before each try. Looked at every second; when somebody is back the question is cut off, the check is killed and Ollama gives the graphics memory back. That try does not count. When it cannot be told (Linux without `xprintidle`), nothing runs.
- **In the morning:** `night.mjs report`; for each answer that waits `night.mjs read <job>`, then `keep <job>` (writes it into this checkout, not committed) or `drop <job>` (Claude does it). The report says keep or drop for the whole idea after three nights, once every passed answer was read. Its numbers are an estimate; how it counts stands above `worth` in `night.mjs`.
- **A job** is `jobs/<name>.json`: `prompt`, `file` (the one file it may write), `read` (`path` or `path#function`), `check` (exit 0 = passed, 1 = not, 2 = the job itself is wrong) and, for `check-test.mjs`, `tests` (the source) and `breaks` (`[code, broken code]`; each must turn the new test red). Commit it: the work is done on a copy of the last commit. State, tries, seconds, tokens and answers are kept in the state folder, never in the repo. A job that was begun stays as it was: a changed one gets a new name.
- **Safety:** the answer is not trusted. It fills its one file in a throw-away worktree; other paths, links, dot folders and `squad` are refused. Only the job's check runs it: `check-test.mjs` allows no other imports and uses Node's permissions, so the test cannot write, start programs or read outside that copy. Nothing is committed or pushed.

Tests, with a pretend model: `node --test squad/night/test/night.test.mjs`. **Not done yet:** a night with a real model, and a run on Windows (`idle.ps1` has only been read, not run).
