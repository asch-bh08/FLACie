// New phone pages on a real screen (17 Dec, parity list 1j): an import's downloads page, fed by a stand-in FLACie Web, and the page shown when the app
// itself goes down, with its way back. Started by run-android.ps1 -Driver pages-android.mjs (phone-all.sh pages).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi, mediaSession } from './adbui.mjs';
import { signIn } from './signin-ui.mjs';
import { requireMock } from './require-mock.mjs';
import { fitsEverywhere } from './sizes.mjs';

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

await requireMock(MOCK);
try { await signIn(DEVICE_MOCK); check('signed in', true); } catch (e) { shot(path.join(SHOTS, '0-not-signed-in.png')); check('signed in', false, String(e.message)); done(); }
sh(`pm grant ${PKG} android.permission.RECORD_AUDIO`, { quiet: true });



// the import's page: from Import music, by the import's own line
const scrollTo = async (re) => { for (let i = 0; i < 14; i++) { const u = dump() || [], n = u.find((x) => re.test(label(x)) && x.cy < 2000 && x.cy > 200); if (n) return n; sh('input swipe 500 1500 500 900 400'); await sleep(900); } return null; };
let ui; tapNode(find(dump() || [], /^Settings$/, { minY: 2000 })); await sleep(2500);
const look = async (word) => { const f = (dump() || []).find((x) => /Find a setting/.test(x.desc || '') || /Find a setting/.test(label(x))); if (!f) return []; tapNode(f); await sleep(1000); for (let k = 0; k < 3; k++) key('KEYCODE_MOVE_END KEYCODE_DEL KEYCODE_DEL KEYCODE_DEL KEYCODE_DEL KEYCODE_DEL'); typeText(word); await sleep(2000); return dump() || []; };
ui = await look('zzz'); shot(path.join(SHOTS, '0-find-none.png'));
check('a search that finds nothing shows nothing else', has(ui, 'No setting matches') && !has(ui, 'DJ volume') && !has(ui, 'Only in the car') && !has(ui, "Couldn't reach"));
// 1y7: your listening from another app, deep in Settings as on the web, with its file button
ui = await look('listening'); shot(path.join(SHOTS, '0-find-taste.png'));
check('"listening" finds the taste import, with its button', has(ui, 'Your listening from another app') && has(ui, 'Choose file') && has(ui, 'Spotify, YouTube Music'));
// 1r1: Settings says that brought-in plays give way to real ones, and the row fits every size, with pictures (the keyboard put away first)
const LESS = /The more you play here, the less they count/;
check('it says they count less the more is played here', ui.some((x) => LESS.test(label(x))), ui.map(label).filter(Boolean).slice(0, 8).join(' | '));
if (/mInputShown=true/.test(String(sh('dumpsys input_method', { quiet: true })))) { key('KEYCODE_BACK'); await sleep(800); }
await fitsEverywhere({ name: 'taste-setting', there: LESS, check, shots: SHOTS });
ui = await look('volume'); shot(path.join(SHOTS, '0-find-volume.png'));
check('"volume" finds the DJ volume', has(ui, 'DJ volume') && !has(ui, 'No setting matches') && !has(ui, 'Music under the DJ'));
key('KEYCODE_BACK'); await sleep(800);
// (3r8: Import is a tile in the Library)
tapNode(find(dump() || [], 'Library')); await sleep(2500);
let n = await scrollTo(/^Import music/); shot(path.join(SHOTS, '0-menu.png')); check('the Library leads to Import music', !!n); if (n) { tapNode(n); await sleep(3000); }
n = await scrollTo(/Late Night Drive/); shot(path.join(SHOTS, '1-import.png')); check('the import has its own line', !!n);
if (n) {
  tapNode(n); ui = await waitUi((u) => has(u, 'Downloads for Late Night Drive'), 15000, 1000) || []; await sleep(1500); ui = dump() || []; shot(path.join(SHOTS, '2-import-songs.png'));
  check('its page opens', has(ui, 'Downloads for Late Night Drive'));
  check('it says how many are in', has(ui, '2 of 4 in your library') && has(ui, '1 still coming') && has(ui, "1 couldn't be found"));
  // (its button says Try again since 3t3, it was Retry)
  check('what is coming, missing and in', ['Still coming', "Couldn't find", 'In your library', 'No source had this song', 'Try again'].every((t) => has(ui, t)));
  key('KEYCODE_BACK'); await sleep(1500); check('Back goes to Import', !has(dump(), 'Downloads for Late Night Drive'));
}
// the app goes down while it is on the screen
sh(`am crash ${PKG}`, { quiet: true }); ui = await waitUi((u) => has(u, 'FLACie hit an error'), 20000, 1000); shot(path.join(SHOTS, '3-error-page.png'));
check('a crash shows the error page', !!ui, (dump() || []).map(label).filter(Boolean).slice(0, 6).join(' | '));
if (ui) { tapNode(find(ui, 'Go home')); check('Go home opens FLACie again', !!await waitUi((u) => has(u, 'Library') && has(u, 'Search'), 60000, 1500)); shot(path.join(SHOTS, '4-back.png')); }
done();
