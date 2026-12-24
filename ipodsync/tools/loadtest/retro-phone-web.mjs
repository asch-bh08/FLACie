// The phone's Retro page (FLACie.RetroWasm, packed into the APK) in this computer's browser, with a stand-in for the app: no emulator, about 20 seconds.
//   dotnet publish ipodsync/src/FLACie.RetroWasm -c Release -o <dir>    (or the phone build's android/app/build/retro-publish)
//   node ipodsync/tools/loadtest/retro-phone-web.mjs --dir <dir>/wwwroot --shots <folder> [--name after]
// Checks: the page starts, nothing at the top is cut off, the iPod's fourth stop shows the lyrics the app gave, stars, EQ, sleep timer and last played are the app's, the panel opens. Pictures: <name>-<what>.jpg.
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
  const got = {}; let id = 0; const t0 = Date.now(); window.__asked = []; window.__sleep = ['off', 0]; window.__eq = '0,0,0,0,0';
  window.FLACieAndroid = { call: (n, a) => {
    if (n !== 'frame' && n !== 'state' && n !== 'fetched') window.__asked.push(`${n} ${a}`.slice(0, 80));
    if (n === 'version') return '1.0 test';
    if (n === 'library') return JSON.stringify(songs);
    if (n === 'lists') return JSON.stringify({ pl: [{ n: 'Morning', p: ['/s/1', '/s/2'] }], fav: ['/s/3'], stars: [{ p: '/s/3', r: 4 }], hist: [{ p: '/s/9', w: 1700000000900 }, { p: '/s/8', w: 1700000000800 }] });
    if (n === 'state') return JSON.stringify({ p: '/s/3', pl: true, pos: 20000 + Date.now() - t0, dur: 200000, i: 3, sh: false, rp: 0, qr: 1, sm: window.__sleep[0], sl: Math.max(0, window.__sleep[1] - Date.now()), ...(a === 'queue' ? { q: songs.map((s) => s.p) } : {}) });
    if (n === 'eq') return a ? (window.__eq = a) : window.__eq;
    if (n === 'sleep') { window.__sleep = +a > 0 ? ['min', Date.now() + a * 60000] : a === 'song' || a === 'album' ? [a, 0] : ['off', 0]; return ''; }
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
  const ly = page.getByTestId('ipod-lyrics'); for (let i = 0; i < 9 && !await ly.count(); i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(700); }
  check('the lyrics are the app\'s own', await ly.count() > 0 && /the app's line/.test(await ly.textContent()), (await page.evaluate(() => window.__asked)).filter((x) => /lyrics|fetch/.test(x)).slice(0, 4).join('; '));
  await S('lyrics');
  // what is set on an iPod is the app's own, both ways (3t9): the stars, the EQ, the sleep timer, the last played songs, On-The-Go
  const key = async (k, ms = 350) => { await page.keyboard.press(k); await page.waitForTimeout(ms); };
  const asked = (re) => page.evaluate((x) => window.__asked.filter((q) => new RegExp(x).test(q)), re.source);
  const at = async () => ((await page.locator('[data-testid=ipod-row].sel .lcd-label').first().textContent()) ?? '').trim();
  const step = async (k) => { const was = await at(); await page.keyboard.press(k); for (let i = 0; i < 6 && (await at()) === was; i++) await page.waitForTimeout(50); return (await at()) !== was; };
  const toRow = async (name) => { if ((await at()).startsWith(name)) return; for (const k of ['ArrowUp', 'ArrowDown']) while (await step(k)) if ((await at()).startsWith(name)) return; throw new Error(`no row "${name}"`); };
  const open = async (...names) => { for (const n of names) { await toRow(n); await key('Enter', 500); } };
  const home = async () => { for (let i = 0; i < 6 && !(await page.getByTestId('ipod-row').filter({ hasText: /^Settings/ }).count() && await page.getByTestId('ipod-row').filter({ hasText: /^Extras/ }).count()); i++) await key('Escape', 450); };
  const ticked = async () => (await page.getByTestId('ipod-row').filter({ has: page.locator('.lcd-tick > *') }).locator('.lcd-label').allTextContents()).map((x) => x.trim()).join();
  for (let i = 0; i < 5 && !await page.getByTestId('ipod-rating').count(); i++) await key('Enter', 500);
  const stars = page.getByTestId('ipod-rating'); check('the stars given in the app are on the iPod', await stars.count() > 0 && await stars.getAttribute('data-stars') === '4');
  if (await stars.count()) { await key('ArrowDown'); check('a star given on the iPod is the app\'s', (await asked(/^rate /)).some((x) => x === 'rate 5\n/s/3'), JSON.stringify(await asked(/^rate /))); }
  await home(); await open('Settings', 'EQ', 'Rock'); check('the EQ picked on the iPod is the app\'s', await page.evaluate(() => window.__eq) === '5,2,-2,2,5' && await ticked() === 'Rock', await ticked());
  await home(); await page.evaluate(() => { window.__eq = '8,3,0,0,0'; }); await open('Settings'); check('an EQ set in the app shows on the iPod', /Bass boost/.test(await page.getByTestId('ipod-row').filter({ hasText: /^EQ/ }).first().textContent()));
  await home(); await open('Extras', 'Sleep Timer', '30 Minutes'); await page.waitForTimeout(700); check('the sleep timer set on the iPod is the app\'s', (await asked(/^sleep /)).join() === 'sleep 30', (await asked(/^sleep /)).join());
  await page.evaluate(() => { window.__sleep = ['off', 0]; }); await page.waitForTimeout(900); check('switched off in the app it is off on the iPod', await ticked() === 'Off' && (await asked(/^sleep /)).length === 1, await ticked());
  await home(); const lists = page.getByTestId('ipod-row'); if (!await lists.filter({ hasText: /^Playlists/ }).count()) await open('Music'); await open('Playlists', 'Recently played');
  check('the last played songs are the app\'s', /^Song 9/.test((await lists.filter({ hasNotText: /^\s*Shuffle/ }).first().textContent()).trim()), (await lists.allTextContents()).slice(0, 3).join(' | ')); await S('played'); await toRow('Song 9');
  { const b = await page.getByTestId('ipod-center').boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(1200); await page.mouse.up(); await page.waitForTimeout(500); }
  if (await lists.filter({ hasText: /^Add to On-The-Go/ }).count()) await open('Add to On-The-Go'); check('a song held on the iPod goes on the app\'s On-The-Go list', (await asked(/^onthego /)).join() === 'onthego /s/9', (await asked(/^onthego /)).join());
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
