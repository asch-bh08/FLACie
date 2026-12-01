// FLACie dial logo set (owner, 1 Dec: "keep the logo just an F, add some spice, a dial around the edges; same font and style as the previous
// logos; square, all pixel sizes and backgrounds"). The previous icon's style: a neon F in a cyan -> blue -> purple gradient with a glow.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire('C:/FLACie/ipodsync/tests/web-smoke/package.json');
const { chromium } = require('playwright');

const OUT = 'C:/FLACie/docs/logo-options/dial';
const BG = {
  navy: '<radialGradient id="tile" cx=".5" cy=".42" r=".8"><stop offset="0" stop-color="#16213a"/><stop offset="1" stop-color="#05070d"/></radialGradient>',
  black: '<radialGradient id="tile" cx=".5" cy=".45" r=".8"><stop offset="0" stop-color="#101014"/><stop offset="1" stop-color="#000"/></radialGradient>',
  white: '<radialGradient id="tile" cx=".5" cy=".45" r=".8"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e9edf5"/></radialGradient>',
  clear: '',
};
function svg(shape, bg) {
  const ticks = [];
  for (let i = 0; i < 60; i++) {
    const a = (i * 6 * Math.PI) / 180, long = i % 5 === 0, r1 = long ? 40 : 42.5, r2 = 46;
    const x1 = 54 + r1 * Math.sin(a), y1 = 54 - r1 * Math.cos(a), x2 = 54 + r2 * Math.sin(a), y2 = 54 - r2 * Math.cos(a);
    // the dial lights up round to "now": the first 40 ticks in the gradient, the rest dim (a song part way through)
    const lit = i <= 40;
    ticks.push(`<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${lit ? 'url(#ink)' : bg === 'white' ? '#c9cfdc' : '#2a3350'}" stroke-width="${long ? 2.2 : 1.3}" stroke-linecap="round"/>`);
  }
  const tile = bg === 'clear' ? '' : shape === 'circle' ? '<circle cx="54" cy="54" r="54" fill="url(#tile)"/>' : '<rect width="108" height="108" rx="24" fill="url(#tile)"/>';
  const id = shape + bg;
  return (`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" width="108" height="108">
<defs>${BG[bg]}<linearGradient id="ink" gradientUnits="userSpaceOnUse" x1="18" y1="18" x2="90" y2="90"><stop offset="0" stop-color="#3ef2e0"/><stop offset=".5" stop-color="#3d8bff"/><stop offset="1" stop-color="#a45cff"/></linearGradient>
<filter id="glow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="${bg === 'white' ? 1.2 : 2.2}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
${tile}
<g filter="url(#glow)">${ticks.join('')}
<g fill="none" stroke="url(#ink)" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"><path d="M43 76 V36 Q43 32 47 32 H68"/><path d="M43 54 H63"/></g></g>
</svg>`).replace(/id="(tile|ink|glow)"/g, (m, k) => `id="${k}-${id}"`).replace(/url\(#(tile|ink|glow)\)/g, (m, k) => `url(#${k}-${id})`);
}
const SIZES = [16, 32, 48, 64, 128, 180, 192, 256, 512, 1024];
const browser = await chromium.launch();
const page = await browser.newPage();
const sheet = [];
for (const shape of ['square', 'circle']) for (const bg of Object.keys(BG)) {
  const name = `f-dial-${shape}-${bg}`, s = svg(shape, bg), dir = path.join(OUT, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name + '.svg'), s);
  for (const px of SIZES) {
    await page.setViewportSize({ width: px, height: px });
    await page.setContent(`<html><body style="margin:0;background:transparent">${s.replace('width="108" height="108"', `width="${px}" height="${px}"`)}</body></html>`);
    await page.screenshot({ path: path.join(dir, `${name}-${px}.png`), omitBackground: true, clip: { x: 0, y: 0, width: px, height: px } });
  }
  sheet.push({ name, s });
}
// one sheet to look at: every version at 256 and 48, on a mid grey so the transparent ones show
const cells = sheet.map(({ name, s }) => `<figure style="margin:12px;text-align:center;font:12px sans-serif;color:#ddd">${s.replace('width="108" height="108"', 'width="200" height="200"')}<br>${s.replace('width="108" height="108"', 'width="48" height="48"')}<figcaption>${name}</figcaption></figure>`).join('');
await page.setViewportSize({ width: 1000, height: 640 });
await page.setContent(`<html><body style="margin:0;background:#5a5f6b;display:flex;flex-wrap:wrap;justify-content:center">${cells}</body></html>`);
await page.screenshot({ path: path.join(OUT, 'sheet.png'), fullPage: true });
await browser.close();
console.log('done', sheet.length, 'versions x', SIZES.length, 'sizes');
