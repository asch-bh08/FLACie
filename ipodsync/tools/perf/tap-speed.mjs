// What a tap on the website feels like from a phone away from home (4l1, 25 Dec): from the finger to the first new thing on the screen, to the whole page, to sound.
//   node tap-speed.mjs --dir <publish dir> [--before <publish dir>] [--latency 80] [--mbit 10] [--rounds 3] [--items 13000] [--only "Albums"] [--out file.json]
// The line is slowed by a small relay between the browser and the server, not by the browser: the browser's own throttle leaves the live connection (a
// WebSocket), which carries every tap, at full speed. Local mock server only. Windows and Linux. About a minute for one build.
//   --audio <file.flac>  the songs are this file: how soon a real one starts (the mock's own are tiny)
//   --server <ms>  how long the music server takes to begin an answer (15; one at home on a slow disk: 400 and more)
//   --only opened  the site opened again in a new tab, five times a round, nothing else
//   --mouse  a mouse that rests 0.3 s on a link and presses it, instead of a finger
//   --pages  only the steps between pages
//   --unasked  the build given as --before gets no page asked for at the press (4l1), so one build shows what that is worth. A finger rests 90 ms on a link
//   --cpu 4  the browser's processor so many times slower, as a phone's
//   --stop   a round ends after the step --only names
//   --trace  after each step, what went over the line and when (> to the server, < back, with sizes as the browser reads them)
//   new    the page's words are other words than before the tap      whole  nothing in it changed any more and its covers in sight are in
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from '../loadtest/require-mock.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const DIRS = Object.fromEntries([['before', arg('before')], ['after', arg('dir')]].filter(([, d]) => d)), LATENCY = +arg('latency', 80), MBIT = +arg('mbit', 10), ROUNDS = +arg('rounds', 3), ITEMS = +arg('items', 13000), ONLY = arg('only', ''), TRACE = process.argv.includes('--trace'), OUT = arg('out', '');
const { chromium } = createRequire(path.resolve(arg('smoke', path.join(here, '../../tests/web-smoke')), 'package.json'))('@playwright/test');
const kids = [], dirs = [], sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = () => { for (const k of kids) try { k.kill('SIGKILL'); } catch { } }; process.on('exit', clean); for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(1));
const up = async (u) => { for (let i = 0; i < 400; i++) { try { if ((await fetch(u)).ok) return; } catch { } await sleep(100); } throw new Error('not up ' + u); };
const median = (a) => { const s = [...a].sort((x, y) => x - y); return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2; };
const got = {}, put = (w, k, v) => { if (Number.isFinite(v)) ((got[k] ??= {})[w] ??= []).push(v); };

/** A line of LATENCY there and back and MBIT down, a quarter of that up, shared by everything that goes over it: every connection gets its turn, 16 KB at a
 *  time, and the sender is held once 96 KB of its own waits. (One queue for all, without that, let a song's download keep every tap's answer waiting for
 *  seconds, which a real line does not do.) */
function relay(from, to) {
  const lane = (mbit) => {
    const open = []; let free = 0, timer = 0;
    const pump = () => {
      timer = 0; const now = performance.now(); free = Math.max(free, now - 20);
      while (free <= now) {
        const l = open.find((x) => x.q.length && x.out.writableLength < 262144); if (!l) break;
        open.push(...open.splice(open.indexOf(l), 1));   // its turn is over
        let b = l.q.shift(); if (b.length > 16384) { l.q.unshift(b.subarray(16384)); b = b.subarray(0, 16384); }
        l.size -= b.length; if (l.size < 49152) l.src.resume(); free += b.length * 8 / (mbit * 1000);
        l.fly.push(b); setTimeout(() => { const x = l.fly.shift(); if (!l.out.destroyed) l.out.write(x); }, Math.max(0, free - now) + LATENCY / 2);
      }
      if (open.some((x) => x.q.length)) timer = setTimeout(pump, Math.max(1, free - performance.now()));
    };
    return (src, out) => {
      const l = { src, out, q: [], fly: [], size: 0 }; open.push(l); src.on('close', () => setTimeout(() => { const at = open.indexOf(l); if (at >= 0 && out.destroyed) open.splice(at, 1); }, 2000));
      src.on('data', (b) => { l.q.push(b); if ((l.size += b.length) > 98304) src.pause(); if (!timer) timer = setTimeout(pump, 0); });
      const last = () => l.q.length || l.fly.length ? setTimeout(last, 20) : out.end(); src.on('end', last); out.on('close', () => { l.q.length = 0; src.destroy(); });
    };
  };
  const down = lane(MBIT), upw = lane(MBIT / 4);
  const s = net.createServer((c) => {
    c.setNoDelay(true); const o = net.connect(to, '127.0.0.1'); o.setNoDelay(true); upw(c, o); down(o, c);
    c.on('error', () => o.destroy()); o.on('error', () => c.destroy());
  });
  return new Promise((ok) => s.listen(from, '127.0.0.1', ok));
}

// in the page: what happened when, counted from the finger
const watch = () => {
  // (--trace: what the page itself saw, in its own time: Playwright hears of a message late and in clumps)
  const L = window.__line = [], S = WebSocket.prototype.send; WebSocket.prototype.send = function (d) { if (!this.__heard) { this.__heard = 1; this.addEventListener('message', (e) => L.push([performance.now(), '<', e.data.byteLength ?? e.data.length])); } L.push([performance.now(), '>', d.byteLength ?? d.length]); return S.call(this, d); };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) L.push([e.startTime, 'busy', Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] }); } catch { }
  const A = window.Audio; window.Audio = function (...a) { const el = new A(...a); (window.__audios ||= []).push(el); return el; }; window.Audio.prototype = A.prototype;
  const words = () => { const m = document.querySelector('.np.ls') ?? document.querySelector('main'); return m ? m.textContent.replace(/\s+/g, ' ').slice(0, 1500) : ''; };
  const covers = () => [...document.images].every((i) => { if (i.complete) return true; const r = i.getBoundingClientRect(); return !(r.width && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth); });
  const sound = () => (window.__audios || []).find((a) => !a.paused && a.currentTime > 0 && a.readyState > 2);
  window.__arm = () => {
    const was = words(), src = sound()?.src; let t0 = 0, last = 0; const r = window.__r = {};
    const ob = new MutationObserver((l) => { if (l.some((m) => m.target.nodeType !== 1 || !m.target.closest('.player, .ls-seek, .topbar'))) last = performance.now(); }); const main = document.querySelector('.app') ?? document.body;
    const start = (e) => { if (t0) return; t0 = e.timeStamp || performance.now(); window.__t0 = t0; last = t0; ob.observe(main, { childList: true, subtree: true, characterData: true }); requestAnimationFrame(look); };
    const look = () => { const now = performance.now();
      if (r.fresh === undefined && words() !== was) r.fresh = now - t0;
      const s = sound(); if (r.sound === undefined && s && s.src !== src) r.sound = now - t0;
      if (!covers()) last = now;
      if (r.fresh !== undefined && now - last > 700) { r.whole = Math.max(last - t0, r.fresh); r.done = true; }
      if (now - t0 < 9000 && !(r.done && (r.sound !== undefined || now - t0 > 2500))) requestAnimationFrame(look); else { r.over = true; ob.disconnect(); }
    };
    for (const k of ['pointerup', 'keydown']) addEventListener(k, start, { capture: true, once: true }); window.__start = () => start({ timeStamp: performance.now() });
  };
};

async function build(which, i) {
  const MP = 8420 + i * 10, WP = MP + 1, LP = MP + 2, data = fs.mkdtempSync(path.join(os.tmpdir(), 'flacie-tap-')); dirs.push(data); const MOCK = `http://127.0.0.1:${MP}`, web = `http://127.0.0.1:${LP}`;
  kids.push(spawn('node', [path.join(here, '../loadtest/mock.mjs'), '--port', MP, '--host', '127.0.0.1', '--items', ITEMS, '--latency', arg('server', '15'), '--played', '60', '--wavsec', '180', ...(arg('audio') ? ['--audio', arg('audio')] : [])].map(String), { stdio: 'ignore', windowsHide: true })); await up(`${MOCK}/System/Info/Public`); await requireMock(MOCK);
  kids.push(spawn('dotnet', ['FLACie.Server.dll'], { cwd: DIRS[which], stdio: 'ignore', windowsHide: true, env: { ...process.env, ASPNETCORE_URLS: `http://127.0.0.1:${WP}`, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off',
    FLACIE_RADIO_DIRECTORY: MOCK + '/__radio', FLACIE_CATALOG_REDIRECT: 'http://127.0.0.1:8197', FLACIE_WHISPER_URL: 'http://127.0.0.1:8198', FLACIE_DOWNLOADS: 'off', FLACIE_RATE_SCALE: '50', FLACIE_CACHE_MIN_FREE_MB: '1', FLACIE_CACHE_MIN_FREE_PERCENT: '0' } }));
  await up(`http://127.0.0.1:${WP}/healthz`); await relay(LP, WP);
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] }), ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); await ctx.addInitScript(watch);
  const page = await ctx.newPage(); page.setDefaultTimeout(/opened/.test(ONLY || '') ? 30000 : 9000);
  if (which === 'before' && process.argv.includes('--unasked')) await page.route(() => true, (r) => r.request().headers()['x-ahead'] ? r.abort() : r.continue());
  const cdp = await ctx.newCDPSession(page), slow = +arg('cpu', 1), finger = async (l) => { if (process.argv.includes('--mouse')) { await l.scrollIntoViewIfNeeded(); await l.hover(); await sleep(300); await page.mouse.down(); await sleep(90); return page.mouse.up(); } await l.scrollIntoViewIfNeeded(); const b = await l.boundingBox(), at = [{ x: b.x + b.width / 2, y: b.y + Math.min(b.height / 2, 60) }]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at }); await sleep(90); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  let from = 0; const seen = [], note = (...a) => { if (from) seen.push([Date.now() - from, ...a].join(' ')); };
  if (TRACE) {
    page.on('websocket', (ws) => { ws.on('framereceived', (f) => note('<', f.payload.length, f.payload.length < 4000 ? String(f.payload).replace(/[^\x20-\x7e]+/g, ' ').slice(0, 110) : '')); ws.on('framesent', (f) => note('>', f.payload.length, String(f.payload).replace(/[^\x20-\x7e]+/g, ' ').slice(0, 80))); });
    page.on('request', (r) => note('> ask', r.url().replace(web, '').slice(0, 110))); page.on('response', (r) => note('< answer', r.status(), r.url().replace(web, '').slice(0, 80)));
  }
  await page.goto(web + '/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto(web + '/songs'); await sleep(6000);
  const go = async (p) => { await page.goto(web + p); await page.locator('html[data-live]').waitFor({ state: 'attached', timeout: 15000 }); for (const w of ['Done', 'Got it']) { const b = page.getByRole('button', { name: w, exact: true }); if (await b.count()) await b.first().click({ timeout: 1000 }).catch(() => { }); } await sleep(700); };
  const step = async (name, tap, { sound = false } = {}) => {
    if (ONLY && !name.includes(ONLY)) return tap();
    await page.evaluate(() => window.__arm()); if (slow > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow }); seen.length = 0; from = Date.now(); await tap(); await page.waitForFunction(() => window.__r.over || window.__r.done && (window.__r.sound !== undefined || !window.__needs), null, { timeout: 12000, polling: 50 }).catch(() => { });
    if (sound) await page.waitForFunction(() => window.__r.sound !== undefined, null, { timeout: 5000, polling: 50 }).catch(() => { });
    if (slow > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); const r = await page.evaluate(() => { const sent = window.__line.find((x) => x[1] === '>' && x[0] >= window.__t0); return { ...window.__r, sent: sent && sent[0] - window.__t0 }; }); if (sound) put(which, `${name}: sound`, r.sound); else { put(which, `${name}: asked`, r.sent); put(which, `${name}: new`, r.fresh); put(which, `${name}: whole`, r.whole); } await sleep(250); if (TRACE) { from = 0; console.log(`--- ${which} ${name}: ${JSON.stringify(r)}\n${seen.filter((x) => !/\/art\//.test(x)).slice(0, 60).join('\n')}`);
      console.log('in the page: ' + (await page.evaluate(() => window.__line.filter((x) => x[0] > window.__t0 - 200).sort((a, b) => a[0] - b[0]).map((x) => [Math.round(x[0] - window.__t0), ...x.slice(1)].join(' ')).slice(0, 60))).join(' | ')); }
    if (process.argv.includes('--stop')) throw new Error('that was the one step asked for');
  };
  const tab = (h) => () => finger(page.locator(`.rail-main a[href="${h}"]`));
  // the site opened again in a new tab: counted from the opening to Home standing there with a cover, and to the server's own Home (4l1, part 4). What the browser
  // had running for it is stopped first, as it is after half a minute
  const opening = async () => {
    const sw = await ctx.newCDPSession(page); await sw.send('ServiceWorker.enable').catch(() => { });
    await page.goto(web + '/', { timeout: 30000 }); await page.locator('html[data-live]').waitFor({ state: 'attached', timeout: 30000 }); const done = page.getByRole('button', { name: 'Done', exact: true }); if (await done.count()) await done.first().click();
    await sleep(12000);
    for (let i = 0; i < 5; i++) {
      await sw.send('ServiceWorker.stopAllWorkers').catch(() => { }); const p = await ctx.newPage();
      await p.addInitScript(() => { const T = window.__open = {}, see = () => { if (document.querySelector('body > .app .home-tri')) T.there ??= performance.now(); if ('live' in document.documentElement.dataset) T.live ??= performance.now(); const h = document.querySelector('.home-tri'), i = h && [...h.querySelectorAll('img')].some((x) => x.complete && x.naturalWidth && x.getBoundingClientRect().width); if (i) T.home ??= performance.now(); if (document.querySelector('body > .app .home-tri') && !document.querySelector('.home-last')) T.real ??= performance.now(); if (!T.real || !T.home || !T.live) requestAnimationFrame(see); }; requestAnimationFrame(see); });
      await p.goto(web + '/', { waitUntil: 'commit' }); await p.waitForFunction(() => window.__open?.real && window.__open?.home && window.__open?.live, null, { timeout: 15000, polling: 50 }).catch(() => { });
      const t = await p.evaluate(() => window.__open); put(which, 'The site opened: Home seen', t.home); put(which, "The site opened: the server's Home is in the page", t.there); put(which, 'The site opened: its buttons answer', t.live); put(which, "The site opened: the server's Home on the screen, its covers in", t.real); await sleep(1500); await p.close();
    }
  };
  return { round: async () => {
    if (/opened/.test(ONLY || '')) return opening();
    if (!/song/.test(ONLY || '')) {   // (only the song steps asked for: the rest is not walked)
    await go('/');
    await step('Library tab', tab('/library'));
    await step('Songs from Library', () => finger(page.locator('main a[href="/songs"]').first()));
    await step('Back to Library', () => page.evaluate(() => { window.__start?.(); history.back(); }));
    await step('Albums from Library', () => finger(page.locator('main a[href="/albums"]').first()));
    await step('An album', () => finger(page.locator('main a[href^="/album/"]').nth(2)));
    await step('Back to Albums', () => page.evaluate(() => { window.__start?.(); history.back(); }));
    await step('Search tab', tab('/search'));
    const box = page.locator('.topbar input, main input[type="search"], main input[type="text"]').filter({ visible: true }).first(); await box.tap(); await sleep(400);
    await step('A letter in Search', () => page.keyboard.type('s')); await step('More letters', () => page.keyboard.type('ong 12', { delay: 60 }));
    await step('Home tab', tab('/'));
    }
    if (process.argv.includes('--pages')) return;
    await go('/songs');
    await step('A song', () => page.locator('.track button.track-main').nth(3).tap(), { sound: true });
    await step('Next song', () => page.getByRole('button', { name: /^Next/ }).filter({ visible: true }).first().tap(), { sound: true });
    await step('Now Playing opens', () => page.getByRole('button', { name: 'Open Now Playing' }).tap());
  }, close: () => browser.close() };
}
const names = Object.keys(DIRS), b = Object.fromEntries(await Promise.all(names.map(async (w, i) => [w, await build(w, i)])));
for (let i = 0; i < ROUNDS; i++) for (const w of i % 2 ? [...names].reverse() : names) try { await b[w].round(); } catch (e) { console.log(`  ${w} round ${i + 1}: ${String(e.message).split('\n')[0]}`); }
const c = (a) => a ? `${Math.round(median(a))} (${Math.round(Math.min(...a))} to ${Math.round(Math.max(...a))})` : '-';
console.log(`${LATENCY} ms there and back, ${MBIT} Mbit, ${ROUNDS} rounds, ms: middle (lowest to highest)`); for (const [k, v] of Object.entries(got)) console.log(`| ${k} |${names.map((w) => ` ${c(v[w])} |`).join('')}`);
if (OUT) fs.writeFileSync(OUT, JSON.stringify(got));
for (const w of names) await b[w].close(); clean(); await sleep(400); for (const d of dirs) try { fs.rmSync(d, { recursive: true, force: true }); } catch { } process.exit(0);
