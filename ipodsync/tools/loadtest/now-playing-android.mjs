// Which colours Now Playing stands in, and for how long, when it opens and when a song starts (4d4, 23 Dec): the app says it in its log (ColourSignal.kt),
// the screen's own pixels say whether the strip behind the clock and the page under it are one. Drawn album covers, the mock Jellyfin only.
//   node squad/test/check.mjs --walk "now-playing-android.mjs"      --look: print the numbers only, never fail (an older build)
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adb, requireEmulator, sh, sleep, setAdb, dump, label, tapNode, tapAt, key, shot, waitUi } from './adbui.mjs';
import { PKG, launch, signIn, dismissGuide, tapNav } from './signin-android.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8397)), MOCK = `http://127.0.0.1:${PORT}`, SHOTS = arg('shots', '.'), LOOK = process.argv.includes('--look');
setAdb(arg('adb', '')); requireEmulator();
const mock = spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--streamms', '300', '--colours', '--wavsec', '180', '--loud', '1'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await requireMock(MOCK); await fetch(`${MOCK}/__dj?web=http://10.0.2.2:${PORT}`);
let ok = true; const check = (name, yes, info = '') => { ok = ok && !!yes; console.log(`${yes ? 'PASS' : LOOK ? 'LOOK' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); };

/** What Now Playing said about its colours since [mark]: each state with when it began. */
let mark = 0;
const said = () => [...sh('logcat -d -v epoch -s FLACieColour:I', { quiet: true }).matchAll(/^\s*(\d+\.\d+).*?now-playing (cover|last|default|waiting|none|gone) after (\d+) ms (\S+)/gm)]
  .map((m) => ({ at: Math.round(Number(m[1]) * 1000), from: m[2], ms: Number(m[3]), key: m[4] })).filter((x) => x.at > mark);
const now = () => { mark = Math.round(Number(sh('date +%s.%N').trim()) * 1000); };
/** Until the cover's colours are in; the time each other state was on the page. */
async function colours(name, ms = 30000) {
  let s = []; for (const end = Date.now() + ms; Date.now() < end; await sleep(300)) { s = said(); if (s.at(-1)?.from === 'cover') break; }
  const cover = s.filter((x) => x.from === 'cover').at(-1), fell = s.filter((x) => x.from === 'default');
  console.log(`${name}: ${s.map((x) => `${x.from} ${x.ms} ms`).join(', ') || 'nothing said'}`);
  check(`${name}: the page gets its cover's colours`, !!cover, cover ? `read ${cover.ms} ms after it opened` : `it said: ${s.map((x) => `${x.from} ${x.ms}`).join(', ') || 'nothing'}; the log's last: ${sh('logcat -d -v epoch -s FLACieColour:I', { quiet: true }).trim().split('\n').slice(-3).map((x) => x.replace(/\s+/g, ' ').slice(0, 90)).join(' / ')}; since ${mark}`);
  check(`${name}: never the fallback's`, !fell.length, fell.length ? `the fallback showed until ${cover?.ms ?? '?'} ms, then a fade` : '');
  return cover?.ms ?? null;
}
/** The screen as raw pixels, one colour averaged over a row's quiet left edge. */
function edges() {
  const b = adb(['exec-out', 'screencap'], { buffer: true }), w = b.readUInt32LE(0), h = b.readUInt32LE(4), at = b.length - w * h * 4;
  return (y) => { const t = [0, 0, 0]; for (let x = 2; x < 14; x++) { const o = at + (y * w + x) * 4; for (let i = 0; i < 3; i++) t[i] += b[o + i] / 12; } return t.map(Math.round); };
}
const far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
const strip = (name) => { const e = edges(), up = e(100), under = e(156); check(`${name}: the strip behind the clock is the page's own`, far(up, under) <= 24, `${up} over ${under}`); };
/** The playing bar, once it stands still: it slides in, and its place read on the way was beside it later (23 Dec: every tap went under it, and the
 * Library's own colours were measured as Now Playing's). */
const isBar = (x) => /\. Open Now Playing/.test(label(x));
const bar = async () => { let was = null; for (const end = Date.now() + 60000; Date.now() < end; await sleep(500)) { const n = (dump() ?? []).find(isBar); if (n && was && n.cx === was.cx && n.cy === was.cy) return n; was = n ?? null; } return was; };
/** Its cover, not its middle: on a 411 dp phone the DJ's button begins right beside the middle, and a tap there opened the DJ's panel (23 Dec). */
const left = (b) => Math.round(b.x1 + b.w * .1);
const spoke = (s) => s.some((x) => x.from !== 'gone');
/** Taps the bar until Now Playing says something of itself; a first tap that did nothing is a failure too, and it says how many it took. */
async function openFrom(b) { for (let i = 1; i <= 4; i++) { tapAt(left(b), b.cy); for (let k = 0; k < 20; k++) { if (spoke(said())) return i; await sleep(250); } } return 0; }

for (const s of ['window', 'transition']) sh(`settings put global ${s}_animation_scale 1`); sh('settings put global animator_duration_scale 1');   // its fades as at home
sh('logcat -G 8M', { quiet: true });
await signIn(`http://10.0.2.2:${PORT}`); await dismissGuide(); await sleep(3000);
tapNav('Library'); await sleep(2500); for (let i = 0; i < 6; i++) { const n = (dump() || []).find((x) => /^Songs$/.test(label(x)) && x.cy > 300 && x.cy < 2050); if (n) { tapNode(n); break; } sh('input swipe 540 1600 540 900 400'); await sleep(1200); }
const row = (await waitUi((n) => n.some((x) => /^Song \d+$/.test(label(x)) && x.cy > 500 && x.cy < 1850), 40000, 1000))?.find((x) => /^Song \d+$/.test(label(x)) && x.cy > 500 && x.cy < 1850);
if (!row) { shot(path.join(SHOTS, 'no-song.png')); check('a song in the list', false); process.exit(1); }

// 1. a song starts and Now Playing is opened at once (the bar's place is known: it is always the same)
tapNode(row); const b1 = await bar(); if (!b1) { shot(path.join(SHOTS, 'no-bar.png')); check('the bar', false); process.exit(1); }
now(); sh(`dumpsys gfxinfo ${PKG} reset`, { quiet: true }); { const taps = await openFrom(b1); check('a tap on the bar opens Now Playing', taps === 1, `${taps || 'none of 4'} tap${taps === 1 ? '' : 's'} at ${left(b1)},${b1.cy}${taps ? '' : `; on the screen: ${(dump() ?? []).map(label).filter(Boolean).slice(0, 12).join(' | ')}`}`); if (!taps) { shot(path.join(SHOTS, 'not-open.png')); process.exit(1); } } await colours('opened from the bar'); await sleep(1500); shot(path.join(SHOTS, 'opened.png')); strip('opened from the bar');
const frames = () => { const g = sh(`dumpsys gfxinfo ${PKG}`, { quiet: true }); console.log('frames while it opened:', ['Total frames rendered', 'Janky frames', '50th percentile', '90th percentile', '95th percentile'].map((k) => (g.match(new RegExp(`^\\s*${k}: .*`, 'm')) || [''])[0].trim()).join(', ')); }; frames();

// 2. the next song, five times, each cover new to it
for (let i = 1; i <= 5; i++) { now(); key('KEYCODE_MEDIA_NEXT'); await colours(`next song ${i}`); await sleep(1500); if (i === 1 || i === 5) { strip(`next song ${i}`); shot(path.join(SHOTS, `next-${i}.png`)); } }

// 3. the app started again and Now Playing opened as soon as there is a bar, three times: no colours have been read since it started
for (let i = 1; i <= 3; i++) {
  key('KEYCODE_MEDIA_PAUSE'); await sleep(1500); key('KEYCODE_HOME'); await sleep(1500); sh(`am force-stop ${PKG}`); await sleep(1000);
  now(); launch(); tapAt(left(b1), b1.cy);
  for (let k = 0; k < 60 && !said().length; k++) { tapAt(left(b1), b1.cy); await sleep(250); }   // pressed until the page says something: the first moment it can be opened
  if (!said().length) { shot(path.join(SHOTS, `cold-${i}.png`)); check(`started again ${i}: Now Playing opens`, false); continue; }
  shot(path.join(SHOTS, `cold-${i}-first.png`)); await colours(`started again ${i}`); await sleep(1500); strip(`started again ${i}`); shot(path.join(SHOTS, `cold-${i}.png`));
}
sh(`am force-stop ${PKG}`); console.log(ok ? 'now-playing: all passed' : 'now-playing: see above'); process.exit(ok || LOOK ? 0 : 1);
