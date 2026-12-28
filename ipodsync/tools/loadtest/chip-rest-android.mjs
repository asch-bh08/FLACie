// Does the phone's page come to rest with the song paused, as the bar, as the chip and as the bar again (24 Dec: the chip's long name went on rolling)? A page at rest
// draws nothing new; one that keeps drawing costs battery and can't be read by a screen reader's tools. And does the page stay in its place when the phone's
// animations go off and on again while the app is open, as battery saver does (24 Dec: it then stood a status bar's height too high)?
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, onScreen, label, tapAt, tapNode, key, mediaSession, shot } from './adbui.mjs';
import { signIn, welcomeAway } from './signin-ui.mjs';
import { requireMock } from './require-mock.mjs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const here = path.dirname(fileURLToPath(import.meta.url)), PKG = 'app.flacie', PORT = Number(arg('port', 8297)), SHOTS = arg('shots', '.');
if (arg('adb')) setAdb(arg('adb')); requireEmulator();
const mock = spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '500', '--streamms', '1500'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await requireMock(`http://127.0.0.1:${PORT}`);
let bad = 0; const check = (n, ok, more = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${more ? `  (${more})` : ''}`); if (!ok) bad++; };
const find = async (re, lo = 0, hi = 1e6) => { for (let i = 0; i < 8; i++) { const x = (dump() ?? []).find((n) => re.test(label(n)) && n.cy >= lo && n.cy <= hi); if (x) return x; await sleep(1000); } throw new Error(`${re} is not there; ${onScreen()}`); };
/** Frames drawn in [s] seconds. */
const drawn = async (s) => { sh(`dumpsys gfxinfo ${PKG} reset`, { quiet: true }); await sleep(s * 1000); return Number(/Total frames rendered: (\d+)/.exec(sh(`dumpsys gfxinfo ${PKG}`, { quiet: true }))?.[1] ?? NaN); };
const play = async (on) => { sh(`cmd media_session dispatch ${on ? 'play' : 'pause'}`, { quiet: true }); for (let i = 0; i < 20 && (mediaSession().state === 3) !== on; i++) await sleep(300); await sleep(2500); };

await signIn(`http://10.0.2.2:${PORT}`); await welcomeAway();
tapNode(await find(/^Library$/, 2000)); await sleep(1500);
let songs = null; for (let i = 0; i < 7 && !(songs = (dump() ?? []).find((n) => /^Songs$/.test(label(n)) && n.cy > 300 && n.cy < 2050)); i++) { sh('input swipe 540 1600 540 900 400'); await sleep(900); }
tapNode(songs); await sleep(4000); const row = await find(/^Song \d+$/, 700, 1800); tapAt(500, row.cy); for (let i = 0; i < 60 && mediaSession().state !== 3; i++) await sleep(300); await sleep(3000);
const back = async () => (await find(/^Back$/, 0, 500)).cy, turn = async (on) => { sh(`settings put global animator_duration_scale ${on}`); key('KEYCODE_HOME'); await sleep(1500); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(2500); };
{ const a = await back(); await turn(0); const b = await back(); await turn(1); const c = await back();
  check('the page stays in its place as the animations go off and on, its header clear of the clock', a === b && b === c && a > 150, `Back at ${a}, ${b}, ${c}`); }
await play(false); const before = await drawn(4); await play(true);
const bar = await find(/\. Open Now Playing$/), x = 330;
sh(`input swipe ${x} ${bar.cy} ${x + 160} ${bar.cy - 900} 700`); await sleep(1800); const chip = await find(/Hold for the song menu/, 0, 500); await play(false); const asChip = await drawn(4); await play(true);
sh(`input swipe ${chip.cx} ${chip.cy} ${chip.cx - 200} ${chip.cy + 1300} 900`); await sleep(2500); await play(false); const after = await drawn(4); shot(path.join(SHOTS, 'chip-rest.png'));
// (something that moves draws 100 to 240 in 4 s; a clock or a cover that comes draws a few. Beside the first count plus 15 it was red with 21 because the first was 5, 28 Dec)
check('the song paused, the page is at rest: as the bar, as the chip, and as the bar again', Math.max(before, asChip, after) <= 40, `${before}, ${asChip}, ${after} frames in 4 s`);
check('the page can be read after the pull', !!(dump() ?? []).find((n) => /\. Open Now Playing$/.test(label(n))), onScreen());
process.exit(bad ? 1 : 0);
