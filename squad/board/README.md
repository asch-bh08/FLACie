# squad/board: edits to the open list, and who works on what

- `node squad/board/board-read.mjs` prints `{groups:[{name, items:[{id,name,when,started}]}], open, done}`.
- `echo '{"op":"add","text":"..."}' | node squad/board/board-op.mjs` makes one edit; it prints `{ok, op, id, pushed}` or `{ok:false, error}` (exit 1).
  Ops: `add {text}`, `edit {id, text}`, `drop {id}`, `reorder {id, before}` (`before: null` = last in its group). `ok:true, pushed:false` = saved
  on this PC but the push failed; the next edit pushes it.
  - add / drop run the handoff folder's `log-ask.py` / `close-ask.py`. edit / reorder live in `docs/board-edits.json`: the owner's own words never change.
  - **Install once:** copy `squad/board/board.py` over the handoff folder's `board.py` (edit and reorder refuse until then).
  - Every text is committed to a PUBLIC repo.
- `node squad/board/claim.mjs claim a1 3u7 "web css"` before starting, `release a1` when finished, `takeover a2 a1 3u7` for a handover, `list [--json]`.
  Exit 2 = another account has the item or is in the same area (`--same-area-ok` goes ahead anyway). One line per account: a new claim replaces the
  account's old one. Works from any worktree or clone and changes nothing in it.
- Settings: `SQUAD_REPO` (the main checkout, for board-read / board-op), `SQUAD_HANDOFF`, `SQUAD_PYTHON`, `SQUAD_BRANCH`, `SQUAD_WORKTREE` (claim).
- Tests: `node --test "squad/board/test/*.test.mjs"` (about a minute, on throwaway repos).
- `task.mjs`: the checklist of a task (docs/tasks/<id>.json), each part on web and phone with its proof. `done.mjs` refuses until all are ticked.
