// A song kept offline whose file is swapped for a bigger one on the server (3j7), on the emulator: the new copy comes down by itself, the phone's own copy stays
// until it has finished, then goes; a smaller new file is left alone; and the song plays with the server gone. The mock Jellyfin only (/__upgrade).
// Started by run-android.ps1 -Driver offline-upgrade-android.mjs, or on GitHub: node squad/test/check.mjs --walk "offline-upgrade-android.mjs"
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi, mediaSession } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/offline-upgrade');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '60', '--wavsec', '60'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); if (!ok) lost(name); };
/** What was on the screen when a check failed: its words and a picture. */
const lost = (name) => { try { console.log('  on screen: ' + (dump() ?? []).map(label).filter(Boolean).slice(0, 40).join(' | ')); shot(path.join(SHOTS, 'fail-' + name.replace(/\W+/g, '-').slice(0, 40) + '.png')); } catch { } };
const done = () => { const f = results.filter((r) => !r[1]).length; console.log(`offline-upgrade: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };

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
const snapAt = (name) => shot(path.join(SHOTS, name + '.png'));
const scrollTo = async (re) => { for (let i = 0; i < 14; i++) { const u = await dumpSure(); const n = u.find((x) => re.test(label(x)) && x.cy > 300 && x.cy < 1950); if (n) return n; sh('input swipe 540 1600 540 900 300'); await sleep(900); } return null; };
const DIR = `/sdcard/Android/data/${PKG}/files/offline`;
/** The files kept offline now: { name: bytes }. */
const files = () => Object.fromEntries((sh(`ls -l ${DIR}`, { quiet: true }) || '').split('\n').map((l) => l.trim().split(/\s+/)).filter((a) => a.length > 6).map((a) => [a[a.length - 1], Number(a[4])]));
const until = async (ok, ms, step = 300) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(step)) { const f = files(); if (ok(f)) return f; } return null; };
const whole = (f, id) => Object.keys(f).find((n) => n.startsWith(id) && !n.endsWith('.part'));

// save one song at Original
tapNav('Library'); await sleep(1800);
{ const chip = await scrollTo(/^Songs$/); if (chip) { tapNode(chip); await sleep(2500); } }   // the Library's Songs tile, below the screen on some phones
{ const u = await dumpSure(); const more = u.find((x) => /^More (options )?for Song \d+/.test(x.desc || '') && x.cy > 500 && x.cy < 1900); check('a song has a More', !!more); if (!more) done(); tapNode(more); await sleep(1500); }
{ const s = await scrollTo(/^Save offline/); check('Save offline', !!s); if (!s) done(); tapNode(s); await sleep(1500); }
{ let u = await dumpSure(); const o = u.find((x) => label(x) === 'Original'); if (o) { tapNode(o); await sleep(800); } u = await dumpSure(); const save = u.find((x) => label(x) === 'Save 1 song'); check('it asks which quality', !!o && !!save); if (!save) done(); tapNode(save); }
const first = await until((f) => { const n = Object.keys(f); return n.length === 1 && !n[0].endsWith('.part') && f[n[0]] > 1000; }, 60000);
check('the song is on the phone', !!first, JSON.stringify(first)); if (!first) done();
const oldFile = Object.keys(first)[0], oldId = oldFile.split('.')[0];
const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Limit=100&api_key=mock-token`)).json()).Items;
const name = items.find((x) => x.Id === oldId)?.Name; check('it is a song of the mock', !!name, name); if (!name) done();

// a bigger file on the server, sent over 16 s, so there is time to see both copies
await fetch(`${MOCK}/__config?streamms=16000`);
let up = await (await fetch(`${MOCK}/__upgrade?name=${encodeURIComponent(name)}&size=60000000`)).json();
const half = await until((f) => Object.keys(f).some((n) => n.startsWith(up.id) && n.endsWith('.part') && f[n] > 0), 120000);
check('the bigger copy comes down by itself', !!half, JSON.stringify(half));
check("the phone's own copy is still there meanwhile", !!half && half[oldFile] === first[oldFile]); snapAt('1-both');
const swapped = await until((f) => whole(f, up.id) && !whole(f, oldId), 120000);
check('once it is finished it takes over, and the old file goes', !!swapped && swapped[whole(swapped, up.id)] > first[oldFile] && Object.keys(swapped).length === 1, JSON.stringify(swapped ?? files()));

// a smaller file: nothing comes down
await fetch(`${MOCK}/__config?streamms=0`);
const kept = up.id; up = await (await fetch(`${MOCK}/__upgrade?name=${encodeURIComponent(name)}&size=30000000`)).json();
const wrong = await until((f) => Object.keys(f).some((n) => n.startsWith(up.id)) || !whole(f, kept), 30000);
check('a smaller new file is left alone', !wrong, JSON.stringify(wrong ?? files()));

// no server: the song plays from the phone
mock.kill('SIGKILL'); await sleep(1500);
tapNav('Library'); await sleep(1500); tapNav('Library'); await sleep(1500);
for (let i = 0; i < 6; i++) { sh('input swipe 540 700 540 1700 200'); await sleep(400); } await sleep(800);   // it opens where it was left, at the Songs tile: Offline music is above that
   // (the first tap may only go back to the page left open there)
{ const o = await scrollTo(/^Offline music/); if (o) tapNode(o); await sleep(2500);
  const r = await scrollTo(new RegExp('^' + name + '$')); check('it is in Offline music', !!r); snapAt('2-offline-music');
  if (r) { tapAt(400, r.cy); for (let i = 0; i < 40 && mediaSession().state !== 3; i++) await sleep(250); } check('it plays with the server gone', mediaSession().state === 3); snapAt('3-playing'); }
done();
