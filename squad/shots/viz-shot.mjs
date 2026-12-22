// Pictures of the web's visualisers with a made-up beat (the mock library's songs are silent), from a build already made. Never a real server.
//   node squad/shots/viz-shot.mjs --pub <published web app> --out <folder> [--size phone|desktop] [--only wall,breathe,hills] [--ms]
// --ms also prints how long each one's drawing takes (the middle and the slowest twentieth), so a slow one shows before a person feels it.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', '..', 'ipodsync/tests/web-smoke');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const pub = path.resolve(arg('pub', path.join(web, '.pub-smoke'))), out = path.resolve(arg('out', '.')), size = arg('size', 'phone'), only = arg('only', 'wall').split(','), ms = process.argv.includes('--ms');
const { chromium } = createRequire(path.join(fs.existsSync(path.join(web, 'node_modules')) ? web : 'C:/FLACie/ipodsync/tests/web-smoke', 'package.json'))('@playwright/test');
const port = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const up = async (u) => { for (let i = 0; i < 200; i++) { try { if ((await fetch(u)).ok) return; } catch { } await new Promise((r) => setTimeout(r, 200)); } throw new Error('did not start: ' + u); };

/** Runs in the page: every analyser hears two beats a second, a tune and a hat, by the clock. window.__quiet = true: a soft passage without beats. */
export const beatSound = () => {
  const now = () => performance.now() / 1000;
  AnalyserNode.prototype.getByteFrequencyData = function (d) {
    const t = now(), q = window.__quiet, kick = q ? 0 : Math.exp(-(t * 2 % 1) * 3.4), hat = q ? 0 : Math.exp(-((t * 4 + .5) % 1) * 5), n = d.length, ny = this.context.sampleRate / 2;
    for (let i = 0; i < n; i++) { const hz = (i + .5) / n * ny, o = Math.log2(hz / 35) / 9; let v = q ? .3 - o * .2 : .5 * (1 - o) + .1; if (hz < 170) v += .42 * kick; v += Math.max(0, Math.sin(o * 38 + t * 1.7)) * (q ? .03 : .26) * Math.max(0, 1 - Math.abs(o - .5) * 2); if (hz > 3000) v += .4 * hat; d[i] = Math.max(0, Math.min(255, v * 255)); }
  };
  const wave = (i, t, side) => .5 * Math.sin(i * .031 + t * 9) * (window.__quiet ? .1 : Math.exp(-(t * 2 % 1) * 2)) + .2 * Math.sin(i * .11 + side);
  AnalyserNode.prototype.getByteTimeDomainData = function (d) { const t = now(); for (let i = 0; i < d.length; i++) d[i] = 128 + 120 * wave(i, t, 0); };
  let side = 0; AnalyserNode.prototype.getFloatTimeDomainData = function (d) { const t = now(); side ^= 1; for (let i = 0; i < d.length; i++) d[i] = wave(i, t, side); };
};

if (path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const kids = [], data = fs.mkdtempSync(path.join(os.tmpdir(), 'viz-shot-')); process.on('exit', () => kids.forEach((k) => { try { k.kill('SIGKILL'); } catch { } }));
  const M = await port(), W = await port(), shut = await port(), mock = `http://127.0.0.1:${M}`, base = `http://127.0.0.1:${W}`; fs.mkdirSync(out, { recursive: true });
  kids.push(spawn(process.execPath, ['mock-jellyfin.mjs', '--shots'], { cwd: web, env: { ...process.env, PORT: String(M) }, stdio: 'ignore', windowsHide: true }));
  kids.push(spawn('dotnet', ['FLACie.Server.dll'], { cwd: pub, stdio: 'ignore', windowsHide: true, env: { ...process.env, ASPNETCORE_URLS: base, FLACIE_JELLYFIN_URL: mock, FLACIE_JELLYFIN_INTERNAL_URL: mock, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off', FLACIE_RADIO_DIRECTORY: `${mock}/__radio`, FLACIE_WHISPER_URL: `http://127.0.0.1:${shut}`, FLACIE_CATALOG_REDIRECT: `http://127.0.0.1:${shut}`, FLACIE_RATE_SCALE: '50' } }));
  await up(`${mock}/__mock`); await up(`${base}/healthz`);
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await (await browser.newContext({ baseURL: base, ...(size === 'phone' ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } }) })).newPage();
  p.on('pageerror', (e) => console.log('page error:', e.message)); await p.addInitScript(beatSound);
  await p.goto('/login'); await p.locator('#jf-form summary').click(); await p.locator('#user').fill('tester'); await p.locator('#password').fill('pw'); await p.locator('#jf-form button[type="submit"]').click();
  await p.waitForURL((u) => !u.pathname.startsWith('/login')); await p.goto('/songs'); await p.locator('.track').first().locator('button.track-main').click(); await p.getByRole('button', { name: 'Open Now Playing' }).click(); await p.waitForTimeout(1200);
  const own = p.locator('.ls-actions').getByRole('button', { name: 'Visualisers', exact: true }); if (await own.isVisible()) await own.click(); else await p.getByRole('tab', { name: 'Visualisers' }).click();
  await p.locator('.viz-tile').first().waitFor(); await p.waitForTimeout(3500);
  if (only.includes('wall')) await p.screenshot({ path: path.join(out, `wall-${size}.jpg`), type: 'jpeg', quality: 80 });
  for (const id of only.filter((x) => x !== 'wall')) {
    await p.locator(`.viz-tile[data-viz="${id}"]`).click(); await p.locator(`#viz.${id}`).waitFor(); await p.waitForTimeout(3600);
    await p.screenshot({ path: path.join(out, `${id}-${size}.jpg`), type: 'jpeg', quality: 80 });
    if (ms) { const a = await p.evaluate(() => new Promise((ok) => { const raf = window.requestAnimationFrame, t = []; window.requestAnimationFrame = (f) => raf((ts) => { const s = performance.now(); f(ts); t.push(performance.now() - s); }); setTimeout(() => { window.requestAnimationFrame = raf; t.sort((x, y) => x - y); ok([t.length, t[t.length >> 1], t[Math.floor(t.length * .95)]]); }, 2500); })); console.log(`${id}: ${a[0]} drawings, middle ${a[1].toFixed(1)} ms, slowest twentieth ${a[2].toFixed(1)} ms`); }
    await p.getByRole('button', { name: 'All the visualisers' }).click(); await p.locator('.viz-tile').first().waitFor();
  }
  await browser.close(); console.log('pictures in ' + out); process.exit(0);
}
