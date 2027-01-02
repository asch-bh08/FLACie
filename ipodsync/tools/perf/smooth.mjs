// How smooth the website moves on a PC (4n4): Now Playing opening and closing, page to page, a menu, a long list. Reads the browser's own trace.
//   node smooth.mjs --after <publish dir> [--before <publish dir>] [--size 1440x900 | 390x844 | 820x1180] [--rounds 3] [--only "Now Playing" or "stands|dial"] [--shots <dir>] [--top] [--out file.json] [--browser msedge]
//   --film <dir>     a film of each build's first round, and when every scene began in it (<build>.json): for looking, not for the numbers
//   --try rules.json   ideas without a build each: {"no blur": "* { backdrop-filter: none !important }", ...}. Every entry is the --after build with those CSS rules added, and takes its turn beside it
//   --port 8560      when another one runs already (8520 is the usual first port)
//   --app <dir>      in the Windows app itself: <dir> is its published window program (IpodSync.Maui.exe); each build's server is put in beside it by turns, with its own data, profile and port. Its window opens on this PC's screen, 1400x900
//   --busy 4         the page's own processor slowed down so many times, for a slower PC (late and longest then say what a weak one shows)
//   --browser msedge: in Edge, whose engine (WebView2) the Windows app shows its pages in
// The builds take turns, a browser each, never two at once. On a small PC a round also waits for a web test that runs, and the next web test for the round (1 Jan: beside one a round took twice as long); it stands back 4 s after each, or whoever waits never gets in. Local mock server only. About a minute for one build and one round, twice that on a busy PC.
//   late      frames the screen should have had while something moved and did not get (the compositor's own count, "cc" in the trace)
//   longest   the longest time between two pictures on the screen while something was to move (0: no frame was late)
//   script, style, layout, paint   ms the page's own thread worked (its processor time, so another program on the PC adds nothing); gpu: ms the graphics card's process worked; busy: the longest single piece of work of the page's thread; pc: how busy the whole PC was, %
//   --rules   --top, and the CSS rules that cost the most (slows the styles down: only for finding them)
//   --top     the costliest pieces of work of each scene by name, and what moved in the late frames (1000 each), for finding what to repair          --shots  a picture of every scene at rest
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from '../loadtest/require-mock.mjs';
import { takeTurn } from '../../../squad/board/lib.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const DIRS = Object.fromEntries([['before', arg('before')], ['after', arg('after')]].filter(([, d]) => d)), ROUNDS = +arg('rounds', 3), ONLY = arg('only', ''), SHOTS = arg('shots', ''), RULES = process.argv.includes('--rules'), TOP = RULES || process.argv.includes('--top'), OUT = arg('out', ''), ITEMS = +arg('items', 13000);
const TRY = arg('try') ? JSON.parse(fs.readFileSync(arg('try'), 'utf8')) : {}; for (const k in TRY) DIRS[k] = DIRS.after;
const FILM = arg('film', ''), APP = arg('app', '');
const [W, H] = arg('size', '1440x900').split('x').map(Number), SMALL = W < 1100;   // (a phone's or tablet's screen: its own dots, and a finger)
const { chromium } = createRequire(path.resolve(here, '../../tests/web-smoke/package.json'))('@playwright/test');
const kids = [], dirs = [], sleep = (ms) => new Promise((r) => setTimeout(r, ms)), clean = () => { for (const k of kids) try { k.kill('SIGKILL'); } catch { } }; process.on('exit', clean);
const up = async (u) => { for (let i = 0; i < 600; i++) { try { if ((await fetch(u)).ok) return; } catch { } await sleep(100); } throw new Error('not up ' + u); };
const median = (a) => { const s = [...a].sort((x, y) => x - y); return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2; };
const got = {}, tops = {};

/** The whole PC's processor, busy share since the last call. */
let was = os.cpus(); const load = () => { const now = os.cpus(); let idle = 0, all = 0; now.forEach((c, i) => { for (const k in c.times) { const d = c.times[k] - was[i].times[k]; all += d; if (k === 'idle') idle += d; } }); was = now; return all ? 1 - idle / all : 0; };

const KIND = [['script', /^(FunctionCall|EvaluateScript|v8\.|V8\.|TimerFire|FireAnimationFrame|EventDispatch|RunMicrotasks|MajorGC|MinorGC|XHR|HandlePostMessage|WebSocket|ParseHTML|FireIdleCallback)/], ['style', /^(UpdateLayoutTree|RecalculateStyles|InvalidateLayout)/], ['layout', /^(Layout|HitTest|IntersectionObserverController::computeIntersections)$/], ['paint', /^(PrePaint|Paint|Layerize|Commit|UpdateLayer|Decode|PaintImage|Draw)/]];
function read(events, from, to) {
  const main = events.find((e) => e.name === 'smooth:start'), mine = events.filter((e) => e.ph === 'X' && e.pid === main.pid && e.tid === main.tid && e.ts + (e.dur || 0) > from && e.ts < to).sort((a, b) => a.ts - b.ts || b.dur - a.dur);
  const r = { script: 0, style: 0, layout: 0, paint: 0, busy: 0, gpu: 0 }, by = {}, stack = [];
  // each event's own time (without the events inside it) goes to its kind, or to the kind of what it is inside of
  const own = (e) => { const t = Math.max(0, e.cpu - e.kids); const k = KIND.find(([, x]) => x.test(e.name))?.[0] ?? e.up?.kind; e.kind = k; if (k) { r[k] += t; } };
  for (const e of mine) {
    e.kids = 0; e.dur ??= 0; e.cpu = e.tdur ?? e.dur; while (stack.length && stack.at(-1).ts + stack.at(-1).dur <= e.ts) stack.pop();
    e.up = stack.at(-1); if (e.up) e.up.kids += e.cpu; e.kind = KIND.find(([, x]) => x.test(e.name))?.[0] ?? e.up?.kind; stack.push(e);
  }
  for (const e of mine) {
    own(e); if (/RunTask$/.test(e.name) && !e.up) r.busy = Math.max(r.busy, e.cpu);
    if (e.kind && e.cpu > 1500 && (!(e.up?.kind === e.kind) || e.name === 'FunctionCall')) { const d = e.args?.data ?? {}, n = `${e.name} ${d.functionName ?? d.type ?? ''} ${(d.url ?? '').split('/').pop().slice(0, 24)}${d.lineNumber ? ':' + d.lineNumber : ''}${e.args?.elementCount ? ' ' + (e.args.elementCount > 300 ? 'over 300' : e.args.elementCount > 60 ? 'over 60' : 'few') + ' elements' : ''}${(e.args?.beginData?.stackTrace ?? []).slice(0, 3).map((x) => ` < ${x.functionName}:${x.lineNumber}`).join('')}`; (by[n] ??= []).push(+(e.cpu / 1000).toFixed(1)); }
  }
  for (const e of events) if (e.name === 'GPUTask' && e.ph === 'X' && e.ts > from && e.ts < to) r.gpu += e.tdur ?? e.dur;
  for (const k in r) r[k] /= 1000;
  if (TOP) for (const e of events) { const d = e.args?.data; if (e.pid === main.pid && d?.compositeFailed) (by[`not on the compositor (${d.compositeFailed}): ${(d.unsupportedProperties ?? []).join(' ')}`] ??= []).push(99); }
  if (TOP) {   // the functions the time went to, from the profiler's samples
    const nodes = new Map(), self = new Map();
    for (const e of events) if (e.name === 'ProfileChunk' && e.pid === main.pid) { const d = e.args.data, c = d.cpuProfile ?? {}; for (const n of c.nodes ?? []) nodes.set(n.id, n); (c.samples ?? []).forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (d.timeDeltas?.[i] ?? 0))); }
    const sum = {}; for (const [id, t] of self) { const seen = new Set(); let own1 = true; for (let n = nodes.get(id); n; n = nodes.get(n.parent)) { const f = n.callFrame; if (/^\((root|program|idle)\)$/.test(f.functionName)) break; const k = `${f.functionName || '?'} ${(f.url ?? '').split('/').pop().slice(0, 12)}:${(f.lineNumber ?? -1) + 1}`; if (seen.has(k)) continue; seen.add(k); (sum[k] ??= [0, 0])[1] += t; if (own1) sum[k][0] += t; own1 = false; } }
    for (const [k, [a, b]] of Object.entries(sum).sort((x, y) => y[1][1] - x[1][1]).slice(0, 14)) if (b > 2000) (by[`fn ${k} (own ${(a / 1000).toFixed(0)})`] ??= []).push(+(b / 1000).toFixed(1));
  }
  if (RULES) { const sum = {};   // what each CSS selector cost: ms, and how many elements it was tried on
    for (const e of events) if (e.name === 'SelectorStats' && e.pid === main.pid) for (const t of e.args.selector_stats?.selector_timings ?? []) { const x = sum[t.selector] ??= [0, 0]; x[0] += t['elapsed (us)'] ?? 0; x[1] += t.match_attempts ?? 0; }
    for (const [k, [us, n]] of Object.entries(sum).sort((a, b) => b[1][0] - a[1][0]).slice(0, 12)) (by[`rule ${k.slice(0, 200)} (tried ${n})`] ??= []).push(us / 1000); }
  // the frames: every one the compositor began, with what became of it
  const fr = [], open = new Map(); for (const e of events.filter((e) => e.name === 'PipelineReporter' && e.pid === main.pid).sort((a, b) => a.ts - b.ts)) { const id = e.id2?.local ?? e.id; if (e.ph === 'b') open.set(id, e); else if (open.has(id)) { fr.push([open.get(id), e]); open.delete(id); } }
  const shown = [], late = new Set(), lateAt = [], seqs = new Set();
  for (const [b, e] of fr) {
    const f = b.args?.frame_reporter ?? b.args?.chrome_frame_reporter ?? {}; if (b.ts < from || b.ts > to) continue;
    if (/DROPPED/.test(f.state)) { if (f.affects_smoothness) { late.add(f.frame_sequence); lateAt.push(b.ts); if (TOP) (by[`late: ${f.scroll_state ?? '?'}, main ${f.has_main_animation ? 'moves' : 'still'}, compositor ${f.has_compositor_animation ? 'moves' : 'still'}, wheel or finger ${f.has_smooth_input_main ? 'waited for main' : '-'}`] ??= []).push(1000); } } else if (/PRESENTED/.test(f.state) && !seqs.has(f.frame_sequence)) { seqs.add(f.frame_sequence); shown.push(e.ts); }
  }
  shown.sort((a, b) => a - b); let long = 0; for (let i = 1; i < shown.length; i++) if (lateAt.some((t) => t > shown[i - 1] - 20000 && t < shown[i])) long = Math.max(long, shown[i] - shown[i - 1]);
  return { late: late.size, shown: shown.length, longest: long / 1000, ...r, by };
}

async function build(which, i) {
  const MP = +arg('port', 8520) + i * 10, WP = MP + 1, data = fs.mkdtempSync(path.join(os.tmpdir(), 'flacie-smooth-')), MOCK = `http://127.0.0.1:${MP}`, web = `http://127.0.0.1:${WP}`; dirs.push(data);
  kids.push(spawn('node', [path.join(here, '../loadtest/mock.mjs'), '--port', MP, '--host', '127.0.0.1', '--items', ITEMS, '--latency', '15', '--played', '60', '--wavsec', '180', '--loud', '1'].map(String), { stdio: 'ignore', windowsHide: true })); await up(`${MOCK}/System/Info/Public`); await requireMock(MOCK);
  const env = { ...process.env, ASPNETCORE_URLS: web, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off',
    FLACIE_RADIO_DIRECTORY: MOCK + '/__radio', FLACIE_CATALOG_REDIRECT: 'http://127.0.0.1:8197', FLACIE_WHISPER_URL: 'http://127.0.0.1:8198', FLACIE_DOWNLOADS: 'off', FLACIE_RATE_SCALE: '50', FLACIE_CACHE_MIN_FREE_MB: '1', FLACIE_CACHE_MIN_FREE_PERCENT: '0' };
  if (!APP) { kids.push(spawn('dotnet', ['FLACie.Server.dll'], { cwd: DIRS[which], stdio: 'ignore', windowsHide: true, env })); await up(web + '/healthz'); }
  // the app starts its own server from the folder beside it: a link to this build's; only what this started is ended again
  const openApp = async () => {
    const link = path.join(APP, 'flacie-web'), st = fs.lstatSync(link, { throwIfNoEntry: false }); if (st && !st.isSymbolicLink()) throw new Error(link + ' is a real folder: take it out first'); if (st) fs.rmdirSync(link); fs.symlinkSync(path.resolve(DIRS[which]), link, 'junction');
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'flacie-smooth-')), DP = MP + 2; dirs.push(profile);
    const app = spawn(path.join(APP, 'IpodSync.Maui.exe'), [], { cwd: APP, stdio: 'ignore', env: { ...env, FLACIE_APP_PORT: String(WP), WEBVIEW2_USER_DATA_FOLDER: profile, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${DP} --mute-audio --autoplay-policy=no-user-gesture-required` } });
    const end = () => spawnSync('taskkill', ['/PID', String(app.pid), '/T', '/F'], { stdio: 'ignore' });
    try {
      await up(web + '/healthz'); await up(`http://127.0.0.1:${DP}/json/version`); const browser = await chromium.connectOverCDP(`http://127.0.0.1:${DP}`);
      let page; for (let i = 0; i < 100 && !(page = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().startsWith(web))); i++) await sleep(100); if (!page) throw new Error('the app shows no page of its server');
      return { browser, page, end };
    } catch (e) { end(); throw e; }
  };
  return async (round) => { const at = {};
    // the full Chromium without a window: it draws on the graphics card as the one with a window does (the small headless shell never does)
    const app = APP && await openApp(), browser = app ? app.browser : await chromium.launch({ channel: arg('browser', 'chromium'), args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--enable-gpu', '--ignore-gpu-blocklist'], ignoreDefaultArgs: ['--disable-gpu'] });
    try {
      const page = app ? app.page : await (await browser.newContext({ viewport: { width: W, height: H }, ...(FILM && !round && { recordVideo: { dir: path.join(FILM, which), size: { width: W, height: H } } }), ...(SMALL && { deviceScaleFactor: W < 600 ? 3 : 2, isMobile: true, hasTouch: true }) })).newPage(), cdp = await browser.newBrowserCDPSession(), filmed = Date.now(); page.setDefaultTimeout(15000);
      if (arg('busy')) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: +arg('busy') });
      if (TRY[which]) await page.addInitScript((css) => { const x = new CSSStyleSheet(); x.replaceSync(css); document.adoptedStyleSheets = [x]; }, TRY[which]);
      await page.goto(web + '/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
      await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login'));
      if (!round) { const r = await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl'); return g ? g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) : 'none'; }); console.log(`${which}: drawn by ${r}${app ? ', in the app, ' + await page.evaluate(() => `${innerWidth}x${innerHeight}, ${navigator.userAgent.split(' ').pop()}`) : ''}`); await page.goto(web + '/songs'); await sleep(9000); }
      const go = async (p) => { await page.goto(web + p); await page.locator('html[data-live]').waitFor({ state: 'attached' }); for (const w of ['Done', 'Got it']) { const b = page.getByRole('button', { name: w, exact: true }); if (await b.count()) await b.first().click({ timeout: 1000 }).catch(() => { }); } await sleep(1500); };
      const step = async (name, act, ms = 1100) => {
        if (ONLY && !ONLY.split('|').some((o) => name.includes(o))) { await act(); return sleep(ms); }
        const events = [], on = (e) => { for (const x of e.value) events.push(x); }; cdp.on('Tracing.dataCollected', on);
        await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { recordMode: 'recordAsMuchAsPossible', includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink.user_timing', 'cc', 'benchmark', ...(TOP ? ['disabled-by-default-devtools.timeline.stack', 'disabled-by-default-v8.cpu_profiler', 'v8'] : []), ...(RULES ? ['disabled-by-default-blink.debug', 'disabled-by-default-devtools.timeline.invalidationTracking'] : [])], excludedCategories: ['*'] } });
        await page.evaluate(() => performance.mark('smooth:start')); load(); at[name] = Date.now() - filmed; await act(); await sleep(ms); await page.evaluate(() => performance.mark('smooth:end')); const pc = load();
        const done = new Promise((ok) => cdp.once('Tracing.tracingComplete', ok)); await cdp.send('Tracing.end'); await done; cdp.off('Tracing.dataCollected', on);
        const a = events.find((e) => e.name === 'smooth:start'), b = events.find((e) => e.name === 'smooth:end'), { by, ...r } = read(events, a.ts, b.ts); r.pc = pc * 100;
        for (const k in r) (((got[name] ??= {})[which] ??= {})[k] ??= []).push(r[k]);
        if (process.env.SMOOTH_TRACE && !round) fs.writeFileSync(path.join(process.env.SMOOTH_TRACE, `${which}-${name.replace(/\W+/g, '-')}-${round}.json`), JSON.stringify({ traceEvents: events }));
        for (const k in by) (((tops[name] ??= {})[which] ??= {})[k] ??= []).push(...by[k]);
        if (SHOTS && !round) await page.screenshot({ path: path.join(SHOTS, `${which}-${W}-${name.replace(/\W+/g, '-')}.png`), animations: 'disabled' }).catch(() => { });
      };
      const press = async (l) => { await l.evaluate((e) => { const r = e.getBoundingClientRect(); if (r.top < 60 || r.bottom > innerHeight - 170) e.scrollIntoView({ block: 'center', behavior: 'instant' }); }); const b = await l.boundingBox(); await (SMALL ? page.touchscreen.tap : page.mouse.click).call(SMALL ? page.touchscreen : page.mouse, b.x + b.width / 2, b.y + b.height / 2); };   // (a real mouse, without the script's own waiting and looking)
      if (!ONLY || /Home|Librar|Album/.test(ONLY)) {
      await go('/'); if (!round) { await page.getByRole('button', { name: 'Got it', exact: true }).click({ timeout: 6000 }).catch(() => { }); await sleep(2500); await go('/'); }   // (the welcome comes once, a while after the page)
      await step('Home to Library', () => press(page.locator('nav a[href="/library"]:visible').first()));
      await step('Library to Albums', () => press(page.locator('main a[href="/albums"]:visible').first()));
      await step('Albums to an album', () => press(page.locator('main a[href^="/album/"]:visible, main a[href^="/album/"] img:visible').nth(2)));
      await step('Back to Albums', () => page.evaluate(() => history.back()));
      await step('Library to Home', () => press(page.locator('nav a[href="/"]:visible').first()));
      await step('Scrolling Home', async () => { await page.mouse.move(W / 2, H / 2); for (let i = 0; i < 50; i++) { await page.mouse.wheel(0, i < 25 ? 90 : -90); await sleep(16); } }, 400);
      }
      // Home as it stands (shown and paint: the work done for nothing), its dial turned by the keys, a pop-up
      if (!ONLY || /stands|dial|menu on Home/.test(ONLY)) {
      await go('/'); await sleep(2500); await step('Home stands', async () => { }, 1500);
      const ring = page.locator('.odial-stage:visible').first();
      if (await ring.count()) await step('Home\'s dial turns', async () => { await ring.focus(); for (let i = 0; i < 6; i++) { await page.keyboard.press('ArrowRight'); await sleep(130); } }, 700);
      await page.evaluate(() => scrollTo(0, 0)); const who = page.locator('.htri-mid button[aria-haspopup]:visible, .home-tri button[aria-haspopup]:visible').first();
      if (await who.count()) { await step('A menu on Home opens', () => press(who), 700); await step('A menu on Home closes', () => page.keyboard.press('Escape'), 700); }
      }
      if (ONLY && !/Songs|song|Now|Sound/.test(ONLY)) return;
      await go('/songs');
      if (!ONLY || /Songs/.test(ONLY)) await step('Scrolling Songs', async () => { await page.mouse.move(W / 2, H / 2); for (let i = 0; i < 70; i++) { await page.mouse.wheel(0, 90); await sleep(16); } }, 400);
      await page.evaluate(() => scrollTo(0, 0)); await sleep(500);
      const more = page.locator('.track:visible').nth(2).locator('button[aria-haspopup], button[aria-label*="More" i], button[aria-label*="Actions" i]').first();
      await step('A song\'s menu opens', () => press(more), 700); await step('A song\'s menu closes', () => page.keyboard.press('Escape'), 700);
      await press(page.locator('.track button.track-main:visible').nth(1)); await sleep(2500);
      await step('Now Playing opens', () => press(page.getByRole('button', { name: 'Open Now Playing' }).first()), 1500); await step('Now Playing, playing', async () => { }, 1500);
      const sound = page.getByRole('button', { name: 'Sound options' }).first();   // (4t4: the Sound pop-up and its graph with a song on: in Now Playing; a phone has no such button)
      if (await sound.isVisible()) { await step('Sound opens', () => press(sound), 700); await step('Sound open, a song on', async () => { }, 1500); await step('Sound closes', () => page.keyboard.press('Escape'), 700); }
      await step('Now Playing closes', () => page.keyboard.press('Escape'), 1200);
    } finally { if (FILM && !round) { fs.writeFileSync(path.join(FILM, `${which}.json`), JSON.stringify(at)); for (const c of browser.contexts()) await c.close().catch(() => { }); } await browser.close(); if (app) { app.end(); await sleep(1500); } }
  };
}
const names = Object.keys(DIRS), b = {}; for (const [i, w] of names.entries()) b[w] = await build(w, i);
for (let i = 0; i < ROUNDS; i++) for (const w of i % 2 ? [...names].reverse() : names) { const t = Date.now(); try { await takeTurn(() => b[w](i), { say: () => { } }); } catch (e) { console.log(`  ${w} round ${i + 1}: ${String(e.message).split('\n').slice(0, 3).join(' ')}`); } console.log(`${w} round ${i + 1}: ${Math.round((Date.now() - t) / 1000)} s`); if (os.cpus().length < 8) await sleep(4000); }
const f = (v) => v >= 10 ? Math.round(v) : +v.toFixed(1), c = (a) => a ? `${f(median(a))} (${f(Math.min(...a))}..${f(Math.max(...a))})` : '-', COLS = ['late', 'shown', 'longest', 'script', 'style', 'layout', 'paint', 'gpu', 'busy', 'pc'];
console.log(`${W}x${H}, ${ROUNDS} rounds, middle (lowest..highest)\n| scene | build | ${COLS.join(' | ')} |`);
for (const [n, r] of Object.entries(got)) for (const w of names) if (r[w]) console.log(`| ${n} | ${w} | ${COLS.map((k) => c(r[w][k])).join(' | ')} |`);
if (TOP) for (const [n, r] of Object.entries(tops)) for (const w of names) { console.log(`-- ${n}, ${w}`); for (const [k, v] of Object.entries(r[w] ?? {}).map(([k, v]) => [k, v.reduce((x, y) => x + y, 0) / ROUNDS, v]).sort((x, y) => y[1] - x[1]).slice(0, 24).map(([k, s, v]) => [k, `${s.toFixed(1)} ms a round, ${(v.length / ROUNDS).toFixed(1)} times, longest ${Math.max(...v)}`])) console.log(`   ${v}: ${k}`); }
if (OUT) fs.writeFileSync(OUT, JSON.stringify(got));
clean(); await sleep(500); for (const d of dirs) try { fs.rmSync(d, { recursive: true, force: true }); } catch { } process.exit(0);
