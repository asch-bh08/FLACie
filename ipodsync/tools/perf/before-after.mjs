// Two builds of FLACie Web side by side: loading times and what they cost (3y7). Linux; local mock server only.
//   node before-after.mjs --before <publish dir> --after <publish dir> [--rounds 4] [--items 13000] [--out before-after.json]
// The builds take turns (before, after, after, before, ...), each round on an empty data folder and a new mock and browser. Medians are printed;
// lo/hi are the lowest and highest round. Only things both builds have are timed, by the same script.
// More than two: --builds "115=<dir>,121=<dir>,now=<dir>". A slow line: --line 100 (ms each way, for the page's files and for its live connection) (4u1).
//   --draw   only the pages opened afresh, with more about each: the first thing seen, every cover of the first screen in, every part of it readable, the page live,
//            the page moved under the eye, and --why what each "largest thing drawn" was. Works on Windows too. --pages Library,Songs   --visits 7
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from '../loadtest/require-mock.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const LINE = Number(arg('line', 0)), DIRS = arg('builds') ? Object.fromEntries(arg('builds').split(',').map((x) => x.split('='))) : { before: arg('before'), after: arg('after') }, NAMES = Object.keys(DIRS), ROUNDS = Number(arg('rounds', 4)), ITEMS = Number(arg('items', 13000)), OUT = arg('out', 'before-after.json'), START = process.argv.includes('--starts');   // --starts: only the library, tap and skip times
const DRAW = process.argv.includes('--draw'), WHY = process.argv.includes('--why'), VISITS = Number(arg('visits', 4)), ONLY = arg('pages')?.split(',');
const { chromium } = createRequire(path.resolve(here, '../../tests/web-smoke/package.json'))('@playwright/test');
const MP = 8296, WP = 5390, MOCK = `http://127.0.0.1:${MP}`, WEB = `http://127.0.0.1:${WP}`, HZ = 100, LINUX = process.platform === 'linux';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), median = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : null; };
const got = Object.fromEntries(NAMES.map((n) => [n, {}]));
const up = async (u) => { for (let i = 0; i < 600; i++) { try { if ((await fetch(u)).ok) return; } catch { } await sleep(50); } throw new Error('not up ' + u); };
const cpu = (pid) => { if (!LINUX) return NaN; const p = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /, '').split(' '); return (Number(p[11]) + Number(p[12])) / HZ; };
const rss = (pid) => !LINUX ? NaN : Number(/VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${pid}/status`, 'utf8'))[1]) / 1024;

const PAGES = { Home: '/', Library: '/library', Songs: '/songs', Albums: '/albums', Artists: '/artists', Radio: '/radio', Settings: '/settings', Search: '/search?q=song%205' };
// in the page: every "largest thing drawn" with what it was, when the page went live, what moved
const watchDrawing = () => {
  const d = window.__d = { big: [], moved: 0, moves: [], held: 0 };
  const name = (e) => e ? `${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).join('.') : ''} in ${e.parentElement?.className || e.parentElement?.tagName}` : 'gone';
  const see = (type, f) => { try { new PerformanceObserver((l) => l.getEntries().forEach(f)).observe({ type, buffered: true }); } catch { } };
  see('largest-contentful-paint', (e) => d.big.push({ at: e.startTime, in: e.loadTime, size: e.size, what: name(e.element), url: e.url ? new URL(e.url).pathname + new URL(e.url).search : '', text: e.url ? '' : (e.element?.textContent ?? '').trim().slice(0, 60) }));
  see('layout-shift', (e) => { if (e.hadRecentInput) return; d.moved += e.value; d.moves.push({ at: e.startTime, value: e.value, what: e.sources?.map((x) => `${name(x.node)} ${Math.round(x.previousRect.y)}>${Math.round(x.currentRect.y)}`).slice(0, 4) }); });
  see('longtask', (e) => { d.held += e.duration; });
  const look = () => { if (document.documentElement?.hasAttribute('data-live')) d.live = performance.now(); else requestAnimationFrame(look); }; look();
  // what the eye can read: until when a part of the first screen was still (nearly) see-through because it was moving in, or a grey stand-in. The browser's own
  // "largest thing drawn" does not count a part that fades in until something draws it anew, often only when the live page takes over
  d.unread = 0; d.back = 0; let there = false; const inSight = (e) => { const b = e.getBoundingClientRect(); return b.width && b.height && b.top < innerHeight && b.bottom > 0 && b.left < innerWidth && b.right > 0; };
  const eye = () => {
    const main = document.querySelector('main.content'), now = performance.now(); if (now < 6000) requestAnimationFrame(eye); if (!main) return;
    let grey = false, faint = false; for (const e of main.querySelectorAll('.skel')) if (inSight(e)) { grey = true; break; }
    for (const m of document.getAnimations()) { const e = m.effect?.target; if (e && !m.effect.pseudoElement && (main.contains(e) || e.contains(main)) && (e.textContent.trim() || e.querySelector('img')) && inSight(e) && +getComputedStyle(e).opacity < .9) { faint = true; break; } }
    if (grey) d.grey = now; if (faint) d.faint = now; if (grey || faint) { if (there) d.back += now - d.was; else d.unread = now; } else there = true; d.was = now;
  }; eye();
};
async function drawn(page, which, n, put, attempt) {
  const cdp = await page.context().newCDPSession(page);
  // (a first visit: nothing in the browser's cache; the servers and the page itself are warm by then)
  for (const [page0, url] of Object.entries(PAGES)) if (!ONLY || ONLY.includes(page0)) for (const [name, empty] of [[page0, false], [page0 + ', first visit', true]]) await attempt(name, async () => {
    const all = {};
    for (let i = empty ? 1 : 0; i < (empty ? Math.ceil(VISITS / 2) : VISITS); i++) {
      if (empty) await cdp.send('Network.clearBrowserCache');
      await page.goto(WEB + url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__d.live, null, { timeout: 15000 }); await sleep(900);
      const r = await page.evaluate(() => {
        const sight = [...document.images].filter((i) => { const b = i.getBoundingClientRect(); return b.width && b.top < innerHeight && b.bottom > 0 && b.left < innerWidth && b.right > 0; }), urls = new Set(sight.map((i) => i.currentSrc));
        const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime, res = performance.getEntriesByType('resource'), last = Math.max(fcp ?? 0, ...res.filter((e) => /\.woff2/.test(e.name) || urls.has(e.name)).map((e) => e.responseEnd)), nav = performance.getEntriesByType('navigation')[0];
        return { ...window.__d, ttfb: nav.responseStart, html: nav.responseEnd, fcp, last, covers: sight.map((i) => [Math.round(i.getBoundingClientRect().width), i.naturalWidth, i.currentSrc.replace(location.origin, '')]), res: res.map((e) => [Math.round(e.startTime), Math.round(e.requestStart), Math.round(e.responseEnd), e.transferSize, e.name.replace(location.origin, '').slice(0, 90)]) };
      });
      if (!i) continue;   // the first is a warm-up
      const sizes = { 'server answers (ms)': r.ttfb, 'page read (ms)': r.html, 'first thing seen (ms)': r.fcp, 'first screen complete (ms)': r.last, 'readable (ms)': Math.max(r.fcp ?? 0, r.faint ?? 0), 'grey until (ms)': r.grey, 'faint again (ms)': r.back, 'drawn (ms)': r.big.at(-1)?.at, 'live (ms)': r.live, 'moved under the eye': r.moved * 1000, 'held up (ms)': r.held };
      for (const k in sizes) (all[k] ??= []).push(sizes[k]);
      if (WHY) console.log(`WHY ${which} ${n} ${name}: seen ${Math.round(r.fcp)} complete ${Math.round(r.last)} live ${Math.round(r.live)} readable ${Math.round(r.faint ?? 0)} grey until ${Math.round(r.grey ?? 0)} faint again for ${Math.round(r.back)}\n${r.big.map((b) => `  big ${Math.round(b.at)} (in ${Math.round(b.in)}) size ${b.size} ${b.what} ${b.url || JSON.stringify(b.text)}`).join('\n')}${r.moves.map((m) => `\n  moved ${Math.round(m.at)} ${m.value.toFixed(4)} ${m.what.join(' ; ')}`).join('')}`);
      if (WHY && (i === VISITS - 1 || empty && i === 1) && n === 1) console.log(`  covers in sight (shown, own size): ${r.covers.map((c) => c.join(' ')).join(' | ')}\n  asked (start, sent, in, bytes): ${r.res.map((c) => c.join(' ')).join(' | ')}`);
    }
    for (const k in all) put(`${name}: ${k}`, median(all[k]));
  });
}

async function round(which, n) {
  const put = (k, v) => { if (v != null && !Number.isNaN(v)) (got[which][k] ??= []).push(v); };
  const attempt = async (k, f) => { try { await f(); } catch (e) { console.log(`  ${which} ${n}: ${k}: ${String(e.message).split('\n')[0].slice(0, 140)}`); } };
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'flacie-'));
  const mock = spawn('node', [path.join(here, '../loadtest/mock.mjs'), '--port', MP, '--host', '127.0.0.1', '--items', ITEMS, '--latency', '15', '--played', '60', '--wavsec', '180'].map(String), { stdio: 'ignore' });
  await up(`${MOCK}/System/Info/Public`); await requireMock(MOCK);
  const env = { ...process.env, ASPNETCORE_URLS: WEB, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off',
    FLACIE_RADIO_DIRECTORY: MOCK + '/__radio', FLACIE_CATALOG_REDIRECT: 'http://127.0.0.1:8197', FLACIE_WHISPER_URL: 'http://127.0.0.1:8198', FLACIE_DOWNLOADS: 'off', FLACIE_RATE_SCALE: '50',
    FLACIE_CACHE_MIN_FREE_MB: '1', FLACIE_CACHE_MIN_FREE_PERCENT: '0' };
  const start = async () => { const t = Date.now(); const w = spawn('dotnet', ['FLACie.Server.dll'], { cwd: DIRS[which], env, stdio: 'ignore' }); await up(`${WEB}/healthz`); w.ms = Date.now() - t; return w; };
  let web = await start(); put('server start, first time (ms)', web.ms);
  const browser = await chromium.launch({ args: ['--js-flags=--expose-gc', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }), cdp = await page.context().newCDPSession(page);
    await page.addInitScript(() => { const A = window.Audio; window.Audio = function (...a) { const el = new A(...a); (window.__audios ||= []).push(el); return el; }; window.__lcp = 0; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch { } });
    if (DRAW) await page.addInitScript(watchDrawing);
    await cdp.send('Performance.enable');
    if (LINE) {
      await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: LINE * 2, downloadThroughput: 4e6 / 8, uploadThroughput: 2e6 / 8 });
      await page.routeWebSocket(/_blazor/, (ws) => { const s = ws.connectToServer(); ws.onMessage((m) => setTimeout(() => s.send(m), LINE)); s.onMessage((m) => setTimeout(() => ws.send(m), LINE)); });
    }
    const met = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
    await page.goto(WEB + '/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
    const t0 = Date.now(), c0 = cpu(web.pid);
    await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    put('sign in to first page (ms)', Date.now() - t0);
    await attempt('sync', async () => {
      await page.goto(WEB + '/songs');
      for (;;) { const c = await page.evaluate(() => { const m = /([\d,]+)\s+songs/.exec(document.querySelector('.page-lede .sub, .page-head .sub')?.textContent ?? ''); return m ? Number(m[1].replace(/,/g, '')) : 0; }); if (c >= ITEMS) break; if (Date.now() - t0 > 90000) throw new Error('songs seen ' + c); await sleep(150); }
      put('whole library in after sign-in (ms)', Date.now() - t0); put('server CPU for that first sync (s)', cpu(web.pid) - c0);
    });
    for (const w of ['Done', 'Got it']) { const b = page.getByRole('button', { name: w, exact: true }); if (await b.count()) await b.first().click({ timeout: 2000 }).catch(() => { }); }
    await sleep(START || DRAW ? 5000 : 12000);
    if (DRAW) { await drawn(page, which, n, put, attempt); return; }
    const idleA = cpu(web.pid); await sleep(8000); put('server CPU, idle (% of a core)', (cpu(web.pid) - idleA) / 8 * 100); put('server memory after first sync (MB)', rss(web.pid));
    // pages, opened afresh: when the server's first byte came and when the biggest thing on the page was drawn
    for (const [name, url] of Object.entries(START ? {} : PAGES)) await attempt(name, async () => {
      const a = [], b = [], el = [];
      for (let i = 0; i < 4; i++) {
        await page.goto(WEB + url, { waitUntil: 'load' }); await sleep(900);
        const r = await page.evaluate(() => ({ ttfb: performance.getEntriesByType('navigation')[0].responseStart, lcp: window.__lcp, n: document.querySelectorAll('*').length }));
        if (i) { a.push(r.ttfb); if (r.lcp) b.push(r.lcp); el.push(r.n); }   // the first is a warm-up
      }
      put(`${name}: server answers (ms)`, median(a)); put(`${name}: drawn (ms)`, median(b)); put(`${name}: page elements`, median(el));
    });
    if (!START) await attempt('first visit size', async () => {
      const c2 = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: await page.context().storageState() }), p2 = await c2.newPage(), d2 = await c2.newCDPSession(p2);
      let bytes = 0, req = 0; await d2.send('Network.enable'); d2.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; req++; });
      await p2.goto(WEB + '/', { waitUntil: 'load' }); await sleep(2500); put('Home, nothing cached: downloaded (KB)', bytes / 1024); put('Home, nothing cached: requests', req); await c2.close();
    });
    if (!START) await attempt('albums scroll', async () => {
      await page.goto(WEB + '/albums'); await sleep(1500); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); const m = await met();
      const f = await page.evaluate(async () => { let last = performance.now(), slow = 0, all = 0; const end = last + 6000; await new Promise((ok) => { const go = (t) => { const d = t - last; last = t; all++; if (d > 50) slow++; scrollBy(0, 60); if (t < end) requestAnimationFrame(go); else ok(); }; requestAnimationFrame(go); }); return { slow, all }; });
      const e = await met(); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      put('scrolling Albums, 4x slower PC: busy (% of the time)', (e.TaskDuration - m.TaskDuration) / 6 * 100); put('scrolling Albums, 4x slower PC: frames over 50 ms (%)', f.slow / f.all * 100);
    });
    await attempt('play', async () => {
      await page.goto(WEB + '/songs'); const b = page.locator('.track button.track-main').first(); await b.waitFor(); await sleep(1500);
      const plays = () => page.waitForFunction(() => (window.__audios || []).some((a) => !a.paused && a.currentTime > 0 && a.readyState > 2 && a.src !== window.__was), null, { timeout: 15000, polling: 20 });
      const t = Date.now(); await b.click(); await plays(); put('tap a song to sound (ms)', Date.now() - t);
      const sk = []; for (let i = 0; i < 6; i++) { await sleep(2500); await page.evaluate(() => { window.__was = (window.__audios || []).find((a) => !a.paused)?.src; }); const s = Date.now(); await page.getByRole('button', { name: /^Next/ }).first().click(); await plays(); sk.push(Date.now() - s); }
      put('skip to sound (ms)', median(sk));
      // the press itself: how long the music goes on after Pause and after Next, and how long until Play is heard and a menu stands there
      const press = (label, until) => page.evaluate(async ([label, until]) => {
        const on = () => (window.__audios || []).some((a) => !a.paused && !a.muted && a.src), b = [...document.querySelectorAll('.player button')].find((x) => x.getAttribute('aria-label') === label && x.offsetParent); if (!b) return null;
        const was = document.querySelectorAll('.player [aria-expanded=true]').length, t = performance.now(); b.click();
        while (performance.now() - t < 5000) { if (until === 'menu' ? document.querySelectorAll('.player [aria-expanded=true]').length > was : on() === (until === 'sound')) return performance.now() - t; await new Promise(requestAnimationFrame); }
        return null;
      }, [label, until]);
      const all = { 'Pause to quiet (ms)': ['Pause', 'quiet'], 'Play to sound (ms)': ['Play', 'sound'], 'Next: the old song quiet (ms)': ['Next', 'quiet'], 'the bar\'s menu open (ms)': ['More player options', 'menu'] }, took = {};
      for (let i = 0; i < 4; i++) for (const [k, [label, until]] of Object.entries(all)) { await sleep(2500); (took[k] ??= []).push(await press(label, until)); if (until === 'menu') await page.keyboard.press('Escape'); }
      for (const k in took) put(k, median(took[k]));
    });
    const quiet = async (k) => { await sleep(3000); const a = await met(), s = cpu(web.pid); await sleep(8000); const b = await met(); put(`${k}: browser busy (% of the time)`, (b.TaskDuration - a.TaskDuration) / 8 * 100); put(`${k}: server CPU (% of a core)`, (cpu(web.pid) - s) / 8 * 100); };
    if (!START) await attempt('list playing', () => quiet('song playing, list on screen'));
    await attempt('now playing', async () => { const t = Date.now(); await page.getByRole('button', { name: 'Open Now Playing' }).first().click(); await page.locator('.ls-names h2').first().waitFor(); put('open Now Playing (ms)', Date.now() - t); await quiet('Now Playing open'); });
    await attempt('memory', async () => { await page.evaluate(() => window.gc?.()); put('browser memory, Now Playing open (MB)', (await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576); });
    put('server memory at the end (MB)', rss(web.pid));
    await attempt('restart', async () => { web.kill('SIGKILL'); await sleep(1500); web = await start(); put('server start, library saved (ms)', web.ms); const t = Date.now(); await page.goto(WEB + '/', { waitUntil: 'load' }); put('first Home after a restart (ms)', Date.now() - t); });
  } finally { await browser.close(); web.kill('SIGKILL'); mock.kill('SIGKILL'); await sleep(800); fs.rmSync(data, { recursive: true, force: true }); }
}
for (let i = 0; i < ROUNDS; i++) for (const w of i % 2 ? [...NAMES].reverse() : NAMES) { const t = Date.now(); try { await round(w, i + 1); } catch (e) { console.log(`${w} ${i + 1} FAILED ${e.message}`); } console.log(`${w} round ${i + 1}: ${Math.round((Date.now() - t) / 1000)} s`); }
fs.writeFileSync(OUT, JSON.stringify(got, null, 1));
const f = (v) => v == null ? '-' : v >= 100 ? Math.round(v) : v.toFixed(1), c = (a) => a ? `${f(median(a))} (${f(Math.min(...a))}..${f(Math.max(...a))})` : '-';
console.log(`ROW | | ${NAMES.join(' | ')}`);
for (const k of new Set(NAMES.flatMap((n) => Object.keys(got[n])))) console.log(`ROW | ${k} | ${NAMES.map((n) => c(got[n][k])).join(' | ')}`);
process.exit(0);
