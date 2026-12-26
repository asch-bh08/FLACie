// What scrolling the long lists costs the phone app (4i2): the processor time its own threads really used (the kernel's counters, in ns), per row that went by, on Songs,
// Albums, Artists and a playlist of 1,500 songs. GitHub's emulators draw in software, so how late a frame is says little there; the app's own work does compare.
//   check.mjs --walk "list-scroll-android.mjs --old v1.0.0-b149.111" "list-scroll-android.mjs --old v1.0.0-b149.111 --first new" --no-wait
// --old: that release and this build by turns on one emulator (--rounds, default 2). Down goes over rows never seen, back over the same ones, their covers in memory.
// --pages home (4k8): Home has no rows to count, so the same slow drags are done on both and a drag counts as 20 rows.
// --profile --opens library,songs,album,playlist,search,now: the same for opening a page, three times each (4l1).
// --profile: this build only, and where the app thread's time goes (Android's sampling profiler, trace-top.mjs), one table a page. Build it with -dontobfuscate to read it.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adb, requireEmulator, sh, sleep, setAdb, dump, label, onScreen, tapNode, key, shot } from './adbui.mjs';
import { signIn, welcomeAway } from './signin-ui.mjs';
import { requireMock } from './require-mock.mjs';
import { top } from './trace-top.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; }, flag = (k) => process.argv.includes('--' + k);
const here = path.dirname(fileURLToPath(import.meta.url)), PKG = 'app.flacie', PORT = Number(arg('port', 8297)), SHOTS = arg('shots', '.'), ROUNDS = Number(arg('rounds', 2)), OLD = arg('old', '');
const PAGES = arg('pages', 'songs,albums,artists,playlist').split(',');
if (arg('adb')) setAdb(arg('adb')); requireEmulator();
const mock = spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '6000', ...(flag('long') ? ['--long', '1'] : [])], { stdio: 'ignore', windowsHide: true });
const anim = (v) => { for (const k of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) sh(`settings put global ${k} ${v}`, { quiet: true }); };
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } try { anim(0); } catch { } });
const MOCK = `http://127.0.0.1:${PORT}`; for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await requireMock(MOCK); await fetch(`${MOCK}/__theirs?public=1&name=Long&n=1500`);

// the builds: this one, and the release it is measured against
const builds = [];
{ const dir = '/tmp/apk', now = fs.existsSync(dir) ? path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith('.apk'))) : arg('apk', ''); if (!now) { console.log('FAIL no build to measure: --apk <file>'); process.exit(1); } builds.push(['new', now]); }
if (OLD && !flag('profile')) {
  if (!/^v[0-9a-z.-]+$/.test(OLD)) { console.log('FAIL not a release: ' + OLD); process.exit(1); }
  const r = await fetch(`https://github.com/asch-bh08/FLACie/releases/download/${OLD}/FLACie-${OLD.replace(/^v(\d+\.\d+)\.\d+/, '$1')}.apk`); if (!r.ok) { console.log(`FAIL ${OLD} could not be fetched: ${r.status}`); process.exit(1); }
  const f = path.join(SHOTS, '..', 'old.apk'); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); builds.unshift(['old', f]);
}
if (arg('first', 'old') === 'new') builds.reverse();

/** ns on a processor so far: the app thread, the thread that draws, all of the app; and the frames drawn. */
function cost() {
  const pid = sh(`pidof ${PKG}`, { quiet: true }).trim().split(/\s+/)[0]; let ui = 0, draw = 0, all = 0;
  for (const l of sh(`for t in /proc/${pid}/task/*; do echo "$\{t##*/}|$(cat $t/comm)|$(cat $t/schedstat)"; done 2>/dev/null`, { quiet: true }).split('\n')) {
    const [t, name, s] = l.trim().split('|'), ns = Number((s ?? '').split(' ')[0]) || 0; all += ns; if (t === pid) ui += ns; else if (name === 'RenderThread') draw += ns;
  }
  if (!ui) throw new Error('the app is not running');
  return { ui, draw, all, frames: Number(/Total frames rendered: (\d+)/.exec(sh(`dumpsys gfxinfo ${PKG}`, { quiet: true }))?.[1] ?? 0) };
}
// which row is at the top, counted in the order the page has them ("Song 10" comes before "Song 2" in the A-Z list)
const az = Array.from({ length: 6000 }, (_, i) => `song ${i + 1}`).sort((a, b) => (a < b ? -1 : 1)), place = new Map(az.map((n, i) => [n, i]));
const ROW = {
  songs: { re: /^Song \d+$/, at: (n) => place.get(n.toLowerCase()), swipes: 6 },
  albums: { re: /Artist \d+ Album \d/, at: (n) => { const m = /Artist (\d+) Album (\d)/.exec(n); return m[1] * 5 + +m[2]; }, swipes: 6 },
  artists: { re: /^Artist \d+$/, at: (n) => +n.slice(7), swipes: 3 },
  playlist: { re: /^Song \d+$/, at: (n) => +n.slice(5), swipes: 6 },
};
const seen = (re, lo = 0, hi = 1e9) => (dump() ?? []).find((n) => re.test(label(n)) && n.cy > lo && n.cy < hi);
async function there(re, what, lo, hi, swipe = false) {
  for (let i = 0; i < 9; i++) {
    const x = seen(re, lo, hi); if (x) return x;
    if (swipe) { const y = seen(re)?.cy ?? 1e9; sh(`input swipe 540 ${y < lo ? '900 540 1400' : '1600 540 1100'} 1200`); }   // slowly, so it does not fly past what is looked for; past it already: back
    else if (i === 4 && lo >= 2000) sh('input keyevent 4');   // a page over the tabs (Now Playing) goes away
    await sleep(1200);
  }
  shot(path.join(SHOTS, `missing-${what.replace(/\W+/g, '-')}.png`)); throw new Error(`${what} is not there; ${onScreen()}`);
}
async function open(page) {
  if (page === 'home') { for (let i = 0; i < 2; i++) { tapNode(await there(/^Home$/, 'the tab Home', 2000)); await sleep(2500); } await homeDrags(true); await homeDrags(false); return; }   // (once down and up first: its covers in memory)
  for (let i = 0; i < 2; i++) { tapNode(await there(/^Library$/, 'the tab Library', 2000)); await sleep(1500); }
  // (the playlists stand on the Library page itself)
  tapNode(await there(page === 'playlist' ? /^Long\b/ : new RegExp(`^${{ songs: 'Songs', albums: 'Albums', artists: 'Artists' }[page]}$`), `the ${page} tile`, 300, 2050, true)); await sleep(3000);
  // past the page's own top, and its first fling (which makes the code warm) not counted
  sh('input swipe 540 1700 540 600 180; sleep 0.7; input swipe 540 1700 540 600 180; sleep 2'); await there(ROW[page].re, `a row of ${page}`, 500, 1900);
}
const where = async (page) => { const r = ROW[page]; for (let i = 0; i < 4; i++) { const l = (dump() ?? []).filter((n) => r.re.test(label(n)) && n.cy > 300 && n.cy < 2000).map((n) => r.at(label(n))); if (l.length) return Math.min(...l); await sleep(1000); } throw new Error(`no row of ${page}; ${onScreen()}`); };
const HOME_DRAGS = 5;
async function homeDrags(down) { sh(`input swipe 1040 ${down ? 1600 : 800} 1040 ${down ? 800 : 1600} 600; sleep 0.4; `.repeat(HOME_DRAGS) + 'sleep 1.2', { quiet: true }); }
/** One pass: some flings one way. */
async function pass(page, down) {
  if (page === 'home') { const a = cost(); await homeDrags(down); const b = cost(); return { rows: 20 * HOME_DRAGS, ui: (b.ui - a.ui) / 1e6, draw: (b.draw - a.draw) / 1e6, all: (b.all - a.all) / 1e6, frames: b.frames - a.frames }; }
  const n = ROW[page].swipes, a0 = await where(page); await sleep(500); const a = cost();
  sh(`input swipe 540 ${down ? 1700 : 600} 540 ${down ? 600 : 1700} 180; sleep 0.7; `.repeat(n) + 'sleep 1.5', { quiet: true });
  const b = cost(), rows = Math.abs(await where(page) - a0); return { rows, ui: (b.ui - a.ui) / 1e6, draw: (b.draw - a.draw) / 1e6, all: (b.all - a.all) / 1e6, frames: b.frames - a.frames };
}
const med = (l) => { const s = [...l].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
/** Runs [run] under Android's sampling profiler and writes where the app thread's time went. */
async function traced(page, run) {
  const f = `/data/local/tmp/${page}.trace`; sh(`rm -f ${f}; am profile start --sampling 500 ${PKG} ${f}`, { quiet: true }); await sleep(1500);
  await run(); sh(`am profile stop ${PKG}`, { quiet: true });
  let size = -1; for (let i = 0; i < 40; i++) { const s = Number(sh(`stat -c %s ${f}`, { quiet: true })); if (s > 0 && s === size) break; size = s; await sleep(2000); }
  const to = path.join(SHOTS, `${page}.trace`); adb(['pull', f, to], { quiet: true, timeout: 180000 }); const t = top(fs.readFileSync(to)); fs.writeFileSync(path.join(SHOTS, `${page}-top.txt`), t); console.log(`PASS profile of ${page}\n${t}`);
  // GitHub shows only these lines on the run's own page: the tree of calls, the largest first
  if (process.env.GITHUB_ACTIONS) for (const l of t.split('\ncalls\n')[1].split('\n').slice(0, 110)) console.log(`NUMBER ${page} ${l.replace(/^( *)/, (x) => x.length + ' ').slice(0, 130)}`);
}
const got = {};
let bad = 0;
if (flag('profile')) { adb(['root'], { quiet: true }); await sleep(4000); adb(['wait-for-device'], { quiet: true }); }
for (let r = 0; r < (flag('profile') ? 1 : ROUNDS); r++) for (const [name, apk] of r % 2 ? [...builds].reverse() : builds) {
  anim(1); adb(['uninstall', PKG], { quiet: true }); adb(['install', '-r', apk], { timeout: 300000 });
  sh(`cmd package compile -m speed -f ${PKG}`, { quiet: true, timeout: 300000 });   // both compiled whole, so neither is measured half warm
  await signIn(`http://10.0.2.2:${PORT}`); await welcomeAway(); await sleep(20000);   // the first sync done
  // opening a page: nothing is read off the screen while the profiler runs, that alone keeps the app thread busy
  if (flag('profile') && arg('opens', '')) {
    const lib = async () => { for (let i = 0; i < 2; i++) { tapNode(await there(/^Library$/, 'the tab Library', 2000)); await sleep(1500); } };
    const FROM = {
      library: async () => { tapNode(await there(/^Home$/, 'the tab Home', 2000)); await sleep(2000); return there(/^Library$/, 'the tab Library', 2000); },
      songs: async () => { await lib(); return there(/^Songs$/, 'Songs', 250, 2050, true); },
      album: async () => { await lib(); tapNode(await there(/^Albums$/, 'Albums', 250, 2050, true)); await sleep(3000); return there(/Artist \d+ Album \d/, 'an album', 400, 1800); },
      playlist: async () => { await lib(); return there(/^Long\b/, 'the long playlist', 250, 2050, true); },
      search: async () => { await lib(); return there(/^Search$/, 'the tab Search', 2000); },
      now: async () => { await lib(); tapNode(await there(/^Songs$/, 'Songs', 250, 2050, true)); await sleep(3000); tapNode(await there(/^Song \d+$/, 'a song', 700, 1700)); await sleep(4000); key('KEYCODE_MEDIA_PAUSE'); await sleep(1500); const b = await there(/\. Open Now Playing/, 'the bar', 1200, 2400); return { cx: Math.round(b.x1 + b.w * .35), cy: b.cy }; },
    };
    for (const page of arg('opens').split(',')) try {
      const n = await FROM[page](), tab = page === 'library' || page === 'search'; const home = tab ? await there(page === 'library' ? /^Home$/ : /^Library$/, 'the tab before', 2000) : null; await sleep(1500);
      await traced(`open-${page}`, () => { for (let i = 0; i < 3; i++) sh(`input tap ${n.cx} ${n.cy}; sleep 2; ${tab ? `input tap ${home.cx} ${home.cy}` : 'input keyevent KEYCODE_BACK'}; sleep 1.5`, { quiet: true }); });
    } catch (e) { bad++; console.log(`FAIL opening ${page}: ${String(e.message).slice(0, 300)}`); key('KEYCODE_BACK'); await sleep(1500); }
    continue;
  }
  for (const page of PAGES) try {
    await open(page); shot(path.join(SHOTS, `${name}-${r + 1}-${page}.png`));
    if (flag('profile')) {
      await traced(page, async () => { for (let i = 0; i < 2; i++) await pass(page, true); for (let i = 0; i < 2; i++) await pass(page, false); });
      continue;
    }
    const n = page === 'artists' ? 2 : 4;
    for (const down of [true, false]) for (let i = 0; i < n; i++) {
      const p = await pass(page, down); if (p.rows < 15) { console.log(`NOTE ${name} ${page}: only ${p.rows} rows went by, not counted`); continue; }
      ((got[`${page} ${down ? 'down' : 'back'}`] ??= {})[name] ??= []).push(p);
      console.log(`${name} ${r + 1} ${page} ${down ? 'down' : 'back'}: ${p.rows} rows, app thread ${p.ui.toFixed(0)} ms, drawing ${p.draw.toFixed(0)} ms, whole app ${p.all.toFixed(0)} ms, ${p.frames} frames`);
    }
  } catch (e) { bad++; console.log(`FAIL ${name} ${page}: ${String(e.message).slice(0, 300)}`); key('KEYCODE_BACK'); await sleep(1500); }
}
for (const what of Object.keys(got)) {
  const line = Object.entries(got[what]).map(([name, l]) => `${name} ${['ui', 'draw', 'all'].map((k) => med(l.map((p) => p[k] / p.rows)).toFixed(2)).join('/')} ms a row, ${med(l.map((p) => p.ui / p.frames)).toFixed(1)} ms app thread a frame, ${med(l.map((p) => p.rows))} rows (${l.length})`).join(' | ');
  console.log(`PASS ${what}, app thread/drawing/whole app: ${line}`); if (process.env.GITHUB_ACTIONS) console.log(`::notice title=list scroll::${what}, app thread/drawing/whole: ${line}`);
}
fs.writeFileSync(path.join(SHOTS, 'list-scroll.json'), JSON.stringify(got));
process.exit(bad ? 1 : 0);
