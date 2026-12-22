// One version of FLACie Web against another: loading times and what they use (3y7). Each is a published folder with FLACie.Server.dll. They take turns on
// this computer (never at the same time), each round with a fresh server, against the same mock library, and the middle of the rounds counts.
//   node tools/perf/compare.mjs --old <folder> --new <folder> [--names "11 Nov,today"] [--rounds 3] [--songs 14000] [--json out.json]
// Prints one line a measure: old, new, how many times better or worse. Only ever talks to its own servers on 127.0.0.1. About a minute a round.
//   server: started = ready to answer; memory = with the library read, after the walk; processor = its own seconds for the whole walk
//   page: from asking for it (signed in, files cached) until the first frame with its songs, covers or cards; first Home = the first sign-in on an empty server
//   browser: files and size of a first visit, the page's memory after the walk
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from '../loadtest/require-mock.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), smoke = path.join(here, '..', '..', 'tests', 'web-smoke');
const { chromium } = createRequire(path.join(smoke, 'package.json'))('@playwright/test');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const ROUNDS = +arg('rounds', 3), SONGS = arg('songs', '14000'), names = arg('names', 'old,new').split(',');
const sides = [arg('old'), arg('new')].map((p) => { if (!p || !fs.existsSync(path.join(p, 'FLACie.Server.dll'))) { console.log('compare: FAILED, --old and --new must be folders with FLACie.Server.dll'); process.exit(1); } return path.resolve(p); });
const port = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const up = async (u) => { for (let i = 0; i < 1200; i++) { try { if ((await fetch(u)).ok) return; } catch { } await wait(50); } throw new Error('did not start: ' + u); };
// [name, path, what must be on screen]: things every version since November has
const PAGES = [['Home', '/', 'main :is(.card, .htri-tile, .odial-card, .orbit-item, .home-hero, .shelf)'], ['Songs', '/songs', 'main .track'], ['Albums', '/albums', 'main a[href^="/album/"]'], ['Artists', '/artists', 'main a[href^="/artist/"]'],
  ['Search', '/search', 'main input, input[type=search], .topbar input'], ['Settings', '/settings', 'main :is(input, select, .switch-row)'], ['Devices', '/devices', 'main :is(section, .panel, li)']];
const linux = process.platform === 'linux', tick = 100;
const usage = (pid) => { if (!linux) return { mb: NaN, cpu: NaN }; const st = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' '); return { mb: +/VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${pid}/status`, 'utf8'))[1] / 1024, cpu: (+st[11] + +st[12]) / tick }; };

async function round(pub) {
  const out = {}, kids = [], data = fs.mkdtempSync(path.join(os.tmpdir(), 'flacie-compare-'));
  const start = (cmd, args, cwd, env) => { const k = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: 'ignore', windowsHide: true }); kids.push(k); return k; };
  const kill = () => { for (const k of kids) try { k.kill('SIGKILL'); } catch { } }; process.on('exit', kill);
  let browser;
  try {
    const M = await port(), W = await port(), X = await port(), mock = `http://127.0.0.1:${M}`, base = `http://127.0.0.1:${W}`;
    start(process.execPath, ['mock-jellyfin.mjs'], smoke, { PORT: String(M), BIG_SONGS: SONGS }); await up(`${mock}/__mock`); await requireMock(mock, 'the mock library');
    const env = { ASPNETCORE_URLS: base, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: mock, FLACIE_JELLYFIN_INTERNAL_URL: mock, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off',
      FLACIE_RADIO_DIRECTORY: `${mock}/__radio`, FLACIE_WHISPER_URL: `http://127.0.0.1:${X}`, FLACIE_HUM_URL: 'off', FLACIE_CATALOG_REDIRECT: `http://127.0.0.1:${X}`, FLACIE_RATE_SCALE: '50', FLACIE_CACHE_MIN_FREE_MB: '1', FLACIE_CACHE_MIN_FREE_PERCENT: '0' };
    let t = performance.now(); const srv = start('dotnet', ['FLACie.Server.dll'], pub, env); await up(`${base}/healthz`); out['Server ready (s)'] = (performance.now() - t) / 1000;
    browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, baseURL: base });
    await ctx.route((u) => u.hostname !== '127.0.0.1' && /^https?:$/.test(u.protocol), (r) => r.abort());
    // the page keeps the time itself: the first frame drawn with its songs, covers or cards in it (asking from outside adds its own waiting)
    await ctx.addInitScript((list) => {
      const sel = list.find((x) => x[1] === location.pathname)?.[2]; if (!sel) return;
      const look = () => { for (const e of document.querySelectorAll(sel)) if (e.getClientRects().length) { requestAnimationFrame(() => { window.__seen = performance.now(); }); return; } requestAnimationFrame(look); };
      requestAnimationFrame(look);
    }, PAGES);
    const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page); await cdp.send('Network.enable');
    let bytes = 0, files = 0; cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; files++; });
    const see = (sel) => page.locator(sel).filter({ visible: true }).first().waitFor({ timeout: 60000 });
    await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
    t = performance.now(); await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login')); await see(PAGES[0][2]);
    out['First Home after signing in (s)'] = (performance.now() - t) / 1000;
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => { }); out['First visit, files'] = files; out['First visit, size (MB)'] = bytes / 1048576;
    await page.goto('/songs'); await see('main .track'); await wait(4000);   // the library is in, whatever it does afterwards has started
    const before = usage(srv.pid);
    for (const [name, url, sel] of PAGES) {
      const ts = [];
      for (let i = 0; i < 5; i++) { await page.goto('about:blank'); await wait(150); await page.goto(url, { waitUntil: 'commit' }); await see(sel); ts.push(await (await page.waitForFunction(() => window.__seen, null, { timeout: 60000 })).jsonValue()); await wait(700); }
      out[`${name} (ms)`] = mid(ts);
    }
    const after = usage(srv.pid); out['Server processor for the walk (s)'] = after.cpu - before.cpu; out['Server memory (MB)'] = after.mb;
    await page.goto('/'); await wait(2500); await cdp.send('HeapProfiler.collectGarbage'); out['Home in the browser, memory (MB)'] = (await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576; out['Home in the browser, elements'] = (await page.evaluate(() => document.querySelectorAll('*').length));
  } finally { await browser?.close().catch(() => { }); kill(); await wait(300); fs.rmSync(data, { recursive: true, force: true }); }
  return out;
}
const mid = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const all = [[], []];
for (let r = 0; r < ROUNDS; r++) for (const i of r % 2 ? [1, 0] : [0, 1]) {   // who goes first changes, so a busy moment does not always hit the same one
  try { all[i].push(await round(sides[i])); } catch (e) { console.log(`compare: ${names[i]}, round ${r + 1} failed: ${String(e.message).split('\n')[0].slice(0, 160)}`); }
}
if (!all[0].length || !all[1].length) { console.log('compare: FAILED'); process.exit(1); }
const f = (n) => n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2), table = [];
for (const k of Object.keys(all[1][0])) {
  const [o, n] = all.map((a) => mid(a.map((x) => x[k]).filter(Number.isFinite))); if (o === undefined || n === undefined) continue;
  const x = o / n; table.push({ what: k, old: +f(o), new: +f(n), rounds: all.map((a) => a.map((v) => +f(v[k]))) });
  console.log(`${k.padEnd(36)} ${f(o).padStart(8)} ${f(n).padStart(8)}   ${x >= 1.05 ? x.toFixed(1) + 'x better' : x <= 0.95 ? (1 / x).toFixed(1) + 'x worse' : 'the same'}`);
}
if (arg('json')) fs.writeFileSync(arg('json'), JSON.stringify({ at: new Date().toISOString(), names, songs: +SONGS, rounds: ROUNDS, cpu: os.cpus()[0].model, table }, null, 1) + '\n');
