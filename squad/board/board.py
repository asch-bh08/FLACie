# Turns docs/QUEUE-OPEN.md into docs/BOARD.md: every open ask with a plain name, grouped and in working order, numbered 1..N
# (owner, 21 Dec, 3s9: "…"). The id stays in brackets so nothing is lost.
#   python C:/FLACie-handoff/board.py      (log-ask.py and close-ask.py run it too)
# This copy (squad/board/board.py) also honours docs/board-edits.json, the names and order set on the Hub page. Install: copy it to C:/FLACie-handoff/board.py
import re, json
Q = open(r"C:\FLACie\docs\QUEUE-OPEN.md", encoding="utf-8").read().split("\n")
import importlib.util, os
spec = importlib.util.spec_from_file_location("bg", os.path.join(os.path.dirname(os.path.abspath(__file__)), "board-groups.py")); bg = importlib.util.module_from_spec(spec); spec.loader.exec_module(bg)
try: E = json.load(open(r"C:\FLACie\docs\board-edits.json", encoding="utf-8"))
except FileNotFoundError: E = {}
item = re.compile(r"^- \[([ ~?])\] \*\*([0-9a-z]+)\*\*.*?\(([^)]*)\): (.*)$")
rows = {h: [] for h in bg.G.values()}; NEW = "0. New, not sorted yet"; rows = {NEW: [], **rows}
for l in Q:
    m = item.match(l)
    if not m: continue
    mark, qid, when, rest = m.groups()
    when = when.replace("owner, ", "")
    if qid in bg.A: g, name = bg.A[qid]; g = bg.G[g]
    else:
        so = rest.split("So:", 1)[-1].replace("So: ", "").strip(); name = re.split(r"(?<=[a-z0-9)])[.;] ", so)[0]; g = NEW
    name = E.get("names", {}).get(qid) or name
    rows[g].append((qid, when, name, mark))
out = ["# FLACie: what's left, in plain words", "", "Made from docs/QUEUE-OPEN.md by board.py (don't edit by hand). Numbers are the working order; [id] is the queue's own id, when the owner said it.", ""]
n = 0
for g, lst in rows.items():
    if not lst: continue
    order = E.get("order", {}).get(re.sub(r"^\d+\. ", "", g), [])   # asks newer than the saved order stay first, as before
    rank = getattr(bg, "RANK", [])   # 22 Dec: the working order in board-groups.py
    lst.sort(key=lambda r: rank.index(r[0]) if r[0] in rank else 999)
    lst.sort(key=lambda r: order.index(r[0]) if r[0] in order else -1)
    out += [f"## {g} ({len(lst)})", ""]
    for qid, when, name, mark in lst:
        n += 1
        out.append(f"{n}. {name[0].upper() + name[1:]}{' (started)' if mark == '~' else ''}  [{qid}, {when}]")
    out.append("")
open(r"C:\FLACie\docs\BOARD.md", "w", encoding="utf-8", newline="\n").write("\n".join(out))
print(f"BOARD {n} open")
