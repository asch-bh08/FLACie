// From the tap to the sound of a song that comes from a service, in FLACie Web, step by step (4r7). The library, the finder, the upload and the line are all pretended here
// (service-lab.mjs), so two builds are measured alike.
//   node service-starts-web.mjs --server <dir with FLACie.Server.dll> [--taps 6] [--delays 40,150] [--kbps 20000] [--label now]
// cold: tapped the moment its row shows; ready: its row has been on the screen for four seconds; again: a song played before, asked for in a new search.
import { spawn } from 'node:child_process'; import { createRequire } from 'node:module'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { requireMock } from './require-mock.mjs'; import { freePort } from './radio-lab.mjs'; import { line, mid, serviceLab } from './service-lab.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SERVER = path.resolve(arg('server', path.join(here, '../../tests/web-smoke/.pub-smoke'))), TAPS = Number(arg('taps', 6)), LABEL = arg('label', 'now');
const { chromium } = createRequire(path.resolve(here, '../../tests/web-smoke/package.json'))('@playwright/test');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'service-starts-')), kids = []; const stop = () => { for (const k of kids) try { k.kill('SIGKILL'); } catch { } }; process.on('exit', stop);
const up = async (url) => { for (let i = 0; i < 300; i++) { try { if ((await fetch(url)).ok) return; } catch { } await sleep(200); } throw new Error('did not start: ' + url); };
const MP = await freePort(), WP = await freePort(), MOCK = `http://127.0.0.1:${MP}`, lab = serviceLab(), LAB = `http://127.0.0.1:${await lab.listen()}`;
kids.push(spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(MP), '--host', '127.0.0.1', '--items', '40'], { stdio: 'ignore', windowsHide: true })); await up(`${MOCK}/System/Info/Public`); await requireMock(MOCK);
await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=x&client=ipodplayer`, { method: 'POST', headers: { 'X-Emby-Token': 'mock-token', 'content-type': 'application/json' }, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify({ v: 1, updated: Date.now(), services: { filemover: { url: LAB, key: 'lab' } } }) }, Client: 'ipodplayer' }) });
const log = fs.openSync(path.join(data, 'server.log'), 'w');
kids.push(spawn('dotnet', ['FLACie.Server.dll'], { cwd: SERVER, windowsHide: true, stdio: ['ignore', log, log], env: { ...process.env, ASPNETCORE_URLS: `http://127.0.0.1:${WP}`, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK,
  FLACIE_DATA: path.join(data, 'web'), FLACIE_WEB_PLAYLISTS: 'off', FLACIE_DOWNLOADS: 'on', FLACIE_HUM_URL: 'off', FLACIE_RATE_SCALE: '50', FLACIE_CATALOG_REDIRECT: LAB } })); await up(`http://127.0.0.1:${WP}/healthz`);
const road = line(WP, { kbps: Number(arg('kbps', 20000)) }), WEB = `http://127.0.0.1:${arg('direct') ? WP : await road.listen()}`;
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), page = await (await browser.newContext({ viewport: { width: 1280, height: 1400 } })).newPage();
await page.addInitScript(() => {
  const on = () => performance.timeOrigin + performance.now(), A = window.Audio; window.__t = {}; const mark = (k) => { window.__t[k] ??= on(); };
  window.Audio = function (...a) { const el = new A(...a); if (!window.__main) { window.__main = el; for (const e of ['progress', 'stalled', 'waiting', 'suspend', 'durationchange', 'loadeddata']) el.addEventListener(e, () => mark(e)); for (const e of ['loadstart', 'loadedmetadata', 'canplay', 'playing']) el.addEventListener(e, () => mark(e)); } return el; };
  addEventListener('pointerdown', () => { window.__t = { tap: on() }; window.__long = []; }, true);
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) (window.__long ||= []).push([Math.round(performance.timeOrigin + e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask' }); } catch { }
});
const net = []; page.on('request', (r) => { const e = [Date.now(), new URL(r.url()).pathname.slice(0, 40), r.headers().range ?? '']; net.push(e); r.__e = e; });
page.on('response', (r) => { const e = r.request().__e; if (e) e[3] = Date.now() - e[0]; });
await page.goto(WEB + '/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60000 }); await page.goto(WEB + '/search'); await sleep(3000);
const box = page.locator('input[type="search"], input[placeholder*="ongs"]').first(), out = { label: LABEL, rows: [] }; let n = Number(arg('from', 100));
const search = async (term) => { await box.fill(''); await sleep(300); await box.fill(term); };
async function one(kind, delay, term, title) {
  const row = page.locator(`[data-ahead-key^="${ARTIST_KEY}${title}"]`).first(); for (let i = 0; ; i++) { await search(term); try { await row.waitFor({ timeout: 8000 }); break; } catch (e) { if (i < 3) continue; if (arg('shot')) await page.screenshot({ path: arg('shot') }); throw e; } }   // (typed before the page was live: typed again)
  if (kind !== 'cold') await sleep(4000);
  const reads = lab.reads.length; await row.getByRole('button', { name: new RegExp('^Play') }).last().click({ noWaitAfter: true, force: true });
  const t = await page.waitForFunction(() => window.__t.playing && window.__t.tap ? window.__t : null, null, { timeout: 20000, polling: 20 }).then((h) => h.jsonValue()).catch(() => null);
  await page.evaluate(() => window.__main?.pause()); if (!t) { console.log(`${delay} ms ${kind}: NEVER SOUNDED`); return null; }
  if (arg("say")) { console.log(kind, title, Object.entries(t).map(([k, v]) => `${k} ${Math.round(v - t.tap)}`).join(', ')); console.log('   long', JSON.stringify((await page.evaluate(() => window.__long)).map(([a, d]) => [Math.round(a - t.tap), d])), 'net', net.filter((x) => x[0] > t.tap - 50).map((x) => `${Math.round(x[0] - t.tap)}+${x[3] ?? '?'} ${x[1]} ${x[2]}`).join(' | ')); }
  const ask = lab.asks.filter((a) => a.title === title).at(-1), r = (x) => Math.max(0, Math.round(x - t.tap));
  return { kind, delay, found: ask ? r(ask.done) : 0, page: r(t.loadstart), answer: r((net.find((x) => x[0] >= t.tap - 5 && x[1] === '/api/stream' && x[3] != null) ?? [0, 0, 0, 0]).reduce((a, x, i) => i === 0 || i === 3 ? a + x : a, 0)), bytes: r(t.loadedmetadata), ready: r(t.canplay), sound: r(t.playing), reads: lab.reads.length - reads };
}
const ARTIST_KEY = 'Lab Service\\a ';   // (the row's key is artist, line break, title)
for (const delay of arg('delays', '40,150').split(',').map(Number)) {
  road.now.delay = delay; const before = [];
  for (const kind of ['cold', 'ready', 'again']) {
    const got = [];
    for (let i = 0; i < TAPS; i++) {
      const at = kind === 'again' ? before[i] : ++n; if (kind !== 'again') before.push(at); const g = await one(kind, delay, `tide ${at}`, `Tide ${at} Birch`); if (g) got.push(g); await sleep(700);
    }
    out.rows.push(...got); const m = (k) => mid(got.map((g) => g[k]));
    console.log(`${LABEL} | ${delay} ms | ${kind} | link found ${m('found')} | page plays ${m('page')} | server answers ${m('answer')} | first bytes ${m('bytes')} | player ready ${m('ready')} | SOUND ${m('sound')} | all ${got.map((g) => g.sound).join(' ')}`);
  }
}
if (arg('log')) fs.copyFileSync(path.join(data, 'server.log'), arg('log'));
if (arg('out')) fs.writeFileSync(arg('out'), JSON.stringify(out, null, 1));
await browser.close(); stop(); await sleep(500); try { fs.rmSync(data, { recursive: true, force: true }); } catch { } process.exit(0);
