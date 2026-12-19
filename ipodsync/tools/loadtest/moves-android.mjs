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
await go('Home'); await sleep(2000); still('home-before');
// 3b9: the dial, for a look beside the web's
for (let i = 0; i < 2; i++) { sh('input swipe 540 1700 540 900 400'); await sleep(900); } await sleep(1500); still('3b9-dial');
// 2B Home arriving: the dial opens from a dot and spins into place (filmed coming back to Home)
await film('2B-home-arriving', 9, async () => { for (let i = 0; i < 3; i++) { sh('input swipe 540 1700 540 600 400'); await sleep(900); } await go('Library'); await sleep(800); await go('Home'); await sleep(800); for (let i = 0; i < 3; i++) { sh('input swipe 540 1700 540 600 400'); await sleep(900); } });
still('home-after');
// 3A changing tabs
await film('3A-changing-tabs', 6, async () => { await go('Search'); await sleep(900); await go('Library'); await sleep(900); await go('Devices'); });
// 7C scrolling a long list: rows tip up into place at the foot
await go('Library'); await chipTap(/^Songs$/);
// past the first 12 rows (they stay still: the tip is for a long list's later rows)
for (let i = 0; i < 4; i++) { sh('input swipe 540 1800 540 400 120'); await sleep(900); }
await sleep(1500); still('songs-list');
await film('7C-long-list', 7, async () => { for (let i = 0; i < 3; i++) { sh('input swipe 540 1800 540 900 1400'); await sleep(600); } });
// 1A opening an album: the cover, then the page's name springs up
key('KEYCODE_BACK'); await sleep(900); await go('Library'); await chipTap(/^Albums$/); still('albums');
{ const u0 = await dumpSure(); console.log('albums screen:', u0.filter((x) => label(x) && x.cy > 200 && x.cy < 1200).slice(0, 12).map((x) => `${label(x)}@${x.cx},${x.cy}${x.click ? '*' : ''}`).join(' | ')); }
await film('1A-opening-album', 7, async () => { const u = await dumpSure(); const a = u.find((x) => /^Artist 001 Album 1, Artist 001/.test(label(x))); if (a) tapNode(a); else tapAt(281, 628); });
still('album-page');
// 4A searching: results that stop matching are knocked out and the rest close up
key('KEYCODE_BACK'); await sleep(900); await go('Search'); still('search');
await film('4A-searching', 14, async () => {
  const u = await dumpSure(); console.log('search screen:', u.filter((x) => x.cy < 700).slice(0, 10).map((x) => `${label(x)}[${(x.cls || '').split('.').pop()}]@${x.cx},${x.cy}`).join(' | ')); const f = u.find((x) => /EditText/.test(x.cls)) || find(u, /Songs, albums, artists/); if (f) tapNode(f); else tapAt(580, 417); await sleep(1800);
  for (const ch of ['Song', '%s1', '2']) { try { typeText(ch); } catch { } await sleep(1200); }
});
still('search-typed');
// 5A/11B buttons: a press gives, sparks on a switch (Now Playing's favourite)
key('KEYCODE_BACK'); await sleep(600); key('KEYCODE_BACK'); await sleep(600); await go('Home');
await film('5A-buttons', 7, async () => {
  const u = await dumpSure(); const c = cover(u); if (c) tapNode(c); await sleep(2200);
  const v = await dumpSure(); const fav = v.find((x) => /favourite/i.test(label(x))); if (fav) { tapNode(fav); await sleep(1500); tapNode(fav); }
});
// 3c1: double-tap the cover, as YouTube: its right half 10 s on, its left half 10 s back; the music does not pause or play from it
{
  // from a known place: the app started again, a song playing, Now Playing opened from its bar
  sh(`am force-stop ${PKG}`); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(6000);
  await playSong(3);
  { const u = await dumpSure(); const b = hideBtn(u); if (b) tapAt(300, b.cy); else { const c = cover(u); if (c) tapNode(c); } await sleep(3000); }
  key('KEYCODE_MEDIA_PAUSE'); await sleep(1500);
  const v = await dumpSure(); const art = v.find((x) => /^(Play|Pause)$/.test(x.desc || '') && x.w > 300);
  if (!art) check('3c1: the cover in Now Playing', false, v.filter((x) => x.w > 250).slice(0, 12).map((x) => `${label(x)}|${x.desc || ''}@${x.cx},${x.cy} w${x.w}`).join(' ; '));
  else {
    const p0 = mediaSession().position ?? 0;
    const dbl = (x) => sh(`input tap ${x} ${art.cy}; input tap ${x} ${art.cy}`);
    dbl(Math.round(art.cx + art.w * .3)); await sleep(1800); still('3c1-forward');
    const p1 = mediaSession().position ?? 0; const st1 = mediaSession().state;
    check('3c1: a double tap on the right of the cover goes 10 s on', p1 - p0 >= 8000 && p1 - p0 <= 12500, `${p0} -> ${p1} ms`);
    check('3c1: ...and does not start the music', st1 !== 3, `state ${st1}`);
    dbl(Math.round(art.cx - art.w * .3)); await sleep(1800);
    const p2 = mediaSession().position ?? 0;
    check('3c1: a double tap on the left goes 10 s back', p1 - p2 >= 8000 && p1 - p2 <= 12500, `${p1} -> ${p2} ms`);
  }
}
// 3c0: the bar dragged up (or sideways) follows the finger and goes into the chip; a small brush does nothing
{
  sh(`am force-stop ${PKG}`); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(6000);
  await playSong(4);
  let u = await dumpSure(); let b = hideBtn(u);
  if (!b) check('3c0: the bar shows', false);
  else {
    sh(`input swipe 300 ${b.cy} 300 ${b.cy - 40} 300`); await sleep(1500);
    u = await dumpSure(); check('3c0: a small brush up leaves the bar alone', !!hideBtn(u));
    const rec = film('3c0-drag-up', 5, async () => { sh(`input swipe 300 ${b.cy} 320 ${b.cy - 420} 600`); });
    await rec; u = await dumpSure();
    check('3c0: dragged up, the bar goes into the chip', !hideBtn(u) && !!cover(u));
    tapNode(cover(u)); await sleep(2500); key('KEYCODE_BACK'); await sleep(1500);
    u = await dumpSure(); b = hideBtn(u);
    if (b) { sh(`input swipe 200 ${b.cy} 900 ${b.cy + 10} 400`); await sleep(1500); u = await dumpSure(); check('3c0: dragged sideways, the bar goes into the chip', !hideBtn(u) && !!cover(u)); }
  }
}
done();


