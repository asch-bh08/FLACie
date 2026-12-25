// The phone shows FLACie Web's own mixes and keeps them for the day (4j9, 25 Dec): what the server sends is on Home and on the mix's page, song for song; a server that
// would send others later changes nothing, not on the open page, not opened again, not after the app was closed; and with the server gone they are still there.
//   node squad/test/check.mjs --walk "mixes-android.mjs"
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, find, label, tapNode, key, shot, waitUi } from './adbui.mjs';
import { signIn, dismissGuide, dumpSure, tapNav, launch, PKG } from './signin-android.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8412)), MOCK = `http://127.0.0.1:${PORT}`, DEVICE = `http://10.0.2.2:${PORT}`, SHOTS = arg('shots', '.');
setAdb(arg('adb', '')); requireEmulator();
const mock = spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await requireMock(MOCK); await fetch(`${MOCK}/__mixes?from=100&web=${encodeURIComponent(DEVICE)}`);
let bad = 0, n = 0; const check = (name, yes, info = '') => { n++; if (!yes) { bad++; shot(path.join(SHOTS, `failed-${n}.png`)); } console.log(`${yes ? 'PASS' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); };
const done = () => { console.log(`mixes: ${n - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0); };
const words = (u) => (u || []).map(label).filter(Boolean).slice(0, 30).join(' | ');

/** Home's first mix, scrolled to. */
async function homeMix() {
  let u = await dumpSure();
  for (let i = 0; i < 9; i++) {
    const m = u.find((x) => /^Daily Mix 1\b/.test(label(x)) && x.cy > 300 && x.cy < 1850); if (m) return m;
    sh('input swipe 540 1600 540 900 500'); await sleep(1300); u = await dumpSure();
  }
  console.log('  ' + words(u)); return null;
}
/** The songs on the open mix's page, top to bottom: what stands there, then what comes up after one swipe (a tall head leaves room for one row only). */
const rows = (u) => (u || []).filter((x) => /^Song \d+$/.test(label(x)) && x.cy < 1850).sort((a, b) => a.cy - b.cy).map((x) => label(x));
const songsOf = async () => {
  const first = rows(await waitUi((v) => v.some((x) => /^Song \d+$/.test(label(x))), 15000, 500));
  sh('input swipe 540 1500 540 700 600'); await sleep(1300);
  return [...new Set([...first, ...rows(await dumpSure())])];
};
const sent = (from) => Array.from({ length: 30 }, (_, i) => `Song ${from + 1 + i}`);
/** At least three songs in the order they were sent. A page come back to may still stand where it was scrolled to, so it may begin further down. */
const same = (got, from, top = false) => { const at = sent(from).indexOf(got[0]); return got.length >= 3 && at >= 0 && (!top || at === 0) && got.every((t, i) => t === sent(from)[at + i]); };

await signIn(DEVICE); await dismissGuide(); await sleep(3000); tapNav('Home'); await sleep(2500);
let m = await homeMix(); check("Home shows the server's mix", !!m); if (!m) done();
shot(path.join(SHOTS, 'home.png')); tapNode(m); await sleep(2000);
let got = await songsOf(); shot(path.join(SHOTS, 'mix.png')); check("the mix holds the server's songs, in its order", same(got, 100, true), got.join(', '));

await fetch(`${MOCK}/__mixes?from=20`);   // from here on the server would send others
sh('input keyevent KEYCODE_HOME'); await sleep(1500); launch(); await sleep(2500);
got = await songsOf(); check('left and come back to: the open mix is the same', same(got, 100), got.join(', '));
key('KEYCODE_BACK'); await sleep(1500); m = await homeMix(); if (m) { tapNode(m); await sleep(2000); got = await songsOf(); } check('opened again: the same', !!m && same(got, 100), got.join(', '));

mock.kill('SIGKILL'); sh(`am force-stop ${PKG}`); await sleep(800); launch(); await sleep(9000); tapNav('Home'); await sleep(2000);
m = await homeMix(); got = []; if (m) { tapNode(m); await sleep(2000); got = await songsOf(); }
check('the app closed and opened again without a server: still the same', !!m && same(got, 100), got.join(', ')); shot(path.join(SHOTS, 'no-server.png'));
done();
