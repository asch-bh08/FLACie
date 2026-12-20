# Reads colours out of an emulator screenshot for sweep-android.mjs (the sweep's phone checks, docs/audit-sweep-list-2026-12-19.md).
# python -I sweep-pixels.py <what> <png> [numbers...]  ->  one line of JSON
#   at <png> x y ...            the colour at each point
#   column <png> x y0 y1 step    the colour down one column, every step pixels
#   diff <png> <png2> y0 y1      how many pixels changed between two shots in each third of the width, rows y0..y1
#   runs <png> x0 x1 y0 y1       per row: the longest run of strong colour (a seek line), and the row's main colour
import sys, json
from PIL import Image

what, png = sys.argv[1], sys.argv[2]
im = Image.open(png).convert('RGB')
W, H = im.size
n = [int(float(v)) for v in sys.argv[3:] if v.lstrip('-').replace('.', '').isdigit()]
px = lambda x, y: im.getpixel((max(0, min(W - 1, x)), max(0, min(H - 1, y))))

if what == 'at':
    print(json.dumps([px(n[i], n[i + 1]) for i in range(0, len(n), 2)]))
elif what == 'column':
    x, y0, y1, step = n
    print(json.dumps([[y, px(x, y)] for y in range(y0, y1, step)]))
elif what == 'diff':
    im2 = Image.open(sys.argv[3]).convert('RGB')
    y0, y1 = int(sys.argv[4]), int(sys.argv[5])
    thirds = [0, 0, 0]
    for y in range(y0, y1, 2):
        for x in range(0, W, 2):
            a, b = im.getpixel((x, y)), im2.getpixel((x, y))
            if sum(abs(a[i] - b[i]) for i in range(3)) > 30:
                thirds[min(2, x * 3 // W)] += 1
    print(json.dumps({'thirds': thirds, 'size': [W, H]}))
elif what == 'runs':
    x0, x1, y0, y1 = n
    out = []
    for y in range(y0, y1):
        best = cur = 0
        for x in range(x0, x1):
            r, g, b = px(x, y)
            strong = max(r, g, b) - min(r, g, b) > 60 or max(r, g, b) > 200
            cur = cur + 1 if strong else 0
            best = max(best, cur)
        out.append([y, best, px((x0 + x1) // 2, y)])
    print(json.dumps(out))
elif what == 'blob':
    # where the pixels near one colour are, inside a box: their middle and how many
    x0, y0, x1, y1, r, g, b = n[:7]
    xs, ys = [], []
    for y in range(max(0, y0), min(H, y1), 2):
        for x in range(max(0, x0), min(W, x1), 2):
            c = im.getpixel((x, y))
            if abs(c[0] - r) + abs(c[1] - g) + abs(c[2] - b) < 70:
                xs.append(x); ys.append(y)
    print(json.dumps({'n': len(xs), 'x': round(sum(xs) / len(xs)) if xs else None, 'y': round(sum(ys) / len(ys)) if ys else None,
                      'left': min(xs) if xs else None, 'right': max(xs) if xs else None}))
