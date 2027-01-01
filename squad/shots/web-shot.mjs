// A picture of one FLACie Web page, from this worktree's code, against the mock library on this computer. Never a real server.
//   node squad/shots/web-shot.mjs --page /albums|/playlist|/shared --size phone|desktop|1366x768 --out file.jpg [--build] [--full] [--hide <css>] [--to <css>] [--click "<css>;;<css>"] [--hold <css>] [--light] [--css "<rules>"] [--rects "<css>;;<css>"] [--mark "<css>|Two or three words"]
// --bare: a server with no extras named, as a new install (4x4).
// --also "1280x720:b.jpg;;1920x1080:c.jpg": the same page, as it stands, at more window sizes from the one start (only after a window or desktop, not after phone).
// --at: how far from the top of the screen --to stands (90).
// --css: more rules on the page (a mockup's "gone"). --rects: prints where these are, for a mockup's labels.
// It builds again by itself when the code is newer than its last build. --build: always. --full: the whole page, not just the screen. --to: scrolled until this is at the top, the mouse on it.
// Each account (SQUAD_ACCOUNT) has its own build copy and data folder under squad/shots/.run/, and every run its own free ports.
// Prints the file path and size, never the picture. Exit 1 = failed, 3 = this computer can't do it.
import { coverPng } from '../../ipodsync/tools/loadtest/covers.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Refused, cli, sleep, withLock } from '../board/lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..', '..'), web = path.join(root, 'ipodsync', 'tests', 'web-smoke');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; }, flag = (n) => process.argv.includes('--' + n);
const account = (process.env.SQUAD_ACCOUNT || 'me').replace(/[^a-z0-9_-]/gi, '').slice(0, 30) || 'me';
const run = path.join(here, '.run', account), pub = path.join(run, 'pub'), dll = path.join(pub, 'FLACie.Server.dll');
const BARE = { FLACIE_DOWNLOADS: '', FLACIE_WHISPER_URL: '' };
const SIZES = { phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } };

/** The page as a path on our own server. Anything that would leave this computer is refused. */
function pagePath(p) {
  if (!p || p.startsWith('--')) throw new Refused('use: web-shot.mjs --page /albums --size phone|desktop --out file.jpg');
  p = p.replace(/^[A-Za-z]:[\\/](?:.*?[\\/])?Git[\\/]/i, '/');   // Git Bash turns "/albums" into "C:/Program Files/Git/albums"
  const base = 'http://127.0.0.1', u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(p) || /^[\\/]/.test(p) ? p : '/' + p, base);
  if (!/^https?:$/.test(u.protocol) || !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)) throw new Refused('REFUSED: only pages of the test server on this computer');
  return u.pathname + u.search + u.hash;
}
const freePort = () => new Promise((ok, no) => { const s = net.createServer(); s.on('error', no); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
function newestSource(dir) {
  let t = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['bin', 'obj', 'node_modules'].includes(e.name)) continue;
    const f = path.join(dir, e.name); t = Math.max(t, e.isDirectory() ? newestSource(f) : mtime(f));
  }
  return t;
}
function build() {
  console.log('building this worktree\'s web app (a minute or two)');
  const heavy = process.env.SQUAD_HEAVY || 'C:\\FLACie-handoff\\heavy.ps1', args = ['publish', 'src/FLACie.Server', '-c', 'Release', '-o', `../squad/shots/.run/${account}/pub`, '--nologo', '-v', 'q'];
  const cwd = path.join(root, 'ipodsync'), o = { cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20 };
  const r = process.platform === 'win32' && fs.existsSync(heavy)   // one heavy job at a time on the shared PC
    ? spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', heavy, '-Lane', 'main', '-Dir', cwd, '-Cmd', `dotnet ${args.join(' ')}`], o) : spawnSync('dotnet', args, o);
  if (r.status !== 0 || !fs.existsSync(dll)) throw new Refused(`the build failed: ${(r.stdout + r.stderr).split('\n').filter((l) => /error/i.test(l)).slice(0, 3).join(' | ').slice(0, 500) || 'no output'}`);
}
function playwright() {
  const common = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: here, encoding: 'utf8', windowsHide: true }).stdout?.trim();
  for (const d of [web, common && path.join(path.dirname(common), 'ipodsync', 'tests', 'web-smoke')].filter(Boolean)) {   // a new worktree has no node_modules: the main checkout's do
    try { return createRequire(path.join(d, 'package.json'))('@playwright/test'); } catch { }
  }
  throw new Refused('Playwright is not installed here: run "npm ci && npx playwright install chromium" in ipodsync/tests/web-smoke', 3);
}
const up = async (url, child, what, check = (r) => r.ok) => {
  for (let i = 0; i < 300; i++) {
    if (child.exitCode !== null) throw new Refused(`${what} stopped while starting (see ${run})`);
    try { if (await check(await fetch(url, { signal: AbortSignal.timeout(3000) }))) return; } catch { }
    await sleep(200);
  }
  throw new Refused(`${what} did not start in a minute`);
};

await cli(async () => {
  const page = pagePath(arg('page')), size = arg('size', 'phone'), out = path.resolve(arg('out') || '');
  const wh = /^(\d{3,4})x(\d{3,4})$/.exec(size);   // a window of its own: 1366x768, 1920x1080
  if (wh) SIZES[size] = { viewport: { width: +wh[1], height: +wh[2] }, deviceScaleFactor: 1 };
  if (!SIZES[size]) throw new Refused('--size is phone, desktop or a window like 1366x768');
  if (!arg('out') || !/\.jpe?g$/i.test(out)) throw new Refused('--out must be a .jpg file');
  const also = (arg('also') || '').split(';;').map((x) => x.trim()).filter(Boolean).map((x) => { const m = /^(\d{3,4})x(\d{3,4}):(.+\.jpe?g)$/i.exec(x); if (!m || size === 'phone') throw new Refused('--also is 1280x720:file.jpg;;1920x1080:other.jpg, after --size desktop or a window'); return { w: +m[1], h: +m[2], to: path.resolve(m[3]) }; });
  if (spawnSync('dotnet', ['--version'], { windowsHide: true }).status !== 0) throw new Refused('No .NET here (dotnet is missing): ask the hub for this picture with a "shot" command, kind web', 3);
  const { chromium } = playwright();
  fs.mkdirSync(run, { recursive: true }); fs.mkdirSync(path.dirname(out), { recursive: true });

  await withLock(path.join(run, 'shot.lock'), async () => {
    const smoke = path.join(web, '.pub-smoke');
    // when each build was made: the DLL's own time stays old when only CSS or JS changed, and a picture of the old look is worse than none
    const built = path.join(pub, '.built'), when = Math.max(mtime(built), mtime(dll)), code = newestSource(path.join(root, 'ipodsync', 'src')), smokeAt = Math.max(mtime(path.join(smoke, '.code-hash')), mtime(path.join(smoke, 'FLACie.Server.dll')));
    const make = () => { const t = new Date(); build(); fs.writeFileSync(built, ''); fs.utimesSync(built, t, t); };
    if (flag('build') || !fs.existsSync(dll) && !smokeAt) make();
    else if (smokeAt > when && smokeAt >= code) { fs.rmSync(pub, { recursive: true, force: true }); fs.cpSync(smoke, pub, { recursive: true, preserveTimestamps: true, filter: (f) => !path.basename(f).startsWith('.data') }); fs.writeFileSync(built, ''); fs.utimesSync(built, new Date(smokeAt), new Date(smokeAt)); }
    else if (code > when) make();

    const kids = [], data = path.join(run, 'data'), stop = () => { for (const k of kids) try { k.kill('SIGKILL'); } catch { } };
    process.on('exit', stop); for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => process.exit(1));
    const start = (cmd, args, cwd, env, log) => { const fd = fs.openSync(path.join(run, log), 'w'); const k = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', fd, fd], windowsHide: true }); k.on('error', () => { }); fs.closeSync(fd); kids.push(k); return k; };
    let browser;
    try {
      fs.rmSync(data, { recursive: true, force: true });
      const M = await freePort(), W = await freePort(), closed = await freePort(), mock = `http://127.0.0.1:${M}`, base = `http://127.0.0.1:${W}`;
      await up(`${mock}/__mock`, start(process.execPath, ['mock-jellyfin.mjs', '--shots'], web, { PORT: String(M) }, 'mock.log'), 'the mock library', async (r) => r.ok && (await r.json())?.mock === true);
      // a pasted link (/search?q=<the link>): the pretended services of link-lab.mjs answer it (1d2)
      const linksAt = /^\/search\?q=https?(:|%3A)/i.test(page) ? await freePort() : null; if (linksAt) { const { linkServices } = await import('../../ipodsync/tools/loadtest/link-lab.mjs'); await new Promise((ok) => linkServices().listen(linksAt, '127.0.0.1', ok).unref()); }
      // every address the server could call is pinned to the mock or to a closed port here (as playwright.config.ts does)
      await up(`${base}/healthz`, start('dotnet', ['FLACie.Server.dll'], pub, {
        ASPNETCORE_URLS: base, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: mock, FLACIE_JELLYFIN_INTERNAL_URL: mock, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off',
        FLACIE_RADIO_DIRECTORY: `${mock}/__radio`, FLACIE_WHISPER_URL: `http://127.0.0.1:${closed}`, FLACIE_CATALOG_REDIRECT: `http://127.0.0.1:${linksAt ?? closed}`,
        FLACIE_DOWNLOADS: 'on', FLACIE_CACHE_MIN_FREE_MB: '1', FLACIE_CACHE_MIN_FREE_PERCENT: '0', FLACIE_RATE_SCALE: '50', ...(flag('bare') ? BARE : {}) }, 'web.log'), 'the web app');

      // the Library of somebody who uses it (4a3): hearts and playlists; an empty account shows nothing of the page
      if (page === '/library' && !flag('empty')) {
        const H = { authorization: 'MediaBrowser Token="mock-token"', 'content-type': 'application/json' }, all = (await (await fetch(`${mock}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=120`, { headers: H })).json()).Items;
        const song = (i) => { const x = all[i % all.length]; return { p: `${mock}/Audio/${x.Id}/stream?static=true`, t: x.Name, a: x.Artists?.[0] ?? x.AlbumArtist, w: Date.now() - i * 60000 }; }; let m = Date.now();
        const lists = ['Late Night Drive', 'Gym Mix', 'Sunday', 'Throwbacks', 'Long Way Home', 'Kitchen', 'Focus', 'Rain', 'Road Trip', 'Slow', 'Party', 'Classics', 'New Finds'].map((n, k) => ({ id: `shot${k}`, n, m: m -= 1000, jf: null, tracks: Array.from({ length: 9 + k * 3 }, (_, i) => song(k * 11 + i * (k % 3 ? 7 : 1))) }));
        await fetch(`${mock}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { method: 'POST', headers: H, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify({ v: 2, updated: Date.now(), services: {}, favorites: Array.from({ length: 24 }, (_, i) => song(i * 7)), playlists: lists, adminGuided: true, welcomed: true }) }, Client: 'ipodplayer' }) });
      }
      browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
        .catch((e) => { throw new Refused(/Executable doesn't exist/.test(e.message) ? 'No Chromium here: run "npx playwright install chromium" in ipodsync/tests/web-smoke' : `the browser did not start: ${e.message.split('\n')[0]}`, 3); });
      const ctx = await browser.newContext({ ...SIZES[size], baseURL: base });
      if (linksAt) await ctx.route('**/art/ex**', (r) => r.fulfill({ contentType: 'image/png', body: coverPng('harbour') }));
      await ctx.route((u) => !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) && /^https?:$/.test(u.protocol), (r) => r.abort());
      // --covers: every cover a made-up album cover that looks like a real one (the mock's are one see-through dot), for pages that show or wear their cover
      if (flag('covers')) await ctx.route('**/art/**', (r) => r.fulfill({ contentType: 'image/png', body: coverPng(new URL(r.request().url()).pathname) }));
      // --cover-of <id>: every cover the made-up one of that id, the same picture a phone walk's mock (mock.mjs --covers) gives it, for web beside phone (4d4)
      if (arg('cover-of')) await ctx.route('**/art/**', (r) => r.fulfill({ contentType: 'image/png', body: coverPng(arg('cover-of')) }));
      // --colours: every cover a picture of its own (the mock's are one see-through dot), for pages that show or wear their cover
      if (flag('colours')) await ctx.route('**/art/**', (r) => { let h = 7; for (const c of new URL(r.request().url()).pathname) h = (h * 31 + c.charCodeAt(0)) >>> 0; const u = h % 360, v = (u + 150) % 360;
        return r.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><rect width="800" height="800" fill="hsl(${u},60%,42%)"/><circle cx="${250 + h % 300}" cy="300" r="190" fill="hsl(${v},75%,62%)"/><path d="M0 560 220 330 420 590 590 430 800 640V800H0Z" fill="hsl(${u},55%,20%)"/><path d="M60 60H330M60 100H240" stroke="#fff" stroke-width="16"/></svg>` }); });
      const p = await ctx.newPage();
      if (!/^\/(login|signin)\b/.test(page)) {
        await p.goto('/login'); await p.locator('#jf-form summary').click();
        await p.locator('#user').fill('tester'); await p.locator('#password').fill('pw');
        await p.locator('#jf-form button[type="submit"]').click(); await p.waitForURL((u) => !u.pathname.startsWith('/login')); await p.waitForLoadState('load');
        // the first visit's guide and welcome would cover Home (4c0)
        for (const [where, name, ms] of [['.admin-guide', 'Done', 4000], ['section.welcome', 'Got it', 2000]]) { const b = p.locator(where).getByRole('button', { name }); if (await b.waitFor({ timeout: ms }).then(() => true, () => false)) for (let i = 0; i < 4 && await b.isVisible().catch(() => false); i++) { await b.click({ timeout: 6000 }).catch(() => { }); await b.waitFor({ state: 'detached', timeout: 5000 }).catch(() => { }); } }   // again when the page was drawn anew under the press
      }
      let at = page;
      if (page === '/playlist') {   // the test library has no playlists: make one with a song from each of four albums, so its cover is the four
        const live = async (u) => { const ws = p.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 15000 }).catch(() => null); await p.goto(u); await ws; await p.waitForTimeout(700); };
        await live('/playlists'); await p.getByLabel('New playlist name').fill('Late Night Drive'); await p.getByRole('button', { name: 'Create' }).click(); await p.waitForURL(/\/playlist\//); at = new URL(p.url()).pathname;
        await live('/albums'); const albums = await p.locator('main a[href^="/album/"]').evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute('href')))].slice(0, 4));
        for (const a of albums) { await live(a); await p.getByRole('button', { name: /^More for / }).first().click(); await p.getByRole('menuitem', { name: 'Add to playlist' }).first().click(); await p.getByRole('menuitem', { name: 'Add to Late Night Drive' }).click(); await p.waitForTimeout(400); }
      }
      if (page === '/shared') {   // a playlist somebody shared with a link (1o6)
        const all = (await (await fetch(`${mock}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=60`, { headers: { authorization: 'MediaBrowser Token="mock-token"' } })).json()).Items;
        const made = await (await ctx.request.post('/api/share', { data: { kind: 'playlist', name: 'Late Night Drive', entries: [0, 9, 18, 27, 36, 45].map((i) => all[i % all.length]).map((x) => ({ p: 'x', t: x.Name, a: x.Artists?.[0] ?? x.AlbumArtist })) } })).json();
        at = '/s/' + String(made.url ?? made.id).split('/').pop();
      }
      if (page === '/favorites') {   // nobody has liked anything here: six songs of different albums, or the page shows none of what it is about (4e1)
        const ws = p.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 15000 }).catch(() => null); await p.goto('/songs'); await ws; await p.waitForTimeout(1200);
        const heart = p.locator('.track button[aria-label="Add to liked songs"]'); await heart.first().waitFor({ timeout: 20000 });
        for (let i = 0; i < 6; i++) { await heart.nth(i).click(); await p.waitForTimeout(350); } await p.waitForTimeout(1500);
      }
      if (page === '/devices') {   // other devices of the account (4e2): a phone that plays, a tablet that is off, and where they were in the last hours
        await fetch(`${mock}/__sessions?on=1`);
        for (const [deviceId, device, kind, title, itemId, positionMs, paused, context] of [['tablet-9', 'Galaxy Tab', 'Phone', 'Paper 5', 's5', 30_000, true, null], ['phone-1', 'Pixel 8', 'Phone', 'Lantern 4', 's4', 65_000, false, 'Road trip'], ['phone-1', 'Pixel 8', 'Phone', 'Harbour 3', 's3', 48_000, false, 'Road trip'], ['pc-2', 'FLACie for Windows', 'Computer', 'Signal 2', 's2', 122_000, true, 'Late Night Drive']])
          await fetch(`${base}/api/where`, { method: 'POST', headers: { 'X-Emby-Token': 'mock-token', 'X-Jellyfin-Server': mock, 'Content-Type': 'application/json' }, body: JSON.stringify({ deviceId, device, kind, title, artist: 'Aurora Vale', itemId, positionMs, durationMs: 200_000, paused, queue: [itemId], index: 0, context }) });
      }
      const r = await p.goto(at, { waitUntil: 'load' });
      await p.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => { });
      await p.evaluate(() => Promise.race([Promise.all([...document.images].filter((i) => { const b = i.getBoundingClientRect(); return !i.complete && b.width > 0 && b.top < innerHeight && b.bottom > 0; }).map((i) => new Promise((d) => { i.onload = i.onerror = d; }))), new Promise((d) => setTimeout(d, 5000))])).catch(() => { });
      await sleep(page === '/devices' ? 6000 : 1500);   // (the page's own opening motion; Devices asks for the others every 4 s)
      if (flag('light')) { await p.evaluate(() => { document.documentElement.dataset.theme = 'light'; }); await p.waitForTimeout(600); }
      if (arg('hide')) await p.addStyleTag({ content: `${arg('hide')} { visibility: hidden !important; }` });   // what is behind it, alone
      if (arg('to')) { const t = p.locator(arg('to')).first(); await t.waitFor({ timeout: 20000 }); for (let i = 0; i < 3; i++) { await t.evaluate((e, at) => scrollTo({ top: e.getBoundingClientRect().top + scrollY - at, behavior: 'instant' }), Number(arg('at', 90))); await p.waitForTimeout(500); } if (size !== 'phone') { await t.hover(); await p.waitForTimeout(500); } }
      if (arg('hold')) { await p.locator('html[data-live]').waitFor({ state: 'attached', timeout: 20000 }); const b = await p.locator(arg('hold')).first().boundingBox(); if (!b) throw new Refused('--hold: not on the page'); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); await p.waitForTimeout(700); await p.mouse.up(); await p.waitForTimeout(800); }
      if (arg('click')) { for (const c of arg('click').split(';;')) { await p.locator(c.trim()).first().click(); await p.waitForTimeout(1200); }
        await p.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => { });   // the page it opened: its covers and its opening motion too
        await p.evaluate(() => Promise.race([Promise.all([...document.images].filter((i) => { const b = i.getBoundingClientRect(); return !i.complete && b.width > 0 && b.top < innerHeight && b.bottom > 0; }).map((i) => new Promise((d) => { i.onload = i.onerror = d; }))), new Promise((d) => setTimeout(d, 5000))])).catch(() => { }); await p.mouse.move(2, 2); await sleep(1500); }
      // never a picture with the first visit's guide, welcome or tip in it (4c0): a tip goes by itself, the rest is an error
      if (!/^\/(login|signin)\b/.test(page)) {
        await p.locator('.djh-tip').waitFor({ state: 'detached', timeout: 15000 }).catch(() => { });
        // (on a busy PC the welcome came after the two seconds it was waited for above, 24 Dec: put away here as well)
        { const w = p.locator('section.welcome').getByRole('button', { name: 'Got it' }); if (await w.isVisible().catch(() => false)) { await w.click(); await p.locator('section.welcome').waitFor({ state: 'detached', timeout: 8000 }).catch(() => { }); await p.waitForTimeout(800); } }
        { const t = p.locator('#ls-tip').getByRole('button', { name: 'OK' }); if (await t.isVisible().catch(() => false)) { await t.click(); await p.waitForTimeout(500); } }   // Now Playing's own tip (25 Dec, 4g9)
        for (const s of ['.admin-guide', 'section.welcome', '.djh-tip', '#ls-tip']) if (await p.locator(s).first().isVisible().catch(() => false)) throw new Refused(`${s} is still on the page: no picture with a prompt in it`);
      }
      if (arg('css')) { await p.addStyleTag({ content: arg('css') }); await p.waitForTimeout(500); }
      if (arg('rects')) for (const c of arg('rects').split(';;')) console.log(`rect ${c.trim()}: ${JSON.stringify(await p.locator(c.trim()).first().boundingBox({ timeout: 3000 }).catch(() => null))}`);
      // every cover in sight is there: a picture full of empty covers shows a page nobody has (23 Dec)
      await p.waitForFunction(() => [...document.images].every((i) => { const r = i.getBoundingClientRect(); return r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth || !r.width || i.complete; }), null, { timeout: 15000 }).catch(() => console.log('note: some covers in sight had not come'));
      // a ring round one thing and its words on the picture, for a change that is hard to see (23 Dec, 3v2)
      if (arg('mark')) { const [css, words] = arg('mark').split('|'), t = p.locator(css).first(); await t.waitFor({ state: 'attached', timeout: 20000 }); await t.evaluate((e, words) => {
        const r = e.getBoundingClientRect(), g = 7, low = r.top > innerHeight / 2, add = (style, text = '') => { const d = document.createElement('div'); d.textContent = text; d.style.cssText = `position:fixed;z-index:2147483647;pointer-events:none;box-sizing:border-box;${style}`; document.documentElement.append(d); return d; };
        add(`left:${r.left - g}px;top:${r.top - g}px;width:${r.width + 2 * g}px;height:${r.height + 2 * g}px;border:3px solid #ffd60a;border-radius:16px;box-shadow:0 0 0 2px #000a`);
        const x = r.left + r.width / 2, y = low ? r.top - g - 34 : r.bottom + g;
        add(`left:${x - 1.5}px;top:${y}px;width:3px;height:34px;background:#ffd60a;box-shadow:0 0 0 1px #0008`);
        const l = add(`left:0;top:0;max-width:min(320px,90vw);padding:9px 14px;border-radius:12px;background:#ffd60a;color:#111;font:700 17px/1.25 system-ui,sans-serif;text-align:center;box-shadow:0 4px 18px #0009`, words), w = l.offsetWidth, h = l.offsetHeight;
        l.style.left = `${Math.max(10, Math.min(innerWidth - w - 10, x - w / 2))}px`; l.style.top = `${low ? y - h : y + 34}px`;
      }, words ?? ''); }
      const shoot = async () => { let b; for (const quality of [82, 65, 45, 25]) { b = await p.screenshot({ type: 'jpeg', quality, fullPage: flag('full'), scale: quality < 65 ? 'css' : 'device' }); if (b.length < 1_000_000) break; } return b; };
      const buf = await shoot();
      if (buf.length >= 1_000_000) throw new Refused('the picture is over 1 MB: leave out --full');
      fs.writeFileSync(out, buf);
      const landed = new URL(p.url()).pathname, asked = new URL(at, base).pathname;
      if (r && !r.ok()) console.log(`note: the page answered HTTP ${r.status()}`);
      if (landed !== asked) console.log(`note: ${asked} went on to ${landed}`);
      console.log(`${out} (${Math.round(buf.length / 1024)} KB)`);
      for (const x of also) { await p.setViewportSize({ width: x.w, height: x.h }); await p.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => { }); await p.waitForTimeout(1200); const b = await shoot(); if (b.length >= 1_000_000) throw new Refused(`${x.w}x${x.h}: the picture is over 1 MB`); fs.mkdirSync(path.dirname(x.to), { recursive: true }); fs.writeFileSync(x.to, b); console.log(`${x.to} (${Math.round(b.length / 1024)} KB)`); }
    } finally { await browser?.close().catch(() => { }); stop(); await Promise.all(kids.map((k) => k.exitCode !== null || k.signalCode ? 0 : new Promise((d) => { k.once('exit', d); setTimeout(d, 5000); }))); fs.rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  }, 15 * 60_000);
});
process.exit();
