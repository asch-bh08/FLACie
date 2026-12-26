// Where the phone app's memory is (4l1): after opening it holds far more than after use. The app is opened as every day (signed in, library saved, a queue left), then read on Home at once,
// after a minute on Home, on Library, on Songs, and on Home again: Android's own table, how much of it is pictures, and what the drawing keeps. Lines begin with NUMBER.
//   node squad/test/check.mjs --walk "memory-where-android.mjs" --no-wait
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, find, tapNode, waitUi, onScreen, key } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { signIn, welcomeAway } from './signin-ui.mjs';
import { memory } from './feel.mjs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; }, here = path.dirname(fileURLToPath(import.meta.url)), PKG = 'app.flacie', PORT = Number(arg('port', 8597));
if (arg('adb')) setAdb(arg('adb')); requireEmulator();
const mock = spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '10000'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
const MOCK = `http://127.0.0.1:${PORT}`; for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await requireMock(MOCK);
const q = { quiet: true }, first = {};
async function read(when) {
  // (as it stands, then after what nobody uses any more was thrown away: the difference is what the app has just worn through. "Native heap grown to" is the most it ever took at once)
  const one = (k) => { const t = sh(`dumpsys meminfo ${PKG}`, q), m = memory(t), h = /Native Heap +(\d+)(?: +\d+){3} +(\d+) +(\d+) +(\d+)/.exec(t); first[`${when}, ${k}`] = m;
    console.log(`NUMBER ${when}, ${k} | all ${m.all} MB, Java ${m.java}, native ${m.native}, graphics ${m.graphics}, code ${m.code}${h ? `; native heap grown to ${Math.round(h[3] / 1024)} MB, in use ${Math.round(h[4] / 1024)}` : ''}`); };
  one('as it is'); for (let i = 0; i < 2; i++) { sh(`su 0 kill -10 $(pidof ${PKG})`, q); await sleep(2000); } one('cleaned');
  // the largest blocks of the app's memory, by the name the system gave them
  const maps = sh(`su 0 cat /proc/$(pidof ${PKG})/smaps`, q), by = new Map(); let name = '';
  for (const l of maps.split('\n')) { const h = /^[0-9a-f]+-[0-9a-f]+ \S+ \S+ \S+ \d+ *(.*)$/.exec(l); if (h) name = h[1].replace(/\d{3,}/g, '#') || '(no name)'; else { const p = /^Pss: +(\d+)/.exec(l); if (p) by.set(name, (by.get(name) ?? 0) + Number(p[1])); } }
  for (const [n, kb] of [...by].sort((a, b) => b[1] - a[1]).slice(0, 5)) console.log(`NUMBER ${when} block | ${(kb / 1024).toFixed(0)} MB ${n.slice(0, 90)}`);
}
// (Library is longer than the screen: what is not on it yet is scrolled to)
const to = async (re) => { let ui = await waitUi((n) => !!find(n, re), 12000); for (let i = 0; i < 6 && !ui; i++) { sh('input swipe 540 1600 540 900 300', q); await sleep(900); ui = await waitUi((n) => !!find(n, re), 1500); } if (!ui) throw new Error(`${re} is not there; ${onScreen()}`); tapNode(find(ui, re)); await sleep(6000); };
try {
  await signIn(`http://10.0.2.2:${PORT}`); await welcomeAway(); await sleep(20000);
  await read('first Home after signing in');
  sh(`am force-stop ${PKG}`, q); await sleep(1500); sh(`am start -W -n ${PKG}/com.ipodemu.ui.MainActivity`, q);
  // (how it climbs in the first seconds)
  const climb = []; for (let i = 0; i < 12; i++) { const t0 = Date.now(), m = memory(sh(`dumpsys meminfo ${PKG}`, q)); climb.push(`${m.all}/${m.native}`); await sleep(Math.max(0, 600 - (Date.now() - t0))); }
  console.log(`NUMBER opening, all/native MB, every 0.6 s | ${climb.join(' ')}`);
  await read('Home, just opened'); await sleep(45000); await read('Home, a minute later');
  await to(/^Library$/); await read('Library'); await to(/^Songs$/); await read('Songs');
  await to(/^Home$/); await read('Home again');
  key('KEYCODE_HOME'); await sleep(8000); await read('put away');
  console.log('PASS memory read'); process.exit(0);
} catch (e) { console.log('FAIL ' + e.message); process.exit(1); }
