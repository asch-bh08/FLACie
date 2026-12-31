// 5a4, on the emulator: the server was away, the app's door to it is closed for a while, and Sign in is pressed the moment it is back: it is asked at once.
// A small line of its own stands between the app and the mock: while "away" it answers 503, as a server that restarts, and it notes every question.
// Started by run-android.ps1 -Driver signin-away-android.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, shot, waitUi } from './adbui.mjs';
import { signIn } from './signin-ui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), LINE = PORT + 1, SHOTS = arg('shots', 'C:/wt/android-shots/signin-away'), PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`;
setAdb(arg('adb', '')); fs.mkdirSync(SHOTS, { recursive: true });
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }

let away = true; const asked = [];
http.createServer((q, s) => {
  if (/^\/QuickConnect\/(Enabled|Initiate)/.test(q.url)) asked.push({ at: Date.now(), away });
  if (away) { q.resume(); s.writeHead(503, { 'content-type': 'application/json' }); return s.end('{}'); }
  const on = http.request({ host: '127.0.0.1', port: PORT, path: q.url, method: q.method, headers: q.headers }, (r) => { s.writeHead(r.statusCode, r.headers); r.pipe(s); });
  on.on('error', () => s.destroy()); q.pipe(on);
}).listen(LINE, '127.0.0.1');

const results = [];
const check = (name, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const BUTTON = 'Sign in with Quick Connect', button = () => waitUi((n) => find(n, BUTTON), 30000, 500);
/** Pressed where the button stands, and whether the server was asked for it within [ms]. */
async function press(at, ms = 6000) { const n = asked.length, t = Date.now(); tapNode(at); while (asked.length === n && Date.now() - t < ms) await sleep(50); return asked.length > n ? asked[n].at - t : null; }

requireEmulator(); await requireMock(MOCK);
// the shared steps type the address and press once; they wait for the app's inside, that cannot come yet
const first = signIn(`http://10.0.2.2:${LINE}`).then(() => null, (e) => e.message);
for (let i = 0; i < 600 && !asked.length; i++) await sleep(500);
check('the app asked while the server was away', asked.length > 0);
await sleep(3000); let ui = await button();
if (!ui) { shot(path.join(SHOTS, '0-lost.png')); check('the sign-in page is still there', false, (dump() || []).map(label).filter(Boolean).slice(0, 12).join(' | ')); process.exit(1); }
const at = find(ui, BUTTON);
for (let i = 0; i < 12 && asked.length < 6; i++) { await press(at); await sleep(1500); }
check('six questions failed: the door is closed', asked.length >= 6, `${asked.length} asked`);
// asked once more when it opens a crack, and still away: closed for 20 s now, so a slow emulator cannot pass by being slow
await sleep(11000); await press(at); await sleep(2500); shot(path.join(SHOTS, '1-away.png'));
const closed = asked.at(-1).at; away = false;
// (a slow emulator takes seconds for the tap itself: what counts is that it is asked well before the 20 s are over)
const ms = await press(at), since = Date.now() - closed;
check('pressed the moment the server is back: asked at once', ms !== null && since < 18000, `${ms} ms after the press, ${since} ms after the last no`);
ui = await waitUi((n) => !has(n, BUTTON) && !has(n, 'Signing in') && (has(n, 'Library') || has(n, 'Explore')), 90000, 1000);
check('and it is signed in', !!ui, ui ? '' : (dump() || []).map(label).filter(Boolean).slice(0, 12).join(' | ')); shot(path.join(SHOTS, '2-in.png'));
const crash = sh('logcat -d -b crash -t 200', { quiet: true }) || ''; check('the app did not stop', !crash.includes(PKG));
const f = results.filter((r) => !r).length; console.log(`signin-away: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0);
