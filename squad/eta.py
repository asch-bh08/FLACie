"""How long a kind of job really took, and what it cost (4r1): counted from this PC's own Claude logs, so an ETA is a number and not a guess. Uses no usage.
   python squad/eta.py [words]      jobs whose description has all these words; without words, one line for each kind. Never put its --list on GitHub.
   python squad/eta.py --list mockup   each job found"""
import glob, json, os, re, sys, time
from datetime import datetime
KINDS = [('website update', r'ship-web'), ('phone beta', r'ship-beta'), ('mockups', r'mock-?up|\bpicks?\b|versions of|drawing'), ('check or review', r'review|audit|verify|hunt|sweep|\bcheck'), ('research', r'research|find out|look up|investigat|explore'), ('fix', r'\bfix|repair|bug'), ('build', r'build|add|make|finish|port|implement|write')]
def when(s): return datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()
def kind(j): return next((k for k, r in KINDS if re.search(r, j, re.I)), 'other')
KEPT = os.path.expanduser('~/.claude/flacie-eta-cache.json')   # what each log held, by its size: a log that did not grow is not read again
MARKS = (b'"Agent"', b'"Task"', b'ship-web.sh', b'ship-beta.ps1', b'<tool-use-id>', b'"totalDurationMs"')
def lines(f):
    with open(f, 'rb') as h:
        for b in h:
            if any(m in b for m in MARKS): yield b.decode('utf-8', 'ignore')
def jobs(limit=80):
    try: kept = json.load(open(KEPT, encoding='utf-8'))
    except (OSError, ValueError): kept = {}
    began = time.time(); left = 0; out = {}
    for f in sorted(glob.glob(os.path.expanduser('~/.claude/projects/*/*.jsonl')), key=os.path.getmtime, reverse=True):
        size = os.path.getsize(f); k = kept.get(f)
        if not k or k[0] != size:
            if time.time() - began > limit: left += 1
            else: k = kept[f] = [size, read(f)]
        for i, j in (k[1] if k else {}).items(): out.setdefault(i, tuple(j))
    json.dump(kept, open(KEPT, 'w', encoding='utf-8'))
    if left: print(f'({left} older logs not read yet: run it again)')
    return [(kind(x[0]), *x) for x in out.values()]
def read(f):
        seen = {}; asked = {}
        for line in lines(f):
            if '"tool_use"' in line and ('"Agent"' in line or '"Task"' in line or 'ship-web.sh' in line or 'ship-beta.ps1' in line):
                try: o = json.loads(line)
                except ValueError: continue
                for c in (o.get('message') or {}).get('content') or []:
                    if not isinstance(c, dict) or c.get('type') != 'tool_use': continue
                    i = c.get('input') or {}; cmd = str(i.get('command', ''))
                    if c['name'] in ('Agent', 'Task'): asked[c['id']] = (i.get('description', '')[:80], o.get('timestamp'), True)
                    elif re.search(r'ship-(web\.sh|beta\.ps1)', cmd) and not re.search(r'(sed|grep|cat|head|tail|Get-Content)\b[^|;&]*ship-|--dry|-Dry', cmd): asked[c['id']] = (re.search(r'ship-(?:web|beta)', cmd)[0], o.get('timestamp'), False)
            if not asked or '<tool-use-id>' not in line and '"totalDurationMs"' not in line: continue
            for m in re.finditer(r'<tool-use-id>(toolu_\w+)</tool-use-id>', line):
                if m[1] not in asked: continue
                name, t0, agent = asked[m[1]]; rest = line[m.end():m.end() + 60000]
                end = re.search(r'"timestamp":"([^"]+)"', line)
                tok = re.search(r'<subagent_tokens>(\d+)', rest); ms = re.search(r'<duration_ms>(\d+)', rest)
                if agent and not ms: continue
                if not agent and not re.search(r'exit code 0', rest): continue
                mins = int(ms[1]) / 6e4 if ms else (when(end[1]) - when(t0)) / 60 if end and t0 else None
                if mins and mins > .3 and m[1] not in seen: seen[m[1]] = (name, mins, int(tok[1]) if tok else 0, (t0 or '')[:10])
            if '"toolUseResult"' in line and '"totalDurationMs"' in line:
                try: o = json.loads(line)
                except ValueError: continue
                r = o.get('toolUseResult'); ids = [c.get('tool_use_id') for c in (o.get('message') or {}).get('content') or [] if isinstance(c, dict)]
                if isinstance(r, dict) and r.get('totalDurationMs') and ids and ids[0] in asked and asked[ids[0]][2]:
                    n = asked[ids[0]][0]; seen.setdefault(ids[0], (n, r['totalDurationMs'] / 6e4, r.get('totalTokens') or 0, o.get('timestamp', '')[:10]))
        return seen
def line(name, l):
    m = sorted(x[2] for x in l); t = [x[3] for x in l if x[3]]; q = lambda a, p: sorted(a)[min(len(a) - 1, int(len(a) * p))]
    print(f'{name:18} {len(l):4} jobs   half within {q(m,.5):4.0f} min, 8 in 10 within {q(m,.8):4.0f} min' + (f'   tokens: middle {q(t,.5)//1000}k, 8 in 10 under {q(t,.8)//1000}k' if t else ''))
if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if x != '--list']; all_ = jobs()
    if a:
        got = [x for x in all_ if all(w.lower() in (x[0] + ' ' + x[1]).lower() for w in a)]
        if '--list' in sys.argv: [print(f'{d}  {m:5.0f} min {t//1000:5}k  {n}') for k, n, m, t, d in sorted(got, key=lambda x: x[4])]
        line(' '.join(a), got) if got else print('no such job in the logs')
    else:
        for k in dict.fromkeys(x[0] for x in all_): line(k, [x for x in all_ if x[0] == k])
