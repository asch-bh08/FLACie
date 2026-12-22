// Phone scrolling, page by page (owner, 20 Dec, 3g0: "…"; 3g1: every page): signs in, plays a song, then
// flings Home, Albums, Songs and Search up and down and reads Android's own frame counts (dumpsys gfxinfo): janky frames, the 50/90/99th percentile
// frame times. One line per page and pass.
//   run-android.ps1 -Apk <apk> -Driver scroll-jank.mjs -Motion
// Two builds against each other in one emulator session (the PC's load moves the numbers from run to run, so before and after take turns):
//   -Extra "--apks before=<a.apk>,after=<b.apk>,before=<a.apk>,after=<b.apk> --pages home"
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, adb, sh, sleep, setAdb, dump, find, label, tapNode, tapAt } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { signIn } from './signin-ui.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8496)), SHOTS = arg('shots', '.'), PASSES = Number(arg('passes', 2));
const PAGES = arg('pages', 'home,albums,songs,search').split(',');
setAdb(arg('adb', ''));
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;

const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--streamms', '300'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`);

requireEmulator(); await requireMock(MOCK);
// run-android.ps1 turns the emulator's animations off for steady timings; the app follows the phone's setting (Tweaks.motionOn), so they go back on
// before the app starts, and off again at the end for the next run
const anim = (v) => { for (const k of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) sh(`settings put global ${k} ${v}`, { quiet: true }); };
anim(1); process.on('exit', () => { try { anim(0); } catch { } });

const report = [];
const say = (l) => { console.log(l); report.push(l); fs.writeFileSync(path.join(SHOTS, 'scroll-jank.txt'), report.join('\n') + '\n'); };
const tapLabel = async (re, minY = 300) => { const u = dump(); const n = u && u.find((x) => re.test(label(x)) && x.cy > minY); if (n) { tapNode(n); await sleep(2000); return true; } console.log('not found', String(re)); return false; };

async function play() {
  for (let i = 0; i < 12; i++) {
    const ui = dump();
    const row = ui && ui.filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 500)[0];
    if (row) { tapAt(500, row.cy); await sleep(1500); return; }
    const ex = ui && (find(ui, 'Library', { minY: 1800 }) || find(ui, 'Explore', { minY: 1800 })); if (ex) tapNode(ex); await sleep(1500);
    // the Songs tile can be under the screen since the Library got its Radio and Together sections (3m4): scrolled to
    const tile = () => dump()?.find((n) => /^Songs$/.test(label(n)) && n.cy > 300);
    let songs = tile();
    for (let k = 0; k < 6 && !songs; k++) { sh('input swipe 500 1600 500 900 300'); await sleep(700); songs = tile(); }
    if (songs) tapNode(songs); await sleep(2000);
  }
  throw new Error('no song row');
}

async function jank(name, page, pass) {
  await sleep(1200);
  const stacks = process.argv.includes('--stacks');
  if (stacks) { sh('logcat -c', { quiet: true }); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity --ez bootstacks true`, { quiet: true }); await sleep(300); }
  sh(`dumpsys gfxinfo ${PKG} reset`, { quiet: true });
  // one shell call for the whole walk: a call per swipe left gaps as long as the PC was busy
  const step = (a, b) => `input swipe 540 ${a} 540 ${b} 180; sleep 0.4; `;
  sh(step(1700, 600).repeat(8) + step(600, 1700).repeat(8), { quiet: true });
  const g = sh(`dumpsys gfxinfo ${PKG}`, { quiet: true });
  const num = (re) => { const m = re.exec(g); return m ? m[1] : '?'; };
  say(`${name} ${page} pass ${pass}: frames ${num(/Total frames rendered: (\d+)/)}, janky ${num(/Janky frames: (\d+ \([\d.]+%\))/)}, p50 ${num(/50th percentile: (\d+)ms/)} ms, p90 ${num(/90th percentile: (\d+)ms/)} ms, p95 ${num(/95th percentile: (\d+)ms/)} ms, p99 ${num(/99th percentile: (\d+)ms/)} ms, slow UI thread ${num(/Slow UI thread: (\d+)/)}, slow draw ${num(/Slow issue draw commands: (\d+)/)}`);
  if (stacks) fs.writeFileSync(path.join(SHOTS, `${name}-${page}-${pass}-stacks.txt`), sh('logcat -d -s FLACieStack', { quiet: true }));
}

const open = {
  home: async () => { await tapLabel(/^Home$/, 1800); await tapLabel(/^Got it$/); },
  albums: async () => { await tapLabel(/^(Library|Explore)$/, 1800); await tapLabel(/^Albums$/, 0); },
  songs: async () => { await tapLabel(/^(Library|Explore)$/, 1800); await tapLabel(/^Songs$/, 0); },
  search: async () => { await tapLabel(/^Search$/, 1800); },
};

const builds = arg('apks', '') ? arg('apks', '').split(',').map((x) => { const i = x.indexOf('='); return [x.slice(0, i), x.slice(i + 1)]; }) : [[arg('label', 'run'), '']];
let last = '';
try {
  for (const [name, apk] of builds) {
    if (apk && apk !== last) { const r = adb(['install', '-r', '-d', apk], { timeout: 180000 }); if (!/Success/.test(r)) throw new Error(`install of ${name}: ${r}`); last = apk; }
    await signIn(DEVICE_MOCK);
    await play();
    for (const p of PAGES) { await open[p](); for (let k = 1; k <= PASSES; k++) await jank(name, p, k); }
  }
  console.log('done');
  process.exit(0);
} catch (e) { console.log('FAILED: ' + e.message); process.exit(1); }
