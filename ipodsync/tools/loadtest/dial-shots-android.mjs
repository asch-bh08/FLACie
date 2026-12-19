// The phone's motion (owner, 16 Dec, picks B and C, 1u3), on the emulator: Now Playing pulled down follows the finger into the bar, springs back when let
// go early and goes in when let go late; menus unroll from their button and roll back up. Run slowed down (6x), so each can be caught part way: the
// shots in --shots are the proof, the PASS/FAIL lines say where each ended up.
// Started by run-android.ps1 -Motion -Driver moves-android.mjs (its sign-in is smoke-android.mjs's).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn as spawnP, spawnSync } from 'node:child_process';
import { adb, requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi, mediaSession } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/motion');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { const f = results.filter((r) => !r[1]).length; console.log(`moves: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };

requireEmulator(); await requireMock(MOCK); sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
sh(`pm revoke ${PKG} android.permission.READ_MEDIA_AUDIO`, { quiet: true });
sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });

// sign in (smoke-android.mjs's steps)
let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000);
if (!ui) { check('login screen', false); shot(path.join(SHOTS, '0-nologin.png')); done(); }
tapNode(find(ui, 'Sign in with Jellyfin'));
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 30000, 1000);
const field = ui?.find((n) => /EditText/.test(n.cls));
for (let i = 0; i < 4; i++) {
  tapAt(field.cx, field.cy); await sleep(600); key('KEYCODE_MOVE_END'); key('--longpress KEYCODE_DEL'); await sleep(300);
  for (let k = 0; k < 3; k++) key('KEYCODE_DEL ' + 'KEYCODE_DEL '.repeat(12));
  typeText(DEVICE_MOCK); await sleep(1000);
  if ((dump() || []).some((n) => /EditText/.test(n.cls) && n.text === DEVICE_MOCK)) break;
}
key('KEYCODE_BACK'); await sleep(800);
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 20000, 1000);
tapNode(find(ui, 'Sign in with Quick Connect'));
check('signed in', !!await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500));
await sleep(5000);
{ const u = dump(); const g = u && find(u, 'Got it'); if (g) { tapNode(g); await sleep(800); } }

// a screen read now and then comes back empty on the emulator: read again until it has something
const dumpSure = async () => { for (let i = 0; i < 5; i++) { const u = dump(); if (u && u.length > 5) return u; await sleep(800); } return dump() || []; };
const tapNav = (name) => { const u = dump(); const n = u && u.find((x) => label(x).toLowerCase() === name.toLowerCase() && x.cy >= 2000); if (n) { tapNode(n); return true; } return false; };
const isNp = (u) => !!u && (has(u, 'Lyrics') || has(u, 'Up next') || u.some((x) => /Close Now Playing|Collapse|Close player/.test(label(x))));
const cover = (u) => u?.find((x) => /Open Now Playing\. Hold/.test(label(x)) || /Open Now Playing\. Hold/.test(x.desc || ''));
// the bar (its Next button at the bottom), and putting it away: a swipe off the screen (owner, 7 Dec: the ✕ became a swipe)

const hideBtn = (u) => u?.find((x) => label(x) === 'Next' && x.cy > 1500);
async function playSong(nth) {
  tapNav('Library'); await sleep(1800);
  { const u = dump(); const chip = u && find(u, /^Songs$/); if (chip) { tapNode(chip); await sleep(2500); } }
  for (let i = 0; i < 10; i++) { const u = dump(); const rows = (u || []).filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 1900); if (rows.length > nth) { tapAt(500, rows[nth].cy); break; } await sleep(1500); }
  for (let i = 0; i < 80; i++) { if (mediaSession().state === 3) break; await sleep(150); }
  await sleep(1500);
}
// owner, 19 Dec (3b0): film the 17 Dec animation picks on the phone at normal speed, so they can be seen, not just described.
// One video per moment in --shots (screenrecord), each with a still from part way through.
const film = async (name, secs, act) => {
  const dev = `/sdcard/${name}.mp4`;
  const rec = spawnP(arg('adb', 'adb'), ['shell', 'screenrecord', '--time-limit', String(secs), '--bit-rate', '4000000', dev], { stdio: 'ignore' });
  await sleep(800); await act(); await sleep(secs * 1000 - 600);
  try { rec.kill(); } catch { } await sleep(1500);
  try { execFileSync(arg('adb', 'adb'), ['pull', dev, path.join(SHOTS, name + '.mp4')], { stdio: 'ignore' }); check(`filmed ${name}`, fs.existsSync(path.join(SHOTS, name + '.mp4'))); } catch (e) { check(`filmed ${name}`, false, String(e).slice(0, 80)); }
};
// go to a tab and make sure it is the one showing (a screen read now and then comes back empty)
const go = async (name) => { for (let i = 0; i < 6; i++) { if (tapNav(name)) { await sleep(1200); return true; } await sleep(700); } check(`reached ${name}`, false); return false; };
const still = (name) => shot(path.join(SHOTS, name + '.png'));
const chipTap = async (re) => { for (let i = 0; i < 6; i++) { const u = await dumpSure(); const c = find(u, re); if (c) { tapNode(c); await sleep(1800); return true; } await sleep(700); } return false; };
// songs played first, so Home has quick picks and its dial
for (const n of [0, 1, 2]) await playSong(n);
await go('Home'); await sleep(2500);
// 3b9: from the top of Home, a picture at each step down (the dial sits under the greeting)
for (let i = 0; i < 4; i++) { sh('input swipe 540 600 540 1700 300'); await sleep(500); }
await sleep(1500);
for (let i = 0; i < 4; i++) { still('3b9-dial-' + i); const u = await dumpSure(); if (i === 0) console.log('home labels: ' + u.filter((x) => label(x) || x.desc).slice(0, 40).map((x) => (label(x) || x.desc) + '@' + x.cy).join(' | ')); sh('input swipe 540 1500 540 1000 500'); await sleep(1500); }
// 3b6 phone: Now Playing's Info shows album and year
{ const u = await dumpSure(); const b = hideBtn(u); if (b) tapAt(300, b.cy); await sleep(3000); }
{ for (let i = 0; i < 4; i++) { const u = await dumpSure(); const t = u.find((x) => /^Info$/.test(label(x)) || /^Info\b/.test(x.desc || '')); if (t) { tapNode(t); break; } sh('input swipe 540 1500 540 900 400'); await sleep(900); } }
await sleep(2500); still('3b6-info');
{ const u = await dumpSure(); check('3b6 phone: Info shows Album', has(u, 'Album')); check('3b6 phone: Info shows Year', has(u, 'Year') || has(u, 'Released')); }
done();
