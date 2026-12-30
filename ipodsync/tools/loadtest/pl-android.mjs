// Three of the owner's asks from 19-20 Dec, on the emulator (sign-in and helpers as moves-android.mjs):
//  3c9/3d2 "…":
//          a public playlist sits under "Your playlists" and counts in "All N"; one shared with you by name is apart, with a heading and a "Shared" tag
//  3d3     the For You mixes back on Home ("ye make them fit well"): the row is there and a mix opens
//  3c8     "the playlsit opening animation is slightly not good and doesn't match the other ones and also make sure the colours match": a playlist
//          opening filmed beside an album opening, and both pages shot, for a look side by side
// Started by run-android.ps1 -Motion -Driver pl-android.mjs.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn as spawnP } from 'node:child_process';
import { requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, keysAway, shot, waitUi, mediaSession, openSongs } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/pl');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);
// two public playlists Dad made (for everyone) and one he shared with the tester by name
await fetch(`${MOCK}/__theirs?public=1&from=10&n=8&name=${encodeURIComponent('Paper Planes')}`);
await fetch(`${MOCK}/__theirs?public=1&from=40&n=6&name=${encodeURIComponent('Erasure hits')}`);
await fetch(`${MOCK}/__theirs?from=70&n=6&name=${encodeURIComponent("Dad's mix")}`);

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { const f = results.filter((r) => !r[1]).length; console.log(`pl: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };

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
await keysAway(800);
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 20000, 1000);
tapNode(find(ui, 'Sign in with Quick Connect'));
check('signed in', !!await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500));
await sleep(5000);
{ const u = dump(); const g = u && find(u, 'Got it'); if (g) { tapNode(g); await sleep(800); } }

const dumpSure = async () => { for (let i = 0; i < 5; i++) { const u = dump(); if (u && u.length > 5) return u; await sleep(800); } return dump() || []; };
const tapNav = (name) => { const u = dump(); const n = u && u.find((x) => label(x).toLowerCase() === name.toLowerCase() && x.cy >= 2000); if (n) { tapNode(n); return true; } return false; };
const go = async (name) => { for (let i = 0; i < 6; i++) { if (tapNav(name)) { await sleep(1200); return true; } await sleep(700); } check(`reached ${name}`, false); return false; };
const still = (name) => shot(path.join(SHOTS, name + '.png'));
const chipTap = async (re) => { for (let i = 0; i < 6; i++) { const u = await dumpSure(); const c = find(u, re); if (c) { tapNode(c); await sleep(1800); return true; } await sleep(700); } return false; };
const film = async (name, secs, act) => {
  const dev = `/sdcard/${name}.mp4`;
  const rec = spawnP(arg('adb', 'adb'), ['shell', 'screenrecord', '--time-limit', String(secs), '--bit-rate', '4000000', dev], { stdio: 'ignore' });
  await sleep(800); await act(); await sleep(secs * 1000 - 600);
  try { rec.kill(); } catch { } await sleep(1500);
  try { execFileSync(arg('adb', 'adb'), ['pull', dev, path.join(SHOTS, name + '.mp4')], { stdio: 'ignore' }); check(`filmed ${name}`, fs.existsSync(path.join(SHOTS, name + '.mp4'))); } catch (e) { check(`filmed ${name}`, false, String(e).slice(0, 80)); }
};
const swipeUp = async (n = 1, ms = 400) => { for (let i = 0; i < n; i++) { sh(`input swipe 540 1700 540 900 ${ms}`); await sleep(900); } };
async function playSong(nth) {
  tapNav('Library'); await sleep(1800);
  await openSongs();
  for (let i = 0; i < 10; i++) { const u = dump(); const rows = (u || []).filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 1900); if (rows.length > nth) { tapAt(500, rows[nth].cy); break; } await sleep(1500); }
  for (let i = 0; i < 80; i++) { if (mediaSession().state === 3) break; await sleep(150); }
  await sleep(1500);
}
// a few songs played, so Home has its dial and the For You mixes have a taste to go by
for (const n of [0, 1, 2]) await playSong(n);
key('KEYCODE_MEDIA_PAUSE');

// ---- 3c9/3d2: the Library page ----
// (from its top: the page keeps its place, and it stood where the songs had been opened from, below the playlists; 30 Dec)
const libraryTop = async () => { await go('Library'); for (let i = 0; i < 4; i++) { sh('input swipe 540 900 540 1800 250'); await sleep(700); } await sleep(800); };
await libraryTop();
let u = null;
for (let i = 0; i < 40; i++) { u = await dumpSure(); if (has(u, 'Paper Planes')) break; await sleep(1500); if (i % 6 === 5) { await go('Home'); await libraryTop(); } }
still('3d2-library');
const all = u.find((x) => /^All \d+$/.test(label(x)));
check('3d2: the public playlists count in "All N" under Your playlists', !!all && Number(label(all).slice(4)) >= 2, all ? label(all) : u.filter((x) => x.cy < 1400).map(label).filter(Boolean).slice(0, 30).join(' | '));
const pp = find(u, 'Paper Planes'), yours = find(u, 'Your playlists');
check('3d2: a public playlist sits in the Your playlists row', !!pp && !!yours && pp.cy > yours.cy && (!find(u, 'Shared with you') || pp.cy < find(u, 'Shared with you').cy));
// down to the shared shelf
for (let i = 0; i < 4 && !has(u, "Dad's mix"); i++) { await swipeUp(1, 600); u = await dumpSure(); }
still('3d2-library-shared');
const head = u.find((x) => /^Shared with you/.test(label(x)) && x.w > 300), dad = find(u, "Dad's mix");
check('3d2: the "Shared with you" heading is there, with what it is', !!head && has(u, 'Other people made these and shared them with you'));
check("3d2: the playlist shared by name is under it", !!head && !!dad && dad.cy > head.cy);
const tags = u.filter((x) => label(x) === 'Shared with you' && x.w < 300);
check('3d2: its cover wears the Shared tag', tags.length >= 1 && !!dad && tags.some((t) => Math.abs(t.cx - dad.cx) < 200), `tags ${tags.length}`);
check('3d2: the public ones are not tagged', !find(u, 'Paper Planes') || !tags.some((t) => Math.abs(t.cx - find(u, 'Paper Planes').cx) < 120 && Math.abs(t.cy - find(u, 'Paper Planes').cy) < 300));

// ---- the Playlists page ----
sh('input swipe 540 700 540 1800 300'); await sleep(900); sh('input swipe 540 700 540 1800 300'); await sleep(900);
u = await dumpSure(); { const a = u.find((x) => /^All \d+$/.test(label(x))); if (a) { tapNode(a); await sleep(2200); } }
u = await dumpSure(); still('3d2-playlists');
check('3d2: the Playlists page lists the public ones with yours', has(u, 'Paper Planes') && has(u, 'Erasure hits'));
for (let i = 0; i < 3 && !has(u, "Dad's mix"); i++) { await swipeUp(1, 600); u = await dumpSure(); }
await swipeUp(1, 600); u = await dumpSure();
still('3d2-playlists-shared');
{ const h = u.find((x) => /^Shared with you/.test(label(x)) && x.w > 300), d = find(u, "Dad's mix");
  check('3d2: on the Playlists page the shared one is under its heading, tagged', !!h && !!d && d.cy > h.cy && u.some((x) => label(x) === 'Shared with you' && x.w < 300)); }

// ---- 3c8: a playlist opening, filmed, then an album's for comparison ----
sh('input swipe 540 700 540 1800 300'); await sleep(900); sh('input swipe 540 700 540 1800 300'); await sleep(1200);
await film('3c8-playlist-opening', 6, async () => { const v = await dumpSure(); const c = v.find((x) => /^Paper Planes, /.test(label(x))) || find(v, 'Paper Planes'); if (c) tapNode(c); });
await sleep(1200); u = await dumpSure(); still('3c8-playlist-page');
check('3c8: the playlist page opened', u.some((x) => /^playlist$/i.test(label(x))) && has(u, 'Paper Planes'));
key('KEYCODE_BACK'); await sleep(1200); key('KEYCODE_BACK'); await sleep(1200);
// from the Library shelf too (the AlbumCard-drawn row)
await go('Library'); await sleep(800);
await film('3c8-playlist-opening-shelf', 6, async () => { const v = await dumpSure(); const c = find(v, 'Paper Planes'); if (c) tapNode(c); });
await sleep(1200); still('3c8-playlist-page-shelf');
key('KEYCODE_BACK'); await sleep(1200);
await go('Library'); await swipeUp(2, 600); await chipTap(/^Albums\b/); still('3c8-albums');
await film('3c8-album-opening', 6, async () => { const v = await dumpSure(); const a = v.find((x) => /^Artist 001 Album 1, Artist 001/.test(label(x))); if (a) tapNode(a); else tapAt(281, 628); });
await sleep(1200); still('3c8-album-page');
key('KEYCODE_BACK'); await sleep(1200);

// ---- 3d3: the For You mixes on Home ----
await go('Home'); await sleep(2500);
let mixHead = null;
for (let i = 0; i < 8; i++) { u = await dumpSure(); mixHead = find(u, 'Mixes for you'); if (mixHead && mixHead.cy < 1500) break; await swipeUp(1, 600); }
still('3d3-home-mixes');
const mixes = u.filter((x) => mixHead && x.cy > mixHead.cy && x.cy < mixHead.cy + 700 && /^(Daily Mix \d|Suggested for You|On Repeat|Rediscover|Discover|.+ Mix|\d{4}s), /.test(label(x)));
check('3d3: Home has the "Mixes for you" row', !!mixHead, u.filter((x) => x.cy > 300).map(label).filter(Boolean).slice(0, 30).join(' | '));
check('3d3: the row holds mixes', mixes.length >= 1, mixes.map(label).join(' | '));
if (mixes[0]) {
  const name = label(mixes[0]).split(', ')[0];
  tapNode(mixes[0]); await sleep(2500); u = await dumpSure(); still('3d3-mix-page');
  check('3d3: a tap opens the mix', u.some((x) => /^mix$/i.test(label(x))) && has(u, name), name);
}
done();
