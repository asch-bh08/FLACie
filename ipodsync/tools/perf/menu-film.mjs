// Every menu and pop-up of the website as it opens and closes, picture by picture (5d2): where its stand-in, the real one and its closing copy are in each frame, how big, how see-through and in which colour.
//   node menu-film.mjs --after <publish dir> [--before <publish dir>] [--size 1900x950] [--line 30] [--pages home,songs,np] [--only "Sound"] [--film <dir>] [--all] [--busy 4] [--port 8580]
//   --line   ms the line takes each way (every byte, the live connection too)      --busy  the page's processor slowed down so many times      --film  the pictures of each opening, as the screen had them
//   --all    every opening's line, not only the ones with something wrong
// Wrong is: it gets smaller or jumps in size while it opens, its colour changes, the page shows bare between two of them, or it is gone and back.
// A large mock library, a song playing. Every button that says it opens something is pressed twice; the second time counts (the first teaches the page its shape).
import { spawn } from 'node:child_process'; import { createRequire } from 'node:module';
import fs from 'node:fs'; import net from 'node:net'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { requireMock } from '../loadtest/require-mock.mjs'; import { takeTurn } from '../../../squad/board/lib.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; }, flag = (n) => process.argv.includes('--' + n);
const { chromium } = createRequire(path.resolve(here, '../../tests/web-smoke/package.json'))('@playwright/test');
export const DIRS = Object.entries({ before: arg('before'), after: arg('after') }).filter(([, d]) => d), [W, H] = arg('size', '1900x950').split('x').map(Number), SMALL = W < 760, LINE = +arg('line', 30), PAGES = arg('pages', 'home,songs,library,playlists,radio,np').split(',').map((p) => p === 'np' ? p : p === 'home' ? '/' : '/' + p), ONLY = arg('only', ''), FILM = arg('film', ''), P = +arg('port', 8580);
const kids = [], dirs = [], sleep = (ms) => new Promise((r) => setTimeout(r, ms)); process.on('exit', () => { for (const k of kids) try { k.kill('SIGKILL'); } catch { } });
const up = async (u) => { for (let i = 0; i < 600; i++) { try { if ((await fetch(u)).ok) return; } catch { } await sleep(100); } throw new Error('not up ' + u); };

/** The line between the listener and the server: every byte takes LINE ms, in order. */
const line = (from, to) => net.createServer((a) => { const b = net.connect(to, '127.0.0.1'); for (const s of [a, b]) { s.setNoDelay(true); s.on('error', () => { a.destroy(); b.destroy(); }); }
  const pipe = (x, y) => { x.on('data', (d) => setTimeout(() => y.destroyed || y.write(d), LINE)); x.on('end', () => setTimeout(() => y.end(), LINE)); }; pipe(a, b); pipe(b, a); }).listen(from, '127.0.0.1');

/** In the page: what hangs over it, each frame. */
const watch = () => {
  const SEL = '.menu-soon, .menu, .account-menu, .devpop, .dd-menu, .dl-menu, .ls-volpill-pop, .dj-pop, .pb-menu, .chm, .inv-pop, .kb-help, .np-menu, .song-sheet, .bar-menu, [role=dialog]:not(.np), [role=menu], [role=listbox]';
  // (a menu made of cards has its first card's ground)
  const ground = (e, s) => { const q = /, 0\)$/.test(s.backgroundColor) && s.backgroundImage === 'none' && e.firstElementChild ? getComputedStyle(e.firstElementChild) : s; return { bg: q.backgroundColor, rad: q.borderTopLeftRadius }; };
  // where it stands once its opening move is over: growing out of its button it changes a lot from picture to picture, and that is the move itself
  const at = (e, r, s) => { const k = r.width / (e.offsetWidth || r.width), l = r.height / (e.offsetHeight || r.height), [ox, oy] = s.transformOrigin.split(' ').map(parseFloat); return [r.x - ox * (1 - k), r.y - oy * (1 - l), e.offsetWidth || r.width, e.offsetHeight || r.height].map(Math.round); };
  window.__film = { on: false, rows: [], start() { this.rows = []; this.on = true; const t0 = performance.now(); const tick = (t) => { if (!this.on) return;
    const all = [...document.querySelectorAll(SEL)].filter((e) => !e.parentElement?.closest(SEL)), now = [];
    for (const e of all) { const r = e.getBoundingClientRect(), s = getComputedStyle(e); if (r.width < 4 || r.height < 4 || s.visibility === 'hidden') continue; let o = +s.opacity; for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) o *= +getComputedStyle(p).opacity; if (o < .02) continue;
      const c = /inset\(([^)]*)\)/.exec(s.clipPath)?.[1]; let h = r.height; if (c) { const [a, , b = a] = c.replace(/round.*/, '').trim().split(/\s+/); for (const x of [a, b]) h -= x.endsWith('%') ? r.height * parseFloat(x) / 100 : parseFloat(x) || 0; }
      now.push({ k: e.matches('.menu-soon') ? 'soon' : e.matches('.m-ghost') ? 'closing' : 'real', x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(h), o: +o.toFixed(2), at: at(e, r, s), ...ground(e, s) }); }
    this.rows.push({ t: Math.round(t - t0), now }); requestAnimationFrame(tick); }; requestAnimationFrame(tick); }, stop() { this.on = false; return this.rows; } };
};
/** What is wrong with one opening. */
export function judge(rows) {
  const bad = [], seen = rows.map((r) => ({ t: r.t, all: r.now, top: r.now.filter((x) => x.o >= .35) })), first = seen.findIndex((r) => r.top.length); if (first < 0) return { bad: ['nothing came'], first: null };
  let most = null, bare = 0, was = null, gap = 0;
  for (const r of seen.slice(first)) {
    if (!r.top.length) { bare++; continue; } if (bare > 0) bad.push(`bare for ${bare} pictures at ${r.t} ms`); bare = 0;
    const w = Math.max(...r.top.map((x) => x.w)), h = Math.max(...r.top.map((x) => x.h)), head = r.top.find((x) => x.k === 'real') ?? r.top[0];
    if (most && (w < most.w * .97 - 3 || h < most.h * .97 - 3)) bad.push(`smaller at ${r.t} ms: ${most.w}x${most.h} to ${w}x${h}`);
    // the one that takes over, beside the one it takes over from
    if (was && was.k === 'soon' && head.k === 'real') { if (head.bg !== was.bg) bad.push(`colour at ${r.t} ms: ${was.bg} to ${head.bg}`); if (head.rad !== was.rad) bad.push(`corners ${was.rad} to ${head.rad}`);
      const [x, y, w1, h1] = head.at, [X, Y, W1, H1] = was.at, d = Math.max(Math.abs(x - X), Math.abs(y - Y), Math.abs(x + w1 - X - W1), Math.abs(y + h1 - Y - H1)); if (d > 8) bad.push(`jumps ${d} px at ${r.t} ms: ${W1}x${H1} at ${X},${Y} to ${w1}x${h1} at ${x},${y}`); }
    // and the same one from picture to picture: a menu that changes its colour once it is there
    if (was && was.k === head.k && head.k === 'real' && head.bg !== was.bg) bad.push(`its colour changes at ${r.t} ms: ${was.bg} to ${head.bg}`);
    most = { w, h }; was = head;
  }
  for (let i = first + 1; i < Math.min(seen.length, first + 30); i++) gap = Math.max(gap, seen[i].t - seen[i - 1].t);
  const real = seen.find((r) => r.top.some((x) => x.k === 'real'));
  return { bad: [...new Set(bad)], first: seen[first].t, real: real?.t ?? null, gap };
}

/** A build with its mock, its line and a browser, signed in and with a song on. */
export async function ready(dir, i) {
  const MP = P + i * 10, WP = MP + 1, LP = MP + 2, data = fs.mkdtempSync(path.join(os.tmpdir(), 'flacie-film-')), MOCK = `http://127.0.0.1:${MP}`, web = `http://127.0.0.1:${LP}`; dirs.push(data);
  kids.push(spawn('node', [path.join(here, '../loadtest/mock.mjs'), '--port', MP, '--host', '127.0.0.1', '--items', arg('items', '13000'), '--latency', '15', '--played', '60', '--wavsec', '180', '--loud', '1'].map(String), { stdio: 'ignore', windowsHide: true })); await up(`${MOCK}/System/Info/Public`); await requireMock(MOCK);
  kids.push(spawn('dotnet', ['FLACie.Server.dll'], { cwd: dir, stdio: 'ignore', windowsHide: true, env: { ...process.env, ASPNETCORE_URLS: `http://127.0.0.1:${WP}`, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off', FLACIE_RADIO_DIRECTORY: MOCK + '/__radio', FLACIE_CATALOG_REDIRECT: 'http://127.0.0.1:8197', FLACIE_WHISPER_URL: 'http://127.0.0.1:8198', FLACIE_DOWNLOADS: 'off', FLACIE_RATE_SCALE: '50', FLACIE_CACHE_MIN_FREE_MB: '1', FLACIE_CACHE_MIN_FREE_PERCENT: '0' } }));
  await up(`http://127.0.0.1:${WP}/healthz`); const wire = line(LP, WP);
  const browser = await chromium.launch({ channel: 'chromium', args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--enable-gpu', '--ignore-gpu-blocklist'], ignoreDefaultArgs: ['--disable-gpu'] });
  const page = await (await browser.newContext({ viewport: { width: W, height: H }, ...(SMALL && { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }) })).newPage(), cdp = await page.context().newCDPSession(page); page.setDefaultTimeout(15000); await page.addInitScript(watch);
  const live = async () => { await page.locator('html[data-live]').waitFor({ state: 'attached' }); await sleep(1500); for (const w of ['Done', 'Got it']) await page.getByRole('button', { name: w, exact: true }).first().click({ timeout: 250 }).catch(() => { }); };
  await page.goto(web + '/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await live(); await sleep(4000); await page.goto(web + '/songs'); await live(); await page.locator('.track button.track-main:visible').nth(1).click(); await sleep(2000);
  if (arg('busy')) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +arg('busy') });
  return { page, cdp, web, live, close: async () => { await browser.close(); wire.close(); } };
}
/** Everything started here stops, and its folders go. */
export const over = async () => { for (const k of kids) k.kill('SIGKILL'); await sleep(500); for (const d of dirs) try { fs.rmSync(d, { recursive: true, force: true }); } catch { } };

async function film(which, dir, i) {
  const { page, cdp, web, live, close } = await ready(dir, i);
  const done = new Set(), sum = { n: 0, bad: 0 }; let pics = null; cdp.on('Page.screencastFrame', (f) => { pics?.push(f.data); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => { }); });
  const press = async (b) => { const r = await b.boundingBox(); if (!r) return false; await (SMALL ? page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2) : page.mouse.click(r.x + r.width / 2, r.y + r.height / 2)); return true; };
  for (const at of PAGES) {
    if (at === 'np') { await press(page.getByRole('button', { name: 'Open Now Playing' }).first()); await sleep(2500); } else { await page.goto(web + at); await live(); await page.keyboard.press('Escape'); }
    const list = await page.evaluate((np) => { const out = [], key = new Set(), root = np ? document.querySelector('.np') ?? document : document; let n = 0;
      for (const b of root.querySelectorAll('button[aria-haspopup]')) { const r = b.getBoundingClientRect(); if (b.disabled || r.width < 8 || r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) continue; const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); if (!t || !b.contains(t)) continue;
        const k = [...b.classList].join('.') + '|' + (b.closest('.track') ? 'row' : b.closest('.card') ? 'card' : b.getAttribute('aria-label') || b.textContent.trim().slice(0, 30)); if (key.has(k)) continue; key.add(k); b.dataset.film = ++n; out.push({ n, k, name: (b.getAttribute('aria-label') || b.textContent).trim().replace(/\s+/g, ' ').slice(0, 44) }); } return out; }, at === 'np');
    for (const { n, k, name } of list) {
      if (done.has(k) || ONLY && !new RegExp(ONLY, 'i').test(name)) continue; done.add(k); let b = page.locator(`[data-film="${n}"]`).first();
      // (a slow page closes Now Playing with the Escape meant for the menu before it: opened again, and the button found by its name)
      if (at === 'np' && !await b.count()) { if (!await page.locator('.np').count()) { await press(page.getByRole('button', { name: 'Open Now Playing' }).first()); await sleep(2500); } b = page.locator('.np').getByRole('button', { name, exact: true }).first(); }
      if (!await b.count()) { console.log(`   ${which} ${at} ${name}: its button went`); continue; }
      try {
        await press(b); await sleep(1100); await page.keyboard.press('Escape'); await sleep(500); if (!await b.count() || await b.getAttribute('aria-expanded') === 'true') { await press(b); await sleep(500); }
        await page.evaluate(() => __film.start()); pics = []; if (FILM) await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 60, maxWidth: 950, maxHeight: 475, everyNthFrame: 1 });
        await press(b); await sleep(800); const open = await page.evaluate(() => __film.stop()); if (FILM) { await cdp.send('Page.stopScreencast'); const to = path.join(FILM, which, `${at.replace(/\W/g, '') || 'home'}-${name.replace(/\W+/g, '-')}`); fs.mkdirSync(to, { recursive: true }); pics.slice(0, 40).forEach((d, j) => fs.writeFileSync(path.join(to, `${String(j).padStart(2, '0')}.jpg`), Buffer.from(d, 'base64'))); fs.writeFileSync(path.join(to, 'rows.json'), JSON.stringify(open)); } pics = null;
        await page.keyboard.press('Escape'); await sleep(450); if (await b.count() && await b.getAttribute('aria-expanded') === 'true') { await press(b); await sleep(400); }
        const j = judge(open); sum.n++; if (flag('kept') && j.bad.length) console.log(JSON.stringify(await page.evaluate(() => (JSON.parse(localStorage.getItem('flacie.menus') || '[]')).slice(-3)))); if (j.bad.length) sum.bad++; if (j.bad.length || flag('all')) console.log(`${j.bad.length ? 'BAD ' : 'ok  '}${which} ${at} ${name}: seen ${j.first} ms, real ${j.real} ms, longest gap ${j.gap} ms${j.bad.length ? ' | ' + j.bad.slice(0, 4).join(' | ') : ''}`);
      } catch (e) { console.log(`   ${which} ${at} ${name}: ${String(e.message).split('\n')[0].slice(0, 140)}`); await page.keyboard.press('Escape'); }
    }
  }
  console.log(`== ${which}: ${sum.bad} of ${sum.n} menus and pop-ups open with a jump (${W}x${H}, the line ${LINE} ms each way${arg('busy') ? `, page ${arg('busy')} times slower` : ''})`); await close(); return sum.bad;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // each build has a server, a line and a browser of its own; they take turns, or one would slow the other down
  let bad = 0; for (const [i, [w, d]] of DIRS.entries()) await takeTurn(async () => { const n = await film(w, path.resolve(d), i); if (w === 'after') bad = n; }, { say: () => { } });
  await over(); process.exit(bad ? 1 : 0);
}
