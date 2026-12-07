// The mini bar's ✕ and the cover in the tabs (owner, 7 Dec), on the emulator: ✕ folds the bar into the cover, a tap on it opens Now Playing, a swipe
// sideways skips, a swipe up brings the bar back, another song picked brings it back too. Prints PASS/FAIL lines and a total; shots in --shots.
// Started by run-android.ps1 -Driver dock-android.mjs (its sign-in is smoke-android.mjs's).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi, mediaSession } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/dock');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { const f = results.filter((r) => !r[1]).length; console.log(`dock: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };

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

const tapNav = (name) => { const u = dump(); const n = u && u.find((x) => label(x).toLowerCase() === name.toLowerCase() && x.cy >= 2000); if (n) { tapNode(n); return true; } return false; };
const isNp = (u) => !!u && (has(u, 'Lyrics') || has(u, 'Up next') || u.some((x) => /Close Now Playing|Collapse|Close player/.test(label(x))));
const cover = (u) => u?.find((x) => /Open Now Playing\. Hold/.test(label(x)));
const hideBtn = (u) => u?.find((x) => label(x) === 'Hide the bar');
async function playSong(nth) {
  tapNav('Library'); await sleep(1800);
  { const u = dump(); const chip = u && find(u, /^Songs$/); if (chip) { tapNode(chip); await sleep(2500); } }
  for (let i = 0; i < 10; i++) { const u = dump(); const rows = (u || []).filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 1900); if (rows.length > nth) { tapAt(500, rows[nth].cy); break; } await sleep(1500); }
  for (let i = 0; i < 80; i++) { if (mediaSession().state === 3) break; await sleep(150); }
  await sleep(1500);
}

await playSong(0);
let u = dump();
check('the bar shows its ✕', !!hideBtn(u));
shot(path.join(SHOTS, '1-bar.png'));
if (!hideBtn(u)) done();
tapNode(hideBtn(u)); await sleep(1500);
u = dump();
check('✕: the bar goes', !hideBtn(u));
const c = cover(u);
check('✕: the cover is in the tabs', !!c);
check('✕: Devices leaves the tabs (it is in the account menu)', !(u || []).some((x) => label(x).toLowerCase() === 'devices' && x.cy >= 2000));
shot(path.join(SHOTS, '2-cover.png'));
if (!c) done();
tapAt(c.cx, c.cy); await sleep(2200);
check('a tap on the cover opens Now Playing', isNp(dump()));
key('KEYCODE_BACK'); await sleep(2000);
const before = mediaSession().description;
const c2 = cover(dump());
sh(`input swipe ${c2.cx} ${c2.cy} ${c2.cx - 300} ${c2.cy} 160`); await sleep(2500);
const after = mediaSession().description;
check('a swipe sideways on the cover skips', !!after && after !== before, `${before} -> ${after}`);
shot(path.join(SHOTS, '3-skipped.png'));
const c3 = cover(dump());
sh(`input swipe ${c3.cx} ${c3.cy} ${c3.cx} ${c3.cy - 260} 220`); await sleep(2000);
u = dump();
check('a swipe up brings the bar back', !!hideBtn(u) && !cover(u));
if (hideBtn(u)) { tapNode(hideBtn(u)); await sleep(1500); }
check('closed again', !!cover(dump()));
await playSong(3);
u = dump();
check('another song picked brings the bar back', !!hideBtn(u) && !cover(u));
shot(path.join(SHOTS, '4-back.png'));
done();
