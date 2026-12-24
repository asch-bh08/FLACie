// Opening the website the way a phone away from home does: two builds side by side, over a slow line (4i2, 24 Dec). Linux; local mock server only.
//   node open-speed.mjs --before <publish dir> --after <publish dir> [--rounds 3] [--items 5000] [--latency 80] [--mbit 10] [--pages /,/library] [--why]
// --why also says, for every visit, when the browser was held up and what of the first screen came last.
// Both servers are up the whole time and each has a browser of its own; the visits take turns, one at a time, so both see the same machine. A first visit has an
// empty browser cache, an opening has a filled one. Complete = every letter and cover of the first screen is in; live = its
// buttons answer. (Not the browser's own "largest thing drawn": that is a line of text here, counted again when it grows by a few pixels.) About a minute.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from '../loadtest/require-mock.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const DIRS = Object.fromEntries(['before', 'after'].map((w) => [w, arg(w)]).filter(([, d]) => d)), ROUNDS = +arg('rounds', 3), ITEMS = +arg('items', 5000), LATENCY = +arg('latency', 80), MBIT = +arg('mbit', 10), PAGES = arg('pages', '/,/library').split(',');
const WHY = process.argv.includes('--why');
const { chromium } = createRequire(path.resolve(here, '../../tests/web-smoke/package.json'))('@playwright/test');
const MP = 8298, MOCK = `http://127.0.0.1:${MP}`, kids = [], dirs = [], sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (a) => { const s = [...a].sort((x, y) => x - y); return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2; };
const up = async (u) => { for (let i = 0; i < 300; i++) { try { if ((await fetch(u)).ok) return; } catch { } await sleep(100); } throw new Error('not up ' + u); };
const got = {}, put = (w, k, v) => { if (Number.isFinite(v)) ((got[k] ??= {})[w] ??= []).push(v); };
const clean = () => { for (const k of kids) try { k.kill('SIGKILL'); } catch { } }; process.on('exit', clean); for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(1));

async function ready(which, port) {
  const web = `http://127.0.0.1:${port}`, data = fs.mkdtempSync('/tmp/flacie-open-'); dirs.push(data);
  kids.push(spawn('dotnet', ['FLACie.Server.dll'], { cwd: DIRS[which], stdio: 'ignore', env: { ...process.env, ASPNETCORE_URLS: web, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off',
    FLACIE_RADIO_DIRECTORY: MOCK + '/__radio', FLACIE_CATALOG_REDIRECT: 'http://127.0.0.1:8197', FLACIE_WHISPER_URL: 'http://127.0.0.1:8198', FLACIE_DOWNLOADS: 'off', FLACIE_RATE_SCALE: '50', FLACIE_CACHE_MIN_FREE_MB: '1', FLACIE_CACHE_MIN_FREE_PERCENT: '0' } }));
  await up(web + '/healthz');
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await ctx.addInitScript(() => { window.__held = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__held.push(`${Math.round(e.startTime)}+${Math.round(e.duration)}`); }).observe({ type: 'longtask', buffered: true });
    const look = () => { if (document.documentElement?.hasAttribute('data-live')) window.__live = performance.now(); else requestAnimationFrame(look); }; look(); });
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
  await page.goto(web + '/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await sleep(5000);
  for (const w of ['Done', 'Got it']) { const b = page.getByRole('button', { name: w, exact: true }); if (await b.count()) await b.first().click({ timeout: 2000 }).catch(() => { }); }
  for (const p of PAGES) { await page.goto(web + p); await sleep(500); }   // (the server's own first time is not what is asked here)
  await cdp.send('Network.enable'); await cdp.send('Performance.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: LATENCY, downloadThroughput: MBIT * 125000, uploadThroughput: MBIT * 31250 });
  let asked = 0, bytes = 0; cdp.on('Network.requestWillBeSent', (e) => { if (!/^data:|^blob:/.test(e.request.url)) asked++; }); cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
  const busy = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value * 1000;
  return async (p, first) => {
    if (first) await cdp.send('Network.clearBrowserCache');
    await page.goto('about:blank'); asked = bytes = 0; const b = await busy(), name = `${first ? 'First visit' : 'Opening'} ${p}`;
    await page.goto(web + p, { waitUntil: 'load' }); await page.waitForFunction(() => window.__live, null, { timeout: 15000 }); await sleep(700);
    const r = await page.evaluate(() => ({ fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime, live: window.__live,
      // the letters, and every cover that is on the screen without scrolling
      all: (() => { const seen = new Set([...document.images].filter((i) => { const b = i.getBoundingClientRect(); return b.width && b.top < innerHeight && b.bottom > 0 && b.left < innerWidth && b.right > 0; }).map((i) => i.currentSrc));
        return Math.max(...performance.getEntriesByType('resource').filter((e) => /\.woff2$/.test(e.name) || seen.has(e.name)).map((e) => e.responseEnd), performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0); })() }));
    if (WHY) console.log(`${which} ${name}: live ${Math.round(r.live)}\n${await page.evaluate(() => {
      const at = new Map([...document.images].map((i) => { const b = i.getBoundingClientRect(); return [i.currentSrc, b.width && b.top < innerHeight && b.bottom > 0 && b.left < innerWidth && b.right > 0 ? `seen, ${i.closest('[class*="htri"], section, main > *')?.className ?? ''} ${Math.round(b.left)},${Math.round(b.top)}` : '']; }));
      const all = performance.getEntriesByType('resource').map((e) => [e.startTime, e.requestStart, e.responseEnd, e.transferSize, new URL(e.name).pathname.slice(0, 60), /\/art\//.test(e.name) ? at.get(e.name) ?? 'not on the page any more' : 'file']).filter((e) => e[5]).sort((a, b) => a[2] - b[2]);
      return '  held up: ' + window.__held.join(' ') + '\n' + all.slice(-26).map((e) => '  ' + e.map((x) => typeof x === 'number' ? Math.round(x) : x).join(' ')).join('\n'); })}`);
    put(which, `${name}: first thing seen (ms)`, r.fcp); put(which, `${name}: the first screen complete (ms)`, r.all); put(which, `${name}: live (ms)`, r.live);
    put(which, `${name}: requests`, asked); put(which, `${name}: fetched (KB)`, bytes / 1024); put(which, `${name}: browser busy (ms)`, await busy() - b);
  };
}
kids.push(spawn('node', [path.join(here, '../loadtest/mock.mjs'), '--port', MP, '--host', '127.0.0.1', '--items', ITEMS, '--latency', '15', '--played', '60', '--wavsec', '180'].map(String), { stdio: 'ignore' }));
await up(`${MOCK}/System/Info/Public`); await requireMock(MOCK);
const visit = Object.fromEntries(await Promise.all(Object.keys(DIRS).map(async (w, i) => [w, await ready(w, 5392 + i)])));   // (getting ready is not measured: side by side)
for (let i = 0; i < ROUNDS; i++) for (const p of PAGES) for (const first of [true, false]) for (const w of i % 2 ? Object.keys(DIRS).reverse() : Object.keys(DIRS)) try { await visit[w](p, first); } catch (e) { console.log(`  ${w} ${p}: ${String(e.message).split('\n')[0]}`); }
const c = (a) => a ? `${Math.round(median(a))} (${Math.round(Math.min(...a))} to ${Math.round(Math.max(...a))})` : '-';
console.log(`${LATENCY} ms and ${MBIT} Mbit, ${ROUNDS} rounds, middle (lowest to highest)`); for (const [k, v] of Object.entries(got)) console.log(`| ${k} | ${c(v.before)} | ${c(v.after)} |`);
clean(); for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); process.exit(0);
