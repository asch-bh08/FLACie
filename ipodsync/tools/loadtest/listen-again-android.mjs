// Listen again on the phone's Home holds every song played (3e3, owner 20 Dec: "…"), not the last 16; and the history list is where it was (Home's Recent slot and Library's Recent tile). On the emulator: twenty songs
// are started one after another, then Home's Listen again row is read from end to end. Shots in --shots; PASS/FAIL lines and a last "listen-again:" line.
// Started by run-android.ps1 -Driver listen-again-android.mjs (its sign-in is smoke-android.mjs's).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/hist');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const PLAYS = 20;
// a small library of ten-minute songs: each one started stays put until the next is asked for
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '24', '--nopic', '0', '--wavsec', '600'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);
const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items;
const nameOf = new Map(items.map((x) => [x.Id, x.Name]));

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { const f = results.filter((r) => !r[1]).length; console.log(`listen-again: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };

requireEmulator(); await requireMock(MOCK); sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
sh(`pm revoke ${PKG} android.permission.READ_MEDIA_AUDIO`, { quiet: true });
sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });

const systemBox = (n) => { const b = n && n.find((x) => /keeps stopping/.test(label(x)) && !/FLACie/.test(label(x))); const c = b && find(n, 'Close app'); if (c) { console.log('closed: ' + label(b)); tapNode(c); return true; } return false; };
// sign in (smoke-android.mjs's steps)
let ui = await waitUi((n) => { systemBox(n); return has(n, 'Sign in with Jellyfin'); }, 120000, 2000);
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

const dumpSure = async () => { for (let i = 0; i < 5; i++) { const u = dump(); if (systemBox(u)) { await sleep(800); continue; } if (u && u.length > 5) return u; await sleep(800); } return dump() || []; };
const tapNav = async (name) => { const u = await dumpSure(); const n = u.find((x) => label(x).toLowerCase() === name.toLowerCase() && x.cy >= 2000); if (n) { tapNode(n); return true; } return false; };
const stats = async () => (await (await fetch(`${MOCK}/__stats`)).json());
const still = (name) => shot(path.join(SHOTS, name + '.png'));

// 1. the first song from Library > Songs, then Next nineteen times: twenty songs started, one after another
await tapNav('Library'); await sleep(1800);
{ const u = await dumpSure(); const chip = find(u, /^Songs$/); if (chip) { tapNode(chip); await sleep(2500); } }
{
  const u = await dumpSure();
  const row = u.find((n) => /^Song \d+$/.test(label(n)) && n.cy > 500 && n.cy < 2000);
  check('a song row in Songs', !!row, row ? label(row) : '');
  if (!row) { still('1-no-songs'); done(); }
  tapNode(row);
}
await sleep(4000);
for (let i = 1; i < PLAYS; i++) { key('KEYCODE_MEDIA_NEXT'); await sleep(4500); }
await sleep(2000);
// the songs started: the mock's order of first streams (the player reads the next song ahead, so the last one asked for may not have started)
const order = (await stats()).streamOrder.map((id) => nameOf.get(id)).filter(Boolean);
const played = order.slice(0, PLAYS);
console.log(`streamed: ${order.join(' | ')}`);
check('more than 16 songs started', played.length > 16, `${played.length}`);
still('1-after-plays');

// 2. Home again: shelves on screen never change under the thumb, and a cold start draws the last saved ones (HomeSnapshot), so the app is started
// twice: the first start works the new shelves out and saves them, the second draws them. Then its Listen again row, read from end to end
for (let r = 0; r < 2; r++) {
  sh(`am force-stop ${PKG}`); await sleep(1500);
  sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
  await waitUi((n) => n.some((x) => label(x).toLowerCase() === 'home' && x.cy >= 2000), 60000, 1500);
  await sleep(12000);
}
{ const g = find(await dumpSure(), 'Got it'); if (g) { tapNode(g); await sleep(800); } }
let head = null;
for (let i = 0; i < 25 && !head; i++) {
  // the shelf's own heading, not the picks grid's "MIX / Listen again" tile above the mixes
  const u = await dumpSure(); head = u.find((n) => label(n) === 'Listen again' && n.cy > 300 && n.cy < 1700 && !u.some((m) => label(m) === 'MIX' && Math.abs(m.cx - n.cx) < 200 && n.cy - m.cy > 0 && n.cy - m.cy < 120));
  if (!head) { sh('input swipe 540 1700 540 900 400'); await sleep(900); }
}
check('Home has Listen again', !!head);
if (!head) { still('2-no-listen-again'); done(); }
// bring the row up to the middle of the screen
if (head.cy > 900) { sh(`input swipe 540 ${head.cy} 540 700 600`); await sleep(1200); }
let u = await dumpSure(); head = u.find((n) => label(n) === 'Listen again' && !u.some((m) => label(m) === 'MIX' && Math.abs(m.cx - n.cx) < 200 && n.cy - m.cy > 0 && n.cy - m.cy < 120));
still('2-listen-again');
const rowY0 = head.cy + 100, rowY1 = head.cy + 650;
const seen = [];
const take = (nodes) => { for (const n of nodes.filter((x) => x.cy > rowY0 && x.cy < rowY1 && /^Song \d+$/.test(label(x))).sort((a, b) => a.cx - b.cx)) if (!seen.includes(label(n))) seen.push(label(n)); };
take(u);
for (let i = 0; i < 14; i++) {
  const before = seen.length;
  sh(`input swipe 900 ${Math.round((rowY0 + rowY1) / 2)} 250 ${Math.round((rowY0 + rowY1) / 2)} 500`); await sleep(1000);
  take(await dumpSure());
  if (i === 2) still('3-listen-again-scrolled');
  if (seen.length === before && i > 2) break;
}
console.log(`listen again: ${seen.join(' | ')}`);
const missing = played.filter((t) => !seen.includes(t));
check(`Listen again holds every one of the ${played.length} songs played`, missing.length === 0 && seen.length >= played.length && played.length > 16, missing.length ? 'missing ' + missing.join(', ') : `${seen.length} songs`);
check('Listen again: the last played first', seen[0] === played[played.length - 1] || seen[0] === order[order.length - 1], `first ${seen[0]}`);
check('Listen again: each song once', new Set(seen).size === seen.length);
still('4-listen-again-end');

// 3. the history list where it was: Home's Recent slot, and Library's Recent tile with the count
for (let i = 0; i < 6; i++) { sh('input swipe 540 900 540 1900 250'); await sleep(400); }
let slot = null;
for (let i = 0; i < 12 && !slot; i++) {
  const v = await dumpSure(); slot = v.find((n) => label(n) === 'Recent' && n.cy > 300 && n.cy < 1900);
  if (!slot) { sh('input swipe 540 1600 540 1000 400'); await sleep(800); }
}
check("Home's Recent slot", !!slot);
if (slot) {
  tapNode(slot); await sleep(2500);
  const v = await dumpSure();
  still('5-recent-from-home');
  check('Recent opens the history, the last played on top', v.some((n) => label(n) === played[played.length - 1] || label(n) === order[order.length - 1]));
  key('KEYCODE_BACK'); await sleep(1200);
}
await tapNav('Library'); await sleep(2000);
{
  const v = await dumpSure();
  const tile = v.find((n) => /^\d+ played$/.test(label(n)));
  check("Library's Recent tile shows every song played", !!tile && Number(label(tile).split(' ')[0]) >= played.length, tile ? label(tile) : 'no tile');
  still('6-library-recent-tile');
}
done();
