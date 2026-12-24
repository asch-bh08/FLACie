// what a person sees on a page opened by its address, beside the browser's own "biggest thing drawn": ms from the server's answer
import { spawn } from 'node:child_process'; import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), { chromium } = createRequire(path.resolve(here, '../../tests/web-smoke/package.json'))('@playwright/test');
const [,, before, after, size] = process.argv, DIRS = { before, after }, MP = 8297, WP = 5391, MOCK = `http://127.0.0.1:${MP}`, WEB = `http://127.0.0.1:${WP}`, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const up = async (u) => { for (let i = 0; i < 600; i++) { try { if ((await fetch(u)).ok) return; } catch { } await sleep(100); } throw new Error('not up ' + u); }, res = {}, lcps = {};
for (let n = 0; n < 4; n++) for (const which of n % 2 ? ['after', 'before'] : ['before', 'after']) {
  const data = fs.mkdtempSync('/tmp/probe-'), kids = [spawn('node', [path.join(here, '../loadtest/mock.mjs'), '--port', MP, '--host', '127.0.0.1', '--items', 13000, '--latency', 15, '--played', 60, '--wavsec', 180].map(String), { stdio: 'ignore' })];
  await up(`${MOCK}/System/Info/Public`);
  kids.push(spawn('dotnet', ['FLACie.Server.dll'], { cwd: DIRS[which], stdio: 'ignore', env: { ...process.env, ASPNETCORE_URLS: WEB, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off', FLACIE_RADIO_DIRECTORY: MOCK + '/__radio', FLACIE_CATALOG_REDIRECT: 'http://127.0.0.1:8197', FLACIE_WHISPER_URL: 'http://127.0.0.1:8198', FLACIE_DOWNLOADS: 'off', FLACIE_RATE_SCALE: '50', FLACIE_CACHE_MIN_FREE_MB: '1', FLACIE_CACHE_MIN_FREE_PERCENT: '0' } }));
  await up(WEB + '/healthz'); const b = await chromium.launch();
  const ctx = await b.newContext(size === 'phone' ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => {
    window.__l = []; window.__s = {}; let last = 0; window.__slow = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) __l.push([Math.round(e.startTime), e.size, e.element?.className || e.element?.tagName || 'gone']); }).observe({ type: 'largest-contentful-paint', buffered: true });
    const op = (q) => { let o = 1; if (!q) return 0; for (let x = q; x && x !== document.documentElement; x = x.parentElement) o *= +getComputedStyle(x).opacity; return o; };
    const go = (t) => { if (last && t - last > 34) __slow += t - last; last = t; for (const [k, s] of [['top', '.sr-hero-title, .detail-head h1'], ['row', 'main .track']]) { const v = op(document.querySelector(s)); if (v > .3) __s[k + ' first seen'] ??= t; if (v < .95) delete __s[k + ' stays']; else __s[k + ' stays'] ??= t; } if (t < 2500) requestAnimationFrame(go); };
    requestAnimationFrame(go);
  });
  const p = await ctx.newPage(); await p.goto(WEB + '/login'); await p.locator('#jf-form summary').click(); await p.locator('#user').fill('tester'); await p.locator('#password').fill('pw'); await p.locator('#jf-form button[type="submit"]').click(); await p.waitForURL((u) => !u.pathname.startsWith('/login')); await sleep(9000);
  const album = await p.evaluate(async () => [...(await (await fetch('/albums')).text()).matchAll(/href="\/?(album[^"]+)"/g)][3][1].replaceAll('&amp;', '&'));
  for (const [k, u] of [['Search', '/search?q=song%205'], ['Album', '/' + album]]) for (let i = 0; i < 5; i++) {
    await p.goto(WEB + u, { waitUntil: 'load' }); await sleep(2600); if (!i) continue;
    const r = await p.evaluate(() => ({ a: performance.getEntriesByType('navigation')[0].responseStart, s: __s, l: __l, slow: __slow }));
    for (const [n2, v] of Object.entries(r.s)) ((res[`${k} | ${n2}`] ??= {})[which] ??= []).push(v - r.a);
    ((res[`${k} | biggest thing (LCP)`] ??= {})[which] ??= []).push(r.l.at(-1)[0] - r.a); ((res[`${k} | time in late frames`] ??= {})[which] ??= []).push(r.slow);
    const e = `${k} ${which}: ${r.l.at(-1)[2]} ${r.l.at(-1)[1]}`; lcps[e] = (lcps[e] ?? 0) + 1;
  }
  await b.close(); kids.forEach((x) => x.kill('SIGKILL')); await sleep(700); fs.rmSync(data, { recursive: true, force: true });
}
const f = (a) => { if (!a) return '-'; const s = [...a].sort((x, y) => x - y); return `${Math.round(s[s.length >> 1])} (${Math.round(s[0])}..${Math.round(s.at(-1))})`; };
for (const [k, v] of Object.entries(res)) console.log(`ROW | ${size} | probe ${k} | ${f(v.before)} | ${f(v.after)} |`); for (const [k, v] of Object.entries(lcps)) console.log(`ROW | ${size} | LCP element ${k} x${v}`); process.exit(0);
