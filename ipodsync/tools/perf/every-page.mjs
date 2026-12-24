// Every page and the everyday actions of FLACie Web, two builds side by side, on a computer's size and a phone's (3y8). Linux; local mock server only.
//   node every-page.mjs --before <publish dir> --after <publish dir> [--rounds 3] [--items 13000] [--sizes desktop,phone] [--only regex] [--part 1/4|actions] [--out every-page.json]
// --part takes a quarter of the pages, or only the actions, so several machines can share the work (every-page.workflow.yml beside this file).
// Each round: a new mock, an empty data folder and a new browser; the builds take turns. A page: when the server answers, when its biggest thing is drawn,
// how much of the time the browser is busy and how many frames are late while it is scrolled (4x slower PC). An action: from the press, timed inside the
// page, to what it is for. A page not there after 12 s counts as 12000. Middle values are printed; WORSE = more than 10 % and more than the spread of the rounds.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from '../loadtest/require-mock.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const DIRS = { before: arg('before'), after: arg('after') }, ROUNDS = +arg('rounds', 3), ITEMS = +arg('items', 13000), OUT = arg('out', 'every-page.json'), only = new RegExp(arg('only', '.'), 'i'), PART = arg('part', ''), [NTH, OF] = PART.split('/').map(Number);
const { chromium } = createRequire(path.resolve(here, '../../tests/web-smoke/package.json'))('@playwright/test');
const MP = 8297, WP = 5391, MOCK = `http://127.0.0.1:${MP}`, WEB = `http://127.0.0.1:${WP}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), median = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : null; };
const up = async (u) => { for (let i = 0; i < 600; i++) { try { if ((await fetch(u)).ok) return; } catch { } await sleep(100); } throw new Error('not up ' + u); };
const all = new Set(); process.on('exit', () => { for (const k of all) try { k.kill('SIGKILL'); } catch { } }); for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(1));
const got = { before: {}, after: {} }, put = (w, k, v) => { if (v != null && Number.isFinite(v)) (got[w][k] ??= []).push(v); };

async function traceHome(browser, page, which, name) {
  if (name !== 'Home') return;
  await page.evaluate(() => scrollTo(0, 0)); await sleep(500);
  await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-v8.cpu_profiler'] });
  await page.evaluate(() => new Promise((ok) => { const end = performance.now() + 2000; const go = (t) => { scrollBy(0, 24); t < end ? requestAnimationFrame(go) : ok(); }; requestAnimationFrame(go); }));
  const ev = JSON.parse((await browser.stopTracing()).toString()).traceEvents, sum = {}, n = {}, fn = {};
  for (const e of ev) if (e.dur && e.ph === 'X') { sum[e.name] = (sum[e.name] ?? 0) + e.dur; n[e.name] = (n[e.name] ?? 0) + 1; if (e.name === 'FunctionCall') { const d = e.args.data ?? {}, k = `${(d.url ?? '').split('/').pop().split('?')[0]}:${d.lineNumber} ${d.functionName}`; fn[k] = (fn[k] ?? 0) + e.dur; } }
  for (const [k, v] of Object.entries(sum).sort((a, b) => b[1] - a[1]).slice(0, 24)) console.log(`TRACE ${which} ${k} ${(v / 1000).toFixed(1)} ms x${n[k]}`);
  for (const [k, v] of Object.entries(fn).sort((a, b) => b[1] - a[1]).slice(0, 10)) console.log(`TRACE ${which} fn ${k} ${(v / 1000).toFixed(1)} ms`);
  const c2 = await page.context().newCDPSession(page); let tree = null; c2.on('LayerTree.layerTreeDidChange', (e) => { if (e.layers) tree = e.layers; }); await c2.send('DOM.enable'); await c2.send('LayerTree.enable');
  for (const y of [0, 700, 1400]) {
    await page.evaluate((v) => scrollTo(0, v), y); await sleep(700); const by = {}, seen = {};
    for (const l of tree ?? []) { let why = '', who = ''; try { why = (await c2.send('LayerTree.compositingReasons', { layerId: l.layerId })).compositingReasonIds.join('+'); } catch { } try { if (l.backendNodeId) { const { object } = await c2.send('DOM.resolveNode', { backendNodeId: l.backendNodeId }); who = (await c2.send('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: 'function(){return (this.className?.baseVal ?? this.className ?? this.nodeName) + "<" + (this.parentElement?.className ?? "")}', returnByValue: true })).result.value; } } catch { }
      const k = `${String(who).slice(0, 60)} [${why}]${l.drawsContent ? '' : ' empty'}`; by[k] = (by[k] ?? 0) + 1; seen[k] = Math.round((seen[k] ?? 0) + l.width * l.height / 1000); }
    console.log(`TRACE ${which} y=${y} layers ${tree?.length}`); for (const [k, v] of Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 22)) console.log(`TRACE ${which} y=${y} L x${v} ${seen[k]}k ${k}`);
  }
  console.log(`TRACE ${which} anims`, JSON.stringify(await page.evaluate(() => { const c = {}; for (const a of document.getAnimations()) if (a.playState === 'running') { const k = (a.animationName ?? a.transitionProperty) + ' ' + String(a.effect?.target?.className).slice(0, 30); c[k] = (c[k] ?? 0) + 1; } return c; })));
}
async function round(which, n, size) {
  const data = fs.mkdtempSync('/tmp/flacie-every-'), kids = [];
  kids.push(spawn('node', [path.join(here, '../loadtest/mock.mjs'), '--port', MP, '--host', '127.0.0.1', '--items', ITEMS, '--latency', '15', '--played', '60', '--wavsec', '180'].map(String), { stdio: 'ignore' }));
  await up(`${MOCK}/System/Info/Public`); await requireMock(MOCK, 'the mock library');
  kids.push(spawn('dotnet', ['FLACie.Server.dll'], { cwd: DIRS[which], stdio: 'ignore', env: { ...process.env, ASPNETCORE_URLS: WEB, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off',
    FLACIE_RADIO_DIRECTORY: MOCK + '/__radio', FLACIE_CATALOG_REDIRECT: 'http://127.0.0.1:8197', FLACIE_WHISPER_URL: 'http://127.0.0.1:8198', FLACIE_DOWNLOADS: 'off', FLACIE_RATE_SCALE: '50', FLACIE_CACHE_MIN_FREE_MB: '1', FLACIE_CACHE_MIN_FREE_PERCENT: '0' } }));
  kids.forEach((k) => all.add(k));
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  try {
    await up(WEB + '/healthz');
    const phone = size === 'phone', ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } });
    let page, cdp;
    // a page that never answers holds its tab: the next one gets a new tab, still signed in
    const tab = async () => { const old = page; page = await ctx.newPage(); page.setDefaultTimeout(12000); cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable'); await old?.close().catch(() => { }); };
    await ctx.addInitScript(() => {
      const play = HTMLMediaElement.prototype.play; window.__p = new Set(); HTMLMediaElement.prototype.play = function () { window.__p.add(this); return play.apply(this, arguments); };
      window.__lcp = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
      // timed from the press inside the page: the first frame in which the goal is there
      window.__time = (press, goal) => new Promise((ok) => { const seen = goal(), t = performance.now(); press(); const go = () => { const v = goal(); if (v && (v !== seen || seen === true)) { ok(performance.now() - t); return; } if (performance.now() - t > 9000) { ok(null); return; } requestAnimationFrame(go); }; requestAnimationFrame(go); });
    });
    await tab();
    const say = (k, e) => console.log(`   ${which} ${n} ${size}: ${k}: ${String(e.message ?? e).split('\n')[0].slice(0, 130)}`), attempt = async (k, f) => { if (only.test(k)) try { await f(); } catch (e) { say(k, e); if (/page\.goto: Timeout/.test(e.message)) { put(which, K(`${k}: drawn (ms)`), 12000); await tab(); await sleep(3000); await page.goto(WEB + '/settings').catch(() => { }); } } };
    const K = (k) => `${size} | ${k}`;
    await page.goto(WEB + '/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
    await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    await sleep(9000); await page.goto(WEB + '/'); await sleep(1500);
    for (const w of ['Done', 'Got it']) { const b = page.getByRole('button', { name: w, exact: true }); if (await b.count()) await b.first().click({ timeout: 2000 }).catch(() => { }); }
    const link = async (from, start) => page.evaluate(async ([f, s]) => { const h = await (await fetch(f)).text(); const m = [...h.matchAll(/href="\/?([^"]+)"/g)].map((x) => x[1].replaceAll('&amp;', '&')).filter((x) => x.startsWith(s)); return m[Math.min(3, m.length - 1)]; }, [from, start]);
    const PAGES = { Home: '/', Library: '/library', Songs: '/songs', Albums: '/albums', Artists: '/artists', Genres: '/genres', Playlists: '/playlists', 'Liked songs': '/favorites', Recent: '/recent', Album: await link('/albums', 'album/'), Artist: await link('/artists', 'artist/'), Genre: await link('/genres', 'genre/'),
      'Search, empty': '/search', 'Search, results': '/search?q=song%205', Charts: '/charts', Radio: '/radio', 'Radio station': '/radio/station/Chill', Stations: '/stations', Devices: '/devices', Jam: '/jam', 'Listen together': '/together', Settings: '/settings', Account: '/account', Downloads: '/downloads', Import: '/import',
      'Server admin': '/admin', Dashboard: '/dashboard', 'Audio test': '/headphones', 'Car mode': '/car', Retro: '/retro' };
    const met = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
    for (const [name, url] of Object.entries(PAGES).filter(([k]) => k === "Home").filter((_, i) => PART !== 'actions' && (!OF || i % OF === NTH - 1))) await attempt(name, async () => {
      if (!url) throw new Error('no such link'); const a = [], b = [];
      for (let i = 0; i < 3; i++) { await page.goto(WEB + (url.startsWith('/') ? url : '/' + url), { waitUntil: 'load' }); await sleep(1000); const r = await page.evaluate(() => [performance.getEntriesByType('navigation')[0].responseStart, window.__lcp]); if (i) { a.push(r[0]); if (r[1]) b.push(r[1]); } }
      put(which, K(`${name}: server answers (ms)`), median(a)); put(which, K(`${name}: drawn (ms)`), median(b));
      if (await page.evaluate(() => document.documentElement.scrollHeight - innerHeight) < 300) return;
      await sleep(800); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); const m = await met();
      const f = await page.evaluate(() => new Promise((ok) => { let last = performance.now(), slow = 0, all = 0; const end = last + 2000; const go = (t) => { const d = t - last; last = t; all++; if (d > 50) slow++; scrollBy(0, 24); t < end ? requestAnimationFrame(go) : ok(slow / all * 100); }; requestAnimationFrame(go); }));
      await traceHome(browser, page, which, name); const e = await met(); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); put(which, K(`${name}: scrolling, browser busy (%)`), (e.TaskDuration - m.TaskDuration) / 2 * 100); put(which, K(`${name}: scrolling, late frames (%)`), f);
    });
    if (OF) return;
    // the actions, a few times each; what is pressed and what must then be there exist in both builds
    const act = async (name, times, before, press, goal) => attempt(name, async () => { const t = []; for (let i = 0; i < times; i++) { await before(i); t.push(await page.evaluate(([p, g, i]) => window.__time(new Function('i', p).bind(null, i), new Function('i', 'return ' + g).bind(null, i)), [press, goal, i])); await sleep(900); } if (t.every((x) => x == null)) throw new Error('never happened'); put(which, K(name), median(t)); });
    const at = (u) => async () => { await page.goto(WEB + u); await sleep(2200); };
    const sound = "([...window.__p].some(a => !a.paused && !a.muted && a.currentTime > 0.02 && a.readyState > 2) && [...window.__p].filter(a => !a.paused).map(a => a.src).join())";
    for (const [name, to, on] of [['Library', '/library', '/'], ['Search', '/search', '/'], ['Settings', '/settings', '/'], ['Devices', '/devices', '/'], ['Home', '/', '/settings']])
      await act(`go to ${name} (ms)`, 3, at(on), `window.__top = () => (document.querySelector('main')?.innerText ?? '').trim().slice(0, 40); window.__old = window.__top(); document.querySelector('.rail a[href="${to}"]').click()`,
        // (the new page's own top, not only its address: the old page is still on the screen while the address already is the new one, which made a build that swaps them later look quicker)
        `location.pathname === '${to}' && window.__top().length > 5 && window.__top() !== window.__old`);
    await act('open an album from Albums (ms)', 3, at('/albums'), `document.querySelectorAll('main a[href*="album/"]')[i + 2].click()`, `location.pathname.startsWith('/album/') && !!document.querySelector('main .track')`);
    await act('tap a song to sound (ms)', 3, at('/songs'), `document.querySelectorAll('.track button.track-main')[i + 2].click()`, sound);
    await act('Next to sound (ms)', 5, async () => { }, `document.querySelector('.player button[aria-label^="Next"]').click()`, sound);
    await act('pause (ms)', 3, async (i) => { if (i) { await page.evaluate(() => [...window.__p].find((a) => a.src)?.play()); await sleep(600); } }, `[...document.querySelectorAll('.player button')].find(b => /^Pause/.test(b.getAttribute('aria-label') ?? '')).click()`, `[...window.__p].every(a => a.paused)`);
    await act("open a song's menu (ms)", 3, at('/songs'), `document.querySelectorAll('.track button[aria-haspopup="menu"], .track button[aria-label^="More"]')[i + 1].click()`, `!!document.querySelector('[role=menu]')?.getBoundingClientRect().height`);
    await act('like a song (ms)', 3, async () => { }, `(window.__h = document.querySelectorAll('.track button[aria-label*="liked songs"], .track button[aria-label*="favourites"]')[i + 4], window.__w = window.__h.getAttribute('aria-label'), window.__h.click())`, `window.__h && window.__h.getAttribute('aria-label') !== window.__w`);
    await act('open Now Playing (ms)', 3, async (i) => { await at('/songs')(); await page.locator('.track button.track-main').nth(i).click(); await sleep(1500); }, `[...document.querySelectorAll('.player button')].find(b => /^Open Now Playing/.test(b.getAttribute('aria-label') ?? '')).click()`, `!!document.querySelector('.ls-names h2')`);
    await attempt('type a search', async () => { await at('/search')(); const box = page.locator('main input[type="search"], .topbar input').first(); const t = []; for (const q of ['song 12', 'artist 01', 'album 7']) { await box.fill(''); await sleep(600); const was = Date.now(); await box.pressSequentially(q, { delay: 30 }); await page.waitForFunction((s) => [...document.querySelectorAll('main .track, main .result, main [class*=result]')].some((e) => e.innerText?.toLowerCase().includes(s.split(' ')[1])), q, { polling: 'raf' }); t.push(Date.now() - was - q.length * 30); } put(which, K('type a search, last letter to results (ms)'), median(t)); });
  } finally { await browser.close(); for (const k of kids) k.kill('SIGKILL'); await sleep(700); fs.rmSync(data, { recursive: true, force: true }); }
}
for (const size of arg('sizes', 'desktop,phone').split(',')) for (let i = 0; i < ROUNDS; i++) for (const w of (i % 2 ? ['after', 'before'] : ['before', 'after']).filter((x) => DIRS[x])) { const t = Date.now(); try { await round(w, i + 1, size); } catch (e) { console.log(`${w} ${i + 1} ${size} FAILED ${String(e.message).split('\n')[0]}`); } console.log(`${w} round ${i + 1} ${size}: ${((Date.now() - t) / 1000).toFixed(0)} s`); fs.writeFileSync(OUT, JSON.stringify(got, null, 1)); }
const f = (v) => v == null ? '-' : v >= 20 ? Math.round(v) : v.toFixed(1), c = (a) => a ? `${f(median(a))} (${f(Math.min(...a))}..${f(Math.max(...a))})` : '-';
for (const k of new Set([...Object.keys(got.before), ...Object.keys(got.after)])) { const b = got.before[k], a = got.after[k], worse = a && b && median(a) > median(b) * 1.1 && median(a) - median(b) > 3 && Math.min(...a) > median(b); console.log(`ROW | ${k} | ${c(b)} | ${c(a)} |${worse ? ' WORSE' : ''}`); }
if (process.env.GITHUB_ACTIONS) { const m = (a) => a ? [median(a), Math.min(...a), Math.max(...a)].map((x) => +x.toFixed(1)).join(' ') : '-'; console.log(`::notice title=every-page ${arg('sizes', '')} ${PART}::${[...new Set([...Object.keys(got.before), ...Object.keys(got.after)])].map((k) => `${k} ¦ ${m(got.before[k])} ¦ ${m(got.after[k])}`).join('%0A').replace(/%(?!0A)/g, '%25')}`); }
process.exit(0);
