// Made-up album covers that look like real, varied ones (22 Dec, 3z7), for pictures of pages that show or wear their cover: eight kinds of picture, the kind
// and the colours from the id. No one's artwork, nothing fetched. coverPng(id) -> a PNG, kept once made.
import zlib from 'node:zlib';
const N = 400, made = new Map();
const hsl = (h, s, l) => [0, 8, 4].map((n) => { const k = (n + (((h % 360) + 360) % 360) / 30) % 12; return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))); });
const mix = (a, b, t) => { t = Math.max(0, Math.min(1, t)); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
const step = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function hash(id) { let h = 2166136261; for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; return (h ^ (h >>> 13)) >>> 0; }
/** Soft noise, 0 to 1, the same for the same seed. */
function noise(seed) {
  const at = (x, y) => { let n = Math.imul(x * 374761393 + y * 668265263 + seed, 1274126177); n = Math.imul(n ^ (n >>> 13), 1103515245); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
  const one = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = step(0, 1, x - i), v = step(0, 1, y - j); return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
  return (x, y) => one(x, y) * .55 + one(x * 2.1, y * 2.1) * .28 + one(x * 4.3, y * 4.3) * .17;
}
/** The picture as a function: x, y from 0 to 1 -> a colour. */
function scene(h) {
  const hue = h % 360, f = noise(h & 0xffff), r = (k) => ((h >>> k) & 255) / 255, a = hue, b = hue + 35 + r(8) * 60, c = hue + 150 + r(16) * 60;
  return [
    // hills at dusk, a low sun
    (x, y) => { const sun = Math.hypot(x - .3 - r(8) * .4, y - .46), sky = mix(hsl(a, .55, .2), hsl(b, .85, .62), y * 1.6); let p = mix(hsl(b, .95, .82), sky, step(.1, .12, sun) * .5 + step(.12, .5, sun) * .5);
      for (let k = 0; k < 4; k++) if (y > .5 + k * .11 + (f(x * (2 + k) + k * 9, k) - .5) * .26) p = hsl(a + k * 6, .45, .26 - k * .055); return p; },
    // a face in profile against a studio wall
    (x, y) => { const wall = mix(hsl(b, .5, .66), hsl(b, .55, .3), Math.hypot(x - .72, y - .3) * 1.1), head = Math.hypot((x - .44) / .17, (y - .38) / .23), neck = Math.abs(x - .42) < .075 && y > .5 && y < .75, body = Math.hypot((x - .42) / .4, (y - 1.02) / .34), hair = Math.hypot((x - .4) / .2, (y - .32) / .22);
      const skin = mix(hsl(24, .45, .68), hsl(16, .5, .26), step(.36, .58, .8 - x + f(x * 5, y * 5) * .1)); let p = wall; if (hair < 1) p = hsl(20, .3, .1 + f(x * 26, y * 4) * .1); if (neck) p = mix(skin, [20, 10, 10], .3); if (head < 1 && !(x < .37 + f(y * 7, 2) * .06 && y < .45)) p = skin; if (body < 1) p = mix(hsl(c, .6, .42), hsl(c, .6, .14), body * .8 + f(x * 8, y * 8) * .3); return p; },
    // marbled ink
    (x, y) => { const v = f(x * 3 + f(x * 4, y * 4) * 3, y * 3 + f(y * 4 + 7, x * 4) * 3), t = .5 + .5 * Math.sin(v * 22); return mix(mix(hsl(a, .75, .16), hsl(b, .8, .5), t), hsl(c, .7, .8), step(.62, .8, v)); },
    // a city at night in the wet
    (x, y) => { const m = y > .62 ? 1.24 - y : y, col = Math.floor(x * 11), top = .2 + f(col * 3.7, 1) * .5; let p = mix(hsl(a, .6, .09), hsl(b, .7, .38), m * 1.3); if (m > top) { p = hsl(a, .4, .08); const wx = (x * 11 * 4) % 1, wy = (m * 34) % 1; if (wx > .3 && wx < .8 && wy > .3 && wy < .8 && f(Math.floor(x * 44) * 1.7, Math.floor(m * 34) * 1.3) > .52) p = hsl(f(col, Math.floor(m * 34)) > .5 ? 42 : c, .9, .62); } return y > .62 ? mix(p, hsl(b, .5, .2), .35 + f(x * 30, y * 5) * .3) : p; },
    // cut paper
    (x, y) => { let p = hsl(45, .4, .88); for (let k = 0; k < 6; k++) { const cx = f(k * 5.1, 3) * 1.3 - .15, cy = f(k * 3.3, 8) * 1.3 - .15, d = Math.hypot(x - cx, (y - cy) * (1 + (k % 3) * .4)) + (f(x * 3 + k * 5, y * 3) - .5) * .16; if (d < .27) p = hsl([a, b, c][k % 3] + k * 5, .72, .36 + (k % 3) * .13); else if (d < .285) p = mix(p, [0, 0, 0], .18); } return p; },
    // the sea from above
    (x, y) => { const shore = x * .7 + y * .5 + (f(x * 4, y * 4) - .5) * .5, foam = Math.abs(((shore * 9) % 1) - .5) < .06 + f(x * 14, y * 14) * .08; const p = shore > .72 ? mix(hsl(38, .5, .74), hsl(32, .45, .56), f(x * 30, y * 30)) : mix(hsl(a, .8, .16), hsl(178, .6, .5), shore * 1.35); return foam && shore < .78 && shore > .3 ? mix(p, [245, 250, 250], .75) : p; },
    // a black and white crowd with one colour over it
    (x, y) => { let v = .75 - y * .55 + (f(x * 7, y * 7) - .5) * .4; for (let k = 0; k < 3; k++) { const n = 6 + k * 3, i = Math.floor(x * n + k * .4), cx = (i + .5 - k * .4) / n, cy = .84 - k * .14 + f(i * 2.3, k) * .09; if (Math.hypot(x - cx, (y - cy) * .85) < .05 - k * .009 || (Math.abs(x - cx) < .06 - k * .01 && y > cy + .05)) v = .07 + k * .08 + f(x * 40, y * 40) * .06; } const g = [v * 255, v * 250, v * 240]; return Math.abs(x + y * .35 - .75) < .16 ? g.map((q, i) => q * hsl(a, .95, .55)[i] / 190) : g; },
    // flowers, close and out of focus
    (x, y) => { let p = mix(hsl(130, .35, .12), hsl(100, .4, .26), f(x * 4, y * 4)); for (let k = 0; k < 9; k++) { const cx = f(k * 7.7, 5) * 1.4 - .2, cy = f(k * 4.9, 11) * 1.4 - .2, w = .1 + f(k, k) * .16, an = Math.atan2(y - cy, x - cx), d = Math.hypot(x - cx, y - cy) / (w * (1 + .28 * Math.cos(an * 5 + k))); if (d < 1.1) p = mix(mix(hsl(48, .9, .6), hsl(k % 2 ? a : c, .75, .62 - d * .22), step(.18, .3, d)), p, step(.92, 1.1, d)); } return p; },
  ][(h >>> 9) % 8];
}
const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xEDB88320 : 0); return c >>> 0; });
const crc = (b) => { let c = ~0 >>> 0; for (const v of b) c = (table[(c ^ v) & 255] ^ (c >>> 8)) >>> 0; return ~c >>> 0; };
const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; };
export function coverPng(id) {
  if (made.has(id)) return made.get(id);
  const h = hash(id), at = scene(h), grain = noise(h >>> 7 & 0xffff), raw = Buffer.alloc(N * (1 + N * 3));
  // (a little grain and darker corners, as a photograph has)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N, v = y / N, p = at(u, v), k = 1 - Math.max(0, Math.hypot(u - .5, v - .5) - .42) * .7, g = (grain(x * .9, y * .9) - .5) * 14; for (let i = 0; i < 3; i++) raw[y * (1 + N * 3) + 1 + x * 3 + i] = Math.max(0, Math.min(255, Math.round(p[i] * k + g))); }
  const head = Buffer.alloc(13); head.writeUInt32BE(N, 0); head.writeUInt32BE(N, 4); head[8] = 8; head[9] = 2;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
  made.set(id, png); return png;
}
