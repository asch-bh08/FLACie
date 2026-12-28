// Every page of the last release beside today's: which pages look different, and where (4u2). fit.mjs --look-shots takes the pictures, this compares them.
//   node ipodsync/tools/fit/look-diff.mjs --old <shots of the last release> --old2 <the same, a second walk> --new <today's shots> --out <dir> [--asked look-asked.json] [--side phone]
// The release is walked twice: what differs between those two moves by itself (a clock, a chart) and is left out. The window is looked at in squares of
// 12 px, so a small mark that turned white counts as much as a whole page. A page named in look-asked.json changed because it was asked for: shown, not red.
// Out: changed/<picture>.png (last release | today, the changed squares framed), index.html with all of them. Exit 1 = a difference nobody asked for.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const TILE = 12, SHARE = 0.12, NEAR = 1;
/** Squares that differ in today's picture and stand still between the two walks of the release (their neighbours count as moving too). */
export function changedTiles(today, still, cols) {
  const moves = new Set(); for (const t of still) for (let y = -NEAR; y <= NEAR; y++) for (let x = -NEAR; x <= NEAR; x++) { const c = t % cols + x; if (c >= 0 && c < cols) moves.add(t + y * cols + x); }
  return today.filter((t) => !moves.has(t));
}
/** "home-1-bar-390x844.png" -> page, state, size */
export const named = (f) => { const m = /^(.+)-(\d-[a-z]+(?:-again)?)-([^-]*-?\d+x\d+[^.]*)\.png$/.exec(f); return m ? { page: m[1], state: m[2], size: m[3] } : null; };
/** One line per page: how many of its pictures changed, and whether that was asked for. asked: { page: "4m1" }, '*' = every page. */
export function summary(rows, asked = {}) {
  const by = new Map(); for (const r of rows) { const k = by.get(r.page) ?? by.set(r.page, { page: r.page, pictures: [], most: 0 }).get(r.page); k.pictures.push(`${r.state}@${r.size}`); k.most = Math.max(k.most, r.tiles); }
  return [...by.values()].map((p) => ({ ...p, asked: asked[p.page] ?? asked['*'] ?? '' })).sort((a, b) => !!a.asked - !!b.asked || b.most - a.most);
}

/** Runs in the page: two pictures -> the squares that differ. */
async function compare([a, b, TILE, SHARE]) {
  const load = async (u) => { const i = new Image(); i.src = u; await i.decode(); return i; };
  const [x, y] = await Promise.all([load(a), load(b)]); if (x.width !== y.width || x.height !== y.height) return { cols: 1, tiles: [0], sized: true };
  const px = (i) => { const c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; };
  const p = px(x), q = px(y), w = x.width, cols = Math.ceil(w / TILE), n = new Uint16Array(cols * Math.ceil(x.height / TILE));
  for (let i = 0, k = 0; i < p.length; i += 4, k++) if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 48) n[Math.floor(Math.floor(k / w) / TILE) * cols + Math.floor(k % w / TILE)]++;
  const tiles = []; n.forEach((v, t) => { if (v >= TILE * TILE * SHARE) tiles.push(t); }); return { cols, tiles };
}
/** Runs in the page: both pictures side by side, the changed squares framed on today's. */
async function beside([a, b, tiles, cols, TILE]) {
  const load = async (u) => { const i = new Image(); i.src = u; await i.decode(); return i; };
  const [x, y] = await Promise.all([load(a), load(b)]), c = document.createElement('canvas'); c.width = x.width + y.width + 16; c.height = Math.max(x.height, y.height);
  const g = c.getContext('2d'); g.fillStyle = '#888'; g.fillRect(0, 0, c.width, c.height); g.drawImage(x, 0, 0); g.drawImage(y, x.width + 16, 0); g.strokeStyle = '#ff2bd6'; g.lineWidth = 1.5;
  const set = new Set(tiles);
  for (const t of tiles) { const l = x.width + 16 + t % cols * TILE, o = Math.floor(t / cols) * TILE, line = (...p) => { g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[2], p[3]); g.stroke(); };
    if (!set.has(t - cols)) line(l, o, l + TILE, o); if (!set.has(t + cols)) line(l, o + TILE, l + TILE, o + TILE); if (!set.has(t - 1)) line(l, o, l, o + TILE); if (!set.has(t + 1)) line(l + TILE, o, l + TILE, o + TILE); }
  return c.toDataURL('image/png').split(',')[1];
}

async function main() {
  const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; }, here = path.dirname(fileURLToPath(import.meta.url));
  const [old, old2, now, out] = [arg('old'), arg('old2'), arg('new'), arg('out', 'look')], askedFile = arg('asked', path.join(here, 'look-asked.json'));
  const asked = fs.existsSync(askedFile) ? JSON.parse(fs.readFileSync(askedFile, 'utf8'))[arg('side') === 'phone' ? 'phone' : 'pages'] ?? {} : {};
  const { chromium } = createRequire(path.resolve(here, '../../tests/web-smoke/package.json'))('@playwright/test');
  fs.mkdirSync(path.join(out, 'changed'), { recursive: true });
  const was = new Set(fs.readdirSync(old).filter(named)), is = fs.readdirSync(now).filter(named), both = is.filter((f) => was.has(f));
  const gone = [...was].filter((f) => !is.includes(f)), fresh = is.filter((f) => !was.has(f));
  const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] }), blank = path.join(out, 'blank.html'); fs.writeFileSync(blank, '<!doctype html>');
  const rows = [], jobs = [...both];
  const url = (d, f) => pathToFileURL(path.join(path.resolve(d), f)).href;
  await Promise.all(Array.from({ length: 4 }, async () => {
    const page = await browser.newPage(); await page.goto(pathToFileURL(path.resolve(blank)).href);
    for (let f; (f = jobs.shift());) {
      const a = await page.evaluate(compare, [url(old, f), url(now, f), TILE, SHARE]); if (!a.tiles.length) continue;
      const noise = old2 && fs.existsSync(path.join(old2, f)) ? await page.evaluate(compare, [url(old, f), url(old2, f), TILE, SHARE]) : { tiles: [] };
      const tiles = noise.sized ? [] : a.sized ? a.tiles : changedTiles(a.tiles, noise.tiles, a.cols); if (!tiles.length) continue;
      rows.push({ ...named(f), file: f, tiles: tiles.length }); fs.writeFileSync(path.join(out, 'changed', f), Buffer.from(await page.evaluate(beside, [url(old, f), url(now, f), tiles, a.cols, TILE]), 'base64'));
    }
  }));
  await browser.close(); fs.rmSync(blank);
  const pages = summary(rows, asked), red = pages.filter((p) => !p.asked);
  rows.sort((a, b) => a.page.localeCompare(b.page) || b.tiles - a.tiles);
  fs.writeFileSync(path.join(out, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Last release beside today</title><style>body{font:15px system-ui;margin:24px;background:#eee}img{max-width:100%;display:block;margin:6px 0 28px}</style><h1>Last release (left) beside today (right)</h1>${rows.map((r) => `<h2>${r.page}${asked[r.page] ? `: asked for (${asked[r.page]})` : ''}</h2><p>${r.state}, ${r.size}</p><img loading="lazy" src="changed/${r.file}">`).join('')}`);
  for (const p of pages) console.log(`look: ${p.asked ? `asked for (${p.asked})` : 'NOBODY ASKED'}: ${p.page}: ${p.pictures.length} pictures, at most ${p.most} squares: ${p.pictures.slice(0, 4).join(', ')}${p.pictures.length > 4 ? ' ...' : ''}`);
  if (gone.length) console.log(`look: ${gone.length} pictures only the last release has: ${gone.slice(0, 5).join(', ')}`);
  if (fresh.length) console.log(`look: ${fresh.length} pictures only today has: ${fresh.slice(0, 5).join(', ')}`);
  console.log(`look: ${both.length} pictures compared, ${pages.length} pages look different, ${red.length} of them asked for by nobody`);
  if (!both.length) { console.log('FAILED: no picture to compare'); process.exit(2); }
  process.exit(red.length ? 1 : 0);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
