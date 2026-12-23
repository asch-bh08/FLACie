// Phone scrolling and opening, page by page (3g0, 3g1, 3y8): signs in, plays a song, then opens Home, Library, Songs, Albums, an album, a playlist and
// Search and scrolls each the same way. One line per page and pass:
//   frames, janky %, p50/p90/p95/p99       Android's own count (dumpsys gfxinfo). On an emulator without a graphics card most of it is drawing in software.
//   ui p50/p90/p95, long                   the main thread's part of each frame alone (framestats: input, animation, building, layout, recording), and how many
//                                          frames it held longer than 16 ms. This part does not depend on the graphics card.
//   main, render                           processor time of the main thread and of the drawing thread for the same scroll, ms (the kernel's own count)
//   open                                   tap to page: the main thread's work in the two seconds after the tap, the longest it held one frame, and when the
//                                          last long frame ended
// and medians per build at the end. On this PC:
//   run-android.ps1 -Apk <apk> -Driver scroll-jank.mjs -Motion
// Two builds against each other in one emulator session (the machine's load moves the numbers from run to run, so before and after take turns):
//   -Extra "--apks before=<a.apk>,after=<b.apk>,before=<a.apk>,after=<b.apk> --pages home"
// On GitHub's machines, two commits against each other: .github/workflows/scroll-bench.yml.
//   --compile speed-profile|speed|none     how the app is compiled first: as after a night on the charger, whole, or not at all (as right after an install).
//                                          Several, with commas: each build in each way, in turns
//   --covers                               covers with the detail of real ones (slower to make: for a page or two)
//   --stacks                               what the main thread is doing, sampled while it scrolls
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, adb, sh, sleep, setAdb, dump, find, label, tapNode, tapAt, typeText, shot } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { signIn, welcomeAway } from './signin-ui.mjs';
import { seedProfile } from './signin-android.mjs';
import { framesOf, uiMs, openOf, quantile, median, threadMs } from './frame-stats.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8496)), SHOTS = arg('shots', '.'), PASSES = Number(arg('passes', 2)), ITEMS = Number(arg('items', 3000));
const PAGES = arg('pages', 'home,library,songs,albums,album,playlist,search').split(','), MODES = arg('compile', 'speed-profile').split(','), STACKS = process.argv.includes('--stacks');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;

const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', String(ITEMS), '--streamms', '300', process.argv.includes('--covers') ? '--covers' : '--colours', '--played', '60', '--wavsec', '600'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`);

requireEmulator(); await requireMock(MOCK);
// playlists, so Home has its half circle and there is one to open
const some = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=600`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items;
await seedProfile(MOCK, { v: 2, updated: Date.now(), services: {}, favorites: [], playlists: ['Morning run', 'Late night', 'Sunday', 'Road trip', 'Focus'].map((n, k) => ({ id: 'speed' + k, n, m: Date.now(), jf: null,
  tracks: Array.from({ length: 80 }, (_, i) => some[(k * 97 + i * 7) % some.length]).map((x) => ({ p: `${DEVICE_MOCK}/Audio/${x.Id}/stream?static=true`, t: x.Name, a: x.Artists?.[0] ?? x.AlbumArtist })) })) });
// run-android.ps1 turns the emulator's animations off for steady timings; the app follows the phone's setting (Tweaks.motionOn), so they go back on
// before the app starts, and off again at the end for the next run
const anim = (v) => { for (const k of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) sh(`settings put global ${k} ${v}`, { quiet: true }); };
anim(1); process.on('exit', () => { try { anim(0); } catch { } });

const report = [], rows = [];
const say = (l) => { console.log(l); report.push(l); fs.writeFileSync(path.join(SHOTS, 'scroll-jank.txt'), report.join('\n') + '\n'); };
const look = async (re, minY, maxY) => { for (let i = 0; i < 4; i++) { const n = dump()?.find((x) => re.test(label(x)) && x.cy > minY && x.cy < maxY); if (n) return n; await sleep(700); } return null; };
/** A tile that can be under the screen: scrolled to. */
const tile = async (re, minY = 250) => { for (let k = 0; k < 7; k++) { const n = dump()?.find((x) => re.test(label(x)) && x.cy > minY && x.cy < 1950); if (n) return n; sh('input swipe 540 1600 540 900 300'); await sleep(700); } return null; };
const nav = async (re) => { const n = await look(re, 1950, 1e4); if (!n) throw new Error(`no tab ${re}`); return n; };
const TAB = { home: /^Home$/i, library: /^(Library|Explore)$/i, search: /^Search$/i };
const goTab = async (t) => { tapNode(await nav(TAB[t])); await sleep(1800); };
const top = async () => { for (let i = 0; i < 4; i++) { sh('input swipe 540 700 540 1700 120'); await sleep(250); } await sleep(700); };
const inLibrary = async (re) => { await goTab('home'); await goTab('library'); await top(); const n = await tile(re); if (!n) throw new Error(`no ${re} in the Library`); return n; };

// what is tapped to open each page: everything before it is already done, so the tap alone is measured
const way = {
  home: async () => { await goTab('library'); return nav(TAB.home); },
  library: async () => { await goTab('home'); return nav(TAB.library); },
  songs: async () => inLibrary(/^Songs$/),
  albums: async () => inLibrary(/^Albums$/),
  album: async () => { tapNode(await inLibrary(/^Albums$/)); await sleep(2500); const n = await look(/Album \d/, 350, 1800); if (!n) throw new Error('no album'); return n; },
  playlist: async () => { tapNode(await inLibrary(/^All \d+$/));   // (the button beside Playlists: how many there are)
    await sleep(2500); const n = await tile(/^(Late night|Sunday|Road trip|Focus|Morning run)/); if (!n) throw new Error('no playlist'); return n; },
  search: async () => { await goTab('home'); return nav(TAB.search); },
};

const pid = () => sh(`pidof ${PKG}`, { quiet: true }).trim().split(' ')[0];
/** Processor time so far of the main and the drawing thread, ms. */
const threads = () => { const id = pid(); return threadMs(sh(`for t in /proc/${id}/task/*; do echo "$(cat $t/comm)|$(cat $t/schedstat)|$(cat $t/stat)"; done`, { quiet: true }), id); };
// the music stands still while the screen is read (the bar's line moves, and Android gives no screen until nothing does: a minute each time) and plays while
// it is measured
const music = async (on) => { sh(`input keyevent ${on ? 126 : 127}`, { quiet: true }); await sleep(900); };
const frames = (text) => framesOf(text);

async function open(name, page, pass) {
  await music(false); const n = await way[page](); await music(true);
  sh(`dumpsys gfxinfo ${PKG} reset`, { quiet: true });
  const t0 = threads();
  sh(`input tap ${n.cx} ${n.cy}; sleep 2`, { quiet: true });
  const f = frames(sh(`dumpsys gfxinfo ${PKG} framestats`, { quiet: true })), t1 = threads(), o = openOf(f);
  const r = { openWork: t1.main - t0.main, openHold: o.hold, openDone: o.done };
  await music(false);
  if (page === 'search') {   // results to scroll
    const box = dump()?.find((x) => /EditText/.test(x.cls)); if (box) { tapAt(box.cx, box.cy); await sleep(900); typeText('song 1'); await sleep(3500); if (/mInputShown=true/.test(sh('dumpsys input_method', { quiet: true }))) sh('input keyevent KEYCODE_BACK'); await sleep(1500); }
  }
  if (pass === 1) shot(path.join(SHOTS, `${name}-${page}.png`));
  return r;
}

async function scroll(name, page, pass) {
  // from the page's top: Home comes back where it was left
  await top(); await music(true); await sleep(1000);
  if (STACKS) { sh('logcat -c', { quiet: true }); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity --ez bootstacks true`, { quiet: true }); await sleep(300); }
  sh(`dumpsys gfxinfo ${PKG} reset`, { quiet: true });
  const t0 = threads();
  // one shell call for the whole walk: a call per swipe left gaps as long as the PC was busy. The frame list holds the last 120 only, so it is read after
  // every second swipe. (x 1040: beside the cards, so a swipe is never a press or a turn of the half circle)
  const two = (a, b) => `input swipe 1040 ${a} 1040 ${b} 180; sleep 0.5; `.repeat(2) + `dumpsys gfxinfo ${PKG} framestats; `;
  const text = sh(two(1650, 650).repeat(4) + two(650, 1650).repeat(4), { quiet: true, timeout: 180000 }), t1 = threads();
  const g = sh(`dumpsys gfxinfo ${PKG}`, { quiet: true }), num = (re) => Number(re.exec(g)?.[1] ?? NaN);
  if (STACKS) fs.writeFileSync(path.join(SHOTS, `${name}-${page}-${pass}-stacks.txt`), sh('logcat -d -s FLACieStack', { quiet: true }));
  const ui = frames(text).map(uiMs);
  return { frames: num(/Total frames rendered: (\d+)/), janky: num(/Janky frames: \d+ \(([\d.]+)%\)/), p50: num(/50th percentile: (\d+)ms/), p90: num(/90th percentile: (\d+)ms/), p95: num(/95th percentile: (\d+)ms/), p99: num(/99th percentile: (\d+)ms/),
    ui50: quantile(ui, .5), ui90: quantile(ui, .9), ui95: quantile(ui, .95), long: ui.filter((x) => x > 16).length, seen: ui.length, main: t1.main - t0.main, render: t1.render - t0.render };
}

const f1 = (x) => Number.isFinite(x) ? (Math.round(x * 10) / 10).toString() : '?';
const line = (r) => `frames ${r.frames}, janky ${f1(r.janky)}%, p50 ${r.p50}, p90 ${r.p90}, p95 ${r.p95}, p99 ${r.p99} | ui p50 ${f1(r.ui50)}, p90 ${f1(r.ui90)}, p95 ${f1(r.ui95)}, over 16 ms ${f1(r.long)} of ${f1(r.seen)} | main ${f1(r.main)} ms, render ${f1(r.render)} ms | open: work ${f1(r.openWork)}, longest ${f1(r.openHold)}, done ${f1(r.openDone)} ms`;

async function compile(how) {
  if (how === 'none') { say(`not compiled: ${sh(`cmd package compile --reset ${PKG}`, { quiet: true, timeout: 300000 }).trim()}`); return; }
  // the profile that comes in the APK is put in place by the app itself some seconds after its start: asked for now
  sh(`am broadcast -a androidx.profileinstaller.action.INSTALL_PROFILE -n ${PKG}/androidx.profileinstaller.ProfileInstallReceiver`, { quiet: true }); await sleep(2500);
  say(`compiled ${how}: ${sh(`cmd package compile -m ${how} -f ${PKG}`, { quiet: true, timeout: 300000 }).trim()}`);
}

// the emulator itself fell over (23 Dec, four times in six machines): nothing more can come of this run, and every further step waited its full minute and a half
const gone = (e) => /no devices\/emulators found|device offline/.test(e.message) || !/device\b/.test(adb(['devices'], { quiet: true }).split('\n').slice(1).join(''));
const builds = arg('apks', '') ? arg('apks', '').split(',').map((x) => { const i = x.indexOf('='); return [x.slice(0, i), x.slice(i + 1)]; }) : [[arg('label', 'run'), '']];
const turns = builds.flatMap(([n, a]) => MODES.map((m) => [MODES.length > 1 ? `${n}/${m}` : n, a, m]));
let last = '', missed = 0;
const medians = () => {
  say('\nmedians');
  for (const first of [false, true]) for (const p of PAGES) for (const n of [...new Set(rows.map((r) => r.name))]) {
    const mine = rows.filter((r) => r.name === n && r.page === p && (r.pass === 0) === first); if (!mine.length) continue;
    const m = {}; for (const k of Object.keys(mine[0])) if (typeof mine[0][k] === 'number') m[k] = median(mine.map((r) => r[k]));
    say(`${first ? 'FIRST ' : 'MEDIAN'} ${p.padEnd(8)} ${n.padEnd(7)} (${mine.length}): ${line(m)}`);
  }
  fs.writeFileSync(arg('out', path.join(SHOTS, 'scroll-jank.json')), JSON.stringify({ compile: MODES, rows }, null, 1));
};
try {
  for (const [name, apk, how] of turns) {
    if (apk && (apk !== last || MODES.length > 1)) { adb(['uninstall', PKG], { quiet: true }); const r = adb(['install', '-r', '-d', apk], { timeout: 180000 }); if (!/Success/.test(r)) throw new Error(`install of ${name}: ${r}`); last = apk; }
    await signIn(DEVICE_MOCK); await sleep(20000);   // the library comes in
    await welcomeAway();
    await compile(how);
    sh(`am force-stop ${PKG}`); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(12000);
    // a song on, as it is on a phone: the bar at the foot is there and moves
    tapNode(await inLibrary(/^Songs$/)); await sleep(2500);
    const row = await look(/^Song \d+$/, 600, 1800); if (!row) throw new Error('no song row'); tapAt(500, row.cy); await sleep(3000);
    for (let k = 0; k <= PASSES; k++) for (const p of PAGES) {   // (pass 0 fills the cover store: not counted)
      try {
        const r = { ...await open(name, p, k), ...await scroll(name, p, k) };
        // (the first time a page is opened and scrolled is told apart: covers come in, and an app that is not compiled is at its slowest)
        rows.push({ name, page: p, pass: k, ...r }); say(`${name} ${p} ${k ? `pass ${k}` : 'FIRST'}: ${line(r)}`);
      } catch (e) { if (gone(e)) throw e; missed++; if (missed > 6) throw new Error('too many pages missed: ' + e.message); say(`FAIL ${name} ${p} pass ${k}: ${e.message}`); shot(path.join(SHOTS, `${name}-${p}-${k}-missed.png`)); }
    }
  }
  medians(); console.log('done');
  process.exit(missed ? 1 : 0);
} catch (e) { if (gone(e)) { say(`THE EMULATOR FELL OVER: ${rows.length} pages measured before it did`); if (rows.length) medians(); process.exit(4); } console.log('FAILED: ' + e.message); try { shot(path.join(SHOTS, 'failed.png')); } catch { } process.exit(1); }
