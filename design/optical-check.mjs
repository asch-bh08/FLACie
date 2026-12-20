// Does each icon LOOK centred? (owner, 20 Dec, 3j2: "…")
// Draws every icon of the one icon set (IconSet.g.cs, the same drawings on web and phone) big, then finds where
// its ink sits: the middle of its outline box (the maths centre) and its centre of weight (where the eye puts it).
// A play triangle whose box is centred looks too far left, because most of its ink is on the left; the eye wants
// the centre of weight in the middle. One line per icon whose weight sits more than LIMIT (of 24) off the middle.
//   node design/optical-check.mjs [--all]      (--all prints every icon; exits 1 when a pointing icon looks off)
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../ipodsync/tests/web-smoke/package.json', import.meta.url));
const { chromium } = require('@playwright/test');

const LIMIT = 0.5;
// the icons whose shape points somewhere: these must look centred (a house or a download arrow is meant to sit low, so the rest are only listed with --all)
const POINTERS = ['play', 'pause', 'next', 'prev', 'back', 'chevron-down', 'chevron-up', 'chevron-left', 'chevron-right'];
const src = readFileSync(new URL('../ipodsync/src/IpodSync.Shared/Components/IconSet.g.cs', import.meta.url), 'utf8');
const icons = Object.fromEntries([...src.matchAll(/\["([\w-]+)"\] = "((?:[^"\\]|\\.)*)"/g)].map(m => [m[1], m[2].replace(/\\"/g, '"')]));
const solid = [...src.match(/Solid = new HashSet<string> \{([^}]*)\}/)[1].matchAll(/"([\w-]+)"/g)].map(m => m[1]);

const browser = await chromium.launch();
const page = await browser.newPage();
const rows = await page.evaluate(async ({ icons, solid }) => {
  const N = 480, out = [];
  for (const [name, body] of Object.entries(icons)) {
    const filled = solid.includes(name);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${N}" height="${N}" viewBox="0 0 24 24" fill="${filled ? '#000' : 'none'}" stroke="${filled ? 'none' : '#000'}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
    const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode();
    const c = new OffscreenCanvas(N, N), g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, N, N).data;
    let sum = 0, sx = 0, sy = 0, x0 = N, x1 = 0, y0 = N, y1 = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const a = px[(y * N + x) * 4 + 3] / 255; if (a < .02) continue;
      sum += a; sx += a * x; sy += a * y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (!sum) continue;
    const k = 24 / N;
    out.push({ name, boxX: ((x0 + x1) / 2) * k, boxY: ((y0 + y1) / 2) * k, weightX: (sx / sum) * k, weightY: (sy / sum) * k });
  }
  return out;
}, { icons, solid });
await browser.close();

const all = process.argv.includes('--all');
let off = 0;
for (const r of rows) {
  const dx = r.weightX - 12, dy = r.weightY - 12, bad = POINTERS.includes(r.name) && (Math.abs(dx) > LIMIT || Math.abs(dy) > LIMIT);
  if (bad) off++;
  if (bad || all) console.log(`${bad ? 'off ' : 'ok  '} ${r.name.padEnd(16)} weight ${dx >= 0 ? '+' : ''}${dx.toFixed(2)}, ${dy >= 0 ? '+' : ''}${dy.toFixed(2)}   box ${(r.boxX - 12).toFixed(2)}, ${(r.boxY - 12).toFixed(2)}   (of 24; + = right / down)`);
}
console.log(`optical: ${POINTERS.length} pointing icons checked of ${rows.length}, ${off} look off-centre by more than ${LIMIT}/24`);
process.exitCode = off ? 1 : 0;
