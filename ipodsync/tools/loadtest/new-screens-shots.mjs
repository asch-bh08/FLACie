// Screenshots of the phone screens new on 21 Dec (3l5, 3m0-3m4, 3n1): the Library's Radio and Together, an album's kind label and its ⋯
// (Start a radio, the card), a song's menu (Song info), Liked songs' heart, the Settings list and Devices. Same sign-in as design-shots.mjs.
//   node ls-shots.mjs --port 8496 --shots <dir> --adb <adb.exe>
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi, mediaSession } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8496)), SHOTS = arg('shots', '.');
setAdb(arg('adb', ''));
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const S = (n) => path.join(SHOTS, n + '.png');

const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--streamms', '300'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`);

requireEmulator(); await requireMock(MOCK); sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000);
tapNode(find(ui, 'Sign in with Jellyfin'));
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 30000, 1000);
const field = ui?.find((n) => /EditText/.test(n.cls));
tapAt(field.cx, field.cy); await sleep(600); typeText(DEVICE_MOCK); await sleep(600); key('KEYCODE_BACK'); await sleep(800);
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 20000, 1000);
tapNode(find(ui, 'Sign in with Quick Connect'));
await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Signing in'), 60000, 1500);
await sleep(4000);
for (let i = 0; i < 30; i++) {
  ui = dump();
  const row = ui && ui.filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 500)[0];
  if (row) { tapAt(500, row.cy); break; }
  const ex = ui && (find(ui, 'Library', { minY: 1800 }) || find(ui, 'Explore', { minY: 1800 })); if (ex) tapNode(ex);
  const songs = ui && ui.find((n) => /^Songs$/.test(label(n)) && n.cy > 300); if (songs && ex) { await sleep(1500); tapNode(songs); }
  await sleep(2000);
}
for (let i = 0; i < 60 && mediaSession().state !== 3; i++) await sleep(500);
await sleep(2000);
const nav = async (...names) => { const u = dump(); const n = u && names.map((nm) => find(u, nm, { minY: 1900 })).find(Boolean); if (n) tapNode(n); else console.log('nav: none of', names); await sleep(2500); };
const tapLabel = async (re, minY = 300) => { const u = dump(); const n = u && u.find((x) => re.test(label(x)) && x.cy > minY); if (n) { tapNode(n); await sleep(2500); return true; } console.log('no', re); return false; };
const scrollTo = async (re) => { for (let i = 0; i < 8; i++) { const u = dump(); const n = u && u.find((x) => re.test(label(x)) && x.cy > 300 && x.cy < 1900); if (n) return n; sh('input swipe 500 1600 500 900 400'); await sleep(900); } return null; };
await nav('Home'); await tapLabel(/^Got it$/);
await nav('Library'); await sleep(1000);
const radio = await scrollTo(/^Live radio$/); shot(S('new-library-radio'));
sh('input swipe 500 1500 500 1100 400'); await sleep(900); shot(S('new-library-together'));
await scrollTo(/^Albums$/); await tapLabel(/^Albums$/); await tapLabel(/Album \d+/, 600); await sleep(1500); shot(S('new-album-top'));
{ const u = dump(); const m = u && u.find((x) => /^More$/.test(label(x)) && x.cy > 300); if (m) { tapNode(m); await sleep(350); shot(S('new-album-more-growing')); await sleep(1500); shot(S('new-album-more')); key('KEYCODE_BACK'); await sleep(1200); } else console.log('no More'); }
{ const u = dump(); const r = u && u.find((x) => /Song \d+/.test(label(x)) && x.cy > 1000); if (r) { sh(`input swipe ${r.cx} ${r.cy} ${r.cx} ${r.cy} 900`); await sleep(1800); shot(S('new-song-menu')); await tapLabel(/^Song info$/, 200); shot(S('new-song-info')); key('KEYCODE_BACK'); await sleep(1200); } }
key('KEYCODE_BACK'); await sleep(1200); key('KEYCODE_BACK'); await sleep(1200);
await nav('Library'); { const u = dump(); const n = u && u.find((x) => /^Liked songs$/.test(label(x))); if (n) { tapNode(n); await sleep(2500); shot(S('new-liked')); key('KEYCODE_BACK'); await sleep(1200); } }
await nav('Settings'); shot(S('new-settings-list'));
await nav('Devices'); await sleep(1500); shot(S('new-devices'));
console.log('done');
process.exit(0);
