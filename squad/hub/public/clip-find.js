// Screenshot tool (4t8): which part of the picture is meant by a click. Only the picture is known, so the part is found by its edges: a button, a card or a cover is one patch of
// colour with an edge round it, a label or an icon is a cluster of edges close together. Gives every part round the spot, small to large, and the one most likely meant.
const area = (b) => b.w * b.h, has = (b, x, y, m = 0) => x >= b.x - m && y >= b.y - m && x <= b.x + b.w + m && y <= b.y + b.h + m, holds = (a, b, m = 1) => has(a, b.x, b.y, m) && has(a, b.x + b.w, b.y + b.h, m);
const same = (a, b) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return w > 0 && h > 0 && w * h / (area(a) + area(b) - w * h) > .88; };

export function finder({ data, width: W, height: H }) {
  // one step of the design in pixels of this picture: a phone is 390 wide, a page on a computer about 1440
  const u = Math.max(.75, Math.min(3.5, W < H ? W / 390 : W / 1440)), far = (i, j) => Math.max(Math.abs(data[i] - data[j]), Math.abs(data[i + 1] - data[j + 1]), Math.abs(data[i + 2] - data[j + 2]));
  const edge = new Uint8Array(W * H); for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) if ((x + 1 < W && far(p * 4, p * 4 + 4) > 20) || (y + 1 < H && far(p * 4, (p + W) * 4) > 20)) edge[p] = 1;
  const grids = new Map();
  /** Edges closer than about `gap` belong together: squares of that size with an edge in them, and what they touch. */
  function cluster(gap, x, y) {
    const c = Math.max(2, Math.round(gap)), gw = Math.ceil(W / c), gh = Math.ceil(H / c);
    if (!grids.has(c)) { const g = new Uint8Array(gw * gh); for (let yy = 0, p = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++, p++) if (edge[p]) g[Math.floor(yy / c) * gw + Math.floor(xx / c)] = 1; grids.set(c, g); }
    const g = grids.get(c), cx = Math.floor(x / c), cy = Math.floor(y / c), reach = Math.ceil(8 * u / c); let from = -1, near = Infinity;
    for (let j = Math.max(0, cy - reach); j <= Math.min(gh - 1, cy + reach); j++) for (let i = Math.max(0, cx - reach); i <= Math.min(gw - 1, cx + reach); i++) { const d = (i - cx) ** 2 + (j - cy) ** 2; if (g[j * gw + i] && d < near) { near = d; from = j * gw + i; } }
    if (from < 0) return null;
    const seen = new Uint8Array(gw * gh), todo = [from]; seen[from] = 1; let x0 = W, y0 = H, x1 = 0, y1 = 0;
    while (todo.length) {
      const k = todo.pop(), i = k % gw, j = (k - i) / gw;
      for (let yy = j * c; yy < Math.min(H, (j + 1) * c); yy++) for (let xx = i * c; xx < Math.min(W, (i + 1) * c); xx++) if (edge[yy * W + xx]) { x0 = Math.min(x0, xx); x1 = Math.max(x1, xx); y0 = Math.min(y0, yy); y1 = Math.max(y1, yy); }
      for (let b = Math.max(0, j - 1); b <= Math.min(gh - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(gw - 1, i + 1); a++) { const n = b * gw + a; if (g[n] && !seen[n]) { seen[n] = 1; todo.push(n); } }
    }
    return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }
  // every pixel is looked at once at most: which patch it is in, and what that patch came to (null: too large or ragged)
  const inPatch = new Int32Array(W * H), patches = [null], todo = new Int32Array(W * H);
  /** The patch of one colour (a soft change of shade is one colour) that this pixel is in. */
  function patch(x, y) {
    x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H) return null;
    const s = y * W + x; if (inPatch[s]) return patches[inPatch[s]];
    const id = patches.push(null) - 1; let n = 0, top = 0, x0 = x, x1 = x, y0 = y, y1 = y; todo[top++] = s; inPatch[s] = id;
    while (n < top) {
      if ((x1 - x0) * (y1 - y0) >= W * H * .7) return null;
      const p = todo[n++], px = p % W, py = (p - px) / W; if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
      for (const q of [px > 0 ? p - 1 : -1, px + 1 < W ? p + 1 : -1, py > 0 ? p - W : -1, py + 1 < H ? p + W : -1]) if (q >= 0 && inPatch[q] !== id && far(p * 4, q * 4) <= 7) { if (inPatch[q]) return null; inPatch[q] = id; todo[top++] = q; }   // (meets one that was given up as too large)
    }
    const b = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }; return n / area(b) >= .3 && framed(b, id) ? (patches[id] = b) : null;   // (a thin or ragged patch is what is left between things)
  }
  /** Its four sides are its own: the ground between things has them cut into by what lies on it. */
  function framed(b, id) {
    const big = Math.min(b.w, b.h) > 90 * u, from = big ? .12 : .38, i = Math.min(2, Math.floor(Math.min(b.w, b.h) / 8));
    const own = (len, at) => { let n = 0, all = 0; for (let k = Math.floor(len * from); k <= len * (1 - from); k++) { all++; if (inPatch[at(k)] === id) n++; } return n >= all * .85; };
    return own(b.w, (k) => (b.y + i) * W + b.x + k) && own(b.w, (k) => (b.y + b.h - 1 - i) * W + b.x + k) && own(b.h, (k) => (b.y + k) * W + b.x + i) && own(b.h, (k) => (b.y + k) * W + b.x + b.w - 1 - i);
  }
  const round = (b) => { const m = 3 * u, cx = b.x + b.w / 2, cy = b.y + b.h / 2; return [[b.x - m, cy], [b.x + b.w + m, cy], [cx, b.y - m], [cx, b.y + b.h + m]].map(([x, y]) => patch(x, y)).filter((p) => p && holds(p, b)); };

  /** The nearest edge no further than this away. */
  function nearest(x, y, reach) {
    let to = null, best = reach * reach; const r = Math.ceil(reach), px = Math.round(x), py = Math.round(y);
    for (let b = Math.max(0, py - r); b <= Math.min(H - 1, py + r); b++) for (let a = Math.max(0, px - r); a <= Math.min(W - 1, px + r); a++) if (edge[b * W + a]) { const d = (a - px) ** 2 + (b - py) ** 2; if (d <= best) { best = d; to = [a, b]; } }
    return to;
  }

  /** { parts: small to large, at: the likely one }. Always at least one part. */
  return function find(x, y) {
    x = Math.max(0, Math.min(W - 1, x)); y = Math.max(0, Math.min(H - 1, y));
    // a press beside things means the nearest of them, not the empty ground between
    const under = patch(x, y); if (!nearest(x, y, 9 * u) && !(under && Math.min(under.w, under.h) <= 64 * u)) [x, y] = nearest(x, y, (under ? 28 : 60) * u) ?? [x, y];
    const [tight, word, line, block] = [3, 6, 12, 22].map((g) => cluster(g * u, x, y)), shapes = [];
    const own = patch(x, y); if (own && Math.min(own.w, own.h) >= 18 * u) shapes.push(own);
    for (const c of [tight, word]) if (c) shapes.push(...round(c));
    for (const s of [...shapes]) shapes.push(...round(s));
    const parts = []; for (const b of [...shapes, tight, word, line, block]) if (b && has(b, x, y, 8 * u) && Math.max(b.w, b.h) >= 8 * u && area(b) < W * H * .7 && !parts.some((p) => same(p, b))) parts.push(b);
    if (!parts.length) parts.push({ x: Math.max(0, x - 60 * u), y: Math.max(0, y - 40 * u), w: 120 * u, h: 80 * u });
    parts.sort((a, b) => area(a) - area(b));
    const small = word ?? tight, picture = tight && Math.min(tight.w, tight.h) >= 44 * u ? tight : null;
    const around = shapes.filter((s) => has(s, x, y) && Math.min(s.w, s.h) >= 18 * u && area(s) < W * H * .35).sort((a, b) => area(a) - area(b));
    // a cover is meant itself; a word or an icon stands for the button it is in, not for the card it lies on; else the label
    const want = around.find((s) => picture ? area(s) <= area(picture) * 1.15 || holds(picture, s) : !small || holds(small, s) || (area(s) <= area(small) * 16 && s.h <= Math.max(small.h * 5, 64 * u))) ?? picture ?? small ?? around[0] ?? parts[0];
    const at = parts.findIndex((p) => same(p, want)); return { parts, at: Math.max(0, at) };
  };
}
/** The part with some air round it, inside the picture. */
export function roomy(b, W, H, air = Math.max(6, Math.min(b.w, b.h) * .18)) { const x = Math.max(0, Math.floor(b.x - air)), y = Math.max(0, Math.floor(b.y - air)); return { x, y, w: Math.min(W, Math.ceil(b.x + b.w + air)) - x, h: Math.min(H, Math.ceil(b.y + b.h + air)) - y }; }
