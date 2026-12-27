"""Pictures of a phone walk on a PC without a GitHub sign-in (27 Dec): the walk's line gets --pictures <names>, the run says them as notes, small.
   at GitHub:  walk-pics.py make <folder> <step 0 to 3>   (the names from the walk's line, WALK)
   here:       python3 -I squad/shots/walk-pics.py read <run id> <new folder>        A name is the picture's file name, or how it begins."""
import base64, glob, html, io, os, re, sys, urllib.request

PIECE, STEP, STEPS = 3900, 10, 4   # what GitHub shows of one note, of one step, and the steps the walk has for it

def make(folder, step):
    names = re.search(r'--pictures\s+([A-Za-z0-9,._-]+)', os.environ['WALK'])[1]
    from PIL import Image
    files = [f for n in names.split(',') if n for f in sorted(glob.glob(os.path.join(glob.escape(folder), glob.escape(n) + '*.png')))]
    files = list(dict.fromkeys(files))[:8]; notes = []
    room = STEP * STEPS // max(1, len(files)) * PIECE * 3 // 4   # every picture its fair part
    for f in files:
        im = Image.open(f).convert('RGB'); im.thumbnail((900, 900))
        for size, q in ((900, 60), (900, 40), (900, 25), (700, 25), (560, 20), (420, 15)):
            im.thumbnail((size, size)); b = io.BytesIO(); im.save(b, 'WEBP', quality=q, method=6)
            if b.tell() < min(room - 3, 30000): break
        d = base64.b64encode(b.getvalue()).decode(); parts = [d[i:i + PIECE] for i in range(0, len(d), PIECE)]
        notes += [f"::notice title=picture::PICTURE {os.path.basename(f)[:-4]} {i + 1}/{len(parts)} {x}" for i, x in enumerate(parts)]
    print('\n'.join(notes[int(step) * STEP:(int(step) + 1) * STEP]) or 'nothing more')

def read(run, to):
    base = 'https://github.com/asch-bh08/FLACie/actions/runs/' + str(int(run))
    get = lambda u: urllib.request.urlopen(u, timeout=60).read().decode('utf8', 'replace')
    os.makedirs(to, exist_ok=True); seen = False
    for job in sorted(set(re.findall(r'/job/\d+', get(base)))):
        got = {}
        for name, i, n, data in re.findall(r'PICTURE ([A-Za-z0-9._-]+) (\d+)/(\d+) ([A-Za-z0-9+/=]+)', html.unescape(get(base + job))): got.setdefault((name, int(n)), {})[int(i)] = data
        for (name, n), parts in got.items():
            seen = True
            if len(parts) < n: print(name, 'is not whole:', len(parts), 'of', n); continue
            p = os.path.join(to, f"{job[-5:]}-{name}.webp")
            with open(p, 'wb') as o: o.write(base64.b64decode(''.join(parts[i] for i in range(1, n + 1))))
            print(p, os.path.getsize(p))
    if not seen: print('no pictures in that run')

{'make': make, 'read': read}[sys.argv[1]](*sys.argv[2:4])
