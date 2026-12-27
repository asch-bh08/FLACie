"""Pictures of a phone walk on a PC without a GitHub sign-in (27 Dec): the walk's line gets --pictures <names>, the run says them as notes, small.
   at GitHub:  walk-pics.py make <folder> <name,name>
   here:       python3 -I squad/shots/walk-pics.py read <run id> <new folder>        A name is the picture's file name, or how it begins."""
import base64, glob, html, io, os, re, sys, urllib.request

def make(folder, names):
    from PIL import Image
    files = [f for n in names.split(',') if n for f in sorted(glob.glob(os.path.join(glob.escape(folder), glob.escape(n) + '*.png')))]
    for f in list(dict.fromkeys(files))[:8]:
        im = Image.open(f).convert('RGB'); im.thumbnail((900, 900))
        for q in (60, 45, 30, 20):
            b = io.BytesIO(); im.save(b, 'WEBP', quality=q, method=6)
            if b.tell() < 30000: break
        print(f"::notice title=picture::PICTURE {os.path.basename(f)[:-4]} {base64.b64encode(b.getvalue()).decode()}")

def read(run, to):
    base = 'https://github.com/asch-bh08/FLACie/actions/runs/' + str(int(run))
    get = lambda u: urllib.request.urlopen(u, timeout=60).read().decode('utf8', 'replace')
    os.makedirs(to, exist_ok=True); seen = set()
    for job in [''] + sorted(set(re.findall(r'/job/\d+', get(base)))):
        for name, data in re.findall(r'PICTURE ([A-Za-z0-9._-]+) ([A-Za-z0-9+/=]+)', html.unescape(get(base + job))):
            if (name, data) in seen: continue
            seen.add((name, data)); p = os.path.join(to, f"{job[-5:] or 'run'}-{name}.webp".replace('/', ''))
            with open(p, 'wb') as o: o.write(base64.b64decode(data))
            print(p, len(data) * 3 // 4)
    if not seen: print('no pictures in that run')

{'make': make, 'read': read}[sys.argv[1]](*sys.argv[2:4])
