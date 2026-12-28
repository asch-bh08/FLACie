// fit.mjs: does every page fit every screen, in every state of the player? One command, one line per problem, a picture sheet per page.
//
//   node ipodsync/tools/fit/fit.mjs                      every page at 12 sizes (S22 and the Fold included), every state; pictures in C:\wt\fit
//   node ipodsync/tools/fit/fit.mjs --pages home,np      only these pages (names from pages.mjs: home search library songs albums album artist
//                                                        playlists playlist radio settings devices jam account np np-lyrics np-info np-queue, and the quieter ones)
//   node ipodsync/tools/fit/fit.mjs --changed [<ref>]    only the pages your change touches (the table in pages.mjs); <ref> defaults to the
//                                                        merge-base with origin/ui/living-sleeve, plus uncommitted and new files
//   node ipodsync/tools/fit/fit.mjs --every              every width from 300 to 2000 px in 20 px steps, at a short and a tall height, layout
//                                                        checks only (no pictures); each problem once, with the widths it shows at
//   node ipodsync/tools/fit/fit.mjs --changed --every --gate    what ship-web.sh runs before a deploy: fails on any problem that is not in baseline.txt
//                                                        (each line there says why it is left; --baseline writes what a run found into it)
//   node ipodsync/tools/fit/fit.mjs --hard               the main pages at a phone and a PC size, with the hard states (GitHub's fit check walks them too)
//   node ipodsync/tools/fit/fit.mjs --quiet              only the quieter pages of pages.mjs, at the usual sizes (GitHub's fit check walks them beside --every)
//   node ipodsync/tools/fit/fit.mjs --pops               every menu, sheet and pop-up a page's buttons open (aria-haspopup), at the usual sizes: whole inside
//                                                        the window, nothing in it cut off, squeezed or out of reach (3r5)
//   node ipodsync/tools/fit/fit.mjs --changed --fix     also repairs wrong sizes and gaps by itself, where that is safe (fix.mjs): a line of CSS that takes the
//                                                        fault away and spoils nothing on any page, state or size of this run is written; look at it, then commit.
//                                                        It also puts a role's size token where the same number stands written out (tokens.mjs); --fix-tokens: only that,
//                                                        no browser. What was written is shown as a diff
//   options: --web-only | --phone-only   --phone-run (run the emulator part too, at the same time as the web part, through the heavy-job queue)
//            --sizes 390x844,S22-360x780   --zoom 125,150 (browser zoom on top of each size)   --workers 4   --no-build (reuse the last build)
//            --shots / --no-shots (pictures: on by default, off with --every)   --out C:\wt\fit   --list (print what would run)
//            --look-save / --look (the look guard: --look-save keeps a picture per page, size and state; a later --look flags pages whose
//            picture changed by more than 0.5% although none of their files changed)   --serve (start the test servers and wait)
//            --src <checkout>   the website of another checkout, with this one's walk (look-diff.mjs: the last release beside today's, 4u2)
//            --look-shots       sharper pictures with every movement put at its start, and the bar and Now Playing while a song has not come yet
//
// How (web): publishes FLACie Web into <out>\.pub, starts it and the test Jellyfin stand-in (tests/web-smoke/mock-jellyfin.mjs) on their own
// ports (WEB_PORT 5391, MOCK_PORT 8291 unless set), signs in once and shares that sign-in with a few browser windows run side by side. Each
// plays a song, then on every page looks at four states: the player bar; the bar tucked into the song's chip at the top; the chip put back
// to a bar; Now Playing open (with its Lyrics, Info and Up next panes). The checks, per page, size and state:
//   sideways     the page scrolls sideways
//   pokes-out    a visible button or link reaches outside the window
//   under-bar    a content box sits under the player bar, the chip or the bottom tabs and no scrolling brings it clear; a column that scrolls
//                by itself and is sized to the window (Home's three columns) must end above the bar, the tabs and the window's bottom
//   cut-off      text cut with an ellipsis (text-overflow: ellipsis and wider than its box, or a visible "…" at the end)
//   broken       a button's or link's word broken in two for want of width
//   small-tap    a button or link under 36 x 36 at phone widths
//   bar-overlap  two of the player bar's buttons overlap
//   broke        nothing of the page could be measured (hidden or empty), or it did not open
//   uneven-gap, unequal, spread-row, small-cover, uneven-margin    buttons, covers, words and gaps of the wrong size (4t2, sizes.mjs says what each means)
//   small-target, cover-size, cover-shape, cover-blurry, text-token, text-role, text-clipped, text-overlap, uneven-rows    (4t2, judge.mjs says what each means)
// The hard states, at 360x740 (very long names also at 1280x720): 6-long (long names, huge numbers), 7-big (text 1.3 times), 8-look (light theme, compact
// rows), 9-empty (a search that finds nothing, an empty playlist). Sizes up to 1024 wide are touch screens.
// The same problem on several pages, states and sizes prints once. Last line: "fit: N problems (web Xs)" (with --gate: "N new"). Exit 1 if any.
//
// Phone: ipodsync/tools/loadtest/fit-android.mjs walks the main tabs and Now Playing on the emulator at the emulator's own size, an S22
// (1080x2340 at 480 dpi = 360 x 780 dp), the Fold open (2176x1812 at 420) and bigger text (font scale 1.3), with the same checks on the
// screen reader's tree; it always puts the size, the density and the font scale back. Its last line: "fit-android: N problems".
//
// It only reports, unless you ask for --fix. It only ever talks to the stand-in Jellyfin (it refuses to start if MOCK_PORT doesn't answer /__mock).
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PAGES, pagesForFiles, changedFiles } from './pages.mjs';
import { collect, sizeFaults } from './sizes.mjs';
import { better, moved, tries, unhurt, write } from './fix.mjs';
import { collectMore, harden, moreFaults, roleFaults, soften, STATE_KINDS, tokenNames } from './judge.mjs';
import { keyOf, readKnown, writeKnown } from './known.mjs';
import { fixTokens } from './tokens.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..', '..', '..');
const smoke = path.join(repo, 'ipodsync', 'tests', 'web-smoke');
const argv = process.argv.slice(2);
const flag = (n) => argv.includes('--' + n);
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const OUT = opt('out', process.platform === 'win32' ? 'C:\\wt\\fit' : '/tmp/fit');
const WEB = Number(process.env.WEB_PORT || 5391), MOCK = Number(process.env.MOCK_PORT || 8291);
const BASE = `http://127.0.0.1:${WEB}`;
const EVERY = flag('every'), POPS = flag('pops'), FIX = flag('fix') && !EVERY && !POPS;
const KNOWN = path.join(here, 'baseline.txt'), WWW = path.join(repo, 'ipodsync', 'src', 'FLACie.Server', 'wwwroot'), HARD = flag('hard');
// the sizes the hard states are looked at (a phone; a PC for long names), and what each gets there
const STATES = { '360x740': ['long', 'big', 'look', 'empty'], '1280x720': ['long'] }, STATE_ID = { long: '6-long', big: '7-big', look: '8-look' };
const roles = [];   // every heading, title and caption seen, for the check that one role is one size on every page
const repairs = new Map(), sizeOf = { now: new Map(), trial: new Map() }, wrongRow = new Map(); let trial = '';   // --fix: line -> did it help wherever it was tried; the lines being tried on every page
const SHOTS = flag('shots') || (!EVERY && !POPS && !flag('no-shots') && !flag('gate')) || flag('look') || flag('look-save') || flag('look-shots');
const PICTURE = flag('look-shots') ? { type: 'png', animations: 'disabled', caret: 'hide' } : { type: 'jpeg', quality: 60 }, EXT = flag('look-shots') ? 'png' : 'jpg';
let playlistHref = null, emptyHref = null;

// Playwright from the web specs' own install (this checkout's, else the main checkout's)
const pwFrom = [path.join(smoke, 'node_modules'), 'C:\\FLACie\\ipodsync\\tests\\web-smoke\\node_modules'].find((p) => fs.existsSync(path.join(p, 'playwright')));
if (!pwFrom) { console.log('FAILED: no Playwright: run "npm ci" in ipodsync/tests/web-smoke'); process.exit(2); }
const { chromium } = createRequire(path.join(pwFrom, 'x.js'))('playwright');

// [name, width, height, zoom]: S22 = a Galaxy S22's browser (360 x 780), 884x1104 = the Fold open, 844x390 = a phone on its side
const SIZES = [
  ['320x568', 320, 568], ['360x740', 360, 740], ['S22-360x780', 360, 780], ['390x844', 390, 844], ['430x932', 430, 932], ['844x390', 844, 390], ['884x1104', 884, 1104],
  ['768x1024', 768, 1024], ['1024x1366', 1024, 1366], ['1280x720', 1280, 720], ['1440x900', 1440, 900], ['1920x1080', 1920, 1080],
];
// --every: these widths, each at a short and a tall height
const WIDTHS = Array.from({ length: 86 }, (_, i) => 300 + i * 20), HEIGHTS = [['short', 420], ['tall', 960]];

// which pages
let pages = PAGES, changedPages = null;
if (opt('pages')) {
  const want = opt('pages').split(',').map((s) => s.trim().toLowerCase());
  pages = PAGES.filter((p) => want.includes(p.id) || want.includes(p.route));
} else if (flag('changed') || flag('look')) {
  const files = changedFiles(repo, opt('changed'));
  const pick = pagesForFiles(files);
  changedPages = pick.web === 'all' ? PAGES.map((p) => p.id) : pick.web;
  console.log(`changed: ${files.length} files -> web: ${pick.web === 'all' ? 'every page' : pick.web.join(', ') || 'none'}; phone: ${pick.phone === 'all' ? 'every screen' : pick.phone.join(', ') || 'none'}`);
  if (flag('changed')) {
    pages = PAGES.filter((p) => changedPages.includes(p.id));
    if (!pick.phone.length && !argv.includes('--web-only')) argv.push('--web-only');
    if (!pages.length && !argv.includes('--phone-only')) argv.push('--phone-only');
  }
}
if (flag('fix-tokens')) { const d = fixTokens(WWW); console.log(d.length ? d.join('\n') : 'fix: no written-out role size found'); process.exit(0); }
if (flag('quiet')) pages = PAGES.filter((p) => p.quiet);
if (HARD && !opt('pages')) pages = (flag('changed') ? pages : PAGES).filter((p) => !p.quiet);
if (EVERY && !opt('pages')) pages = pages.filter((p) => !p.quiet);
let sizes = HARD ? SIZES.filter((x) => STATES[x[0]]) : SIZES;   // (--fix always looks at all of them: a line that helps on one may spoil another)
if (opt('sizes') && !FIX) { const s = opt('sizes').split(','); sizes = SIZES.filter((x) => s.includes(x[0])); }
if (opt('zoom')) for (const z of opt('zoom').split(',').map(Number)) for (const [n, w, h] of [...sizes]) if (!/@/.test(n)) sizes.push([`${n}@${z}%`, Math.round(w * 100 / z), Math.round(h * 100 / z), z / 100]);
if (flag('list')) { console.log('pages: ' + (pages.map((p) => p.id).join(', ') || 'none')); console.log('sizes: ' + (EVERY ? `${WIDTHS[0]}-${WIDTHS.at(-1)} px x ${HEIGHTS.map((h) => h[1]).join(', ')}` : sizes.map((s) => s[0]).join(', '))); process.exit(0); }

const phoneCmd = () => {
  const apkDir = 'C:\\FLACie-handoff';
  const rel = fs.readdirSync(apkDir).filter((d) => /^release-b149\.\d+$/.test(d)).sort((a, b) => Number(b.split('.')[1]) - Number(a.split('.')[1]))[0];
  const apk = rel && fs.readdirSync(path.join(apkDir, rel)).find((f) => f.endsWith('.apk'));
  const dir = path.join(repo, 'ipodsync', 'tools', 'loadtest');
  return `powershell -NoProfile -ExecutionPolicy Bypass -File C:\\FLACie-handoff\\heavy.ps1 -Dir ${dir} -Cmd "powershell -NoProfile -ExecutionPolicy Bypass -File run-android.ps1 -Apk ${apk ? path.join(apkDir, rel, apk) : '<apk>'} -Label fit -Shots C:\\wt\\android-shots\\fit -Driver fit-android.mjs -Port 8297"`;
};

// the phone part runs beside the web part (it waits its turn for the emulator in heavy.ps1)
let phone = null;
if (!flag('web-only')) {
  if (flag('phone-run')) {
    phone = new Promise((resolve) => {
      let out = '';
      const p = spawn(phoneCmd(), { shell: true, windowsHide: true });
      p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
      p.on('close', () => { fs.writeFileSync(path.join(OUT, 'phone.log'), out); resolve(out); });
    });
  } else console.log('phone: run (or add --phone-run):\n  ' + phoneCmd());
}
fs.mkdirSync(OUT, { recursive: true });
const tokenDiff = FIX ? fixTokens(WWW) : [];   // (before the build, so the run looks at the sheets as they will be)
if (tokenDiff.length) console.log(`fix: role sizes written out, now their token:\n${tokenDiff.join('\n')}`);
let problems = 0;
if (!flag('phone-only') && pages.length) problems += await webSweep();
if (phone) {
  const out = await phone;
  out.split(/\r?\n/).filter((l) => /^(fit-android|phone:)/.test(l)).forEach((l) => console.log(l));
  const m = /fit-android: (\d+) problems/.exec(out); problems += m ? Number(m[1]) : 1;
  if (!m) console.log(`phone: FAILED (no fit-android line; see ${path.join(OUT, 'phone.log')})`);
}
process.exit(problems ? 1 : 0);

async function webSweep() {
  const t0 = Date.now();
  fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
  const kids = [];
  const stop = () => { for (const k of kids.splice(0)) { try { process.platform === 'win32' ? execSync(`taskkill /pid ${k.pid} /T /F`, { stdio: 'ignore' }) : k.kill('SIGKILL'); } catch { } } };
  process.on('exit', stop); process.on('SIGINT', () => { stop(); process.exit(130); });
  const up = async (url, ms) => { const end = Date.now() + ms; while (Date.now() < end) { try { if ((await fetch(url, { signal: AbortSignal.timeout(2000) })).ok) return true; } catch { } await new Promise((r) => setTimeout(r, 300)); } return false; };
  for (const port of [WEB, MOCK]) { try { await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(800) }); console.log(`FAILED: port ${port} is already in use (set WEB_PORT / MOCK_PORT, or stop what you left running)`); process.exit(2); } catch { } }

  // build (incremental) while the stand-in starts
  const pub = path.join(OUT, '.pub');
  kids.push(spawn(process.execPath, [path.join(smoke, 'mock-jellyfin.mjs')], { env: { ...process.env, PORT: String(MOCK) }, stdio: 'ignore', windowsHide: true }));
  if (!flag('no-build') || !fs.existsSync(path.join(pub, 'FLACie.Server.dll'))) {
    const tb = Date.now();
    try { execSync(`dotnet publish "${path.join(opt('src', repo), 'ipodsync', 'src', 'FLACie.Server')}" -c Release -o "${pub}" --nologo -v q`, { stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (e) { console.log('FAILED: build\n' + String(e.stdout || '').split('\n').filter((l) => /error/.test(l)).slice(0, 8).join('\n')); process.exit(2); }
    console.log(`web: built in ${Math.round((Date.now() - tb) / 1000)} s`);
  }
  if (!await up(`http://127.0.0.1:${MOCK}/System/Info/Public`, 20000)) { console.log('FAILED: the stand-in Jellyfin did not start'); process.exit(2); }
  const marker = await (await fetch(`http://127.0.0.1:${MOCK}/__mock`)).json().catch(() => ({}));
  if (marker?.mock !== true) { console.log(`REFUSING TO RUN: the Jellyfin at port ${MOCK} is not the stand-in`); process.exit(2); }
  const data = path.join(OUT, '.data'); fs.rmSync(data, { recursive: true, force: true });
  kids.push(spawn('dotnet', ['FLACie.Server.dll'], {
    cwd: pub, stdio: 'ignore', windowsHide: true,
    env: { ...process.env, ASPNETCORE_URLS: BASE, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: `http://127.0.0.1:${MOCK}`, FLACIE_JELLYFIN_INTERNAL_URL: `http://127.0.0.1:${MOCK}`,
      FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off', FLACIE_RADIO_DIRECTORY: `http://127.0.0.1:${MOCK}/__radio`, FLACIE_WHISPER_URL: 'http://127.0.0.1:9', FLACIE_DOWNLOADS: 'on',
      FLACIE_CATALOG_REDIRECT: 'http://127.0.0.1:9', FLACIE_CACHE_MIN_FREE_MB: '1', FLACIE_CACHE_MIN_FREE_PERCENT: '0', FLACIE_RATE_SCALE: '50' },
  }));
  if (!await up(`${BASE}/healthz`, 120000)) { console.log('FAILED: FLACie Web did not start'); process.exit(2); }

  if (flag('serve')) { console.log(`web: serving ${BASE} (stand-in Jellyfin ${MOCK}, tester / pw) until stopped`); await new Promise(() => { }); }
  const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  const state = await signIn(browser);
  const allJobs = () => EVERY
    ? pages.filter((p) => !p.np).flatMap((p) => HEIGHTS.map((h) => ({ pages: [p], height: h }))).concat(pages.some((p) => p.np) ? HEIGHTS.map((h) => ({ pages: pages.filter((p) => p.np), height: h })) : [])
    : sizes.map((s) => ({ size: s }));
  console.log(`web: ${pages.length} pages x ${EVERY ? `every width ${WIDTHS[0]}-${WIDTHS.at(-1)} px at ${HEIGHTS.length} heights` : sizes.length + ' sizes'}, signed in at ${Math.round((Date.now() - t0) / 1000)} s`);

  const found = [];   // { page, state, size, w, h, kind, detail }
  const shots = {};   // page -> state -> size -> file
  const sweep = async (found, shots) => { const jobs = allJobs(), workers = Math.min(Number(opt('workers', 4)), jobs.length); await Promise.all(Array.from({ length: workers }, async () => {
    let win = null;
    for (let j; (j = jobs.shift());) {
      try {
        if (!win) win = await openWindow(browser, state, j.size ?? ['every', WIDTHS.at(-1), j.height[1]]);
        if (EVERY) await sweepEvery(win, j, found);
        else { await (POPS ? sweepPops(win, j.size, found) : sweepSize(win, j.size, found, shots)); await win.ctx.close().catch(() => { }); win = null; }   // a fresh window for each size
      } catch (e) {
        // a busy PC can be slow to open a window or play the song: once more before it counts
        if (!j.again) { j.again = true; jobs.push(j); await win?.ctx.close().catch(() => { }); win = null; continue; }
        await win?.page.screenshot({ path: path.join(OUT, `broke-${j.size?.[0] ?? j.pages[0].id + '-' + j.height[0]}.png`) }).catch(() => { });
        found.push({ page: j.pages?.[0].id ?? '(all)', state: '-', size: j.size?.[0] ?? j.height[0], kind: 'broke', detail: String(e.message || e).split('\n')[0].slice(0, 160) });
        await win?.ctx.close().catch(() => { }); win = null;
      }
    }
    await win?.ctx.close().catch(() => { });
  })); };
  await sweep(found, shots);
  if (FIX) await repairAll(found, sweep);
  if (SHOTS && !EVERY && !flag('look-shots')) await sheets(browser, shots);
  const look = flag('look') || flag('look-save') ? await lookGuard(browser, shots) : [];
  await browser.close(); stop();

  for (const f of roleFaults(roles)) found.push(f);
  if (flag('baseline')) console.log(`baseline.txt: ${writeKnown(KNOWN, found)} known`);
  const known = readKnown(KNOWN), old = found.filter((f) => known.has(keyOf(f))), fresh = found.filter((f) => !known.has(keyOf(f)));
  const lines = report(fresh).concat(look);
  if (!flag('gate')) for (const l of report(old)) console.log(l.line.replace(/^fit: /, 'fit: known '));
  if (old.length) console.log(`known: ${report(old).length} in baseline.txt, not counted`);
  for (const l of lines) console.log((flag('gate') ? 'fit: NEW ' : 'fit: ') + l.line.replace(/^fit: /, ''));
  if (FIX) { const d = execSync(`git -C "${repo}" diff -U1 -- "${WWW}"`, { encoding: 'utf8' }); console.log(d ? `fix: the diff, look at it before you commit:\n${d}` : 'fix: no file changed'); }
  if (SHOTS && !EVERY) console.log(`web: pictures in ${OUT} (one per page)`);
  console.log(`fit: ${lines.length} ${flag('gate') ? 'new problems' : 'problems'} (web ${Math.round((Date.now() - t0) / 1000)} s)`);
  if (flag('gate') && lines.length) console.log('FAILED: fit');
  return lines.length;
}

/** Signs in once (the windows share it), presses Done on Home's setup guide as the owner's account has it, and makes a playlist to look at. */
async function signIn(browser) {
  const state = path.join(OUT, '.state.json');
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1280, height: 800 } }); const page = await ctx.newPage();
  await page.goto('/login'); await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });
  // the one-time hints would sit over the pages: marked as seen
  await page.evaluate(() => { localStorage.setItem('flacie.barSwipeHint', '1'); localStorage.setItem('flacie.playerTips', '3'); localStorage.removeItem('flacie.dock'); });
  await page.goto('/'); await page.locator('.admin-guide, .home-tri').first().waitFor({ timeout: 30000 }).catch(() => { });
  const done = page.locator('.admin-guide').getByRole('button', { name: 'Done' });
  for (let i = 0; i < 3 && await done.count(); i++) { await done.click().catch(() => { }); await page.locator('.admin-guide').waitFor({ state: 'detached', timeout: 6000 }).catch(() => { }); }
  if (await done.count()) console.log('web: Home\'s setup guide did not go');
  if (pages.some((p) => /^:playlist/.test(p.route ?? ''))) try {
    await page.goto('/playlists'); await page.waitForTimeout(1500);
    await page.getByLabel('New playlist name').fill('Road trips for a long drive to the coast');
    await page.getByRole('button', { name: 'Create' }).click(); await page.waitForURL(/\/playlist\//, { timeout: 10000 });
    playlistHref = new URL(page.url()).pathname;
    await page.goto('/songs'); await page.waitForTimeout(1500);
    for (let i = 0; i < 3; i++) {
      await page.getByRole('button', { name: /^More for / }).nth(i).click();
      await page.getByRole('menuitem', { name: 'Add to playlist' }).first().click();
      await page.getByRole('menuitem', { name: /^Add to Road trips/ }).click(); await page.waitForTimeout(400);
    }
    await page.goto('/playlists'); await page.waitForTimeout(1500);
    await page.getByLabel('New playlist name').fill('Nothing in it yet');
    await page.getByRole('button', { name: 'Create' }).click(); await page.waitForURL(/\/playlist\//, { timeout: 10000 });
    emptyHref = new URL(page.url()).pathname;
  } catch (e) { await page.screenshot({ path: path.join(OUT, 'broke-playlist.png') }).catch(() => { }); console.log('web: could not make the test playlist: ' + String(e.message || e).split('\n')[0]); }
  await ctx.storageState({ path: state }); await ctx.close();
  return state;
}

/** A browser window with a song playing (paused at once: the test songs are seconds long, and a queue that runs out takes the bar away). */
async function openWindow(browser, state, [, w, h, zoom]) {
  const touch = !EVERY && !zoom && w <= 1024;   // phones and tablets: the sheets' own rules for a finger apply, and its targets are judged
  const ctx = await browser.newContext({ baseURL: BASE, storageState: state, viewport: { width: w, height: h }, deviceScaleFactor: zoom || 1, reducedMotion: 'reduce', hasTouch: touch });
  const page = await ctx.newPage();
  const win = { ctx, page, touch };
  await page.goto('/'); await page.waitForLoadState('load');
  await go(win, '/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click({ timeout: 20000 });
  await page.locator('.tracks .track-main').first().click({ timeout: 20000 });
  await page.locator('.player').first().waitFor({ timeout: 20000 });
  await page.waitForTimeout(600);
  await page.locator('.player button[aria-label="Pause"]:visible').first().click({ timeout: 3000 }).catch(() => { });
  win.album = await page.evaluate(() => location.pathname);
  if (pages.some((p) => p.route === ':made')) { await go(win, '/all/mixes'); await page.locator('a[href^="/made/"]').first().waitFor({ timeout: 15000 }).catch(() => { }); win.made = await page.evaluate(() => document.querySelector('a[href^="/made/"]')?.pathname); }
  return win;
}
// in-app navigation keeps the song (a full load starts a new session)
async function go({ page }, route) {
  const ok = await page.evaluate((r) => { if (window.Blazor?.navigateTo) { window.Blazor.navigateTo(r); return true; } return false; }, route).catch(() => false);
  if (!ok) await page.goto(route);
  await page.waitForFunction((r) => decodeURI(location.pathname) === decodeURI(r), route, { timeout: 15000 }).catch(() => { });
  await page.waitForTimeout(350);
  // (a page seen before stands there as its kept copy until the live one is whole: Home was measured while hidden behind it, and an empty page has no faults, 27 Dec)
  await page.waitForFunction(() => { const m = document.querySelector('main.content:not(.kept-page)'), h = m?.offsetHeight ?? 0, w = window.__fitStill ??= { h: -1, n: 0 }; if (document.documentElement.classList.contains('kept-on') || h !== w.h) { w.h = h; w.n = 0; return false; } return ++w.n >= 4; }, null, { timeout: 8000, polling: 100 }).catch(() => { });
  await page.evaluate(() => { delete window.__fitStill; });
}
function routeOf(win, p) { return p.route === ':album' ? win.album : p.route === ':playlist' ? playlistHref : p.route === ':playlist-edit' ? playlistHref + '/edit' : p.route === ':made' ? win.made : p.route; }
async function tuck({ page }) { await page.locator('.player .bar-tuck-key').first().focus(); await page.keyboard.press('Enter'); await page.locator('.top-chip').first().waitFor({ timeout: 5000 }); await page.evaluate(() => document.activeElement?.blur()); }
/** A page named as having no player bar really shows none: with one, its other states have to be looked at too. */
async function noBar({ page }) { if (await page.locator('.player .bar-tuck-key').first().isVisible()) throw new Error('has a player bar, but pages.mjs says it has none'); }
async function untuck({ page }) { await page.evaluate(() => window.flacie?.untuck?.()); await page.waitForFunction(() => !!document.querySelector('.player:not(.docked)'), null, { timeout: 5000 }); }
async function openNp({ page }) {
  await page.evaluate(() => document.querySelector('.player .bar-song')?.click());
  await page.locator('.ls').first().waitFor({ timeout: 8000 });
}
async function openPane({ page }, pane) {
  // a PC has the pane switch; a phone the foot buttons and the Up next line
  const b = page.locator(`.ls button[aria-label="${pane}"]:visible, .ls button[aria-label^="${pane}:"]:visible`).first();
  if (!(await b.count())) {
    // a short phone leaves the Up next line out and has it in More instead
    const more = page.locator('.ls button[aria-label^="More"]:visible').first(); if (!(await more.count())) return false;
    await more.evaluate((e) => e.click()); await page.waitForTimeout(400);
    let item = page.locator('[role=menuitem]:visible').filter({ hasText: pane }).first();
    // (what belongs to the player is one row in that menu, with a page of its own)
    if (!(await item.count())) { const own = page.locator('[role=menuitem]:visible').filter({ hasText: 'Player options' }).first(); if (await own.count()) { await own.evaluate((e) => e.click()); await page.waitForTimeout(400); } }
    if (!(await item.count())) { await page.keyboard.press('Escape'); return pane === 'Up next' && !(await page.locator('.ls-peek').count()) ? 'last song' : false; }
    await item.evaluate((e) => e.click()); await page.waitForTimeout(500); return true;
  }
  // a plain click: a Playwright click waits for a still, uncovered button, and the phone's foot buttons sit in a moving layer
  await b.evaluate((e) => e.click()); await page.waitForTimeout(400); return true;
}
async function settle({ page }, quick) {
  await page.waitForTimeout(quick ? 60 : 150);   // (the animations are waited for below)
  if (!quick) await page.waitForFunction(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming?.().iterations !== Infinity).length === 0, null, { timeout: 2500 }).catch(() => { });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/** Every check at this window size, plus the "sized to the window" test for columns that scroll by themselves and cross the bar. */
async function measure(win, np, w, h, quick, more) {
  const { page } = win;
  if (trial) await page.evaluate((css) => { if (!document.getElementById('fit-trial')) document.head.append(Object.assign(document.createElement('style'), { id: 'fit-trial', textContent: css })); }, trial);
  await settle(win, quick);
  const r = await page.evaluate(checks, { np, phone: w < 600 });
  if (r.columns.length) {
    // a column made to fit the window grows with it: 120 px taller window, the column ~120 px taller
    await page.setViewportSize({ width: w, height: h + 120 }); await settle(win, true);
    const grown = await page.evaluate(() => [...document.querySelectorAll('[data-fit-col]')].map((e) => [e.dataset.fitCol, e.getBoundingClientRect().height]));
    await page.setViewportSize({ width: w, height: h }); await settle(win, true);
    for (const c of r.columns) { const g = grown.find((x) => x[0] === c.id); if (g && g[1] - c.h >= 60) r.out.push(['under-bar', c.detail]); }
    await page.evaluate(() => document.querySelectorAll('[data-fit-col]').forEach((e) => e.removeAttribute('data-fit-col')));
  }
  const boxes = await page.evaluate(collect, { np });
  if (boxes.leaves.length < 3) r.out.push(['broke', 'nothing of the page could be measured: it is hidden or empty']);   // (never "no faults")
  const wrong = sizeFaults(boxes); for (const f of wrong) r.out.push([f.kind, f.detail]);   // wrong sizes and gaps (4t2)
  if (more) {
    const d = await page.evaluate(collectMore, { np, touch: win.touch, tokens: tokenNames }); for (const f of moreFaults(d)) r.out.push([f.kind, f.detail]);
    if (!trial) for (const x of d.words) if (x.role) roles.push({ ...more, w, h, role: x.role, fs: x.fs });
  }
  if (FIX) {   // what every button measures here, before and with the tried lines; and the rows that had a fault, which may change
    const at = `${new URL(page.url()).pathname}|${np}|${w}x${h}`;
    boxes.groups.forEach((g, i) => g.units.forEach((u, k) => { if (!u.other && !u.holds) sizeOf[trial ? 'trial' : 'now'].set(`${at}|${g.sel}|${i}|${k}`, [u.w, u.h]); }));
    if (!trial) for (const f of wrong) { if (f.fix) { const row = `${at}|${f.fix.group}`; wrongRow.set(row, [...(wrongRow.get(row) ?? []), f.fix]); } await repair(page, np, w, r.out, f); }
  }
  return r.out;
}

/** --fix: tries a line for this fault on the open page and measures again; what helps here is tried everywhere afterwards (repairAll). */
async function repair(page, np, w, before, fault) {
  const as = (list) => list.map(([kind, detail]) => ({ kind, detail }));
  for (const line of tries(fault.fix)) {
    if (repairs.get(line) === false) continue;
    const tag = await page.addStyleTag({ content: line }); await page.waitForTimeout(250);
    const now = (await page.evaluate(checks, { np, phone: w < 600 })).out.concat(sizeFaults(await page.evaluate(collect, { np })).map((f) => [f.kind, f.detail]));
    await tag.evaluate((e) => e.remove()); await page.evaluate(() => document.querySelectorAll('[data-fit-col]').forEach((e) => e.removeAttribute('data-fit-col')));
    const ok = better(as(before), as(now), fault); repairs.set(line, ok); if (ok) return;
  }
}
/** The lines that helped, on every page, state and size of this run: all together, else one by one. Only what spoils nothing is written. */
async function repairAll(found, sweep) {
  const good = [...repairs].filter(([, ok]) => ok).map(([line]) => line); if (!good.length) { console.log('fix: nothing here can safely be repaired by itself'); return; }
  let why = ''; const whys = new Map();
  const holds = async (lines) => { trial = lines.join('\n'); sizeOf.trial.clear(); const now = []; await sweep(now, {}); trial = ''; const bad = unhurt(found, now), other = moved(sizeOf.now, sizeOf.trial, wrongRow); why = bad ? `brings ${bad}` : other ? `changes what was right: ${other}` : ''; return !why; };
  let keep = await holds(good) ? good : []; if (!keep.length && good.length > 1) for (const line of good) { if (await holds([...keep, line])) keep.push(line); else whys.set(line, why); }   // (each beside the ones kept already: two may contradict each other)
  for (const line of good.filter((l) => !keep.includes(l))) console.log(`fix: left alone, ${whys.get(line) ?? why}: ${line}`);
  for (const said of write(WWW, keep)) console.log(`fix: written, look at it: ${said}`);
}

/** One screen size: every page in every state, with pictures. */
async function sweepSize(win, [size, w, h], found, shots) {
  const { page } = win;
  const say = (pg, st, list) => { for (const [kind, detail] of list) found.push({ page: pg, state: st, size, w, h, kind, detail }); };
  const look = async (pg, st, np = false) => {
    say(pg, st, await measure(win, np, w, h, false, /^(1-bar|4-np|9-empty)$/.test(st) ? { page: pg, state: st, size } : null));   // (the chip changes no cover and no word)
    if (flag('boxes') && st !== '3-bar-again') fs.writeFileSync(path.join(OUT, `boxes-${pg}-${st}-${size.replace('%', 'pc')}.json`), JSON.stringify(await page.evaluate(collect, { np })));
    if (flag('look-shots')) await still(page);
    if (SHOTS) { const f = path.join(OUT, 'shots', `${pg}-${st}-${size.replace('%', 'pc')}.${EXT}`); await page.screenshot({ path: f, ...PICTURE }).catch(() => { }); ((shots[pg] ??= {})[st] ??= {})[size] = f; }
  };
  const hard = STATES[size] ?? [];
  /** The page as it is, made hard one way at a time and put back. */
  const states = async (pg, np) => {
    for (const state of hard.filter((s) => s !== 'empty')) {
      await page.evaluate(harden, { state, np }); await settle(win, true);
      const got = (await page.evaluate(checks, { np, phone: w < 600 })).out.concat(moreFaults(await page.evaluate(collectMore, { np, touch: false, tokens: tokenNames })).map((f) => [f.kind, f.detail]));
      say(pg, STATE_ID[state], got.filter(([kind]) => STATE_KINDS.has(kind)));
      await page.evaluate(() => document.querySelectorAll('[data-fit-col]').forEach((e) => e.removeAttribute('data-fit-col')));
      await page.evaluate(soften); await settle(win, true);
    }
  };
  for (const p of pages) {
    if (p.np) continue;
    const route = routeOf(win, p);
    if (!route) { say(p.id, '-', [['broke', 'no link to open it from']]); continue; }
    try {
      await go(win, route);
      await look(p.id, '1-bar'); await states(p.id, false); if (p.noBar) { await noBar(win); continue; }
      await tuck(win); await look(p.id, '2-chip');
      await untuck(win); await look(p.id, '3-bar-again');
    } catch (e) { say(p.id, '-', [['broke', String(e.message || e).split('\n')[0].slice(0, 140)]]); await page.evaluate(() => window.flacie?.untuck?.()).catch(() => { }); }
  }
  if (hard.includes('empty')) for (const [pg, route] of [['search', '/search?q=zzqqxxzz'], ['playlist', emptyHref]]) {
    if (!route || !pages.some((p) => p.id === pg)) continue;
    try { await go(win, route); await page.waitForTimeout(600); await look(pg, '9-empty'); } catch (e) { say(pg, '9-empty', [['broke', String(e.message || e).split('\n')[0].slice(0, 140)]]); }
  }
  const npPages = pages.filter((p) => p.np);
  if (npPages.length) {
    try {
      await go(win, '/'); await openNp(win);
      for (const p of npPages) {
        const opened = p.pane ? await openPane(win, p.pane) : true;
        if (opened === 'last song') continue;   // (a phone draws the Up next line only while a song follows)
        if (!opened) { say(p.id, '4-np', [['broke', `no visible "${p.pane}" button in Now Playing`]]); continue; }
        await look(p.id, '4-np', true); if (p.id === 'np') await states(p.id, true);
      }
    } catch (e) { await page.screenshot({ path: path.join(OUT, `broke-np-${size}.png`) }).catch(() => { }); say('np', '4-np', [['broke', String(e.message || e).split('\n')[0].slice(0, 140)]]); }
    await page.keyboard.press('Escape').catch(() => { });
    await page.evaluate(() => history.state && location.hash === '#now-playing' && history.back()).catch(() => { });
  }
  if (flag('look-shots')) await waiting(win, look);
}
/** Two walks of one build must give one picture: the song stands at one place, and what is drawn by chance or by the clock is hidden: Home's random picks and greeting, the stations' songs, times (28 Dec, 4u2). */
async function still(page) {
  await page.evaluate(() => {
    if (!document.getElementById('look-still')) { const s = document.createElement('style'); s.id = 'look-still'; s.textContent = '.htri-grid > :not(.htri-grid-head), .htri-hi, .st-tile-now, .onair-text small, .dv-when, .jf-head small, .toast { visibility: hidden !important }'; document.head.append(s); }
    if (document.querySelector('.player [data-key=play]')?.getAttribute('aria-label') !== 'Pause') window.flacie?.seek?.(1);
  }).catch(() => { });
  await page.waitForTimeout(250);
}
/** What stands there while a song has not come: the loading ring was wrong for days, because every picture was taken at rest (4u2). */
async function waiting(win, look) {
  const { page } = win, held = [];
  const hold = (r) => { held.push(r); };
  try {
    await page.route(/\/stream(\?|\/)/, hold);
    await go(win, win.album); await page.locator('.tracks .track-main').nth(2).click({ timeout: 10000 }); await page.waitForTimeout(2500);
    await look('song-waits', '6-bar'); await openNp(win); await page.waitForTimeout(600); await look('song-waits', '7-np', true);
  } catch (e) { console.log('web: the picture of a waiting song: ' + String(e.message || e).split('\n')[0].slice(0, 140)); }
  for (const r of held) await r.abort().catch(() => { });
  await page.unroute(/\/stream(\?|\/)/, hold).catch(() => { });
}

/** --pops: one screen size, every page: each kind of button that opens something is pressed, and what it opened is measured. */
async function sweepPops(win, [size, w, h], found) {
  const { page } = win; let opened = 0;
  const kinds = () => page.evaluate(() => {
    const seen = new Set(), out = [];
    for (const e of document.querySelectorAll('[aria-haspopup]')) {
      e.removeAttribute('data-fit-pop'); const b = e.getBoundingClientRect(); if (b.width < 4 || b.height < 4 || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.disabled || e.closest('.m-ghost, .kept-page')) continue;
      // one of a kind: the rows of a list all open the same menu
      const kind = String(e.className).replace(/\b(on|active|open)\b/g, '').trim() + '|' + (e.getAttribute('aria-label') || e.innerText || '').replace(/ for .*|:.*/s, '').trim().slice(0, 24);
      if (seen.has(kind)) continue; seen.add(kind); out.push(kind);
    }
    return out;
  });
  const mark = (kind) => page.evaluate((kind) => {
    for (const e of document.querySelectorAll('[aria-haspopup]')) {
      if (e.disabled || e.closest('.m-ghost, .kept-page') || e.getBoundingClientRect().width < 4) continue;
      if (String(e.className).replace(/\b(on|active|open)\b/g, '').trim() + '|' + (e.getAttribute('aria-label') || e.innerText || '').replace(/ for .*|:.*/s, '').trim().slice(0, 24) !== kind) continue;
      e.scrollIntoView({ block: 'center', behavior: 'instant' }); e.focus({ preventScroll: true }); return true;
    }
    return false;
  }, kind);
  const each = async (pg, st) => {
    for (const kind of await kinds()) {
      if (!await mark(kind)) continue;
      const was = await page.evaluate(() => { const t = document.activeElement; document.querySelectorAll('[data-fit-was]').forEach((e) => e.removeAttribute('data-fit-was')); for (const e of document.querySelectorAll('body *')) { const p = getComputedStyle(e).position; if ((p === 'fixed' || p === 'absolute') && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) e.setAttribute('data-fit-was', ''); } t.click(); return location.pathname; });
      await page.waitForTimeout(450);
      await page.evaluate(() => { const e = document.activeElement, r = e?.getBoundingClientRect(); if (e?.matches('[aria-haspopup]') && (r.bottom < 0 || r.top > innerHeight)) e.scrollIntoView({ block: 'center', behavior: 'instant' }); });   // (a page still filling moved the button away)
      const what = kind.split('|')[1] || kind.split('|')[0], got = await page.evaluate(popChecks, { phone: w < 600 });
      if (!got) found.push({ page: pg, state: st, size, w, h, kind: 'broke', detail: `"${what}" opened nothing` });
      else { opened++; for (const [k, d] of got) found.push({ page: pg, state: st, size, w, h, kind: k, detail: `"${what}" opens: ${d}` }); }
      for (let i = 0; i < 3 && await page.evaluate(popOpen); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(300); }
      const still = await page.evaluate(popOpen); if (still) found.push({ page: pg, state: st, size, w, h, kind: 'broke', detail: `"${what}": Escape does not close what it opened (${still})` });
      if (await page.evaluate(() => location.pathname) !== was) await go(win, was);
    }
  };
  for (const p of pages) {
    if (p.np) continue; const route = routeOf(win, p); if (!route) continue;
    try { await go(win, route); await page.waitForTimeout(500); await each(p.id, '5-pop'); } catch (e) { found.push({ page: p.id, state: '5-pop', size, w, h, kind: 'broke', detail: String(e.message || e).split('\n')[0].slice(0, 140) }); }
  }
  if (pages.some((p) => p.np)) try { await go(win, '/'); await openNp(win); await page.waitForTimeout(500); await each('np', '5-pop'); } catch (e) { found.push({ page: 'np', state: '5-pop', size, w, h, kind: 'broke', detail: String(e.message || e).split('\n')[0].slice(0, 140) }); }
  console.log(`web: ${size}: ${opened} pop-ups opened`);
}
/** Runs in the page: is what the press opened (popChecks marked it) still there? */
function popOpen() { const e = [...document.querySelectorAll('[data-fit-top]')].find((e) => !e.closest('.m-ghost') && e.getBoundingClientRect().width > 60 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })); return e ? `${e.tagName.toLowerCase()}.${String(e.className).trim().split(/\s+/).join('.')}` : ''; }
/** Runs in the page: what the press opened, measured. Null: nothing opened. */
function popChecks({ phone }) {
  const vw = document.documentElement.clientWidth, vh = innerHeight, out = [], vis = (e) => { const r = e.getBoundingClientRect(); return r.width >= 4 && r.height >= 4 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }); };
  const name = (e) => `${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/)[0] : ''} "${(e.getAttribute('aria-label') || (e.innerText || '').trim().split('\n')[0]).slice(0, 32)}"`;
  const all = [...document.querySelectorAll('body *')].filter((e) => { if (e.hasAttribute('data-fit-was') || e.closest('.m-ghost, .toast, .odial-stage, .odial')) return false; const p = getComputedStyle(e).position, r = e.getBoundingClientRect(); return (p === 'fixed' || p === 'absolute') && r.width > 60 && r.height > 40 && vis(e) && e.querySelector('button, a[href], input, [role=option], [role=menuitem]'); });
  const tops = all.filter((e) => !all.some((o) => o !== e && o.contains(e))); if (!tops.length) return null;
  document.querySelectorAll('[data-fit-top]').forEach((e) => e.removeAttribute('data-fit-top')); tops.forEach((e) => e.setAttribute('data-fit-top', ''));
  const scrolls = (e, axis, upTo) => { for (let p = e.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll)/.test(axis === 'x' ? s.overflowX : s.overflowY) && (axis === 'x' ? p.scrollWidth > p.clientWidth + 1 : p.scrollHeight > p.clientHeight + 1)) return true; if (p === upTo) break; } return false; };
  for (const m of tops) {
    const r = m.getBoundingClientRect(); if (r.left < -1 || r.right > vw + 1 || r.top < -1 || r.bottom > vh + 1) out.push(['pop-outside', `${name(m)} reaches out of the window (${[r.left, r.top, r.right - vw, r.bottom - vh].map(Math.round).join(', ')})`]);
    for (const e of m.querySelectorAll('button, a[href], input:not([type=hidden]), select, [role=option], [role=menuitem]')) {
      if (!vis(e)) continue; const b = e.getBoundingClientRect(), t = e.tagName === 'INPUT' && e.closest('label') ? e.closest('label').getBoundingClientRect() : b;
      if ((b.left < -1 || b.right > vw + 1) && !scrolls(e, 'x', m) || (b.top < -1 || b.bottom > vh + 1) && !scrolls(e, 'y', m)) out.push(['pop-outside', `${name(e)} is out of reach`]);
      if (phone && (t.width < 35.5 || t.height < 35.5) && !(e.tagName === 'INPUT' && e.type === 'range') && getComputedStyle(e).display !== 'inline') out.push(['small-tap', `${name(e)} is ${Math.round(t.width)}x${Math.round(t.height)}`]);
    }
    for (const e of [m, ...m.querySelectorAll('*')]) {
      if (!e.firstChild || !vis(e)) continue; const s = getComputedStyle(e);
      const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim());
      if (own && s.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1 && !/(auto|scroll)/.test(s.overflowX)) out.push(['cut-off', `${name(e)} runs past its box`]);
    }
  }
  return [...new Map(out.map((x) => [x.join('|'), x])).values()].slice(0, 20);
}

/** --every: one page (or Now Playing's panes) at one height, at every width, in each state; layout only. */
async function sweepEvery(win, { pages: ps, height: [hn, h] }, found) {
  const { page } = win;
  const widths = async (pg, st, np) => {
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: h });
      const more = st === '2-chip' || st === '3-bar-again' || (w - 300) % 60 ? null : { page: pg, state: st, size: hn };   // (every third width: enough for covers and words, and no longer a run)
      let seen = await measure(win, np, w, h, true, more);
      // the jump from the widest window to 300 px was measured half way (Home 'wide' at 2000 in a window of 300, right a moment later): wide only when it still is a second on
      if (seen.some(([kind]) => kind === 'sideways')) { await page.waitForTimeout(1000); seen = await measure(win, np, w, h, true, more); }
      for (const [kind, detail] of seen) found.push({ page: pg, state: st, size: hn, w, h, kind, detail });
    }
  };
  await page.setViewportSize({ width: WIDTHS.at(-1), height: h });
  if (ps[0].np) {
    await go(win, '/'); await openNp(win);
    for (const p of ps) { if (p.pane && (await openPane(win, p.pane)) !== true) continue; await widths(p.id, '4-np', true); }
    await page.keyboard.press('Escape').catch(() => { });
    return;
  }
  const p = ps[0], route = routeOf(win, p);
  if (!route) return;
  await go(win, route);
  await widths(p.id, '1-bar'); if (p.noBar) return noBar(win);
  await tuck(win); await widths(p.id, '2-chip');
  await untuck(win); await widths(p.id, '3-bar-again');
}

/** The found problems as lines: the same problem on several pages, states and sizes is one line. */
function report(found) {
  const merged = new Map();
  for (const f of found) {
    const k = `${f.kind}|${f.detail.replace(/\d+/g, '#')}`;
    if (!merged.has(k)) merged.set(k, { ...f, pages: new Set(), states: new Set(), sizes: new Set(), ws: {} });
    const m = merged.get(k); m.pages.add(f.page); m.states.add(f.state); m.sizes.add(f.size); (m.ws[f.size] ??= new Set()).add(f.w);
  }
  const order = (sz) => SIZES.findIndex((x) => x[0] === sz.replace(/@.*/, ''));
  const walked = pages.filter((p) => !p.np).length;
  // 300, 320, 340, 400 -> "300-340, 400 px"
  const ranges = (ws) => {
    const s = [...ws].sort((a, b) => a - b), out = [];
    for (const x of s) { const last = out.at(-1); if (last && x - last[1] <= 20) last[1] = x; else out.push([x, x]); }
    return out.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', ') + ' px';
  };
  return [...merged.values()].map((m) => {
    const pg = m.pages.size >= walked && walked > 3 ? 'every page' : [...m.pages].join(',');
    const where = EVERY ? Object.entries(m.ws).map(([hn, ws]) => `${ranges(ws)} (${hn})`).join('; ') : [...m.sizes].sort((a, b) => order(a) - order(b) || a.localeCompare(b)).join(' ');
    return { line: `fit: ${pg} [${[...m.states].sort().join(',')}] @ ${where}: ${m.kind}: ${m.detail}` };
  }).sort((a, b) => a.line.localeCompare(b.line));
}

/** Runs in the page: every check, as [kind, detail] pairs, and the columns that cross the bar (measure() tests those further). */
function checks({ np, phone }) {
  const out = [], columns = [];
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const name = (e) => {
    const t = (e.getAttribute('aria-label') || e.getAttribute('title') || (e.innerText || '').trim().split('\n')[0] || '').trim().replace(/\s+/g, ' ').slice(0, 32);
    const cls = typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).filter((c) => !/^(on|active|open|now|paused)$/.test(c)).slice(0, 2).join('.') : '';
    return (e.tagName.toLowerCase() + cls + (t ? ` "${t}"` : '')).replace(/\d{2,}/g, '#');
  };
  const opaque = new Map();
  const shown = (e) => {
    if (!e.checkVisibility || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return false;
    const s = getComputedStyle(e); if (s.clipPath && s.clipPath.startsWith('inset(50%')) return false;
    // faded out with its whole layer (an overlay on its way out)
    for (let p = e; p; p = p.parentElement) { if (!opaque.has(p)) opaque.set(p, parseFloat(getComputedStyle(p).opacity) >= 0.05); if (!opaque.get(p)) return false; }
    return true;
  };
  const scrollsSideways = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) return true; } return false; };
  const scrollsUpDown = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1) return true; } return false; };
  const root = np ? (document.querySelector('.ls') || document.body) : document.body;

  // sideways
  const sw = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
  if (sw > vw + 1) { const who = [...document.querySelectorAll('body *')].filter((e) => Math.abs(e.getBoundingClientRect().right + scrollX - sw) < 3).slice(0, 3).map((e) => e.tagName.toLowerCase() + '.' + String(e.className?.baseVal ?? e.className).trim().split(/\s+/).slice(0, 3).join('.')).join(' > '); out.push(['sideways', `the page is ${sw} wide in a ${vw} window (${who || 'nothing visible reaches that far'})`]); }

  // pokes out
  const ctrls = [...root.querySelectorAll('button, a[href], input:not([type=hidden]), select, [role=button]')].filter(shown);
  for (const e of ctrls) {
    const r = e.getBoundingClientRect();
    if ((r.left < -1 || r.right > vw + 1) && !scrollsSideways(e)) out.push(['pokes-out', name(e)]);
    else if (np && (r.top < -1 || r.bottom > vh + 1) && !scrollsUpDown(e)) out.push(['pokes-out', `${name(e)} (above or below the window)`]);
  }

  // small tap targets (phone widths); a link inside running text is left out
  if (phone) for (const e of ctrls) {
    const r = (e.tagName === 'INPUT' && e.closest('label') || e).getBoundingClientRect();   // a tick box or a search field in its label: the whole label takes the tap
    if (getComputedStyle(e).display === 'inline' && e.tagName === 'A') continue;
    if (e.matches('.bar-progress')) continue;   // the bar's edge: a second, thin way to seek; the full-size one is in Now Playing
    // drawn small but with an unseen edge that takes the tap too (the quiet DJ button): 17 px out from its middle on every side is still it
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if ([[-17.5, 0], [17.5, 0], [0, -17.5], [0, 17.5]].every(([a, b]) => e.contains(document.elementFromPoint(x + a, y + b)))) continue;
    if (r.width < 35.5 || r.height < 35.5) out.push(['small-tap', `${name(e)} is ${Math.round(r.width)}x${Math.round(r.height)}`]);
  }

  // cut-off text
  for (const e of root.querySelectorAll('body *')) {
    if (!e.firstChild) continue;
    const s = getComputedStyle(e);
    if (s.textOverflow === 'ellipsis' && s.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1 && shown(e)) out.push(['cut-off', `${name(e)} (ellipsis)`]);
  }
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n; (n = tw.nextNode());) {
    if (/^\s*(Connecting|Checking|Loading|Finding|Looking|Searching|Getting|Saving|Reading|Waiting)\b/.test(n.nodeValue)) continue;   // the app saying it is busy, not a cut-off text
    if (/…\s*$/.test(n.nodeValue) && n.parentElement && shown(n.parentElement)) out.push(['cut-off', `${name(n.parentElement)} ends in "…"`]);
    // a button's word broken in two for want of width ("playlis/t"): its first and last letter stand on different lines
    if (!n.nodeValue.trim() || !n.parentElement?.closest('button, a, label, [role=button], [role=tab]')) continue;
    const all = document.createRange(); all.selectNodeContents(n); if (all.getClientRects().length < 2 || !shown(n.parentElement)) continue;
    for (const m of n.nodeValue.matchAll(/\p{L}{3,14}/gu)) {
      const top = (i) => { const g = document.createRange(); g.setStart(n, i); g.setEnd(n, i + 1); return g.getBoundingClientRect(); }, a = top(m.index), b = top(m.index + m[0].length - 1);
      if (a.height && b.top > a.top + a.height * .6) out.push(['broken', `${name(n.parentElement)}: "${m[0]}" stands on two lines`]);
    }
  }

  // the player bar's buttons
  const bar = document.querySelector('.player:not(.docked)');
  if (bar && !np) {
    const bs = [...bar.querySelectorAll('button, a[href], input[type=range]')].filter(shown).map((e) => ({ e, r: e.getBoundingClientRect() }));
    // the thin seek strip may run behind a button's edge, as long as the button is the one that gets the tap there
    const under = (a, b) => {
      const [s, o] = a.e.matches('.bar-progress') ? [a, b] : [b, a]; if (!s.e.matches('.bar-progress')) return false;
      const x = (Math.max(s.r.left, o.r.left) + Math.min(s.r.right, o.r.right)) / 2, y = (Math.max(s.r.top, o.r.top) + Math.min(s.r.bottom, o.r.bottom)) / 2;
      return o.e.contains(document.elementFromPoint(x, y));
    };
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i].r, b = bs[j].r;
      if (bs[i].e.contains(bs[j].e) || bs[j].e.contains(bs[i].e)) continue;
      if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1 && !under(bs[i], bs[j])) out.push(['bar-overlap', `${name(bs[i].e)} / ${name(bs[j].e)}`]);
    }
  }

  // content under the fixed bar, chip or bottom tabs, that no scrolling brings clear
  if (!np) {
    const covers = [];
    if (bar && shown(bar)) { const r = (bar.querySelector('.bar') || bar).getBoundingClientRect(); if (r.height > 8 && r.top < vh) covers.push({ what: 'the player bar', r }); }
    const chip = document.querySelector('.top-chip'); if (chip && shown(chip)) covers.push({ what: 'the chip', r: chip.getBoundingClientRect() });
    const rail = document.querySelector('nav.rail');
    if (rail && shown(rail) && getComputedStyle(rail).position === 'fixed') { const r = rail.getBoundingClientRect(); if (r.top > vh * 0.6 && r.width > vw * 0.6) covers.push({ what: 'the bottom tabs', r }); }
    const main = document.querySelector('main.content:not(.kept-page)') || document.body;
    const fixedInside = (e) => { for (let p = e; p && p !== main; p = p.parentElement) { const pos = getComputedStyle(p).position; if (pos === 'fixed' || pos === 'sticky') return true; } return false; };
    // how far each scroller (and the page) can still go down
    const left = (e) => {
      let d = 0;
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (/(auto|scroll)/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1) d += p.scrollHeight - p.clientHeight - p.scrollTop;
      }
      const se = document.scrollingElement; return d + se.scrollHeight - se.clientHeight - se.scrollTop;
    };
    const seen = new Set();
    // a column that scrolls up and down by itself (Home's three columns): the wheel and the finger scroll the column, so its end must be above
    // the bar, the tabs and the window's bottom edge where the page starts. Only a column sized to the window counts (measure() checks it
    // grows with the window): a list further down a long page is simply scrolled to
    const edge = { what: "the window's bottom edge", r: { top: vh, bottom: vh + 1, left: 0, right: vw } };
    let n = 0;
    for (const e of main.querySelectorAll('*')) {
      const s = getComputedStyle(e);
      if (!/(auto|scroll)/.test(s.overflowY) || /(auto|scroll)/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1 || !shown(e) || fixedInside(e)) continue;
      const r = e.getBoundingClientRect();
      if (r.height < vh * 0.4 || r.top > vh * 0.6) continue;
      const c = [...covers.filter((x) => x.what !== 'the chip'), edge].filter((x) => r.right > x.r.left + 1 && r.left < x.r.right - 1 && r.top < x.r.top && r.bottom > x.r.top + 2)
        .sort((a, b) => a.r.top - b.r.top)[0];
      if (!c) continue;
      seen.add(e); e.dataset.fitCol = String(++n);
      columns.push({ id: String(n), h: r.height, detail: `${name(e)} (a column that scrolls by itself) ends ${Math.round(r.bottom - c.r.top)}px under ${c.what}` });
    }
    const boxes = [...main.querySelectorAll('button, a[href], input, li, [class*=card], [class*=col], [class*=row], [class*=tile], section, article')]
      .filter((e) => shown(e) && !fixedInside(e));
    for (const c of covers) {
      for (const e of boxes) {
        const r = e.getBoundingClientRect();
        if (r.right <= c.r.left + 1 || r.left >= c.r.right - 1) continue;
        if ([...seen].some((o) => o === e || o.contains(e))) continue;
        if (c.what === 'the chip') {
          // at the top: the page starts there, so nothing under the chip can be scrolled out from under it
          if (r.top < c.r.bottom - 2 && r.bottom > c.r.top + 2) { seen.add(e); out.push(['under-bar', `${name(e)} is under the chip`]); }
          continue;
        }
        const bottom = r.bottom - left(e), top = r.top - left(e);
        if (bottom > c.r.top + 2 && top < c.r.bottom - 2 && r.bottom > c.r.top + 2) {
          seen.add(e);
          out.push(['under-bar', `${name(e)} ends ${Math.round(bottom - c.r.top)}px under ${c.what}, can't scroll clear`]);
        }
      }
    }
  }
  return { out: [...new Map(out.map((x) => [x.join('|'), x])).values()].slice(0, 60), columns };
}

/** One picture per page: a row per size, a column per state. */
async function sheets(browser, shots) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  for (const [pg, states] of Object.entries(shots)) {
    const st = Object.keys(states).sort();
    const rows = sizes.map(([sz]) => `<tr><th>${sz}</th>${st.map((s) => states[s][sz] ? `<td><img src="${pathToFileURL(states[s][sz]).href}"></td>` : '<td></td>').join('')}</tr>`).join('');
    const html = `<!doctype html><style>body{margin:0;background:#111;color:#eee;font:14px system-ui}table{border-collapse:collapse}td,th{padding:4px;vertical-align:top}th{text-align:left;white-space:nowrap}img{height:240px;display:block;border:1px solid #444}</style>
      <h2 style="margin:8px">${pg}</h2><table><tr><th></th>${st.map((s) => `<th>${s}</th>`).join('')}</tr>${rows}</table>`;
    const f = path.join(OUT, `.sheet-${pg}.html`); fs.writeFileSync(f, html);
    await page.goto(pathToFileURL(f).href); await page.waitForLoadState('load');
    await page.screenshot({ path: path.join(OUT, `${pg}.png`), fullPage: true });
    fs.rmSync(f, { force: true });
  }
  await page.close();
}

/** The look guard: --look-save keeps this run's pictures; --look compares with them and names pages that changed although their files did not. */
async function lookGuard(browser, shots) {
  const keep = path.join(OUT, 'look');
  if (flag('look-save')) {
    fs.rmSync(keep, { recursive: true, force: true }); fs.mkdirSync(keep, { recursive: true });
    for (const st of Object.values(shots)) for (const sz of Object.values(st)) for (const f of Object.values(sz)) fs.copyFileSync(f, path.join(keep, path.basename(f)));
    console.log(`web: look guard: pictures kept in ${keep}`);
    return [];
  }
  if (!fs.existsSync(keep)) { console.log('web: look guard: nothing kept yet (run --look-save first)'); return []; }
  const page = await browser.newPage();
  await page.goto(pathToFileURL(keep).href + '/').catch(() => { });
  const lines = [];
  for (const [pg, st] of Object.entries(shots)) {
    if (changedPages?.includes(pg)) continue;   // its own files changed: a new look is expected
    for (const [s, bySize] of Object.entries(st)) for (const [sz, f] of Object.entries(bySize)) {
      const old = path.join(keep, path.basename(f)); if (!fs.existsSync(old)) continue;
      const share = await page.evaluate(async ([a, b]) => {
        const load = (u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = u; });
        const [x, y] = await Promise.all([load(a), load(b)]); if (!x || !y) return 1;
        if (x.width !== y.width || x.height !== y.height) return 1;
        const c = (img) => { const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const g = cv.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, cv.width, cv.height).data; };
        const p = c(x), q = c(y); let d = 0;
        for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 60) d++;
        return d / (p.length / 4);
      }, [pathToFileURL(old).href, pathToFileURL(f).href]);
      if (share > 0.005) lines.push({ line: `fit: ${pg} [${s}] @ ${sz}: look-changed: ${(share * 100).toFixed(1)}% of the picture changed, though none of its files did (${path.basename(f)})` });
    }
  }
  await page.close();
  return lines;
}
