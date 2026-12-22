// The phone's Retro page (FLACie.RetroWasm, packed into the APK) in this computer's browser, with a stand-in for the app: no emulator, about 20 seconds.
//   dotnet publish ipodsync/src/FLACie.RetroWasm -c Release -o <dir>    (or the phone build's android/app/build/retro-publish)
//   node ipodsync/tools/loadtest/retro-phone-web.mjs --dir <dir>/wwwroot --shots <folder> [--name after]
// Checks: the page starts, nothing at the top is cut off, the iPod's fourth stop shows the lyrics the app gave, the panel opens. Pictures: <name>-<what>.jpg.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..', '..', '..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const dir = path.resolve(arg('dir', path.join(root, 'android', 'app', 'build', 'retro-publish', 'wwwroot'))), shots = path.resolve(arg('shots', '.')), name = arg('name', 'now');
const { chromium } = createRequire(path.join(root, 'ipodsync', 'tests', 'web-smoke', 'package.json'))('@playwright/test');
const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', wasm: 'application/wasm', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2' };
let bad = 0; const check = (what, ok, more = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${more ? ` (${more})` : ''}`); };

// files as RetroFiles (RetroActivity.kt) gives them: a path without a file name is the page itself
const missing = new Set();
const server = http.createServer((q, r) => {
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/+/, ''), f = !p || !path.basename(p).includes('.') ? 'index.html' : p, full = path.join(dir, f);
  if (p.startsWith('art/') || !full.startsWith(dir) || !fs.existsSync(full)) { if (!p.startsWith('art/')) missing.add(p); r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': MIME[path.extname(full).slice(1)] ?? 'application/octet-stream' }); fs.createReadStream(full).pipe(r);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));

// the app: RetroBridge's answers for a small library, the third song playing
const app = () => {
  const songs = Array.from({ length: 60 }, (_, i) => ({ p: `/s/${i}`, t: `Song ${i}`, a: `Artist ${i % 7}`, al: `Album ${i % 11}`, aa: `Artist ${i % 7}`, g: 'Rock', n: i, d: 1, ms: 200000, y: 2001, art: null, add: 1700000000000 + i, sz: 1000, f: `/s/${i}.flac` }));
  const got = {}; let id = 0; const t0 = Date.now(); window.__asked = [];
  window.FLACieAndroid = { call: (n, a) => {
    if (n !== 'frame' && n !== 'state' && n !== 'fetched') window.__asked.push(`${n} ${a}`.slice(0, 80));
    if (n === 'version') return '1.0 test';
    if (n === 'library') return JSON.stringify(songs);
    if (n === 'lists') return JSON.stringify({ pl: [{ n: 'Morning', p: ['/s/1', '/s/2'] }], fav: ['/s/3'] });
    if (n === 'state') return JSON.stringify({ p: '/s/3', pl: true, pos: 20000 + Date.now() - t0, dur: 200000, i: 3, sh: false, rp: 0, qr: 1, ...(a === 'queue' ? { q: songs.map((s) => s.p) } : {}) });
    if (n === 'ready') return '1'; if (n === 'volume') return a || '0.5';
    if (n === 'facts') return JSON.stringify({ codec: 'FLAC', rate: 44100, bits: 16, kbps: 900 });
    if (n === 'lyrics') { const k = String(++id); setTimeout(() => { got[k] = '200\n' + JSON.stringify({ src: 'Jellyfin', synced: true, lines: Array.from({ length: 40 }, (_, i) => ({ ms: i * 5000, t: `the app's line ${i}` })) }); }, 300); return k; }
    if (n === 'fetch') { const k = String(++id); got[k] = '404\n'; return k; }
    if (n === 'fetched') { const v = got[a] ?? ''; delete got[a]; return v; }
    return '';
  } };
};
fs.mkdirSync(shots, { recursive: true });
const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 411, height: 914 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const S = (n) => page.screenshot({ path: path.join(shots, `${name}-${n}.jpg`), type: 'jpeg', quality: 80 });
const said = []; page.on('console', (m) => { if (m.type() === 'error') said.push(m.text().slice(0, 160)); }); page.on('pageerror', (e) => said.push(String(e).slice(0, 160)));
try {
  await page.addInitScript(app);
  await page.goto(`http://127.0.0.1:${server.address().port}/retro`);
  await page.getByTestId('ipod').waitFor({ timeout: 90_000 }); await page.waitForTimeout(3000); await S('ipod');
  const cut = await page.evaluate(() => [...document.querySelectorAll('.ipod-gear, .ipod-gear *, .ipod-exit, .ipod-exit *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth || r.left < 0); }).length);
  check('the corner buttons are whole', cut === 0, `${cut} outside`);
  check('the page wears FLACie\'s own letters', /Archivo/.test(await page.getByTestId('ipod-gear').evaluate((e) => getComputedStyle(e).fontFamily)));
  await page.getByTestId('ipod-keys').focus();
  if (!await page.getByTestId('ipod-np').count()) { await page.keyboard.press('ArrowUp'); await page.waitForTimeout(200); await page.keyboard.press('Enter'); await page.waitForTimeout(800); }
  const ly = page.getByTestId('ipod-lyrics'); for (let i = 0; i < 4 && !await ly.count(); i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(700); }
  check('the lyrics are the app\'s own', await ly.count() > 0 && /the app's line/.test(await ly.textContent()), (await page.evaluate(() => window.__asked)).filter((x) => /lyrics|fetch/.test(x)).slice(0, 4).join('; '));
  await S('lyrics');
  await page.getByTestId('ipod-gear').click(); await page.waitForTimeout(1200); await S('panel');
  const out = await page.getByTestId('ipod-panel').evaluate((p) => [...p.querySelectorAll('button, h2, h3, p, a, input')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).map((e) => (e.textContent || e.tagName).trim().slice(0, 30)));
  check('nothing in the panel is outside the screen', out.length === 0, out.slice(0, 6).join(', '));
  check('no file is missing', missing.size === 0, [...missing].slice(0, 5).join(', '));
  // --scenes: a picture of every scene as well (Player, Car, Hi-Fi, Boombox, MD, CD)
  if (process.argv.includes('--scenes')) for (const chip of await page.getByTestId('ipod-panel').locator('section, div').filter({ has: page.getByRole('button', { name: 'Boombox', exact: true }) }).last().getByRole('button').allTextContents()) {
    await page.getByTestId('ipod-panel').getByRole('button', { name: chip.trim(), exact: true }).first().click(); await page.waitForTimeout(1500);
    await page.getByTestId('ipod-gear').click(); await page.waitForTimeout(1500); await S('scene-' + chip.trim().toLowerCase().replace(/\W+/g, '-'));
    await page.getByTestId('ipod-gear').click(); await page.waitForTimeout(900);
  }
  if (said.length) console.log('  the page said:', [...new Set(said)].slice(0, 5).join(' | '));
} catch (e) { bad++; console.log('FAIL', String(e).slice(0, 400)); await S('failed').catch(() => { }); } finally { await browser.close(); server.close(); }
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
