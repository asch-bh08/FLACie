// What a first sign-in after a server start and the first drawing of the list pages are made of: two builds in turns (4i2, 25 Dec). Linux; local mock server only.
//   node first-moments.mjs --before <publish dir> --after <publish dir> [--rounds 4] [--items 13000]
// Every round starts each server anew on an empty data folder. Signing in is split into the server's answer to the form, Home's first byte, its last one and the load; a
// second person's sign-in shows what only the first pays. Songs, Albums and Artists: first letters seen, the largest thing drawn, and what that was.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from '../loadtest/require-mock.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const DIRS = { before: arg('before'), after: arg('after') }, ROUNDS = +arg('rounds', 4), ITEMS = +arg('items', 13000), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { chromium } = createRequire(path.resolve(here, '../../tests/web-smoke/package.json'))('@playwright/test');
const MP = 8296, WP = 5390, MOCK = `http://127.0.0.1:${MP}`, WEB = `http://127.0.0.1:${WP}`, got = {}, last = {};
const put = (w, k, v) => { if (Number.isFinite(v)) ((got[k] ??= {})[w] ??= []).push(v); }, median = (a) => { const s = [...a].sort((x, y) => x - y); return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2; };
const up = async (u) => { for (let i = 0; i < 600; i++) { try { if ((await fetch(u)).ok) return; } catch { } await sleep(50); } throw new Error('not up ' + u); };
const gone = (p) => new Promise((r) => { if (p.exitCode != null || p.signalCode) return r(); p.once('exit', r); p.kill('SIGKILL'); });

async function round(w) {
  const data = fs.mkdtempSync('/tmp/flacie-first-');
  const mock = spawn('node', [path.join(here, '../loadtest/mock.mjs'), '--port', MP, '--host', '127.0.0.1', '--items', ITEMS, '--latency', '15', '--played', '60'].map(String), { stdio: 'ignore' });
  await up(`${MOCK}/System/Info/Public`); await requireMock(MOCK);
  const web = spawn('dotnet', ['FLACie.Server.dll'], { cwd: DIRS[w], stdio: 'ignore', env: { ...process.env, ASPNETCORE_URLS: WEB, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data,
    FLACIE_WEB_PLAYLISTS: 'off', FLACIE_RADIO_DIRECTORY: MOCK + '/__radio', FLACIE_CATALOG_REDIRECT: 'http://127.0.0.1:8197', FLACIE_WHISPER_URL: 'http://127.0.0.1:8198', FLACIE_DOWNLOADS: 'off', FLACIE_RATE_SCALE: '50', FLACIE_CACHE_MIN_FREE_MB: '1', FLACIE_CACHE_MIN_FREE_PERCENT: '0' } });
  await up(`${WEB}/healthz`);
  const browser = await chromium.launch();
  try {
    let page;
    for (const who of ['first', 'second']) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); page = await ctx.newPage();
      await page.addInitScript(() => { window.__big = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__big.push([Math.round(e.startTime), Math.round(e.size), (e.element?.tagName ?? '') + '.' + (e.element?.className ?? ''), (e.element?.textContent ?? '').trim().slice(0, 30)]); }).observe({ type: 'largest-contentful-paint', buffered: true }); });
      await page.goto(WEB + '/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await sleep(500);
      const post = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/auth/')).then((r) => { const t = r.request().timing(); return t.responseStart; });
      const t0 = Date.now(); await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login')); put(w, `${who} sign-in: whole (ms)`, Date.now() - t0);
      put(w, `${who} sign-in: the form's answer (ms)`, await post);
      const n = await page.evaluate(() => { const e = performance.getEntriesByType('navigation')[0], late = performance.getEntriesByType('resource').filter((x) => x.responseEnd <= e.loadEventStart).sort((a, b) => b.responseEnd - a.responseEnd).slice(0, 6).map((x) => `${Math.round(x.startTime)}-${Math.round(x.responseEnd)} ${new URL(x.name).pathname.slice(0, 50)}`);
        return { from: e.redirectEnd || e.fetchStart, first: e.responseStart, end: e.responseEnd, dom: e.domContentLoadedEventEnd, load: e.loadEventStart, n: performance.getEntriesByType('resource').length, late }; });
      put(w, `${who} sign-in: Home's first byte (ms)`, n.first - n.from); put(w, `${who} sign-in: Home's last byte (ms)`, n.end - n.from); put(w, `${who} sign-in: page read (ms)`, n.dom - n.from); put(w, `${who} sign-in: loaded (ms)`, n.load - n.from); put(w, `${who} sign-in: files asked for`, n.n); last[`${w} ${who} sign-in`] = n.late;
      if (who === 'first') await sleep(4000);
    }
    for (const p of ['/songs', '/albums', '/artists']) for (let i = 0; i < 5; i++) {
      await page.goto(WEB + p, { waitUntil: 'load' }); await sleep(700);
      const r = await page.evaluate(() => ({ first: performance.getEntriesByName('first-contentful-paint')[0]?.startTime, byte: performance.getEntriesByType('navigation')[0].responseStart, end: performance.getEntriesByType('navigation')[0].responseEnd, big: window.__big, css: Math.max(0, ...performance.getEntriesByType('resource').filter((e) => /\.css/.test(e.name)).map((e) => e.responseEnd)), size: performance.getEntriesByType('navigation')[0].decodedBodySize / 1024, n: document.querySelectorAll('*').length }));
      if (!i) continue;
      put(w, `${p}: first byte (ms)`, r.byte); put(w, `${p}: last byte (ms)`, r.end); put(w, `${p}: styles in (ms)`, r.css); put(w, `${p}: first letters (ms)`, r.first); put(w, `${p}: largest thing (ms)`, r.big.at(-1)?.[0]); put(w, `${p}: page (KB)`, r.size); put(w, `${p}: elements`, r.n); last[`${w} ${p}`] = r.big;
    }
  } finally { await browser.close(); await gone(web); await gone(mock); fs.rmSync(data, { recursive: true, force: true }); }
}
for (let i = 0; i < ROUNDS; i++) for (const w of i % 2 ? ['after', 'before'] : ['before', 'after']) try { await round(w); } catch (e) { console.log(`  ${w}: ${String(e.message).split('\n')[0]}`); }
const c = (a) => a ? `${Math.round(median(a))} (${Math.round(Math.min(...a))} to ${Math.round(Math.max(...a))})` : '-';
for (const [k, v] of Object.entries(got)) console.log(`| ${k} | ${c(v.before)} | ${c(v.after)} |`);
for (const [k, v] of Object.entries(last)) console.log(k, JSON.stringify(v));
process.exit(0);
