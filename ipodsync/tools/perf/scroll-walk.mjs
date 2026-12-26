// How smoothly every web page scrolls (3g1). Starts the mock library (--songs, 14000) and a published FLACie on this computer, scrolls each page
// down and up with the wheel's own gesture on a slowed CPU (--cpu 4), and prints one line a page:
//   frames over 25 ms, the slowest frame, the browser's work per second of scrolling (all / style / layout / script, ms), long tasks, style passes, nodes
//   node tools/perf/scroll-walk.mjs --pub <folder with FLACie.Server.dll> [--size desktop|phone] [--pages /,/albums] [--cpu 4] [--json out.json]
//   --css "...": extra styles on every page, to find out what a rule costs (run with and without)
//   --drop "regex": takes out every style rule whose selector matches, for the same question
//   --rules: instead of the numbers, the style rules that cost the browser most on each page (their own time, how often tried and matched)
//   --slowest: the longest tasks while the page scrolls, and what they were spent on
//   --open: instead of scrolling, how each page opens from Settings: the longest tasks of the first two seconds and what they were spent on
// PW_CHROMIUM: a Chrome already on the machine. Only ever talks to its own servers on 127.0.0.1. About a minute for the whole set.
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
const pub = path.resolve(arg('pub', path.join(smoke, '.pub-smoke'))), CPU = +arg('cpu', 4), phone = arg('size', 'desktop') === 'phone';
const PAGES = arg('pages', '/,/library,/songs,/albums,/artists,/artist/Hires%20Lab,/favorites,/recent,/radio,/devices,/settings').split(',').map((p) => p.replace(/^[A-Z]:.*?\/Git\//i, '/'));   // (Git Bash turns / into its own folder)
//   --anims: also which style animations run while the page scrolls (how many, name, where, tied to time or to scrolling)
const rules = process.argv.includes('--rules'), slowest = process.argv.includes('--slowest');
const port = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const M = await port(), W = await port(), X = await port(), mock = `http://127.0.0.1:${M}`, base = `http://127.0.0.1:${W}`, data = fs.mkdtempSync(path.join(os.tmpdir(), 'flacie-scroll-'));
const kids = []; process.on('exit', () => { for (const k of kids) try { k.kill('SIGKILL'); } catch { } });
const start = (cmd, args, cwd, env) => kids.push(spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: 'ignore', windowsHide: true }));
const up = async (u) => { for (let i = 0; i < 300; i++) { try { if ((await fetch(u)).ok) return; } catch { } await new Promise((r) => setTimeout(r, 200)); } throw new Error('did not start: ' + u); };
start(process.execPath, ['mock-jellyfin.mjs'], smoke, { PORT: String(M), BIG_SONGS: arg('songs', '14000') }); await up(`${mock}/__mock`); await requireMock(mock, 'the mock library');
start('dotnet', ['FLACie.Server.dll'], pub, { ASPNETCORE_URLS: base, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: mock, FLACIE_JELLYFIN_INTERNAL_URL: mock, FLACIE_DATA: data,
  FLACIE_WEB_PLAYLISTS: 'off', FLACIE_RADIO_DIRECTORY: `${mock}/__radio`, FLACIE_WHISPER_URL: `http://127.0.0.1:${X}`, FLACIE_CATALOG_REDIRECT: `http://127.0.0.1:${X}`, FLACIE_RATE_SCALE: '50' }); await up(`${base}/healthz`);

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const vp = phone ? { width: 390, height: 844 } : { width: 1440, height: 900 };
const ctx = await browser.newContext({ viewport: vp, baseURL: base, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
await ctx.route((u) => u.hostname !== '127.0.0.1' && /^https?:$/.test(u.protocol), (r) => r.abort());
const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page); page.setDefaultTimeout(30_000);
await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForTimeout(2500);
const done = page.locator('.admin-guide').getByRole('button', { name: 'Done' }); if (await done.isVisible()) await done.click();
page.on('console', (m) => { if (m.text().startsWith('look: ')) console.log('   ' + m.text()); });   // (what a --js change has to say while the page moves)
await cdp.send('Performance.enable');
const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
// (Home puts its shelves in a few seconds after it opens: a page is measured once it has stopped growing for a second and a half, 15 s at most)
const steady = async () => { let n = -1, same = 0; for (let i = 0; i < 30 && same < 3; i++) { await page.waitForTimeout(500); const k = await page.evaluate(() => document.getElementsByTagName('*').length); same = Math.abs(k - n) < 20 ? same + 1 : 0; n = k; } };
const out = []; let dropped = 0;
console.log(`${phone ? 'phone' : 'desktop'}, CPU slowed ${CPU}x`); console.log('page                  >25ms  slowest | work ms/s: all style layout script | long tasks | styles/s nodes');
// the longest tasks after a mark, and what they were spent on
const longest = (ev, mark, p) => {
  const main = ev.find((e) => e.name === mark), t0 = main?.ts ?? 0;
  const mine = ev.filter((e) => e.ph === 'X' && e.pid === main?.pid && e.tid === main?.tid && e.ts >= t0), tasks = mine.filter((e) => /RunTask$/.test(e.name) && e.dur > 50_000).filter((e, i, l) => !l.some((o, j) => j < i && Math.abs(o.ts - e.ts) < 1000)).sort((x, y) => y.dur - x.dur);
  console.log(`${p}: ${tasks.length} tasks over 50 ms, ${Math.round(tasks.reduce((n, e) => n + e.dur, 0) / 1000)} ms together`);
  for (const t of tasks.slice(0, 5)) {
    const kids = mine.filter((e) => e !== t && e.ts >= t.ts && e.ts + e.dur <= t.ts + t.dur && !/RunTask$/.test(e.name)).sort((x, y) => y.dur - x.dur).slice(0, 7);
    console.log(`   at ${Math.round((t.ts - t0) / 1000)} ms, ${Math.round(t.dur / 1000)} ms: ` + kids.map((e) => `${e.name}${e.args?.elementCount ? '/' + e.args.elementCount : ''}${e.args?.data?.functionName ? ' ' + e.args.data.functionName : ''}${e.args?.data?.url ? ' ' + e.args.data.url.split('/').pop().slice(0, 30) + ':' + e.args.data.lineNumber : ''} ${Math.round(e.dur / 1000)}`).join(', '));
  }
};
if (process.argv.includes('--open')) for (const p of PAGES) {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await page.goto(p === '/settings' ? '/library' : '/settings'); await steady();
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await browser.startTracing(page, { categories: ['blink.user_timing', 'toplevel', 'devtools.timeline', 'disabled-by-default-devtools.timeline'] });
  await page.evaluate((h) => { performance.mark('open-start'); window.Blazor.navigateTo(h); }, p); await page.waitForTimeout(2000 + 500 * CPU);
  longest(JSON.parse((await browser.stopTracing()).toString()).traceEvents, 'open-start', p);
}
else for (const p of PAGES) {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await page.goto(p); await steady(); if (arg('css')) await page.addStyleTag({ content: arg('css') }); if (arg('drop')) dropped = await page.evaluate((re) => {
    const r = new RegExp(re); let n = 0;
    const walk = (box) => { for (let i = box.cssRules.length - 1; i >= 0; i--) { const x = box.cssRules[i]; if (x.selectorText && r.test(x.selectorText)) { box.deleteRule(i); n++; } else if (x.cssRules) walk(x); } };
    for (const s of document.styleSheets) try { walk(s); } catch { } return n; }, arg('drop'));
  if (arg('js')) console.log(await page.evaluate(`(${fs.readFileSync(arg('js'), 'utf8')})()`));   // --js: a change tried in the page itself, before anything is built
  await page.waitForTimeout(400);
  const tall = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  if (process.argv.includes('--anims')) for (const l of await page.evaluate(() => { const m = {}; for (const a of document.getAnimations()) { if (a.playState !== 'running') continue; const t = a.effect?.target, n = `${a.animationName || a.transitionProperty || 'script'} on ${a.effect?.pseudoElement ?? ''}${t?.tagName.toLowerCase()}.${String(t?.getAttribute?.('class') ?? '').split(' ').slice(0, 2).join('.')} (${a.timeline instanceof DocumentTimeline ? 'time' : 'scroll'}: ${[...new Set(a.effect.getKeyframes().flatMap((k) => Object.keys(k)))].filter((k) => !/^(offset|easing|composite|computedOffset)$/.test(k)).join(' ')})`; m[n] = (m[n] ?? 0) + 1; } return Object.entries(m).sort((x, y) => y[1] - x[1]).slice(0, 14).map(([k, v]) => `   ${v} x ${k}`); })) console.log(l);
  if (tall < 100) { console.log(`${p.padEnd(22)}nothing to scroll`); continue; }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await page.evaluate(() => { const g = (window.__g = { f: [], l: 0, on: true }); let t = performance.now(); const tick = (n) => { g.f.push(n - t); t = n; if (g.on) requestAnimationFrame(tick); }; requestAnimationFrame((n) => { t = n; requestAnimationFrame(tick); });
    new PerformanceObserver((l) => { g.l += l.getEntries().length; }).observe({ entryTypes: ['longtask'] }); });
  if (rules) await browser.startTracing(page, { categories: ['disabled-by-default-devtools.timeline.invalidationTracking', 'devtools.timeline', 'disabled-by-default-blink.debug', 'disabled-by-default-devtools.timeline'] });
  if (process.argv.includes('--script')) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }   // --script: which functions the script time is
  if (slowest) { await browser.startTracing(page, { categories: ['blink.user_timing', 'toplevel', 'devtools.timeline', 'disabled-by-default-devtools.timeline'] }); await page.evaluate(() => { performance.mark('scroll-start'); }); }
  const a = await metrics(), t0 = Date.now(), far = Math.min(tall, 2400);
  await page.evaluate(() => { const w = (window.__moved = { n: 0, far: 0 }); addEventListener('scroll', () => { w.n++; w.far = Math.max(w.far, scrollY); }, { passive: true }); });
  for (const dy of [-far, far]) await cdp.send('Input.synthesizeScrollGesture', { x: vp.width * .6, y: vp.height * (dy < 0 ? .8 : .3), yDistance: dy, speed: 1600, gestureSourceType: 'mouse' });
  if (process.argv.includes('--script')) {
    const { profile: P } = await cdp.send('Profiler.stop'), by = new Map(P.nodes.map((n) => [n.id, { ...n, own: 0 }])), up = new Map(); for (const n of P.nodes) for (const c of n.children ?? []) up.set(c, n.id);
    P.samples.forEach((id, i) => { by.get(id).own += P.timeDeltas[i] / 1000; }); const own = new Map(), all = new Map();
    const name = (n) => `${n.callFrame.functionName || '(unnamed)'} ${n.callFrame.url.split('/').pop().split('?')[0]}:${n.callFrame.lineNumber + 1}:${n.callFrame.columnNumber + 1}`;
    for (const n of by.values()) { if (!n.own || /^\((idle|program|root)\)/.test(n.callFrame.functionName)) continue; own.set(name(n), (own.get(name(n)) ?? 0) + n.own); const seen = new Set(); for (let i = n.id; i; i = up.get(i)) { const k = name(by.get(i)); if (!seen.has(k)) { seen.add(k); all.set(k, (all.get(k) ?? 0) + n.own); } } }
    for (const [what, m] of [['with what it calls', all], ['itself', own]]) for (const [k, v] of [...m].sort((x, y) => y[1] - x[1]).slice(0, 16)) console.log(`   ${v.toFixed(0).padStart(6)} ms ${what}  ${k}`);
  }
  if (slowest) { longest(JSON.parse((await browser.stopTracing()).toString()).traceEvents, 'scroll-start', p); continue; }
  // (26 Dec: at phone size a 'touch' gesture moved no page at all in this browser, and the numbers were those of a page at rest)
  const moved = await page.evaluate(() => window.__moved); if (moved.far < far / 2) console.log(`FAIL ${p}: the page hardly moved (${Math.round(moved.far)} of ${far} px, ${moved.n} steps): the numbers below are not of scrolling`);
  if (rules) {
    const ev = JSON.parse((await browser.stopTracing()).toString()).traceEvents, sum = new Map();
    for (const e of ev) for (const x of e.args?.selector_stats?.selector_timings ?? []) { const v = sum.get(x.selector) ?? { us: 0, n: 0, m: 0 }; v.us += x['elapsed (us)'] ?? 0; v.n += x.match_attempts ?? 0; v.m += x.match_count ?? 0; sum.set(x.selector, v); }
    const trees = ev.filter((e) => e.name === 'UpdateLayoutTree' && e.ph === 'X');
    // (who asked for new styles: an animation, a class or an inline style, and on which part)
    const why = new Map(); for (const e of ev) { const d = e.args?.data; if (!/InvalidationTracking$|ScheduleStyleInvalidation/.test(e.name) || !d) continue; const k = `${e.name.replace('InvalidationTracking', '')} | ${d.reason ?? d.invalidatedSelectorId ?? ''} ${d.extraData ?? d.changedClass ?? d.changedAttribute ?? ''} | ${d.nodeName ?? ''}${d.stackTrace?.[0] ? ` | ${d.stackTrace[0].functionName}:${d.stackTrace[0].lineNumber}:${d.stackTrace[0].columnNumber}` : ''}`; why.set(k, (why.get(k) ?? 0) + 1); }
    // (and by which rules parts are restyled because of a neighbour or a parent)
    const by = new Map(); for (const e of ev) if (e.name === 'StyleInvalidatorInvalidationTracking') for (const x of e.args.data.selectors ?? []) { const k = `${e.args.data.reason} | ${e.args.data.nodeName} | ${x.selector}`; by.set(k, (by.get(k) ?? 0) + 1); }
    for (const [k, n] of [...by].sort((x, y) => y[1] - x[1]).slice(0, 16)) console.log(`   ${String(n).padStart(6)} times by rule  ${k.slice(0, 300)}`);
    for (const [k, n] of [...why].sort((x, y) => y[1] - x[1]).slice(0, 14)) console.log(`   ${String(n).padStart(6)} times  ${k.slice(0, 220)}`);
    console.log(`${p}: ${trees.length} style passes, ${trees.reduce((n, e) => n + (e.args?.elementCount ?? 0), 0)} elements, ${Math.round(trees.reduce((n, e) => n + e.dur, 0) / 1000)} ms; slowest: ${trees.sort((x, y) => y.dur - x.dur).slice(0, 6).map((e) => `${Math.round(e.dur / 1000)} ms/${e.args?.elementCount}`).join(', ')}`);
    for (const [k, v] of [...sum].sort((x, y) => y[1].us - x[1].us).slice(0, 14)) console.log(`   ${(v.us / 1000).toFixed(1).padStart(7)} ms ${String(v.n).padStart(7)} tried ${String(v.m).padStart(6)} matched  ${k.slice(0, 200)}`);
    continue;
  }
  const secs = (Date.now() - t0) / 1000, b = await metrics(), g = await page.evaluate(() => { window.__g.on = false; return window.__g; });
  const per = (k) => Math.round((b[k] - a[k]) * 1000 / secs), r = { page: p, slow: Math.round(100 * g.f.filter((x) => x > 25).length / Math.max(1, g.f.length)), worst: Math.round(Math.max(...g.f)), all: per('TaskDuration'), style: per('RecalcStyleDuration'), layout: per('LayoutDuration'), script: per('ScriptDuration'), long: g.l, recalcs: Math.round((b.RecalcStyleCount - a.RecalcStyleCount) / secs), nodes: b.Nodes };
  out.push(r);
  console.log(`${p.padEnd(22)}${String(r.slow + '%').padStart(5)} ${String(r.worst).padStart(8)} | ${String(r.all).padStart(14)} ${String(r.style).padStart(5)} ${String(r.layout).padStart(6)} ${String(r.script).padStart(6)} | ${String(r.long).padStart(10)} | ${String(r.recalcs).padStart(6)} ${String(r.nodes).padStart(6)}`);
}
if (arg('drop')) console.log(`(${dropped} rules taken out)`);
if (arg('json')) fs.writeFileSync(arg('json'), JSON.stringify(out));
await browser.close(); for (const k of kids) k.kill('SIGKILL'); await new Promise((r) => setTimeout(r, 500)); fs.rmSync(data, { recursive: true, force: true, maxRetries: 5 });
process.exit(0);
