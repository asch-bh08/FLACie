// New phone pages on a real screen (17 Dec, parity list 1j): an import's downloads page, fed by a stand-in FLACie Web, and the page shown when the app
// itself goes down, with its way back. Started by run-android.ps1 -Driver pages-android.mjs (phone-all.sh pages).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi, mediaSession } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/pages');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

const WEB = PORT + 2;
const JOB = { id: 'j1', file: 'Late Night Drive', state: 'running', total: 4, done: 3, failed: 1, note: null, created: '2026-12-17T10:00:00Z', lists: [{ name: 'Late Night Drive', playlist: null, total: 4, done: 3 }] };
const song = (title, artist, group, says, why = null, source = null) => ({ title, artist, album: null, group, says, why, source });
const SONGS = { name: 'Late Night Drive', playlist: null, songs: [song('Song 1', 'Artist 001', 'have', 'In your library', null, 'Soulseek'), song('Song 2', 'Artist 002', 'have', 'In your library'),
  song('A Song With Quite A Long Name For A Small Phone (Extended Version)', 'Artist 003', 'coming', 'Downloading 40%', null, 'Soulseek'), song('Lost One', 'Artist 004', 'failed', 'Not found', 'No source had this song')] };
const web = http.createServer((req, res) => {
  const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => {
    const p = req.url.split('?')[0], a = p === '/api/import' ? [JOB] : p === '/api/import/j1' ? SONGS : p === '/api/ping' ? { name: 'FLACie Web', import: true } : null;
    if (a) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(a)); return; }
    if (req.url.startsWith('/healthz')) { res.writeHead(200); res.end('"ok"'); return; }
    res.writeHead(404); res.end();
  });
}).listen(WEB, '0.0.0.0');
process.on('exit', () => { try { web.close(); } catch { } });
await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=x&client=ipodplayer`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Emby-Token': 'mock-token' },
  body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify({ services: { flacieweb: { url: `http://10.0.2.2:${WEB}` } } }) }, Client: 'ipodplayer' }) });

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { const f = results.filter((r) => !r[1]).length; console.log(`pages: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };

requireEmulator(); await requireMock(MOCK); sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
sh(`pm grant ${PKG} android.permission.RECORD_AUDIO`, { quiet: true });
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



// the import's page: from Import music, by the import's own line
const scrollTo = async (re) => { for (let i = 0; i < 14; i++) { const u = dump() || [], n = u.find((x) => re.test(label(x)) && x.cy < 2000 && x.cy > 200); if (n) return n; sh('input swipe 500 1500 500 900 400'); await sleep(900); } return null; };
tapNode(find(dump() || [], 'Settings')); await sleep(2500);
const look = async (word) => { const f = (dump() || []).find((x) => /Find a setting/.test(x.desc || '') || /Find a setting/.test(label(x))); if (!f) return []; tapNode(f); await sleep(1000); for (let k = 0; k < 3; k++) key('KEYCODE_MOVE_END KEYCODE_DEL KEYCODE_DEL KEYCODE_DEL KEYCODE_DEL KEYCODE_DEL'); typeText(word); await sleep(2000); return dump() || []; };
ui = await look('zzz'); shot(path.join(SHOTS, '0-find-none.png'));
check('a search that finds nothing shows nothing else', has(ui, 'No setting matches') && !has(ui, 'DJ volume') && !has(ui, 'Only in the car') && !has(ui, "Couldn't reach"));
// 1y7: your listening from another app, deep in Settings as on the web, with its file button
ui = await look('listening'); shot(path.join(SHOTS, '0-find-taste.png'));
check('"listening" finds the taste import, with its button', has(ui, 'Your listening from another app') && has(ui, 'Choose file') && has(ui, 'Spotify, YouTube Music'));
ui = await look('volume'); shot(path.join(SHOTS, '0-find-volume.png'));
check('"volume" finds the DJ volume', has(ui, 'DJ volume') && !has(ui, 'No setting matches') && !has(ui, 'Music under the DJ'));
key('KEYCODE_BACK'); await sleep(800);
tapNode(find(dump() || [], 'Home')); await sleep(2500);
{ const a = (dump() || []).find((x) => /^Account|account menu|Your account/i.test(label(x)) && x.cy < 500); if (a) { tapNode(a); await sleep(2000); } }
let n = (dump() || []).find((x) => /^Import music/.test(label(x))); shot(path.join(SHOTS, '0-menu.png')); check('the account menu leads to Import music', !!n); if (n) { tapNode(n); await sleep(3000); }
n = await scrollTo(/Late Night Drive/); shot(path.join(SHOTS, '1-import.png')); check('the import has its own line', !!n);
if (n) {
  tapNode(n); ui = await waitUi((u) => has(u, 'Downloads for Late Night Drive'), 15000, 1000) || []; await sleep(1500); ui = dump() || []; shot(path.join(SHOTS, '2-import-songs.png'));
  check('its page opens', has(ui, 'Downloads for Late Night Drive'));
  check('it says how many are in', has(ui, '2 of 4 in your library') && has(ui, '1 still coming') && has(ui, "1 couldn't be found"));
  check('what is coming, missing and in', ['Still coming', "Couldn't find", 'In your library', 'No source had this song', 'Retry'].every((t) => has(ui, t)));
  key('KEYCODE_BACK'); await sleep(1500); check('Back goes to Import', !has(dump(), 'Downloads for Late Night Drive'));
}
// the app goes down while it is on the screen
sh(`am crash ${PKG}`, { quiet: true }); ui = await waitUi((u) => has(u, 'FLACie hit an error'), 20000, 1000); shot(path.join(SHOTS, '3-error-page.png'));
check('a crash shows the error page', !!ui, (dump() || []).map(label).filter(Boolean).slice(0, 6).join(' | '));
if (ui) { tapNode(find(ui, 'Go back home')); check('Go back home opens FLACie again', !!await waitUi((u) => has(u, 'Library') && has(u, 'Search'), 60000, 1500)); shot(path.join(SHOTS, '4-back.png')); }
done();
