// The server restarts under the phone (4j6, 24 Dec): what is playing from the phone's own memory plays on, a short restart is waited out, and after a longer one
// the song waits, paused where it is: nothing starts by itself when the server is back, one press on Play does.
//   node squad/test/check.mjs --walk "restart-android.mjs"
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sleep, setAdb, dump, find, label, tapNode, tapAt, key, shot, mediaSession, openSongs, drag, sh } from './adbui.mjs';
import { signIn } from './signin-ui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8297)), SHOTS = arg('shots', 'C:/wt/android-shots/restart');
setAdb(arg('adb', '')); fs.mkdirSync(SHOTS, { recursive: true });
const MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`; let mock = null;
const up = async () => { mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--wavsec', '600'], { stdio: 'ignore', windowsHide: true });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) return; } catch { } await sleep(200); } throw new Error('the mock did not start'); };
const down = async () => { const m = mock; mock = null; const gone = new Promise((r) => m.once('exit', r)); m.kill('SIGKILL'); await gone; };
process.on('exit', () => { try { mock?.kill('SIGKILL'); } catch { } });
await up(); await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

const results = [];
const check = (name, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { const f = results.filter((r) => !r).length;
  if (f) console.log('the player said:\n' + (sh('logcat -d -v time -s FLACieDiag', { quiet: true }) ?? '').split('\n').slice(-30).map((l) => '  ' + l.slice(0, 220)).join('\n'));
  console.log(`restart: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };
const until = async (ok, ms) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) if (ok()) return true; return ok(); };
const plays = () => mediaSession().state === 3;
/** Taps a song far down the list, which is not on the phone yet. Read with the music paused or silent: the screen has to stand still. */
const tapFar = async () => { drag(500, 1700, 500, 500); await sleep(1500); const r = (dump() || []).filter((x) => /^Song \d+$/.test(label(x)) && x.cy > 700 && x.cy < 1800); if (!r.length) return ''; const n = r[r.length >> 1]; tapAt(500, n.cy); return label(n); };

requireEmulator(); await requireMock(MOCK);
try { await signIn(DEVICE_MOCK); check('signed in', true); } catch (e) { check('signed in', false, e.message); done(); }
await sleep(4000); { const g = find(dump() || [], 'Got it'); if (g) { tapNode(g); await sleep(800); } }
const lib = (dump() || []).find((x) => /^library$/i.test(label(x)) && x.cy >= 2000); if (lib) tapNode(lib); await sleep(1800); await openSongs();
{ const r = (dump() || []).filter((x) => /^Song \d+$/.test(label(x)) && x.cy > 700 && x.cy < 1900); if (r[0]) tapAt(500, r[0].cy); }
check('a song plays', await until(plays, 20000)); await sleep(6000);

await down(); await sleep(6000); check('the song playing goes on from what the phone has, the server away', plays(), `state ${mediaSession().state}`);
await up(); await sleep(3000); check('and nothing changes when it is back', plays());

key('KEYCODE_MEDIA_PAUSE'); await until(() => mediaSession().state === 2, 5000);
await down(); await sleep(14000); await up(); await sleep(12000); check('a paused song stays paused', mediaSession().state === 2, `state ${mediaSession().state}`);

await down(); let song = await tapFar(); check('a song not on the phone is asked for, the server away', !!song, song); await sleep(3000); await up();
check('a short restart is waited out: it plays by itself', await until(plays, 9000), `state ${mediaSession().state}`);

key('KEYCODE_MEDIA_PAUSE'); await until(() => mediaSession().state === 2, 5000);
await down(); song = await tapFar(); const waits = await until(() => mediaSession().state === 2, 20000); check('after ten silent seconds it waits, paused', !!song && waits, `${song}, state ${mediaSession().state}`);
shot(path.join(SHOTS, 'waits.png'));
await up(); let began = false; for (let i = 0; i < 80 && !began; i++) { began = plays(); await sleep(250); }
check('the server is back: nothing plays by itself', !began);
key('KEYCODE_MEDIA_PLAY'); check('one press on Play goes on', await until(plays, 12000), `state ${mediaSession().state}`);
shot(path.join(SHOTS, 'plays.png'));

// a PC that is off or starting up says nothing at all, it does not refuse (25 Dec): after three silent minutes the song waits too
key('KEYCODE_MEDIA_PAUSE'); await until(() => mediaSession().state === 2, 5000);
await down(); const calls = new Set(), mute = net.createServer((s) => { calls.add(s); s.on('error', () => { }); s.on('close', () => calls.delete(s)); });
await new Promise((ok, no) => { mute.on('error', no); mute.listen(PORT, '127.0.0.1', ok); });
song = await tapFar(); await sleep(30000); check('a server that says nothing: half a minute is waited out', !!song && mediaSession().state !== 2, `${song}, state ${mediaSession().state}`);
check('after three silent minutes it waits, paused', await until(() => mediaSession().state === 2, 200000), `state ${mediaSession().state}`);
for (const s of calls) s.destroy(); await new Promise((r) => mute.close(r)); await up(); began = false; for (let i = 0; i < 80 && !began; i++) { began = plays(); await sleep(250); }
check('it answers again: nothing plays by itself', !began);
key('KEYCODE_MEDIA_PLAY'); check('one press on Play goes on then too', await until(plays, 12000), `state ${mediaSession().state}`); done();
